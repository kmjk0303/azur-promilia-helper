import { useCallback, useEffect, useRef, useState } from 'react';
import { PotentialGrade } from '../types';
import {
  computeRoiSignature,
  DEFAULT_CABIN_PRESET,
  DEFAULT_DEX_PRESET,
  detectCabinLockGold,
  diffSignatures,
  FastCabinScanResult,
  FastDexScanResult,
  getHighPotentialBadges,
  WarmDexOcrEngine,
} from '../utils/fastDexScanner';
import { describeAspectWarning, detectCurrentGamePage, GamePageId } from '../utils/gameNavigator';
import {
  BgInputMode,
  grabGameFrameSmart,
  runHomesteadAutoHarvest,
} from '../utils/homesteadAuto';
import { getCatalogKiboName, getRareKiboInfo, resolveCatalogEntry } from '../data/kiboCatalog';
import { normalizeDexNo } from '../utils/fastDexScanner';
import { scanStaminaFromFrame, STAMINA_TOP_RIGHT_ROI } from '../utils/staminaScanner';

const SHARED_CABIN_RULES_KEY = 'azur_promilia_cabin_lock_rules_v1';

interface SharedCabinLockSubset {
  keepShinyVariant?: boolean;
  ignoreLockList?: string[];
  customRareList?: string[];
  customRareInput?: string;
}

function readSharedCabinRules(): SharedCabinLockSubset {
  try {
    const raw = localStorage.getItem(SHARED_CABIN_RULES_KEY);
    if (raw) return JSON.parse(raw) || {};
  } catch {
    // ignore
  }
  return {};
}

export interface AutoWatcherConfig {
  autoStartOnLaunch: boolean;
  bgWindowCapture: boolean;
  syncDex: boolean;
  syncCabin: boolean;
  syncStamina: boolean;
  autoLockGem: boolean;
  autoLockRare: boolean;
  autoMapOverlay: boolean;
  excludeSelfFromCapture: boolean;
  alertMinGrade: PotentialGrade;
  pollIntervalMs: number;
  homesteadScheduleEnabled: boolean;
  homesteadIntervalMin: number;
  homesteadInputMode: BgInputMode;
  homesteadRestoreFocus: boolean;
  homesteadCustomKeywords: string;
}

export interface WatcherActivityLog {
  id: string;
  time: string;
  kind: 'dex' | 'habitat' | 'cabin' | 'map' | 'alert' | 'info';
  text: string;
}

export interface AutoWatcherState {
  running: boolean;
  starting: boolean;
  currentPage: GamePageId;
  currentPageLabel: string;
  captureChannel: 'bg_wgc' | 'bg_printwindow' | 'video_dxgi' | 'none';
  gameInBackground: boolean;
  sourceLabel: string;
  lastActionText: string;
  alertBanner: string;
  autoSyncedCount: number;
  homesteadRunning: boolean;
  homesteadNextRunAt: number | null;
  bgPreviewUrl: string;
  logs: WatcherActivityLog[];
  error: string;
}

const WATCHER_CFG_KEY = 'azur_auto_watcher_cfg_v1';

export const DEFAULT_WATCHER_CONFIG: AutoWatcherConfig = {
  autoStartOnLaunch: true,
  bgWindowCapture: true,
  syncDex: true,
  syncCabin: true,
  syncStamina: true,
  autoLockGem: true,
  autoLockRare: true,
  autoMapOverlay: true,
  excludeSelfFromCapture: true,
  alertMinGrade: 'S',
  pollIntervalMs: 900,
  homesteadScheduleEnabled: false,
  homesteadIntervalMin: 30,
  homesteadInputMode: 'seize',
  homesteadRestoreFocus: true,
  homesteadCustomKeywords: '',
};

function loadWatcherConfig(): AutoWatcherConfig {
  try {
    const raw = localStorage.getItem(WATCHER_CFG_KEY);
    if (raw) {
      return { ...DEFAULT_WATCHER_CONFIG, ...JSON.parse(raw) };
    }
  } catch {
    // ignore
  }
  return DEFAULT_WATCHER_CONFIG;
}

function nowTimeStr(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(
    2,
    '0'
  )}:${String(d.getSeconds()).padStart(2, '0')}`;
}

interface UseAutoGameWatcherProps {
  paused: boolean; // 當手動連掃/腳本連掃進行中時自動讓出，避免雙重 OCR
  onUpsertScannedKibo: (res: FastDexScanResult) => void;
  onPatchKiboHabitat: (
    dexNoOrName: { dexNo?: string; name?: string },
    patch: { region?: string; habitatDetails?: string; habitatImageDataUrl?: string }
  ) => void;
  onAddScannedSpecimen: (res: FastCabinScanResult, boxPage: number, slotLabel: string) => void;
  onSyncStamina?: (stamina: { current: number; max: number }) => void;
  onToast: (msg: string) => void;
}

/**
 * 全域常駐背景畫面監看引擎（仿 Overwolf / BetterGI / MAA 守護模式）：
 * - 透過 Windows WDA_EXCLUDEFROMCAPTURE 看穿小助手自身，永遠擷取乾淨遊戲畫面
 * - 超低 CPU（5 FPS 串流 + <0.5ms 像素指紋比對，畫面沒變絕不呼叫 OCR）
 * - 自動辨識玩家目前打開的頁面：星臨圖志詳情/棲息地/總覽、奇波小屋潛能防放生警報、遊戲內大地圖覆蓋聯動
 */
export function useAutoGameWatcher({
  paused,
  onUpsertScannedKibo,
  onPatchKiboHabitat,
  onAddScannedSpecimen,
  onSyncStamina,
  onToast,
}: UseAutoGameWatcherProps) {
  const [config, setConfig] = useState<AutoWatcherConfig>(loadWatcherConfig);
  const [state, setState] = useState<AutoWatcherState>({
    running: false,
    starting: false,
    currentPage: 'overworld',
    currentPageLabel: '未啟動監看',
    captureChannel: 'none',
    gameInBackground: false,
    sourceLabel: '',
    lastActionText: '',
    alertBanner: '',
    autoSyncedCount: 0,
    homesteadRunning: false,
    homesteadNextRunAt: null,
    bgPreviewUrl: '',
    logs: [],
    error: '',
  });

  const configRef = useRef(config);
  configRef.current = config;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const engineRef = useRef<WarmDexOcrEngine | null>(null);
  const timerRef = useRef<number | null>(null);
  const busyRef = useRef<boolean>(false);
  const startingRef = useRef<boolean>(false);

  // 去重與狀態追蹤
  const prevFrameSigRef = useRef<Uint8Array | null>(null);
  const prevDetailSigRef = useRef<Uint8Array | null>(null);
  const lastDexKeyRef = useRef<string>('');
  const lastDexIdentityRef = useRef<{ dexNo?: string; name?: string } | null>(null);
  const lastHabitatKeyRef = useRef<string>('');
  const lastGridSigRef = useRef<Uint8Array | null>(null);
  const lastCabinKeyRef = useRef<string>('');
  const lastLockAttemptRef = useRef<{ key: string; ts: number }>({ key: '', ts: 0 });
  const lastStaminaSigRef = useRef<Uint8Array | null>(null);
  const lastStaminaKeyRef = useRef<string>('');
  const lastStaminaScanAtRef = useRef<number>(0);
  const autoOpenedMapRef = useRef<boolean>(false);
  const aspectWarnedRef = useRef<string>('');
  const homesteadBusyRef = useRef<boolean>(false);
  const homesteadAbortRef = useRef<boolean>(false);
  const homesteadNextRunRef = useRef<number | null>(null);

  const canvasesRef = useRef<{
    sigCanvas: HTMLCanvasElement;
    nameCanvas: HTMLCanvasElement;
    rewardCanvas: HTMLCanvasElement;
    pillCanvas: HTMLCanvasElement;
  } | null>(null);

  const getCanvases = () => {
    if (!canvasesRef.current) {
      canvasesRef.current = {
        sigCanvas: document.createElement('canvas'),
        nameCanvas: document.createElement('canvas'),
        rewardCanvas: document.createElement('canvas'),
        pillCanvas: document.createElement('canvas'),
      };
    }
    return canvasesRef.current;
  };

  const pushLog = useCallback((kind: WatcherActivityLog['kind'], text: string, bumpCount = false) => {
    const item: WatcherActivityLog = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      time: nowTimeStr(),
      kind,
      text,
    };
    setState((prev) => ({
      ...prev,
      lastActionText: text,
      autoSyncedCount: bumpCount ? prev.autoSyncedCount + 1 : prev.autoSyncedCount,
      logs: [item, ...prev.logs].slice(0, 24),
    }));
  }, []);

  const updateConfig = useCallback((patch: Partial<AutoWatcherConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(WATCHER_CFG_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // 監看狀態與防遮擋開關同步至 Electron WDA_EXCLUDEFROMCAPTURE
  useEffect(() => {
    window.overlayAPI?.setCaptureInvisible?.(state.running && config.excludeSelfFromCapture);
  }, [state.running, config.excludeSelfFromCapture]);

  const stopWatcher = useCallback(() => {
    homesteadAbortRef.current = true;
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      try { videoRef.current.pause(); } catch {}
      videoRef.current.srcObject = null;
    }
    window.overlayAPI?.setCaptureInvisible?.(false);
    // 停止監看時立即歸還背景 WGC GPU 擷取工作階段與紋理記憶體給 Windows
    window.overlayAPI?.releaseBgCapture?.().catch(() => {});
    if (autoOpenedMapRef.current) {
      autoOpenedMapRef.current = false;
      window.overlayAPI?.toggleMapOverlay?.(false);
    }
    prevFrameSigRef.current = null;
    prevDetailSigRef.current = null;
    setState((prev) => ({
      ...prev,
      running: false,
      starting: false,
      captureChannel: 'none',
      currentPageLabel: '已暫停監看',
    }));
  }, []);

  const clearAlert = useCallback(() => {
    setState((prev) => ({ ...prev, alertBanner: '' }));
  }, []);

  const startWatcher = useCallback(
    async (silent = false) => {
      const api = window.overlayAPI;
      if (!api?.listCaptureSources) {
        if (!silent) onToast('全域背景監看需在桌面版 (.exe) 中使用');
        return;
      }
      // 避免自動啟動與手動按鈕同時觸發，重複開兩條串流
      if (streamRef.current || startingRef.current) return;
      startingRef.current = true;

      setState((prev) => ({ ...prev, starting: true, error: '' }));

      try {
        // 先開啟 WDA_EXCLUDEFROMCAPTURE 讓整個螢幕 DXGI 看穿小助手自身
        if (configRef.current.excludeSelfFromCapture) {
          await api.setCaptureInvisible?.(true);
        }

        // 確保 Windows 原生 OCR 就緒（零 WASM、~10ms）
        if (!engineRef.current) {
          engineRef.current = new WarmDexOcrEngine();
        }
        await engineRef.current.ensureReady('chi_tra+eng', undefined, 'windows');

        const listRes = await api.listCaptureSources();
        if (!listRes.ok || !listRes.sources.length) {
          throw new Error('找不到可擷取的螢幕來源');
        }

        // 優先採用整個主螢幕 DXGI Desktop Duplication（對 DX12 全螢幕/無邊框遊戲 100% 穩定不黑屏！）
        const screenSrc = listRes.sources.find((s) => s.isScreen) || listRes.sources[0];

        const tryGrab = async (id: string, bare = false) => {
          const mandatory: Record<string, unknown> = {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: id,
          };
          if (!bare) {
            mandatory.maxWidth = 2560;
            mandatory.maxHeight = 1440;
            mandatory.maxFrameRate = 5; // 5 FPS 極低耗電與 GPU 佔用
          }
          return navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { mandatory },
          } as unknown as MediaStreamConstraints);
        };

        let stream: MediaStream;
        try {
          stream = await tryGrab(screenSrc.id, false);
        } catch {
          stream = await tryGrab(screenSrc.id, true);
        }

        streamRef.current = stream;
        // 使用者從 Windows 停止分享或螢幕來源消失時，同步停止監看，避免介面顯示「監看中」但其實沒有畫面
        stream.getVideoTracks().forEach((t) =>
          t.addEventListener('ended', () => {
            if (streamRef.current === stream) stopWatcher();
          })
        );

        if (!videoRef.current) {
          throw new Error('背景視訊元素尚未就緒');
        }
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        setState((prev) => ({
          ...prev,
          running: true,
          starting: false,
          sourceLabel: screenSrc.name,
          currentPageLabel: '監看中（待機）',
          error: '',
        }));
        pushLog('info', `已啟動全域背景監看（${screenSrc.name}・5 FPS 低耗電模式）`);
        if (!silent) {
          onToast('📡 全域自動監看已開啟！正常遊玩時會自動同步圖鑑、小屋潛能與地圖覆蓋');
        }

        const canvases = getCanvases();

        const tick = async () => {
          if (pausedRef.current || busyRef.current || homesteadBusyRef.current) return;
          const engine = engineRef.current;
          if (!engine) return;

          const cfg = configRef.current;
          // 雙通道智慧擷取：遊戲在背景（被其他視窗蓋住）也能透過 DWM PrintWindow 直接擷取遊戲畫面！
          const grabbed = await grabGameFrameSmart({
            gameTitle: 'AzurPromilia',
            preferBgWindow: cfg.bgWindowCapture,
            fallbackVideo: videoRef.current,
            maxWidth: 1280,
          });

          if (!grabbed.frame) {
            if (grabbed.isMinimized) {
              setState((prev) =>
                prev.currentPageLabel === '遊戲已最小化（無法背景擷取）'
                  ? prev
                  : {
                      ...prev,
                      captureChannel: 'none',
                      gameInBackground: true,
                      currentPageLabel: '遊戲已最小化（無法背景擷取）',
                    }
              );
            }
            return;
          }

          const frameEl = grabbed.frame.el;
          const frameW = grabbed.frame.w;
          const frameH = grabbed.frame.h;
          const isBgNow =
            (grabbed.sourceKind === 'bg_wgc' || grabbed.sourceKind === 'bg_printwindow') &&
            !grabbed.isForeground;

          // 畫面比例不是 16:9 時提示一次（比例改變後會再提示）
          const aspectWarn = describeAspectWarning(frameW, frameH);
          const aspectKey = aspectWarn ? (frameW / frameH).toFixed(2) : '';
          if (aspectKey !== aspectWarnedRef.current) {
            aspectWarnedRef.current = aspectKey;
            if (aspectWarn) pushLog('alert', `⚠️ ${aspectWarn}`);
          }

          setState((prev) =>
            prev.captureChannel === grabbed.sourceKind && prev.gameInBackground === isBgNow
              ? prev
              : { ...prev, captureChannel: grabbed.sourceKind, gameInBackground: isBgNow }
          );

          // 超輕量畫面變動偵測（< 0.5ms）：畫面沒動就完全不跑 OCR！
          const fullSig = computeRoiSignature(
            frameEl,
            frameW,
            frameH,
            { x: 0.02, y: 0.02, w: 0.96, h: 0.94 },
            canvases.sigCanvas
          );
          const detailSig = computeRoiSignature(
            frameEl,
            frameW,
            frameH,
            { x: 0.04, y: 0.14, w: 0.88, h: 0.55 },
            canvases.sigCanvas
          );

          const fullDiff = diffSignatures(fullSig, prevFrameSigRef.current);
          const detailDiff = diffSignatures(detailSig, prevDetailSigRef.current);
          if (fullDiff < 3.5 && detailDiff < 4.5) {
            return;
          }

          prevFrameSigRef.current = fullSig;
          prevDetailSigRef.current = detailSig;
          busyRef.current = true;

          try {
            const pageInfo = await detectCurrentGamePage(
              frameEl,
              frameW,
              frameH,
              canvases.sigCanvas
            );

            setState((prev) =>
              prev.currentPage === pageInfo.page && prev.currentPageLabel === pageInfo.label
                ? prev
                : { ...prev, currentPage: pageInfo.page, currentPageLabel: pageInfo.label }
            );

            // 1. 🗺️ 遊戲內大地圖自動聯動覆蓋層（僅當遊戲在前景時彈出覆蓋層，避免切背景時遮住瀏覽器）
            if (cfg.autoMapOverlay) {
              if (pageInfo.page === 'world_map' && !isBgNow && !autoOpenedMapRef.current) {
                autoOpenedMapRef.current = true;
                window.overlayAPI?.toggleMapOverlay?.(true);
                pushLog('map', '偵測到開啟遊戲內大地圖 → 自動彈出未捕獲奇波標記層');
              } else if ((pageInfo.page !== 'world_map' || isBgNow) && autoOpenedMapRef.current) {
                autoOpenedMapRef.current = false;
                window.overlayAPI?.toggleMapOverlay?.(false);
                pushLog('map', '已離開大地圖 → 自動隱藏地圖覆蓋層');
              }
            }

            // 2. 📖 星臨圖志・單隻奇波詳情（訊息）→ 自動收錄圖鑑與捕獲數
            if (cfg.syncDex && pageInfo.page === 'dex_detail_info') {
              const res = await engine.scanFrame(
                frameEl,
                frameW,
                frameH,
                DEFAULT_DEX_PRESET,
                canvases
              );
              if (res && res.name) {
                lastDexIdentityRef.current = { dexNo: res.dexNo, name: res.name };
                const dexKey = `${res.dexNo}|${res.name}|${res.capturedCount}`;
                if (dexKey !== lastDexKeyRef.current) {
                  lastDexKeyRef.current = dexKey;
                  onUpsertScannedKibo(res);
                  const status =
                    res.remainingRewards === 0
                      ? '已滿5隻'
                      : `已抓 ${res.capturedCount}/5（差 ${res.remainingRewards} 隻）`;
                  pushLog('dex', `自動同步圖志：${res.dexNo} ${res.name} → ${status}`, true);
                }
              }
            }

            // 3. 📍 星臨圖志・棲息地分頁 → 自動補齊上一隻奇波的棲息地地區與地圖縮圖
            if (cfg.syncDex && pageInfo.page === 'dex_detail_habitat' && lastDexIdentityRef.current) {
              const idKey = `${lastDexIdentityRef.current.dexNo || ''}|${
                lastDexIdentityRef.current.name || ''
              }`;
              if (idKey && idKey !== lastHabitatKeyRef.current) {
                const hab = await engine.scanHabitatTab(frameEl, frameW, frameH, canvases.nameCanvas);
                if (hab.habitatImageDataUrl || hab.region) {
                  lastHabitatKeyRef.current = idKey;
                  onPatchKiboHabitat(lastDexIdentityRef.current, {
                    region: hab.region || undefined,
                    habitatDetails: hab.habitatDetails,
                    habitatImageDataUrl: hab.habitatImageDataUrl,
                  });
                  pushLog(
                    'habitat',
                    `自動補齊 ${lastDexIdentityRef.current.name || lastDexIdentityRef.current.dexNo} 棲息地${
                      hab.region ? `：${hab.region}` : '截圖'
                    }`,
                    true
                  );
                }
              }
            }

            // 4. 🗂️ 星臨圖志 7×3 總覽頁 → 自動掃描未獲取黑影建檔為 0/5
            if (cfg.syncDex && pageInfo.page === 'dex_grid') {
              const gDiff = diffSignatures(fullSig, lastGridSigRef.current);
              if (gDiff >= 8.0) {
                lastGridSigRef.current = fullSig;
                const gridRes = await engine.scanOverviewGrid21(frameEl, frameW, frameH, canvases);
                if (gridRes.silhouettes.length > 0) {
                  for (const s of gridRes.silhouettes) {
                    onUpsertScannedKibo({
                      dexNo: s.dexNo,
                      name: getCatalogKiboName(s.dexNo, `未獲取奇波 ${s.dexNo.replace('NO.', '')}`),
                      remainingRewards: 5,
                      capturedCount: 0,
                      hasOrangePill: true,
                      orangeRatio: 1,
                      imageDataUrl: s.thumbnailUrl,
                      rawNameText: s.dexNo,
                      rawRewardText: '總覽黑影 (0/5)',
                      elapsedMs: 10,
                    });
                  }
                  pushLog(
                    'dex',
                    `總覽頁自動收錄 ${gridRes.silhouettes.length} 隻未獲取黑影（0/5）`,
                    true
                  );
                }
              }
            }

            // 4b. ⚡ 原初之流（體力）自動辨識：於大地圖 / ESC 選單 / 副本與子頁面自動讀取右上角 XXX/300
            if (
              cfg.syncStamina &&
              onSyncStamina &&
              (pageInfo.page === 'world_map' ||
                pageInfo.page === 'esc_menu' ||
                pageInfo.page === 'other_subpage' ||
                pageInfo.page === 'kibo_menu' ||
                pageInfo.page === 'overworld')
            ) {
              const nowTs = Date.now();
              const staminaSig = computeRoiSignature(
                frameEl,
                frameW,
                frameH,
                STAMINA_TOP_RIGHT_ROI,
                canvases.sigCanvas
              );
              const staminaDiff = diffSignatures(staminaSig, lastStaminaSigRef.current);
              if (staminaDiff >= 3.5 || nowTs - lastStaminaScanAtRef.current >= 15000) {
                lastStaminaSigRef.current = staminaSig;
                lastStaminaScanAtRef.current = nowTs;
                const stam = await scanStaminaFromFrame(
                  frameEl,
                  frameW,
                  frameH,
                  canvases.nameCanvas
                );
                if (stam.found) {
                  const sKey = `${stam.current}/${stam.max}`;
                  if (sKey !== lastStaminaKeyRef.current) {
                    lastStaminaKeyRef.current = sKey;
                    onSyncStamina({ current: stam.current, max: stam.max });
                    pushLog('info', `⚡ 自動同步體力：${stam.current}/${stam.max}`, true);
                  }
                }
              }
            }

            // 5. 🏠 奇波小屋 → 自動記錄潛能庫＋S~SSS 未鎖極品自動點擊遊戲鎖頭上鎖（閉環驗證、完全靜音）
            if (cfg.syncCabin && pageInfo.page === 'cabin') {
              const res = await engine.scanCabinFrame(
                frameEl,
                frameW,
                frameH,
                DEFAULT_CABIN_PRESET,
                canvases
              );
              if (
                res &&
                ((res.speciesName && res.speciesName !== '未知奇波') ||
                  getHighPotentialBadges(res.potentials, cfg.alertMinGrade).length > 0 ||
                  res.isRareSpecies)
              ) {
                const potSig = Object.values(res.potentials).join(',');
                const boxNo = res.boxNumber ?? 1;
                const sharedRules = readSharedCabinRules();
                const keepShiny = sharedRules.keepShinyVariant !== false;
                const cleanSpName = (res.speciesName || '').replace(/\s+/g, '');
                const normSpNo = res.dexNo ? normalizeDexNo(res.dexNo) : '';
                const inIgnoreList = (sharedRules.ignoreLockList || []).some((rawTok) => {
                  const tok = rawTok.trim().replace(/\s+/g, '');
                  if (!tok) return false;
                  const cat = resolveCatalogEntry(tok, tok);
                  if (cat?.dexNo && normSpNo && cat.dexNo === normSpNo) return true;
                  return Boolean(
                    cleanSpName &&
                      (cleanSpName === (cat?.name || tok) ||
                        cleanSpName === tok ||
                        (tok.length >= 2 && cleanSpName.includes(tok)))
                  );
                });
                const customRareNames = [
                  ...(sharedRules.customRareList || []),
                  ...(sharedRules.customRareInput || '').split(/[,，、;\n]+/),
                ]
                  .map((s) => s.trim())
                  .filter(Boolean);
                const customRareHit = getRareKiboInfo(res.dexNo, res.speciesName, customRareNames);
                const isSpeciesRare = Boolean(customRareHit || (res.isRareSpecies && !res.isShinyOrVariant));
                const isShinyHit = Boolean(res.isShinyOrVariant);
                const cabinKey = `${boxNo}|${res.speciesName}|${res.level}|${potSig}|${res.isLocked}|${isSpeciesRare || isShinyHit ? 1 : 0}`;
                if (cabinKey !== lastCabinKeyRef.current) {
                  let finalRes = res;
                  const hits = getHighPotentialBadges(res.potentials, cfg.alertMinGrade);
                  const badgeStr = [
                    isShinyHit ? `🌟${res.shinyReason || '閃光/星彩'}` : '',
                    !inIgnoreList ? hits.map((h) => `${h.label} ${h.grade}`).join(' / ') : '',
                    !inIgnoreList && isSpeciesRare
                      ? `✨${customRareHit?.reason || res.rareReason || '稀有種'}`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' / ');
                  // 遵守與小屋連掃一致的優先權：閃光星彩永遠鎖；不練名單普通個體不鎖；其餘依門檻／稀有種鎖
                  const shouldAutoLock =
                    !res.isLocked &&
                    ((isShinyHit && keepShiny) ||
                      (!inIgnoreList &&
                        ((hits.length > 0 && cfg.autoLockGem) || (isSpeciesRare && cfg.autoLockRare))));

                  if (shouldAutoLock && window.overlayAPI?.inputClickPct) {
                    const lockAttemptKey = `${boxNo}|${res.speciesName}|${res.level}|${potSig}`;
                    const recentlyTriedLock =
                      lastLockAttemptRef.current.key === lockAttemptKey &&
                      Date.now() - lastLockAttemptRef.current.ts < 5000;
                    const lockRoi = DEFAULT_CABIN_PRESET.lockRoi;
                    const lockRx = lockRoi.x + lockRoi.w / 2;
                    const lockRy = lockRoi.y + lockRoi.h / 2;

                    const alreadyGold = detectCabinLockGold(
                      frameEl,
                      frameW,
                      frameH,
                      lockRoi,
                      canvases.pillCanvas
                    );

                    if (!alreadyGold && !recentlyTriedLock) {
                      lastLockAttemptRef.current = { key: lockAttemptKey, ts: Date.now() };
                      const beforeLockSig = computeRoiSignature(
                        frameEl,
                        frameW,
                        frameH,
                        lockRoi,
                        canvases.sigCanvas
                      );
                      // 遊戲在背景時明確切換 postmsg_cursor，絕不讓 seize 模式誤點使用者前景視窗！
                      await window.overlayAPI.inputSetMode?.({
                        mode: isBgNow ? 'postmsg_cursor' : 'seize',
                      });
                      await window.overlayAPI.inputBindWindow?.({
                        title: 'AzurPromilia',
                        focus: !isBgNow,
                      });

                      // 防雙擊開關安全協議：點一次後輪詢最多 1.15 秒，若鎖頭外觀已變化絕對不補點第二下（避免鎖完又點解鎖）！
                      let verifiedLocked = false;
                      let maxVisualDiff = 0;
                      for (let attempt = 0; attempt < 2; attempt++) {
                        await window.overlayAPI.inputClickPct({
                          rx: lockRx,
                          ry: lockRy,
                          space: grabbed.frame.space,
                        });
                        for (let poll = 0; poll < 4; poll++) {
                          await new Promise((r) => setTimeout(r, 290));
                          const chk = await grabGameFrameSmart({
                            gameTitle: 'AzurPromilia',
                            preferBgWindow: cfg.bgWindowCapture,
                            fallbackVideo: videoRef.current,
                            maxWidth: 1280,
                          });
                          if (!chk.frame) continue;
                          if (
                            detectCabinLockGold(
                              chk.frame.el,
                              chk.frame.w,
                              chk.frame.h,
                              lockRoi,
                              canvases.pillCanvas
                            )
                          ) {
                            verifiedLocked = true;
                            break;
                          }
                          const curLockSig = computeRoiSignature(
                            chk.frame.el,
                            chk.frame.w,
                            chk.frame.h,
                            lockRoi,
                            canvases.sigCanvas
                          );
                          const diff = diffSignatures(beforeLockSig, curLockSig);
                          if (diff > maxVisualDiff) maxVisualDiff = diff;
                        }
                        // 已驗證上鎖，或按鈕像素已明顯變化（代表第一下已被遊戲收到）→ 絕不再點第二下！
                        if (verifiedLocked || maxVisualDiff >= 5.0) break;
                      }

                      if (verifiedLocked || maxVisualDiff >= 5.0) {
                        finalRes = { ...res, isLocked: true };
                        const lockMsg = `🔒 已自動鎖定極品：第${boxNo}箱「${res.speciesName}」【${badgeStr}】`;
                        setState((prev) => ({ ...prev, alertBanner: '' }));
                        onToast(lockMsg);
                        pushLog('cabin', lockMsg, true);
                      } else {
                        const failMsg = `🚨 第${boxNo}箱「${res.speciesName}」含【${badgeStr}】自動上鎖未生效，請手動鎖定！`;
                        setState((prev) => ({ ...prev, alertBanner: failMsg }));
                        pushLog('alert', failMsg, true);
                      }
                    } else if (alreadyGold) {
                      finalRes = { ...res, isLocked: true };
                    }
                  } else if (!res.isLocked && !inIgnoreList && hits.length > 0) {
                    const alertMsg = `🚨 第${boxNo}箱「${res.speciesName}」含【${badgeStr}】且尚未上鎖！快按鎖頭防放生！`;
                    setState((prev) => ({ ...prev, alertBanner: alertMsg }));
                    pushLog('alert', alertMsg, true);
                  } else {
                    const topStr = hits.length
                      ? hits.map((h) => `${h.label}${h.grade}`).join('/')
                      : '一般潛能';
                    pushLog(
                      'cabin',
                      `自動收錄小屋 第${boxNo}箱 ${res.speciesName} Lv.${res.level}（${topStr}）`,
                      true
                    );
                  }

                  lastCabinKeyRef.current = `${boxNo}|${finalRes.speciesName}|${finalRes.level}|${potSig}|${finalRes.isLocked}|${isSpeciesRare || isShinyHit ? 1 : 0}`;
                  // slotLabel 傳空字串讓去重以「箱號+品種+等級+六維潛能」比對，避免把同箱所有奇波覆寫成同一筆！
                  onAddScannedSpecimen(finalRes, boxNo, '');
                }
              }
            }
          } catch (err) {
            console.warn('AutoWatcher tick warning:', err);
          } finally {
            busyRef.current = false;
          }
        };

        const scheduleNext = () => {
          if (!streamRef.current) return;
          timerRef.current = window.setTimeout(async () => {
            try {
              await tick();
            } catch (err) {
              // 擷取或 IPC 偶發失敗不可中斷整個監看迴圈（否則監看會無聲停止）
              console.warn('AutoWatcher tick error:', err);
            }
            scheduleNext();
          }, Math.max(450, configRef.current.pollIntervalMs));
        };
        scheduleNext();
        startingRef.current = false;
      } catch (err) {
        startingRef.current = false;
        // 啟動中途失敗：釋放已取得的串流，否則之後再按「開始監看」會因 streamRef 仍有值而直接 return
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
        const msg = err instanceof Error ? err.message : String(err);
        setState((prev) => ({
          ...prev,
          running: false,
          starting: false,
          currentPageLabel: '監看啟動失敗',
          error: msg,
        }));
        window.overlayAPI?.setCaptureInvisible?.(false);
        if (!silent) onToast(`自動監看啟動失敗：${msg}`);
      }
    },
    [onAddScannedSpecimen, onPatchKiboHabitat, onToast, onUpsertScannedKibo, pushLog, stopWatcher]
  );

  /** 🧪 一鍵測試背景視窗擷取（即使遊戲被其他視窗遮住也能測出是否成功抓到畫面） */
  const testBgCapture = useCallback(async () => {
    const api = window.overlayAPI;
    if (!api?.captureBgWindow) {
      onToast('背景視窗擷取僅在桌面版 (.exe) 可用');
      return;
    }
    const res = await api.captureBgWindow({ title: 'AzurPromilia', maxWidth: 640 });
    if (res.ok && res.dataUrl && !res.isBlack) {
      setState((prev) => ({
        ...prev,
        bgPreviewUrl: res.dataUrl!,
        captureChannel: 'bg_printwindow',
        gameInBackground: !res.isForeground,
      }));
      const msg = `✅ 背景擷取成功！${res.windowTitle || 'AzurPromilia'} (${res.width}×${res.height}・${res.elapsedMs}ms・${
        res.isForeground ? '前景中' : '背景遮擋中✓'
      })`;
      pushLog('info', msg);
      onToast(msg);
    } else if (res.isMinimized) {
      const msg = '⚠️ 遊戲目前是「最小化」狀態，Windows 會暫停繪製！請改讓其他視窗蓋住遊戲即可背景擷取';
      pushLog('alert', msg);
      onToast(msg);
    } else if (res.ok && res.isBlack) {
      const msg = '⚠️ 擷取到全黑畫面（遊戲可能為獨佔全螢幕），請在遊戲設定改為「無邊框視窗化」再試';
      pushLog('alert', msg);
      onToast(msg);
    } else {
      const msg = `⚠️ 背景擷取失敗：${res.error || '找不到遊戲視窗'}`;
      pushLog('alert', msg);
      onToast(msg);
    }
  }, [onToast, pushLog]);

  /** 🏡 執行一次「家園中樞自動收菜／一鍵領取與派遣」（支援遊戲在背景時觸發） */
  const triggerHomesteadHarvest = useCallback(
    async (isScheduled = false) => {
      if (homesteadBusyRef.current) return;
      homesteadBusyRef.current = true;
      homesteadAbortRef.current = false;
      setState((prev) => ({ ...prev, homesteadRunning: true }));

      try {
        const cfg = configRef.current;
        const customKws = cfg.homesteadCustomKeywords
          .split(/[,，、\s]+/)
          .map((s) => s.trim())
          .filter(Boolean);

        const canvases = getCanvases();
        const res = await runHomesteadAutoHarvest({
          gameTitle: 'AzurPromilia',
          inputMode: cfg.homesteadInputMode,
          restoreFocusAfter: cfg.homesteadRestoreFocus,
          customKeywords: customKws,
          fallbackVideo: videoRef.current,
          scratchCanvas: canvases.sigCanvas,
          isAborted: () => homesteadAbortRef.current,
          onStatus: (msg) => {
            setState((prev) => ({ ...prev, lastActionText: msg }));
          },
        });

        pushLog(
          res.ok ? 'info' : 'alert',
          `${isScheduled ? '[排程] ' : ''}${res.message}`,
          res.clickedCount > 0
        );
        if (!isScheduled || res.clickedCount > 0 || !res.ok) {
          onToast(res.message);
        }
      } finally {
        homesteadBusyRef.current = false;
        const cfg = configRef.current;
        const nextAt = cfg.homesteadScheduleEnabled
          ? Date.now() + Math.max(1, cfg.homesteadIntervalMin) * 60_000
          : null;
        homesteadNextRunRef.current = nextAt;
        setState((prev) => ({
          ...prev,
          homesteadRunning: false,
          homesteadNextRunAt: nextAt,
        }));
      }
    },
    [onToast, pushLog]
  );

  const stopHomesteadHarvest = useCallback(() => {
    homesteadAbortRef.current = true;
  }, []);

  // ⏰ 定時背景家園自動收菜排程器（每 10 秒檢查一次是否到達排程時間）
  useEffect(() => {
    if (!config.homesteadScheduleEnabled) {
      homesteadNextRunRef.current = null;
      setState((prev) =>
        prev.homesteadNextRunAt === null ? prev : { ...prev, homesteadNextRunAt: null }
      );
      return;
    }
    const intervalMs = Math.max(1, config.homesteadIntervalMin) * 60_000;
    const nextAt = Date.now() + intervalMs;
    homesteadNextRunRef.current = nextAt;
    setState((prev) => ({ ...prev, homesteadNextRunAt: nextAt }));

    const id = window.setInterval(() => {
      if (pausedRef.current || homesteadBusyRef.current) return;
      if (homesteadNextRunRef.current && Date.now() >= homesteadNextRunRef.current) {
        triggerHomesteadHarvest(true);
      }
    }, 10_000);
    return () => window.clearInterval(id);
  }, [config.homesteadScheduleEnabled, config.homesteadIntervalMin, triggerHomesteadHarvest]);

  // 啟動後自動靜默開啟全域背景監看（若設定啟用且在桌面版環境）
  useEffect(() => {
    if (!window.overlayAPI?.listCaptureSources) return;
    if (!configRef.current.autoStartOnLaunch) return;
    const t = window.setTimeout(() => {
      startWatcher(true);
    }, 2200);
    return () => window.clearTimeout(t);
  }, [startWatcher]);

  // 卸載或視窗／程式關閉時立刻歸還所有 MediaStream、計時器、WGC 與 OCR 資源
  useEffect(() => {
    const cleanupAll = () => {
      stopWatcher();
      engineRef.current?.dispose().catch(() => {});
      engineRef.current = null;
    };
    window.addEventListener('beforeunload', cleanupAll);
    const offBeforeQuit = window.overlayAPI?.onAppBeforeQuit?.(cleanupAll);
    return () => {
      window.removeEventListener('beforeunload', cleanupAll);
      offBeforeQuit?.();
      cleanupAll();
    };
  }, [stopWatcher]);

  return {
    videoRef,
    config,
    state,
    updateConfig,
    startWatcher,
    stopWatcher,
    clearAlert,
    testBgCapture,
    triggerHomesteadHarvest,
    stopHomesteadHarvest,
    toggleWatcher: () => (state.running ? stopWatcher() : startWatcher(false)),
  };
}
