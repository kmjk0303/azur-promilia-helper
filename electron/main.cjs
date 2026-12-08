const {
  app,
  BrowserWindow,
  ipcMain,
  globalShortcut,
  desktopCapturer,
  screen,
  dialog,
  Tray,
  Menu,
  nativeImage,
  shell,
  net,
} = require('electron');
const path = require('path');
const fs = require('fs');
const { WinOcrService } = require('./winOcr.cjs');
const { AutoInputService } = require('./autoInput.cjs');

const winOcr = new WinOcrService();
const autoInput = new AutoInputService();

// 可攜式工具箱模式：若 .exe 同層存在 portable.flag，將 userData / sessionData 完全隔離在本地 data/ 目錄，
// 不讀取也不污染系統 %APPDATA%，確保匯出的工具箱啟動時為 100% 空白零初始資料！
try {
  const exeDir = path.dirname(process.execPath);
  const portableFlag = path.join(exeDir, 'portable.flag');
  if (app.isPackaged && fs.existsSync(portableFlag)) {
    const portableDataDir = path.join(exeDir, 'data');
    fs.mkdirSync(portableDataDir, { recursive: true });
    app.setPath('userData', portableDataDir);
    app.setPath('sessionData', path.join(portableDataDir, 'session'));
  }
} catch {
  // ignore
}

const DATA_FILE = () => path.join(app.getPath('userData'), 'azur-promilia-data-v2.json');

let mainWindow = null;
let mapOverlayWindow = null;
let mapOverlayClickThrough = true;
let tray = null;
let ocrWarmupTimer = null;
let isClickThrough = false;
let isMiniMode = false;
let isAlwaysOnTop = true;
let currentOpacity = 0.94;
let savedFullBounds = { width: 1120, height: 740, x: undefined, y: undefined };

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  // 第二個實例：立即結束，不再建立視窗或註冊熱鍵（否則會短暫閃出第二個視窗並與第一個實例搶熱鍵）
  app.quit();
  process.exit(0);
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (!mainWindow.isVisible()) mainWindow.show();
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function createTrayIcon() {
  // 16x16 simple cyan-gold star PNG icon encoded as SVG -> nativeImage
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <rect width="32" height="32" rx="8" fill="#0b132b"/>
    <path d="M16 4 L19.2 12.8 L28 16 L19.2 19.2 L16 28 L12.8 19.2 L4 16 L12.8 12.8 Z" fill="#38bdf8"/>
    <circle cx="16" cy="16" r="3" fill="#fde047"/>
  </svg>`;
  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  return nativeImage.createFromDataURL(dataUrl).resize({ width: 16, height: 16 });
}

function sendOverlayState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('overlay:state-changed', {
    isClickThrough,
    isMiniMode,
    isAlwaysOnTop,
    opacity: currentOpacity,
  });
}

function toggleClickThrough(forceValue) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  isClickThrough = typeof forceValue === 'boolean' ? forceValue : !isClickThrough;
  mainWindow.setIgnoreMouseEvents(isClickThrough, { forward: true });
  sendOverlayState();
}

function toggleMiniMode(forceValue) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const nextMini = typeof forceValue === 'boolean' ? forceValue : !isMiniMode;
  if (nextMini === isMiniMode) return;

  if (mainWindow.isMinimized()) mainWindow.restore();

  if (nextMini) {
    const b = mainWindow.getBounds();
    if (b.x > -10000 && b.y > -10000 && b.width >= 300 && b.height >= 200) {
      savedFullBounds = { width: b.width, height: b.height, x: b.x, y: b.y };
    }
    isMiniMode = true;
    mainWindow.setMinimumSize(340, 72);
    const display = screen.getDisplayMatching(b);
    const targetW = 430;
    const targetH = 126;
    const x = Math.min(b.x, display.workArea.x + display.workArea.width - targetW - 12);
    mainWindow.setBounds({ width: targetW, height: targetH, x: Math.max(display.workArea.x + 12, x), y: Math.max(display.workArea.y + 12, b.y) });
  } else {
    isMiniMode = false;
    mainWindow.setMinimumSize(760, 520);
    const primaryWork = screen.getPrimaryDisplay().workArea;
    const w = Math.max(820, savedFullBounds.width || 1120);
    const h = Math.max(580, savedFullBounds.height || 740);
    const validPos = typeof savedFullBounds.x === 'number' && savedFullBounds.x > -10000 && typeof savedFullBounds.y === 'number' && savedFullBounds.y > -10000;
    mainWindow.setBounds({
      width: w,
      height: h,
      x: validPos ? savedFullBounds.x : primaryWork.x + Math.max(0, Math.round((primaryWork.width - w) / 2)),
      y: validPos ? savedFullBounds.y : primaryWork.y + Math.max(0, Math.round((primaryWork.height - h) / 2)),
    });
  }
  sendOverlayState();
}

let hideOverlayDepth = 0;
async function captureScreenInternal({ sourceId = null, hideOverlay = true } = {}) {
  const shouldHide = Boolean(hideOverlay && mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());

  try {
    if (shouldHide) {
      hideOverlayDepth++;
      if (hideOverlayDepth === 1 && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setOpacity(0);
      }
      await new Promise((r) => setTimeout(r, 140));
    }

    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.size;
    const scale = primaryDisplay.scaleFactor || 1;
    const thumbW = Math.min(Math.round(width * scale), 1920);
    const thumbH = Math.min(Math.round(height * scale), 1080);

    const sources = await desktopCapturer.getSources({
      types: sourceId ? ['screen', 'window'] : ['screen'],
      thumbnailSize: { width: thumbW, height: thumbH },
    });

    let target = null;
    if (sourceId) {
      target = sources.find((s) => s.id === sourceId) || sources[0];
    } else {
      target = sources.find((s) => s.display_id === String(primaryDisplay.id)) || sources[0];
    }

    if (!target) {
      return { ok: false, error: '找不到可擷取的螢幕或視窗來源' };
    }

    const pngDataUrl = target.thumbnail.toDataURL();
    const size = target.thumbnail.getSize();
    return {
      ok: true,
      dataUrl: pngDataUrl,
      width: size.width,
      height: size.height,
      sourceName: target.name,
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  } finally {
    if (shouldHide) {
      hideOverlayDepth = Math.max(0, hideOverlayDepth - 1);
      if (hideOverlayDepth === 0 && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setOpacity(currentOpacity);
      }
    }
  }
}

async function triggerQuickCapture() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (isClickThrough) toggleClickThrough(false);
  if (isMiniMode) toggleMiniMode(false);
  const result = await captureScreenInternal({ hideOverlay: true });
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send('capture:quick-result', result);
}

function createWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  const width = Math.min(1140, workArea.width - 80);
  const height = Math.min(750, workArea.height - 80);
  const baseRoot = __dirname.includes('app.asar')
    ? path.join(__dirname.replace('app.asar', 'app.asar.unpacked'), '..')
    : path.join(__dirname, '..');
  const iconPath = path.join(baseRoot, 'build', 'icon.ico');

  mainWindow = new BrowserWindow({
    width,
    height,
    minWidth: 760,
    minHeight: 520,
    show: false,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    hasShadow: false,
    resizable: true,
    skipTaskbar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
      backgroundThrottling: false,
    },
  });

  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWindow.setOpacity(currentOpacity);

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
    // 啟動後靜默預熱 Windows 原生 OCR 引擎，讓第一次掃描毫秒級完成
    if (ocrWarmupTimer) clearTimeout(ocrWarmupTimer);
    ocrWarmupTimer = setTimeout(() => {
      ocrWarmupTimer = null;
      if (!app.isQuitting) winOcr.ensureStarted().catch(() => {});
    }, 1500);
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (mapOverlayWindow && !mapOverlayWindow.isDestroyed()) {
      mapOverlayWindow.close();
    }
  });
}

function createOrToggleMapOverlay(forceOpen) {
  if (mapOverlayWindow && !mapOverlayWindow.isDestroyed()) {
    const shouldShow =
      typeof forceOpen === 'boolean' ? forceOpen : !mapOverlayWindow.isVisible();
    if (shouldShow) {
      mapOverlayWindow.show();
      mapOverlayWindow.setAlwaysOnTop(true, 'screen-saver');
    } else {
      mapOverlayWindow.hide();
    }
    return shouldShow;
  }

  if (forceOpen === false) return false;

  const primary = screen.getPrimaryDisplay();
  const { x, y, width, height } = primary.bounds;
  mapOverlayClickThrough = true;

  mapOverlayWindow = new BrowserWindow({
    x,
    y,
    width,
    height,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    hasShadow: false,
    resizable: false,
    skipTaskbar: true,
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
    },
  });

  mapOverlayWindow.setAlwaysOnTop(true, 'screen-saver');
  mapOverlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mapOverlayWindow.setIgnoreMouseEvents(true, { forward: true });
  if (captureInvisibleEnabled) {
    mapOverlayWindow.setContentProtection(true);
  }

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mapOverlayWindow.loadURL(`${devUrl}?view=map-overlay`);
  } else {
    mapOverlayWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), {
      query: { view: 'map-overlay' },
    });
  }

  mapOverlayWindow.on('closed', () => {
    mapOverlayWindow = null;
  });

  return true;
}

function registerShortcuts() {
  globalShortcut.register('Alt+X', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.setAlwaysOnTop(isAlwaysOnTop, 'screen-saver');
    }
  });

  globalShortcut.register('Alt+L', () => {
    toggleClickThrough();
  });

  globalShortcut.register('Alt+M', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!mainWindow.isVisible()) mainWindow.show();
    toggleMiniMode();
  });

  globalShortcut.register('Alt+S', () => {
    triggerQuickCapture().catch(() => {});
  });

  globalShortcut.register('Alt+G', () => {
    createOrToggleMapOverlay();
  });

  // 腳本連掃緊急停止熱鍵（F10 與 Alt+Q）
  const sendAbort = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('script:emergency-stop');
    }
  };
  globalShortcut.register('F10', sendAbort);
  globalShortcut.register('Alt+Q', sendAbort);
}

function createTray() {
  try {
    tray = new Tray(createTrayIcon());
    tray.setToolTip('藍原小助手 — 藍色星原：旅謠 覆蓋工具');
    const contextMenu = Menu.buildFromTemplate([
      {
        label: '顯示 / 隱藏視窗 (Alt+X)',
        click: () => {
          if (!mainWindow || mainWindow.isDestroyed()) return;
          if (mainWindow.isMinimized()) {
            mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
          } else if (mainWindow.isVisible()) {
            mainWindow.hide();
          } else {
            mainWindow.show();
          }
        },
      },
      {
        label: '切換精簡懸浮模式 (Alt+M)',
        click: () => toggleMiniMode(),
      },
      {
        label: '切換滑鼠穿透鎖定 (Alt+L)',
        click: () => toggleClickThrough(),
      },
      {
        label: '一鍵截圖辨識計算 (Alt+S)',
        click: () => { triggerQuickCapture().catch(() => {}); },
      },
      {
        label: '開啟 / 關閉遊戲內地圖覆蓋層 (Alt+G)',
        click: () => createOrToggleMapOverlay(),
      },
      { type: 'separator' },
      {
        label: '離開藍原小助手',
        click: () => {
          app.isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(contextMenu);
    tray.on('click', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    });
  } catch (e) {
    console.error('Tray init error:', e);
  }
}

// IPC handlers
ipcMain.handle('overlay:get-state', () => ({
  isClickThrough,
  isMiniMode,
  isAlwaysOnTop,
  opacity: currentOpacity,
}));

ipcMain.handle('overlay:set-opacity', (_, value) => {
  const clamped = Math.max(0.3, Math.min(1, Number(value) || 0.94));
  currentOpacity = clamped;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setOpacity(clamped);
  }
  sendOverlayState();
  return clamped;
});

ipcMain.handle('overlay:set-always-on-top', (_, value) => {
  isAlwaysOnTop = Boolean(value);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAlwaysOnTop(isAlwaysOnTop, 'screen-saver');
  }
  sendOverlayState();
  return isAlwaysOnTop;
});

ipcMain.handle('overlay:set-click-through', (_, value) => {
  toggleClickThrough(Boolean(value));
  return isClickThrough;
});

// Windows 10 2004+ / Win11 WDA_EXCLUDEFROMCAPTURE：讓小助手對使用者可見，但對 DXGI 畫面擷取完全透明不遮擋遊戲！
let captureInvisibleEnabled = false;
ipcMain.handle('overlay:set-capture-invisible', (_, value) => {
  captureInvisibleEnabled = Boolean(value);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setContentProtection(captureInvisibleEnabled);
  }
  if (mapOverlayWindow && !mapOverlayWindow.isDestroyed()) {
    mapOverlayWindow.setContentProtection(captureInvisibleEnabled);
  }
  return captureInvisibleEnabled;
});

ipcMain.on('overlay:set-ignore-mouse-temp', (_, ignore) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!isClickThrough || passThroughDepth > 0) return;
  if (ignore) {
    mainWindow.setIgnoreMouseEvents(true, { forward: true });
  } else {
    mainWindow.setIgnoreMouseEvents(false);
  }
});

ipcMain.handle('overlay:toggle-mini', (_, value) => {
  toggleMiniMode(typeof value === 'boolean' ? value : undefined);
  return isMiniMode;
});

ipcMain.handle('overlay:minimize', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
});

ipcMain.handle('overlay:hide', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
});

ipcMain.handle('overlay:quit', () => {
  app.isQuitting = true;
  app.quit();
});

ipcMain.handle('capture:list-sources', async () => {
  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
    });
    return {
      ok: true,
      sources: sources
        .filter((s) => s.name && !s.name.includes('藍原小助手'))
        .map((s) => ({
          id: s.id,
          name: s.name,
          isScreen: s.id.startsWith('screen:'),
          thumbnail: s.thumbnail.toDataURL(),
        })),
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err), sources: [] };
  }
});

ipcMain.handle('capture:grab-source', async (_, opts) => {
  return captureScreenInternal(opts || {});
});

ipcMain.handle('ocr:win-info', async () => {
  try {
    const info = await winOcr.ensureStarted();
    return { ok: true, languages: info.languages || [] };
  } catch (err) {
    return { ok: false, languages: [], error: err?.message || String(err) };
  }
});

ipcMain.handle('ocr:win-recognize', async (_, { dataUrl, lang, withBoxes }) => {
  return winOcr.recognizeDataUrl(dataUrl, lang || 'zh-Hant', Boolean(withBoxes));
});

// 標準 Win32 螢幕座標轉換（依主螢幕解析度與 DPI 縮放）
function pctToScreenPx(rx, ry) {
  const disp = screen.getPrimaryDisplay();
  const scale = disp.scaleFactor || 1;
  const x = Math.round((disp.bounds.x + disp.bounds.width * rx) * scale);
  const y = Math.round((disp.bounds.y + disp.bounds.height * ry) * scale);
  return { x, y };
}

/**
 * 自動點擊／拖曳／滾輪期間讓小助手視窗暫時對滑鼠穿透：
 * 小助手是置頂視窗，若剛好蓋在遊戲按鈕上，Seize 模式的真實游標點擊會點到小助手本身而不是遊戲。
 */
let passThroughDepth = 0;
async function withOverlayPassThrough(fn) {
  const wins = [mainWindow, mapOverlayWindow].filter((w) => w && !w.isDestroyed() && w.isVisible());
  passThroughDepth++;
  // 自動操作期間完全忽略滑鼠（不 forward mousemove），避免游標掠過覆蓋條觸發解除穿透
  for (const w of wins) w.setIgnoreMouseEvents(true);
  try {
    return await fn();
  } finally {
    passThroughDepth = Math.max(0, passThroughDepth - 1);
    if (passThroughDepth === 0) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (isClickThrough) mainWindow.setIgnoreMouseEvents(true, { forward: true });
        else mainWindow.setIgnoreMouseEvents(false);
      }
      if (mapOverlayWindow && !mapOverlayWindow.isDestroyed()) {
        if (mapOverlayClickThrough) mapOverlayWindow.setIgnoreMouseEvents(true, { forward: true });
        else mapOverlayWindow.setIgnoreMouseEvents(false);
      }
    }
  }
}

ipcMain.handle('input:set-mode', async (_, { mode }) => {
  return autoInput.send({ action: 'setMode', mode: String(mode || 'seize') });
});

ipcMain.handle('input:bind-window', async (_, { title, focus }) => {
  if (!title) return autoInput.send({ action: 'unbind' });
  return autoInput.send({ action: 'bind', title: String(title), focus: Boolean(focus) });
});

ipcMain.handle('input:get-pos', async () => {
  return autoInput.send({ action: 'pos' });
});

ipcMain.handle('input:client-crop', async (_, opts) => {
  return autoInput.send({
    action: 'clientCrop',
    space: String(opts?.space || 'screen'),
    title: String(opts?.title || 'AzurPromilia'),
  });
});

ipcMain.handle('input:set-space', async (_, { space }) => {
  return autoInput.send({ action: 'setSpace', space: String(space || 'client') });
});

ipcMain.handle('input:click-pct', async (_, { rx, ry, space }) => {
  const { x, y } = pctToScreenPx(rx, ry);
  return withOverlayPassThrough(() =>
    autoInput.send({ action: 'click', x, y, rx, ry, space: space || undefined })
  );
});

ipcMain.handle('input:drag-pct', async (_, { rx1, ry1, rx2, ry2, steps, space }) => {
  const p1 = pctToScreenPx(rx1, ry1);
  const p2 = pctToScreenPx(rx2, ry2);
  return withOverlayPassThrough(() => autoInput.send({
    action: 'drag',
    x1: p1.x,
    y1: p1.y,
    x2: p2.x,
    y2: p2.y,
    rx1,
    ry1,
    rx2,
    ry2,
    steps: steps || 22,
    space: space || undefined,
  }));
});

ipcMain.handle('input:wheel-pct', async (_, { rx, ry, delta, space }) => {
  const { x, y } = pctToScreenPx(rx, ry);
  return withOverlayPassThrough(() => autoInput.send({
    action: 'wheel',
    x,
    y,
    rx,
    ry,
    delta: Number(delta) || -360,
    space: space || undefined,
  }));
});

ipcMain.handle('input:key-tap', async (_, { vk }) => {
  return autoInput.send({ action: 'key', vk: Number(vk) || 0x44 });
});

ipcMain.handle('input:save-focus', async () => {
  return autoInput.send({ action: 'saveFocus' });
});

ipcMain.handle('input:restore-focus', async () => {
  return autoInput.send({ action: 'restoreFocus' });
});

ipcMain.handle('capture:bg-window', async (_, opts) => {
  return autoInput.send({
    action: 'captureBg',
    title: String(opts?.title || 'AzurPromilia'),
    maxWidth: Number(opts?.maxWidth) || 1280,
  });
});

ipcMain.handle('capture:release-bg', async () => {
  return autoInput.releaseCapture();
});

ipcMain.handle('storage:load', async () => {
  try {
    const filePath = DATA_FILE();
    if (!fs.existsSync(filePath)) return { ok: true, data: null };
    const raw = fs.readFileSync(filePath, 'utf-8');
    return { ok: true, data: JSON.parse(raw) };
  } catch (err) {
    return { ok: false, error: err?.message || String(err), data: null };
  }
});

let saveQueuePromise = Promise.resolve();

ipcMain.handle('storage:save', async (event, data) => {
  const filePath = DATA_FILE();
  const tmpPath = `${filePath}.tmp`;
  const payload = JSON.stringify(data);

  // 立即雙視窗同步（主視窗 ↔ 遊戲內地圖透明覆蓋層）
  const senderId = event.sender.id;
  for (const w of [mainWindow, mapOverlayWindow]) {
    if (w && !w.isDestroyed() && w.webContents.id !== senderId) {
      w.webContents.send('storage:data-synced', data);
    }
  }

  // 非同步序列寫檔（避免阻塞主執行緒、同時防止併發覆寫損毀）
  // 本次寫檔的結果要回報給呼叫端；佇列本身則吞掉錯誤，避免一次失敗卡死之後所有存檔
  const thisWrite = saveQueuePromise.then(async () => {
    await fs.promises.writeFile(tmpPath, payload, 'utf-8');
    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await fs.promises.rename(tmpPath, filePath);
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (err && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES') && attempt < 2) {
          await new Promise((r) => setTimeout(r, 80 * (attempt + 1)));
          continue;
        }
        break;
      }
    }
    if (lastErr) throw lastErr;
  });
  saveQueuePromise = thisWrite.catch(() => {});

  try {
    await thisWrite;
    return { ok: true, path: filePath };
  } catch (err) {
    console.error('storage:save failed:', err);
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('map-overlay:toggle', (_, forceOpen) => {
  return createOrToggleMapOverlay(forceOpen);
});

ipcMain.handle('map-overlay:set-click-through', (_, value) => {
  mapOverlayClickThrough = Boolean(value);
  if (mapOverlayWindow && !mapOverlayWindow.isDestroyed()) {
    mapOverlayWindow.setIgnoreMouseEvents(mapOverlayClickThrough, { forward: true });
  }
  return mapOverlayClickThrough;
});

ipcMain.on('map-overlay:set-ignore-temp', (_, ignore) => {
  if (!mapOverlayWindow || mapOverlayWindow.isDestroyed()) return;
  if (!mapOverlayClickThrough || passThroughDepth > 0) return;
  if (ignore) {
    mapOverlayWindow.setIgnoreMouseEvents(true, { forward: true });
  } else {
    mapOverlayWindow.setIgnoreMouseEvents(false);
  }
});

const GITHUB_REPO = 'kmjk0303/azur-promilia-helper';

function normalizeVerTuple(verStr) {
  const clean = String(verStr || '').trim().replace(/^v/i, '').split(/[-+]/)[0];
  const parts = clean.split('.').map((n) => {
    const v = parseInt(n, 10);
    return Number.isFinite(v) ? v : 0;
  });
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function isVersionNewer(latest, current) {
  const a = normalizeVerTuple(latest);
  const b = normalizeVerTuple(current);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

function safeGithubUrl(url) {
  try {
    const u = new URL(String(url || ''));
    if (u.protocol !== 'https:') return '';
    if (u.hostname === 'github.com' || u.hostname.endsWith('.githubusercontent.com')) {
      return u.toString();
    }
  } catch {
    // ignore
  }
  return '';
}

async function fetchGithubJson(url, userAgent) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await net.fetch(url, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': userAgent,
      },
      signal: controller.signal,
    });
    if (res.status === 404) return { ok: false, status: 404, data: null };
    if (!res.ok) return { ok: false, status: res.status, error: `GitHub API HTTP ${res.status}` };
    const data = await res.json();
    return { ok: true, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err?.name === 'AbortError' ? '連線 GitHub 逾時（8 秒）' : err?.message || String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

ipcMain.handle('app:get-version', () => app.getVersion());

ipcMain.handle('app:check-github-update', async (_, opts) => {
  const repo = typeof opts?.repo === 'string' && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(opts.repo.trim())
    ? opts.repo.trim()
    : GITHUB_REPO;
  const currentVersion = app.getVersion() || '1.0.0';
  const ua = `azur-promilia-overlay-helper/${currentVersion}`;
  const checkedAt = Date.now();

  let rel = null;
  const latestRes = await fetchGithubJson(`https://api.github.com/repos/${repo}/releases/latest`, ua);
  if (latestRes.ok && latestRes.data) {
    rel = latestRes.data;
  } else if (latestRes.status === 404) {
    // 若尚未標記正式 latest Release（或只有 pre-release / tag），依序回退查詢
    const listRes = await fetchGithubJson(`https://api.github.com/repos/${repo}/releases?per_page=1`, ua);
    if (listRes.ok && Array.isArray(listRes.data) && listRes.data.length > 0) {
      rel = listRes.data[0];
    } else {
      const tagRes = await fetchGithubJson(`https://api.github.com/repos/${repo}/tags?per_page=1`, ua);
      if (tagRes.ok && Array.isArray(tagRes.data) && tagRes.data.length > 0) {
        const tagName = String(tagRes.data[0].name || '');
        const latestVersion = tagName.replace(/^v/i, '') || currentVersion;
        return {
          ok: true,
          repo,
          currentVersion,
          latestVersion,
          hasUpdate: isVersionNewer(latestVersion, currentVersion),
          releaseName: tagName,
          releaseNotes: '',
          publishedAt: '',
          releaseUrl: `https://github.com/${repo}/releases`,
          downloadUrl: '',
          assetName: '',
          assetSizeBytes: 0,
          checkedAt,
        };
      }
      return {
        ok: true,
        repo,
        currentVersion,
        latestVersion: currentVersion,
        hasUpdate: false,
        releaseName: '',
        releaseNotes: '',
        publishedAt: '',
        releaseUrl: `https://github.com/${repo}/releases`,
        downloadUrl: '',
        assetName: '',
        assetSizeBytes: 0,
        checkedAt,
        note: '倉庫目前尚未發布 Release 版本',
      };
    }
  } else {
    return {
      ok: false,
      repo,
      currentVersion,
      latestVersion: currentVersion,
      hasUpdate: false,
      checkedAt,
      error: latestRes.error || '無法連線至 GitHub 檢查更新',
    };
  }

  const tagName = String(rel.tag_name || rel.name || '');
  const latestVersion = tagName.replace(/^v/i, '') || currentVersion;
  const assets = Array.isArray(rel.assets) ? rel.assets : [];
  const preferredAsset =
    assets.find((a) => /\.zip$/i.test(String(a?.name || ''))) ||
    assets.find((a) => /\.exe$/i.test(String(a?.name || ''))) ||
    assets[0] ||
    null;

  return {
    ok: true,
    repo,
    currentVersion,
    latestVersion,
    hasUpdate: isVersionNewer(latestVersion, currentVersion),
    releaseName: String(rel.name || tagName || `v${latestVersion}`),
    releaseNotes: String(rel.body || '').slice(0, 2000),
    publishedAt: String(rel.published_at || ''),
    releaseUrl: safeGithubUrl(rel.html_url) || `https://github.com/${repo}/releases`,
    downloadUrl: safeGithubUrl(preferredAsset?.browser_download_url),
    assetName: String(preferredAsset?.name || ''),
    assetSizeBytes: Number(preferredAsset?.size) || 0,
    checkedAt,
  };
});

ipcMain.handle('shell:open-external', async (_, url) => {
  try {
    const parsed = new URL(String(url));
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: '不支援的外部網址協定' };
    }
    await shell.openExternal(parsed.toString());
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('storage:export-json', async (_, { defaultName, content }) => {
  try {
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: '匯出藍原小助手資料 (JSON)',
      defaultPath: defaultName || 'azur-promilia-backup.json',
      filters: [{ name: 'JSON 檔案', extensions: ['json'] }],
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    fs.writeFileSync(filePath, content, 'utf-8');
    return { ok: true, filePath };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('storage:import-json', async () => {
  try {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: '匯入藍原小助手資料 (JSON)',
      properties: ['openFile'],
      filters: [{ name: 'JSON 檔案', extensions: ['json'] }],
    });
    if (canceled || !filePaths || !filePaths.length) return { ok: false, canceled: true };
    const raw = fs.readFileSync(filePaths[0], 'utf-8');
    return { ok: true, content: raw, filePath: filePaths[0] };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

app.whenReady().then(() => {
  createWindow();
  registerShortcuts();
  createTray();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// ===== 關閉時把借用的系統資源完整還給系統 =====
// 包含：前端螢幕串流/Tesseract/計時器、全域熱鍵、系統匣圖示、隱藏覆蓋視窗、
// 兩個 PowerShell 背景程序（OCR／輸入輔助與 WGC D3D11 GPU 擷取），並沖刷尚未寫完的存檔。
let resourcesReleased = false;
let releasePromise = null;

function releaseResources() {
  if (!releasePromise) {
    releasePromise = (async () => {
      if (ocrWarmupTimer) {
        clearTimeout(ocrWarmupTimer);
        ocrWarmupTimer = null;
      }
      try { globalShortcut.unregisterAll(); } catch { /* ignore */ }
      if (tray && !tray.isDestroyed()) tray.destroy();
      tray = null;

      // 先通知所有視窗立即停止 MediaStream、腳本迴圈、Tesseract Worker 並沖刷未寫存檔
      for (const w of [mainWindow, mapOverlayWindow]) {
        if (w && !w.isDestroyed()) {
          try { w.webContents.send('app:before-quit'); } catch { /* ignore */ }
        }
      }
      await new Promise((r) => setTimeout(r, 140));

      // 存檔佇列本身已吞掉錯誤；最多等 3 秒避免卡住關閉
      await Promise.race([saveQueuePromise, new Promise((r) => setTimeout(r, 3000))]);

      // 關閉所有仍開啟或隱藏的輔助覆蓋視窗，避免殘留 Chromium GPU／Renderer 程序
      if (mapOverlayWindow && !mapOverlayWindow.isDestroyed()) {
        try { mapOverlayWindow.destroy(); } catch { /* ignore */ }
        mapOverlayWindow = null;
      }

      // 正常關閉兩個 PowerShell 背景程序（釋放 WGC／D3D11／WinRT COM），逾時自動強制清除行程樹
      await Promise.allSettled([winOcr.dispose(1500), autoInput.dispose(1500)]);
    })().finally(() => {
      resourcesReleased = true;
    });
  }
  return releasePromise;
}

app.on('before-quit', (event) => {
  app.isQuitting = true;
  if (resourcesReleased) return;
  // 先暫停結束流程，等背景程序正常退出（放開滑鼠、釋放擷取資源）後再真正結束
  event.preventDefault();
  releaseResources().finally(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      try { mainWindow.destroy(); } catch { /* ignore */ }
      mainWindow = null;
    }
    app.quit();
  });
});

app.on('will-quit', () => {
  // 保底：若 before-quit 的非同步釋放沒有完成，就在這裡同步終止
  if (ocrWarmupTimer) {
    clearTimeout(ocrWarmupTimer);
    ocrWarmupTimer = null;
  }
  try { globalShortcut.unregisterAll(); } catch { /* ignore */ }
  if (tray && !tray.isDestroyed()) tray.destroy();
  tray = null;
  if (resourcesReleased) return;
  winOcr.dispose(0);
  autoInput.dispose(0);
});

// 最終安全網：任何異常結束都不留孤兒 PowerShell 子行程
process.on('exit', () => {
  try { winOcr.dispose(0); } catch { /* ignore */ }
  try { autoInput.dispose(0); } catch { /* ignore */ }
});

// 開發模式在終端機按 Ctrl+C、或被要求終止時，走正常關閉流程
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => app.quit());
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
