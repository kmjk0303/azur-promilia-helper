import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Database,
  Download,
  ExternalLink,
  EyeOff,
  LayoutDashboard,
  Lock,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Pin,
  Radio,
  Sparkles,
  Swords,
  Target,
  Unlock,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  AppData,
  DamageBuild,
  GachaRecord,
  GithubUpdateResult,
  KiboEntry,
  MaterialInventory,
  OverlayWindowState,
  TabKey,
} from './types';
import {
  checkGithubUpdateNow,
  formatAssetSize,
  loadUpdatePreferences,
  openExternalSafe,
  saveUpdatePreferences,
} from './utils/githubUpdater';
import { createEmptyData } from './data/seedData';
import { compareCatalogDexNo, resolveCatalogEntry } from './data/kiboCatalog';
import { loadAppData, mergeWithDefaults, saveAppData } from './utils/storage';
import { computeLiveStamina } from './utils/calculations';
import { scanStaminaFromGameNow } from './utils/staminaScanner';
import { DashboardTab } from './components/DashboardTab';
import { AutoWatcherPanel } from './components/AutoWatcherPanel';
import { useAutoGameWatcher } from './hooks/useAutoGameWatcher';
import type { LiveScanMode, LiveScanStatus } from './components/LiveDexScannerPanel';
import {
  areKiboNamesSimilar,
  FastCabinScanResult,
  FastDexScanResult,
  normalizeDexNo,
} from './utils/fastDexScanner';

// 按需程式碼分割：啟動時僅載入總覽儀表板，其他分頁切換時才載入，大幅縮短冷啟動與記憶體佔用
const KiboTab = lazy(() => import('./components/KiboTab').then((m) => ({ default: m.KiboTab })));
const OcrCaptureTab = lazy(() =>
  import('./components/OcrCaptureTab').then((m) => ({ default: m.OcrCaptureTab }))
);
const PlannerTab = lazy(() =>
  import('./components/PlannerTab').then((m) => ({ default: m.PlannerTab }))
);
const GachaTab = lazy(() => import('./components/GachaTab').then((m) => ({ default: m.GachaTab })));
const TeamCombatTab = lazy(() =>
  import('./components/TeamCombatTab').then((m) => ({ default: m.TeamCombatTab }))
);
const SettingsTab = lazy(() =>
  import('./components/SettingsTab').then((m) => ({ default: m.SettingsTab }))
);

export default function App() {
  const [data, setData] = useState<AppData>(() => createEmptyData());
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<TabKey>('dashboard');
  const [nowMs, setNowMs] = useState(Date.now());
  const [toast, setToast] = useState<string>('');
  const toastTimer = useRef<number | null>(null);

  const [overlayState, setOverlayState] = useState<OverlayWindowState>({
    isClickThrough: false,
    isMiniMode: false,
    isAlwaysOnTop: true,
    opacity: 0.94,
  });

  const [incomingCapture, setIncomingCapture] = useState<{
    dataUrl: string;
    sourceName?: string;
    ts: number;
  } | null>(null);

  const [liveScanStatus, setLiveScanStatus] = useState<LiveScanStatus>({
    running: false,
    mode: 'dex',
    scannedCount: 0,
    lastText: '',
    alertText: '',
  });

  const [autoStartLiveReq, setAutoStartLiveReq] = useState<{
    mode: LiveScanMode;
    ts: number;
  } | null>(null);

  const handleStartLiveScan = useCallback((mode: LiveScanMode) => {
    setTab('ocr');
    setAutoStartLiveReq({ mode, ts: Date.now() });
  }, []);

  const handleAddScannedSpecimen = useCallback(
    (res: FastCabinScanResult, boxPage: number, slotLabel: string) => {
      setData((prev) => {
        const potSig = Object.values(res.potentials).join(',');
        // 同箱同格、或同箱同種同等級同六維潛能 → 全部歸類更新在同一筆，絕不重複堆疊
        const idx = prev.cabinSpecimens.findIndex((s) => {
          if (s.boxPage === boxPage && slotLabel && s.slotLabel === slotLabel) return true;
          const sPotSig = Object.values(s.potentials).join(',');
          return (
            s.boxPage === boxPage &&
            s.speciesName === res.speciesName &&
            s.level === res.level &&
            sPotSig === potSig
          );
        });
        const existing = idx >= 0 ? prev.cabinSpecimens[idx] : null;
        const entry = {
          id: existing
            ? existing.id
            : `spec-live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          speciesName: res.speciesName,
          dexNo: res.dexNo ? normalizeDexNo(res.dexNo) : existing?.dexNo,
          boxPage,
          slotLabel: slotLabel || existing?.slotLabel || '',
          level: res.level,
          potentials: res.potentials,
          hasCrown: res.hasCrown,
          isLocked: res.isLocked,
          traits: res.traits.length ? res.traits : existing?.traits || [],
          imageDataUrl: res.imageDataUrl || existing?.imageDataUrl,
          notes: existing?.notes || '由奇波小屋連掃建立',
          scannedAt: Date.now(),
        };
        if (idx >= 0) {
          const next = [...prev.cabinSpecimens];
          next[idx] = entry;
          return { ...prev, cabinSpecimens: next };
        }
        return { ...prev, cabinSpecimens: [entry, ...prev.cabinSpecimens] };
      });
    },
    []
  );

  const handleUpsertScannedKibo = useCallback((res: FastDexScanResult) => {
    setData((prev) => {
      const normNo = normalizeDexNo(res.dexNo);
      // 嚴格鎖定官方 204 隻固定圖鑑：任何非官方編號或轉場 OCR 雜訊一律拒收，絕不超過 204 隻！
      const cat = resolveCatalogEntry(normNo, res.name);
      if (!cat) return prev;
      const finalNo = cat.dexNo;
      const finalName = cat.name;
      // 嚴格以圖鑑編號 ID 對應（避免同名變體如 NO.12 與 NO.12A 互相覆蓋）
      const idx = prev.kibos.findIndex(
        (k) =>
          normalizeDexNo(k.dexNo) === finalNo ||
          (normalizeDexNo(k.dexNo) === 'NO.---' &&
            (k.name === finalName || areKiboNamesSimilar(k.name, finalName)))
      );
      if (idx >= 0) {
        const nextKibos = [...prev.kibos];
        const existing = nextKibos[idx];
        const hasGenericElement =
          !existing.elements ||
          existing.elements.length === 0 ||
          (existing.elements.length === 1 && existing.elements[0] === '通用');
        nextKibos[idx] = {
          ...existing,
          dexNo: finalNo,
          name: finalName,
          elements: hasGenericElement ? [...cat.elements] : existing.elements,
          family: existing.family || cat.family || '',
          capturedCount: res.capturedCount,
          targetCount: 5,
          imageDataUrl: res.imageDataUrl || existing.imageDataUrl,
          region: res.region || existing.region,
          habitatDetails: res.habitatDetails || existing.habitatDetails,
          habitatImageDataUrl: res.habitatImageDataUrl || existing.habitatImageDataUrl,
        };
        nextKibos.sort((a, b) => compareCatalogDexNo(a.dexNo, b.dexNo));
        return { ...prev, kibos: nextKibos };
      }
      const nextKibos: KiboEntry[] = [
        ...prev.kibos,
        {
          id: `kibo-cat-${finalNo.replace(/[^0-9A-Za-z]/g, '')}`,
          dexNo: finalNo,
          name: finalName,
          aliases: cat.nameHans && cat.nameHans !== cat.name ? [cat.nameHans] : [],
          family: cat.family || '',
          elements: [...cat.elements],
          region: res.region || '',
          tier: 'T1',
          combatRole: '',
          mountType: '無',
          homesteadJobs: [],
          traits: [],
          capturedCount: res.capturedCount,
          targetCount: 5,
          imageDataUrl: res.imageDataUrl,
          habitatDetails: res.habitatDetails,
          habitatImageDataUrl: res.habitatImageDataUrl,
          notes: '由星臨圖志即時連掃建立',
        },
      ];
      nextKibos.sort((a, b) => compareCatalogDexNo(a.dexNo, b.dexNo));
      return { ...prev, kibos: nextKibos };
    });
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 3200);
  }, []);

  const handlePatchKiboHabitat = useCallback(
    (
      identity: { dexNo?: string; name?: string },
      patch: { region?: string; habitatDetails?: string; habitatImageDataUrl?: string }
    ) => {
      setData((prev) => {
        const normNo = identity.dexNo ? normalizeDexNo(identity.dexNo) : 'NO.---';
        const idx = prev.kibos.findIndex(
          (k) =>
            (normNo !== 'NO.---' && normalizeDexNo(k.dexNo) === normNo) ||
            (identity.name && (k.name === identity.name || areKiboNamesSimilar(k.name, identity.name)))
        );
        if (idx < 0) return prev;
        const nextKibos = [...prev.kibos];
        const existing = nextKibos[idx];
        nextKibos[idx] = {
          ...existing,
          region: patch.region || existing.region,
          habitatDetails: patch.habitatDetails || existing.habitatDetails,
          habitatImageDataUrl: patch.habitatImageDataUrl || existing.habitatImageDataUrl,
        };
        return { ...prev, kibos: nextKibos };
      });
    },
    []
  );

  const handleSyncStamina = useCallback((stamina: { current: number; max: number }) => {
    setData((prev) => ({
      ...prev,
      stamina: {
        ...prev.stamina,
        current: stamina.current,
        max: stamina.max > 0 ? stamina.max : prev.stamina.max,
        updatedAt: Date.now(),
      },
    }));
  }, []);

  const handleAutoScanStamina = useCallback(async () => {
    const res = await scanStaminaFromGameNow();
    if (res.ok && typeof res.current === 'number' && typeof res.max === 'number') {
      handleSyncStamina({ current: res.current, max: res.max });
    }
    showToast(res.message);
  }, [handleSyncStamina, showToast]);

  const [watcherPanelOpen, setWatcherPanelOpen] = useState(false);
  const [updatePrefs, setUpdatePrefs] = useState(() => loadUpdatePreferences());
  const [updateInfo, setUpdateInfo] = useState<GithubUpdateResult | null>(null);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);

  const handleCheckUpdate = useCallback(
    async (silent = false) => {
      setIsCheckingUpdate(true);
      try {
        const res = await checkGithubUpdateNow();
        setUpdateInfo(res);
        if (res.ok && res.hasUpdate) {
          const prefs = loadUpdatePreferences();
          if (!silent || prefs.dismissedVersion !== res.latestVersion) {
            setUpdateModalOpen(true);
          }
        } else if (!silent) {
          if (res.ok) {
            showToast(res.note ? `${res.note}（目前 v${res.currentVersion}）` : `✅ 目前已是最新版本 (v${res.currentVersion})`);
          } else {
            showToast(`⚠️ 檢查更新失敗：${res.error || '網路連線異常'}`);
          }
        }
      } finally {
        setIsCheckingUpdate(false);
      }
    },
    [showToast]
  );

  // 啟動 3 秒後靜默檢查 GitHub 更新；若有新版本則自動彈窗詢問是否更新
  useEffect(() => {
    if (!updatePrefs.autoCheckOnLaunch) return;
    const t = window.setTimeout(() => {
      handleCheckUpdate(true);
    }, 3000);
    return () => window.clearTimeout(t);
    // 僅於啟動時自動檢查一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleAutoCheckUpdate = useCallback((enabled: boolean) => {
    const next = saveUpdatePreferences({ autoCheckOnLaunch: enabled });
    setUpdatePrefs(next);
  }, []);

  const handleDismissUpdateVersion = useCallback((ver: string) => {
    const next = saveUpdatePreferences({ dismissedVersion: ver });
    setUpdatePrefs(next);
    setUpdateModalOpen(false);
    showToast(`已略過 v${ver} 更新提示（日後有更新版本仍會通知）`);
  }, [showToast]);

  const watcher = useAutoGameWatcher({
    paused: liveScanStatus.running,
    onUpsertScannedKibo: handleUpsertScannedKibo,
    onPatchKiboHabitat: handlePatchKiboHabitat,
    onAddScannedSpecimen: handleAddScannedSpecimen,
    onSyncStamina: handleSyncStamina,
    onToast: showToast,
  });

  // 統一集中管理 WDA_EXCLUDEFROMCAPTURE：避免連掃結束或手動停止時誤關背景監看的防遮擋設定
  useEffect(() => {
    const shouldHideFromCapture =
      liveScanStatus.running || (watcher.state.running && watcher.config.excludeSelfFromCapture);
    window.overlayAPI?.setCaptureInvisible?.(shouldHideFromCapture);
  }, [liveScanStatus.running, watcher.state.running, watcher.config.excludeSelfFromCapture]);

  // 載入本機持久資料並同步地圖覆蓋層視窗的變更
  const skipNextSaveRef = useRef(false);
  useEffect(() => {
    loadAppData().then((d) => {
      skipNextSaveRef.current = true;
      setData(d);
      setLoaded(true);
    });
    const offSync = window.overlayAPI?.onDataSynced?.((incoming) => {
      skipNextSaveRef.current = true;
      setData(mergeWithDefaults(incoming));
    });
    return () => offSync?.();
  }, []);

  const [ocrMounted, setOcrMounted] = useState(false);
  const latestDataRef = useRef(data);
  latestDataRef.current = data;
  const dirtySaveRef = useRef(false);

  useEffect(() => {
    if (tab === 'ocr' || liveScanStatus.running || incomingCapture || autoStartLiveReq) {
      setOcrMounted(true);
    }
  }, [tab, liveScanStatus.running, incomingCapture, autoStartLiveReq]);

  // 自動儲存（debounce 1000ms，關閉視窗前立即沖刷，避免連掃過程密集寫檔）
  useEffect(() => {
    if (!loaded) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    dirtySaveRef.current = true;
    const t = window.setTimeout(() => {
      dirtySaveRef.current = false;
      saveAppData(data);
    }, 1000);
    return () => window.clearTimeout(t);
  }, [data, loaded]);

  useEffect(() => {
    const flushPendingSave = () => {
      if (dirtySaveRef.current) {
        dirtySaveRef.current = false;
        saveAppData(latestDataRef.current);
      }
    };
    window.addEventListener('beforeunload', flushPendingSave);
    const offBeforeQuit = window.overlayAPI?.onAppBeforeQuit?.(flushPendingSave);
    return () => {
      window.removeEventListener('beforeunload', flushPendingSave);
      offBeforeQuit?.();
    };
  }, []);

  const handleApplyKibos = useCallback((updater: (prev: KiboEntry[]) => KiboEntry[]) => {
    setData((prev) => ({ ...prev, kibos: updater(prev.kibos) }));
  }, []);

  const handleApplyMaterials = useCallback((patch: Partial<MaterialInventory>) => {
    setData((prev) => ({ ...prev, materials: { ...prev.materials, ...patch } }));
  }, []);

  const handleApplyGacha = useCallback(
    (patch: {
      starStones?: number;
      limitedTickets?: number;
      standardTickets?: number;
      addRecords?: GachaRecord[];
    }) => {
      setData((prev) => ({
        ...prev,
        gacha: {
          ...prev.gacha,
          starStones: patch.starStones ?? prev.gacha.starStones,
          limitedTickets: patch.limitedTickets ?? prev.gacha.limitedTickets,
          standardTickets: patch.standardTickets ?? prev.gacha.standardTickets,
          records: patch.addRecords
            ? [...patch.addRecords, ...prev.gacha.records]
            : prev.gacha.records,
        },
      }));
    },
    []
  );

  const handleApplyDamageBuild = useCallback((slot: 0 | 1, build: DamageBuild) => {
    setData((prev) => ({
      ...prev,
      damageBuilds:
        slot === 0 ? [build, prev.damageBuilds[1]] : [prev.damageBuilds[0], build],
    }));
  }, []);

  // 每 15 秒更新即時時間（體力與孵化倒數）
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  // 監聽 Electron 覆蓋視窗狀態 & Alt+S 快捷抓圖
  useEffect(() => {
    const api = window.overlayAPI;
    if (!api) return;
    api.getState().then(setOverlayState).catch(() => {});
    const offState = api.onStateChanged((st) => setOverlayState(st));
    const offCap = api.onQuickCaptureResult((res) => {
      if (res.ok && res.dataUrl) {
        setIncomingCapture({
          dataUrl: res.dataUrl,
          sourceName: res.sourceName,
          ts: Date.now(),
        });
        setTab('ocr');
        showToast('已擷取遊戲畫面！拖曳框選後即可開始辨識計算');
      } else {
        showToast(`截圖失敗：${res.error || '未知錯誤'}`);
      }
    });
    return () => {
      offState();
      offCap();
    };
  }, [showToast]);

  const handleOpacityChange = (val: number) => {
    setOverlayState((s) => ({ ...s, opacity: val }));
    window.overlayAPI?.setOpacity(val);
  };

  const handleToggleTop = () => {
    const next = !overlayState.isAlwaysOnTop;
    setOverlayState((s) => ({ ...s, isAlwaysOnTop: next }));
    window.overlayAPI?.setAlwaysOnTop(next);
    showToast(next ? '已啟用最高層級置頂覆蓋' : '已取消置頂');
  };

  const handleToggleLock = () => {
    const next = !overlayState.isClickThrough;
    setOverlayState((s) => ({ ...s, isClickThrough: next }));
    window.overlayAPI?.setClickThrough(next);
    showToast(next ? '已鎖定滑鼠穿透（按 Alt+L 或滑至鎖定按鈕解鎖）' : '已解除滑鼠穿透');
  };

  const handleToggleMini = () => {
    const next = !overlayState.isMiniMode;
    setOverlayState((s) => ({ ...s, isMiniMode: next }));
    window.overlayAPI?.toggleMini(next);
    // 離開穿透中的迷你 HUD 時主動恢復穿透，避免元件卸載吃掉 onMouseLeave 導致視窗卡住滑鼠！
    if (overlayState.isClickThrough) {
      window.overlayAPI?.setIgnoreMouseTemp(true);
    }
  };

  const triggerQuickCapture = async () => {
    if (window.overlayAPI?.grabSource) {
      if (overlayState.isMiniMode) {
        await window.overlayAPI.toggleMini(false);
      }
      const res = await window.overlayAPI.grabSource({ hideOverlay: true });
      if (res.ok && res.dataUrl) {
        setIncomingCapture({
          dataUrl: res.dataUrl,
          sourceName: res.sourceName,
          ts: Date.now(),
        });
        setTab('ocr');
        showToast('已擷取遊戲畫面！可框選區域後執行辨識');
        return;
      }
    }
    setTab('ocr');
    showToast('已切換至抓圖辨識工作台，可按 Ctrl+V 貼上截圖或上傳圖片');
  };

  const incompleteKiboCount = useMemo(
    () => data.kibos.filter((k) => k.capturedCount < k.targetCount).length,
    [data.kibos]
  );
  const staminaInfo = useMemo(() => computeLiveStamina(data.stamina, nowMs), [data.stamina, nowMs]);

  // 保持主殼與背景監看 <video> 永遠掛載於可視區（絕不使用 display:none 避免 Chromium 凍結串流解碼）
  const activeAlertMsg = liveScanStatus.alertText || watcher.state.alertBanner;
  return (
    <>
      <video
        ref={watcher.videoRef}
        muted
        playsInline
        style={{
          position: 'fixed',
          left: 0,
          top: 0,
          width: 16,
          height: 9,
          opacity: 0.01,
          pointerEvents: 'none',
          zIndex: -2,
        }}
      />

      {overlayState.isMiniMode && (
        <div
          className="mini-hud"
          style={{
            opacity: window.overlayAPI ? 1 : overlayState.opacity,
            borderColor: activeAlertMsg
              ? 'rgba(251, 113, 133, 0.98)'
              : liveScanStatus.running || watcher.state.running
              ? 'rgba(52, 211, 153, 0.78)'
              : overlayState.isClickThrough
              ? 'rgba(253, 224, 71, 0.7)'
              : 'rgba(56, 189, 248, 0.55)',
            background: activeAlertMsg ? 'rgba(136, 19, 55, 0.94)' : undefined,
          }}
        >
          <div className="row-between">
            <div className="row" style={{ gap: 6 }}>
              <div className="brand-star" style={{ width: 20, height: 20 }}>
                <Sparkles size={12} />
              </div>
              <strong style={{ fontSize: 12.5 }}>
                {liveScanStatus.running
                  ? liveScanStatus.mode === 'dex'
                    ? '⚡ 圖志連掃中'
                    : '🏠 小屋連掃中'
                  : watcher.state.running
                  ? `📡 監看：${watcher.state.currentPageLabel}`
                  : '藍原迷你 HUD'}
              </strong>
              {overlayState.isClickThrough && (
                <span className="tag tag-gold" style={{ fontSize: 10 }}>
                  穿透中 Alt+L 解鎖
                </span>
              )}
            </div>
            <div
              className="row no-drag"
              style={{ gap: 4 }}
              onMouseEnter={() => window.overlayAPI?.setIgnoreMouseTemp(false)}
              onMouseLeave={() => window.overlayAPI?.setIgnoreMouseTemp(true)}
            >
              <button
                className="icon-btn"
                style={{ padding: '3px 6px' }}
                onClick={triggerQuickCapture}
                title="一鍵抓圖辨識 (Alt+S)"
              >
                <Camera size={12} /> 抓圖
              </button>
              <button
                className={`icon-btn ${overlayState.isClickThrough ? 'warn' : ''}`}
                style={{ padding: '3px 6px' }}
                onClick={handleToggleLock}
                title="滑鼠穿透鎖定 (Alt+L)"
              >
                {overlayState.isClickThrough ? <Lock size={12} /> : <Unlock size={12} />}
              </button>
              <button
                className="icon-btn"
                style={{ padding: '3px 6px' }}
                onClick={handleToggleMini}
                title="展開完整工具箱 (Alt+M)"
              >
                <Maximize2 size={12} />
              </button>
            </div>
          </div>

          {liveScanStatus.running || activeAlertMsg ? (
            <div className="row-between no-drag" style={{ fontSize: 11.5, marginTop: 4 }}>
              <span
                style={{
                  color: activeAlertMsg ? '#fef08a' : '#6ee7b7',
                  fontWeight: 800,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {activeAlertMsg || liveScanStatus.lastText || '等待切換奇波...'}
              </span>
              {watcher.state.alertBanner ? (
                <button
                  className="icon-btn"
                  style={{ padding: '2px 6px', fontSize: 10.5, flexShrink: 0 }}
                  onClick={watcher.clearAlert}
                >
                  已鎖定
                </button>
              ) : (
                <span className="tag tag-rose" style={{ flexShrink: 0 }}>
                  {liveScanStatus.mode === 'dex'
                    ? `未滿5隻 ${incompleteKiboCount}`
                    : `小屋 ${data.cabinSpecimens.length}`}
                </span>
              )}
            </div>
          ) : (
            <div className="row-between no-drag" style={{ fontSize: 12, marginTop: 4 }}>
              <div
                className="row"
                style={{ gap: 5, cursor: 'pointer' }}
                title="點擊立即從遊戲畫面自動辨識最新體力"
                onClick={() => handleAutoScanStamina()}
              >
                <Zap size={13} color="#38bdf8" />
                <span>
                  體力 <strong style={{ color: '#38bdf8' }}>{staminaInfo.liveCurrent}</strong>/
                  {staminaInfo.max}
                </span>
                <span className="muted" style={{ fontSize: 11 }}>
                  ({staminaInfo.fullAtText})
                </span>
              </div>
              <div
                className="row"
                style={{ gap: 5, cursor: 'pointer' }}
                onClick={() => {
                  handleToggleMini();
                  setTab('kibo');
                }}
              >
                <Target size={13} color="#fb7185" />
                <span>
                  未滿5隻 <strong style={{ color: '#fda4af' }}>{incompleteKiboCount}</strong> 種
                </span>
              </div>
              <div className="row" style={{ gap: 4 }}>
                <Sparkles size={13} color="#fde047" />
                <span>
                  保底 <strong style={{ color: '#fde047' }}>{data.gacha.pity.limited}</strong>/90
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 關鍵修正：切迷你 HUD 時絕對不能用 display:none，否則 Chromium 會凍結 <video> 畫面解碼導致一直掃到同一幀！ */}
      <div
        className={`overlay-shell ${overlayState.isClickThrough ? 'click-through' : ''}`}
        style={
          overlayState.isMiniMode
            ? {
                position: 'fixed',
                left: 0,
                top: 0,
                width: 16,
                height: 9,
                opacity: 0.01,
                pointerEvents: 'none',
                overflow: 'hidden',
                zIndex: -1,
              }
            : {
                opacity: window.overlayAPI ? 1 : overlayState.opacity,
                display: 'flex',
              }
        }
      >
      {/* 頂部精簡無邊框控制列 */}
      <header className="titlebar">
        <div className="brand">
          <div className="brand-star">
            <Sparkles size={14} />
          </div>
          <span>藍原小助手</span>
          {overlayState.isClickThrough && (
            <span className="tag tag-gold">穿透中 Alt+L 解鎖</span>
          )}
        </div>

        <div
          className="title-controls no-drag"
          onMouseEnter={() => {
            if (overlayState.isClickThrough) window.overlayAPI?.setIgnoreMouseTemp(false);
          }}
          onMouseLeave={() => {
            if (overlayState.isClickThrough) window.overlayAPI?.setIgnoreMouseTemp(true);
          }}
        >
          {updateInfo?.hasUpdate && (
            <button
              className="icon-btn warn"
              onClick={() => setUpdateModalOpen(true)}
              title={`發現新版本 v${updateInfo.latestVersion}，點擊查看並更新`}
            >
              <Download size={13} /> v{updateInfo.latestVersion}
            </button>
          )}

          <button
            className={`icon-btn ${watcher.state.running ? 'active' : ''}`}
            style={
              watcher.state.running
                ? {
                    borderColor: 'rgba(52, 211, 153, 0.75)',
                    background: 'rgba(16, 185, 129, 0.2)',
                    color: '#6ee7b7',
                  }
                : undefined
            }
            onClick={() => setWatcherPanelOpen((v) => !v)}
            title="全域背景自動監看中心（邊玩邊自動同步圖志、小屋潛能與地圖）"
          >
            <Radio size={13} />{' '}
            {watcher.state.running
              ? `監看中${watcher.state.autoSyncedCount > 0 ? ` (${watcher.state.autoSyncedCount})` : ''}`
              : '自動監看'}
          </button>

          <button
            className="icon-btn"
            onClick={() => window.overlayAPI?.toggleMapOverlay?.()}
            title="地圖覆蓋層 (Alt+G)"
          >
            <MapIcon size={13} /> 地圖
          </button>

          <button
            className="icon-btn"
            onClick={triggerQuickCapture}
            title="快速抓圖辨識 (Alt+S)"
          >
            <Camera size={13} /> 抓圖
          </button>

          <div className="toolbar-sep" />

          <div className="opacity-control" title="調整視窗透明度">
            <input
              type="range"
              min={0.35}
              max={1}
              step={0.02}
              value={overlayState.opacity}
              onChange={(e) => handleOpacityChange(Number(e.target.value))}
            />
            <span>{Math.round(overlayState.opacity * 100)}%</span>
          </div>

          <button
            className={`icon-btn ${overlayState.isAlwaysOnTop ? 'active' : ''}`}
            onClick={handleToggleTop}
            title="置頂覆蓋"
          >
            <Pin size={13} />
          </button>

          <button
            className={`icon-btn ${overlayState.isClickThrough ? 'warn' : ''}`}
            onClick={handleToggleLock}
            title="滑鼠穿透 (Alt+L)"
          >
            {overlayState.isClickThrough ? <Lock size={13} /> : <Unlock size={13} />}
          </button>

          <button
            className="icon-btn"
            onClick={handleToggleMini}
            title="迷你 HUD (Alt+M)"
          >
            <Minimize2 size={13} />
          </button>

          <button
            className="icon-btn"
            onClick={() => window.overlayAPI?.hide()}
            title="縮小至系統匣 (Alt+X)"
          >
            <EyeOff size={13} />
          </button>

          <button
            className="icon-btn danger"
            onClick={() => window.overlayAPI?.quit()}
            title="關閉程式"
          >
            <X size={13} />
          </button>
        </div>
      </header>

      {/* 主體雙欄 */}
      <div className="body-layout">
        <aside className="sidebar">
          <div className="sidebar-group">核心</div>
          <button
            className={`nav-item ${tab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setTab('dashboard')}
          >
            <span className="nav-item-left">
              <LayoutDashboard size={15} /> 總覽
            </span>
          </button>

          <button
            className={`nav-item ${tab === 'kibo' ? 'active' : ''}`}
            onClick={() => setTab('kibo')}
          >
            <span className="nav-item-left">
              <Target size={15} /> 奇波資料庫
            </span>
            {incompleteKiboCount > 0 && <span className="nav-badge">{incompleteKiboCount}</span>}
          </button>

          <button
            className={`nav-item ${tab === 'ocr' ? 'active' : ''}`}
            onClick={() => setTab('ocr')}
          >
            <span className="nav-item-left">
              <Camera size={15} /> 自動掃描
            </span>
          </button>

          <div className="sidebar-group" style={{ marginTop: 6 }}>計算</div>
          <button
            className={`nav-item ${tab === 'planner' ? 'active' : ''}`}
            onClick={() => setTab('planner')}
          >
            <span className="nav-item-left">
              <Users size={15} /> 養成日常
            </span>
          </button>

          <button
            className={`nav-item ${tab === 'gacha' ? 'active' : ''}`}
            onClick={() => setTab('gacha')}
          >
            <span className="nav-item-left">
              <Sparkles size={15} /> 抽卡保底
            </span>
          </button>

          <button
            className={`nav-item ${tab === 'team' ? 'active' : ''}`}
            onClick={() => setTab('team')}
          >
            <span className="nav-item-left">
              <Swords size={15} /> 配隊傷害
            </span>
          </button>

          <div className="sidebar-group" style={{ marginTop: 6 }}>系統</div>
          <button
            className={`nav-item ${tab === 'settings' ? 'active' : ''}`}
            onClick={() => setTab('settings')}
          >
            <span className="nav-item-left">
              <Database size={15} /> 資料設定
            </span>
          </button>

          <div className="sidebar-footer">
            <div className="muted" style={{ fontSize: 10.5, lineHeight: 1.7 }}>
              <div className="hotkey-row">
                <span>顯示 / 隱藏</span>
                <span className="kbd">Alt+X</span>
              </div>
              <div className="hotkey-row">
                <span>迷你 / 穿透</span>
                <span>
                  <span className="kbd">Alt+M</span> <span className="kbd">Alt+L</span>
                </span>
              </div>
              <div className="hotkey-row">
                <span>地圖 / 抓圖</span>
                <span>
                  <span className="kbd">Alt+G</span> <span className="kbd">Alt+S</span>
                </span>
              </div>
            </div>
          </div>
        </aside>

        <main className="main-content">
          {tab === 'dashboard' && (
            <DashboardTab
              data={data}
              nowMs={nowMs}
              onNavigate={setTab}
              onQuickCapture={triggerQuickCapture}
              onStartLiveScan={handleStartLiveScan}
              onIncrementKibo={(id, delta) => {
                setData((prev) => ({
                  ...prev,
                  kibos: prev.kibos.map((k) =>
                    k.id === id
                      ? { ...k, capturedCount: Math.max(0, Math.min(99, k.capturedCount + delta)) }
                      : k
                  ),
                }));
              }}
              onToggleTodo={(id) => {
                setData((prev) => ({
                  ...prev,
                  todos: prev.todos.map((t) =>
                    t.id === id ? { ...t, completed: !t.completed } : t
                  ),
                }));
              }}
              onUpdateStamina={(nextCurrent) => {
                setData((prev) => ({
                  ...prev,
                  stamina: { ...prev.stamina, current: nextCurrent, updatedAt: Date.now() },
                }));
              }}
              onAutoScanStamina={handleAutoScanStamina}
            />
          )}

          <Suspense
            fallback={
              <div className="panel" style={{ padding: 24, textAlign: 'center', color: '#94a3b8' }}>
                載入模組中...
              </div>
            }
          >
            {tab === 'kibo' && (
              <KiboTab
                kibos={data.kibos}
                cabinSpecimens={data.cabinSpecimens}
                habitatMaps={data.habitatMaps}
                habitatPins={data.habitatPins}
                hatchTasks={data.hatchTasks}
                nowMs={nowMs}
                onChangeKibos={(kibos) => setData((prev) => ({ ...prev, kibos }))}
                onChangeCabinSpecimens={(cabinSpecimens) =>
                  setData((prev) => ({ ...prev, cabinSpecimens }))
                }
                onChangeHabitatMaps={(habitatMaps) => setData((prev) => ({ ...prev, habitatMaps }))}
                onChangeHabitatPins={(habitatPins) => setData((prev) => ({ ...prev, habitatPins }))}
                onChangeHatchTasks={(hatchTasks) => setData((prev) => ({ ...prev, hatchTasks }))}
                onStartLiveScan={handleStartLiveScan}
                onToast={showToast}
              />
            )}

            {ocrMounted && (
              <div
                style={
                  tab === 'ocr'
                    ? { display: 'block' }
                    : {
                        position: 'fixed',
                        left: 0,
                        top: 0,
                        width: 16,
                        height: 9,
                        opacity: 0.01,
                        pointerEvents: 'none',
                        overflow: 'hidden',
                        zIndex: -1,
                      }
                }
              >
                <OcrCaptureTab
                  isActive={tab === 'ocr'}
                  data={data}
                  incomingImage={incomingCapture}
                  autoStartLiveRequest={autoStartLiveReq}
                  onApplyKibos={handleApplyKibos}
                  onUpsertScannedKibo={handleUpsertScannedKibo}
                  onAddScannedSpecimen={handleAddScannedSpecimen}
                  onLiveScanStatusChange={setLiveScanStatus}
                  onApplyMaterials={handleApplyMaterials}
                  onApplyGacha={handleApplyGacha}
                  onApplyDamageBuild={handleApplyDamageBuild}
                  onToast={showToast}
                />
              </div>
            )}

            {tab === 'planner' && (
              <PlannerTab
                characters={data.characters}
                materials={data.materials}
                stamina={data.stamina}
                todos={data.todos}
                nowMs={nowMs}
                onChangeCharacters={(characters) => setData((prev) => ({ ...prev, characters }))}
                onChangeMaterials={(materials) => setData((prev) => ({ ...prev, materials }))}
                onChangeStamina={(stamina) => setData((prev) => ({ ...prev, stamina }))}
                onAutoScanStamina={handleAutoScanStamina}
                onChangeTodos={(todos) => setData((prev) => ({ ...prev, todos }))}
                onToast={showToast}
              />
            )}

            {tab === 'gacha' && (
              <GachaTab
                gacha={data.gacha}
                onChangeGacha={(gacha) => setData((prev) => ({ ...prev, gacha }))}
                onToast={showToast}
              />
            )}

            {tab === 'team' && (
              <TeamCombatTab
                characters={data.characters}
                kibos={data.kibos}
                teams={data.teams}
                damageBuilds={data.damageBuilds}
                onChangeTeams={(teams) => setData((prev) => ({ ...prev, teams }))}
                onChangeDamageBuilds={(damageBuilds) =>
                  setData((prev) => ({ ...prev, damageBuilds }))
                }
                onToast={showToast}
              />
            )}

            {tab === 'settings' && (
              <SettingsTab
                data={data}
                onReplaceData={(next) => setData(next)}
                onToast={showToast}
                updateInfo={updateInfo}
                isCheckingUpdate={isCheckingUpdate}
                autoCheckUpdate={updatePrefs.autoCheckOnLaunch}
                onToggleAutoCheckUpdate={handleToggleAutoCheckUpdate}
                onCheckUpdateNow={() => handleCheckUpdate(false)}
                onOpenUpdatePrompt={() => setUpdateModalOpen(true)}
              />
            )}
          </Suspense>
        </main>
      </div>

      {toast && <div className="toast">{toast}</div>}
      {updateModalOpen && updateInfo?.hasUpdate && (
        <div
          className="modal-backdrop no-drag"
          onClick={() => setUpdateModalOpen(false)}
        >
          <div
            className="modal-box col"
            style={{ maxWidth: 480, gap: 12 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row-between">
              <div className="row" style={{ gap: 8, fontWeight: 800, fontSize: 15, color: '#fef08a' }}>
                <Download size={17} color="#fde047" />
                發現 GitHub 新版本！是否立即更新？
              </div>
              <button className="icon-btn" onClick={() => setUpdateModalOpen(false)} title="關閉">
                <X size={13} />
              </button>
            </div>

            <div className="sub-card col" style={{ gap: 6, fontSize: 12.5 }}>
              <div className="row-between wrap" style={{ gap: 6 }}>
                <span>
                  版本升級：
                  <span className="muted">v{updateInfo.currentVersion}</span>
                  {' → '}
                  <strong style={{ color: '#6ee7b7' }}>v{updateInfo.latestVersion}</strong>
                </span>
                {updateInfo.assetSizeBytes ? (
                  <span className="tag tag-gold" style={{ fontSize: 11 }}>
                    {updateInfo.assetName || '工具箱壓縮檔'} ({formatAssetSize(updateInfo.assetSizeBytes)})
                  </span>
                ) : null}
              </div>
              {updateInfo.releaseName && (
                <div style={{ fontWeight: 700, color: '#e0f2fe' }}>{updateInfo.releaseName}</div>
              )}
              {updateInfo.publishedAt && (
                <div className="muted" style={{ fontSize: 11 }}>
                  發布時間：{new Date(updateInfo.publishedAt).toLocaleString('zh-TW')}
                </div>
              )}
            </div>

            {updateInfo.releaseNotes && (
              <div
                className="sub-card"
                style={{
                  maxHeight: 180,
                  overflowY: 'auto',
                  whiteSpace: 'pre-wrap',
                  fontSize: 12,
                  color: '#cbd5e1',
                  lineHeight: 1.55,
                }}
              >
                {updateInfo.releaseNotes}
              </div>
            )}

            <div className="muted" style={{ fontSize: 11.5 }}>
              💡 下載新版壓縮檔解壓覆蓋即可；若為可攜版，請保留原本的 <code>data/</code> 資料夾或先匯出 JSON 備份，資料即不會遺失。
            </div>

            <div className="row-between wrap" style={{ gap: 8, marginTop: 2 }}>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => handleDismissUpdateVersion(updateInfo.latestVersion)}
              >
                略過此版本
              </button>
              <div className="row wrap" style={{ gap: 6 }}>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => setUpdateModalOpen(false)}
                >
                  稍後再說
                </button>
                {updateInfo.releaseUrl && (
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => openExternalSafe(updateInfo.releaseUrl!)}
                  >
                    <ExternalLink size={12} /> 更新頁
                  </button>
                )}
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    const target = updateInfo.downloadUrl || updateInfo.releaseUrl || '';
                    if (target) {
                      openExternalSafe(target);
                      showToast('已在瀏覽器開啟新版下載連結！');
                    }
                    setUpdateModalOpen(false);
                  }}
                >
                  <Download size={13} /> 立即下載更新
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <AutoWatcherPanel
        open={watcherPanelOpen}
        onClose={() => setWatcherPanelOpen(false)}
        config={watcher.config}
        state={watcher.state}
        onUpdateConfig={watcher.updateConfig}
        onToggleWatcher={watcher.toggleWatcher}
        onClearAlert={watcher.clearAlert}
        onTestBgCapture={watcher.testBgCapture}
        onTriggerHomestead={() => watcher.triggerHomesteadHarvest(false)}
        onStopHomestead={watcher.stopHomesteadHarvest}
        onStartLiveScan={handleStartLiveScan}
      />
      </div>
    </>
  );
}
