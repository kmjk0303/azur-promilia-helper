import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Edit3,
  Home,
  Lock,
  Monitor,
  Navigation,
  RefreshCw,
  RotateCcw,
  Shield,
  Sliders,
  Square,
  Upload,
  Zap,
} from 'lucide-react';
import { CaptureSourceItem, KiboEntry, KiboSpecimen, PotentialGrade } from '../types';
import {
  getCatalogKiboName,
  getRareKiboInfo,
  KIBO_DEX_CATALOG,
  lookupKiboCatalog,
  RARE_KIBO_SPECIES,
  resolveCatalogEntry,
} from '../data/kiboCatalog';
import { KiboAvatar } from './KiboAvatar';
import {
  cropFrameToGameClient,
  describeAspectWarning,
  detectCurrentGamePage,
  detectDexDetailTabsVisual,
  NAV_TARGETS,
  navigateToTargetPage,
  NavTargetId,
} from '../utils/gameNavigator';
import { grabGameFrameSmart } from '../utils/homesteadAuto';
import { scanAllDexOverviewPages } from '../utils/dexFullScan';
import { runBgPostMessageDiagnostic } from '../utils/taskEngine';
import {
  captureFeatureTemplateFromFrame,
  deleteFeatureTemplate,
  FeatureTemplate,
  loadFeatureTemplates,
  matchTemplateInFrame,
  RECOMMENDED_TEMPLATE_SLOTS,
  upsertFeatureTemplate,
} from '../utils/templateMatcher';
import {
  CabinScannerPreset,
  computeRoiSignature,
  DEFAULT_CABIN_GRID,
  DEFAULT_CABIN_PRESET,
  DEFAULT_DEX_PRESET,
  detectCabinLockGold,
  detectCabinSlotShinySparkle,
  DexScannerPreset,
  diffSignatures,
  FastCabinScanResult,
  FastDexScanResult,
  getHighPotentialBadges,
  GRADE_RANK,
  isCabinSlotLockedOnGrid,
  isCabinSlotOccupied,
  isPlaceholderKiboName,
  normalizeDexNo,
  OcrBackend,
  POTENTIAL_KEYS,
  RoiBox,
  saveOcrTypoFix,
  WarmDexOcrEngine,
} from '../utils/fastDexScanner';

export type LiveScanMode = 'dex' | 'cabin';

export interface LiveScanStatus {
  running: boolean;
  mode: LiveScanMode;
  scannedCount: number;
  lastText: string;
  alertText?: string;
}

interface LiveDexScannerPanelProps {
  kibos: KiboEntry[];
  cabinSpecimens: KiboSpecimen[];
  autoStartRequest?: { mode: LiveScanMode; ts: number } | null;
  onUpsertScannedKibo: (res: FastDexScanResult) => void;
  onAddScannedSpecimen: (res: FastCabinScanResult, boxPage: number, slotLabel: string) => void;
  onStatusChange?: (status: LiveScanStatus) => void;
  onToast: (msg: string) => void;
}

interface DexLogItem {
  kind: 'dex';
  id: string;
  timeText: string;
  repeatCount: number;
  data: FastDexScanResult;
}

interface CabinLogItem {
  kind: 'cabin';
  id: string;
  timeText: string;
  boxPage: number;
  slotLabel: string;
  isGemAlert: boolean;
  repeatCount: number;
  data: FastCabinScanResult;
}

type ScanLogItem = DexLogItem | CabinLogItem;

const DEX_PRESET_KEY = 'azur_promilia_dex_roi_preset_v3';
const CABIN_PRESET_KEY = 'azur_promilia_cabin_roi_preset_v5';
const CABIN_LOCK_RULES_KEY = 'azur_promilia_cabin_lock_rules_v1';

type CabinUnlockMode = 'list_only' | 'no_high_potential' | 'below_grade';

interface CabinLockRules {
  lockMinGrade: 'S' | 'SS' | 'SSS';
  autoLockGem: boolean;
  autoLockRare: boolean;
  keepShinyVariant: boolean;
  customRareList: string[];
  ignoreLockList: string[];
  autoUnlockIgnored: boolean;
  customRareInput: string;
  skipLockedCabinSlots: boolean;
  autoUnlockEnabled: boolean;
  unlockMode: CabinUnlockMode;
  unlockTargetInput: string;
  unlockBelowGrade: PotentialGrade;
  protectShinyFromUnlock: boolean;
  protectGemFromUnlock: boolean;
  protectRareFromUnlock: boolean;
  protectCrownFromUnlock: boolean;
}

const DEFAULT_CABIN_LOCK_RULES: CabinLockRules = {
  lockMinGrade: 'S',
  autoLockGem: true,
  autoLockRare: true,
  keepShinyVariant: true,
  customRareList: [],
  ignoreLockList: [],
  autoUnlockIgnored: true,
  customRareInput: '',
  skipLockedCabinSlots: true,
  autoUnlockEnabled: false,
  unlockMode: 'list_only',
  unlockTargetInput: '',
  unlockBelowGrade: 'S',
  protectShinyFromUnlock: true,
  protectGemFromUnlock: true,
  protectRareFromUnlock: true,
  protectCrownFromUnlock: false,
};

function loadCabinLockRules(): CabinLockRules {
  try {
    const raw = localStorage.getItem(CABIN_LOCK_RULES_KEY);
    if (raw) return { ...DEFAULT_CABIN_LOCK_RULES, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return DEFAULT_CABIN_LOCK_RULES;
}

function loadDexPreset(): DexScannerPreset {
  try {
    const raw = localStorage.getItem(DEX_PRESET_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p?.nameRoi && p?.rewardRoi) return p;
    }
  } catch {
    // ignore
  }
  return DEFAULT_DEX_PRESET;
}

function loadCabinPreset(): CabinScannerPreset {
  try {
    const raw = localStorage.getItem(CABIN_PRESET_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p?.nameRoi && p?.radarVertices) return { ...DEFAULT_CABIN_PRESET, ...p };
    }
  } catch {
    // ignore
  }
  return DEFAULT_CABIN_PRESET;
}

export const LiveDexScannerPanel: React.FC<LiveDexScannerPanelProps> = ({
  kibos,
  cabinSpecimens,
  autoStartRequest,
  onUpsertScannedKibo,
  onAddScannedSpecimen,
  onStatusChange,
  onToast,
}) => {
  const [scanMode, setScanMode] = useState<LiveScanMode>('dex');
  const [sources, setSources] = useState<CaptureSourceItem[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState<string>('');
  const [ocrBackend, setOcrBackend] = useState<OcrBackend>('windows');
  const [lang, setLang] = useState<'chi_tra+eng' | 'chi_sim+eng'>('chi_tra+eng');
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [editLogName, setEditLogName] = useState<string>('');

  const [dexPreset, setDexPreset] = useState<DexScannerPreset>(loadDexPreset);
  const [cabinPreset, setCabinPreset] = useState<CabinScannerPreset>(loadCabinPreset);
  const [showCalibrate, setShowCalibrate] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<'none' | 'rules' | 'nav' | 'advanced'>('none');
  const [showTemplates, setShowTemplates] = useState(false);
  const toggleDrawer = (d: 'rules' | 'nav' | 'advanced') =>
    setActiveDrawer((prev) => (prev === d ? 'none' : d));

  // 奇波小屋專用設定
  const [cabinPage, setCabinPage] = useState<number>(1);
  const [cabinSlotCounter, setCabinSlotCounter] = useState<number>(1);
  const [activeAlertBanner, setActiveAlertBanner] = useState<string>('');

  // 🤖 腳本自動連掃設定與狀態
  const [isScriptRunning, setIsScriptRunning] = useState<boolean>(false);
  const isScriptRunningRef = useRef<boolean>(false);
  useEffect(() => {
    isScriptRunningRef.current = isScriptRunning;
  }, [isScriptRunning]);
  const [scriptStatusText, setScriptStatusText] = useState<string>('');
  const [scriptInputMode, setScriptInputMode] = useState<
    'seize' | 'postmsg' | 'sendmsg' | 'postmsg_cursor' | 'sendmsg_cursor'
  >('postmsg_cursor');
  /** 非 seize 都是背景模式：不切前景、也不因使用者自己動滑鼠而中止 */
  const isBgInputMode = (m: string) => m !== 'seize';
  const [autoNavEnabled, setAutoNavEnabled] = useState<boolean>(true);
  const [navTarget, setNavTarget] = useState<NavTargetId>('dex_detail');
  const [navCustomText, setNavCustomText] = useState<string>('');
  const [detectedPageLabel, setDetectedPageLabel] = useState<string>('');
  const [captureBackendBadge, setCaptureBackendBadge] = useState<string>('');
  const [featureTemplates, setFeatureTemplates] = useState<FeatureTemplate[]>(() =>
    loadFeatureTemplates()
  );
  const [scriptRounds, setScriptRounds] = useState<number>(15);
  const [scriptDelayMs, setScriptDelayMs] = useState<number>(800);
  const [scanHabitatToo, setScanHabitatToo] = useState<boolean>(false);
  const [cabinRules, setCabinRules] = useState<CabinLockRules>(loadCabinLockRules);
  const {
    lockMinGrade,
    autoLockGem,
    autoLockRare,
    keepShinyVariant,
    customRareList,
    ignoreLockList,
    autoUnlockIgnored,
    customRareInput,
    skipLockedCabinSlots,
    autoUnlockEnabled,
    unlockMode,
    unlockTargetInput,
    unlockBelowGrade,
    protectShinyFromUnlock,
    protectGemFromUnlock,
    protectRareFromUnlock,
    protectCrownFromUnlock,
  } = cabinRules;
  const alertMinGrade: PotentialGrade = lockMinGrade || 'S';
  const [ignorePickerQuery, setIgnorePickerQuery] = useState<string>('');
  const [mustLockPickerQuery, setMustLockPickerQuery] = useState<string>('');
  const patchCabinRules = useCallback((patch: Partial<CabinLockRules>) => {
    setCabinRules((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(CABIN_LOCK_RULES_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);
  const [pauseOnGem, setPauseOnGem] = useState<boolean>(true);
  const [showClickPoints, setShowClickPoints] = useState<boolean>(true);
  const [cabinGrid, setCabinGrid] = useState({
    cols: DEFAULT_CABIN_GRID.cols,
    rows: DEFAULT_CABIN_GRID.rows,
    x1: DEFAULT_CABIN_GRID.x1,
    x2: DEFAULT_CABIN_GRID.x2,
    y1: DEFAULT_CABIN_GRID.y1,
    y2: DEFAULT_CABIN_GRID.y2,
    nextBtnX: DEFAULT_CABIN_GRID.nextBtnX,
    nextBtnY: DEFAULT_CABIN_GRID.nextBtnY,
  });
  const scriptAbortRef = useRef<boolean>(false);
  const lastScriptCursorRef = useRef<{ x: number; y: number } | null>(null);

  const [isStreaming, setIsStreaming] = useState(false);
  const [isEngineWarming, setIsEngineWarming] = useState(false);
  const [engineMsg, setEngineMsg] = useState('點下方任一按鈕即可一鍵啟動免截圖連掃');
  const [enginePct, setEnginePct] = useState(0);
  const [autoSave, setAutoSave] = useState(true);
  const [scanLogs, setScanLogs] = useState<ScanLogItem[]>([]);

  // 靜態圖片測試框位
  const [testImageUrl, setTestImageUrl] = useState<string>('');
  const testImgRef = useRef<HTMLImageElement | null>(null);
  const testFileRef = useRef<HTMLInputElement | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const engineRef = useRef<WarmDexOcrEngine | null>(null);
  const loopTimerRef = useRef<number | null>(null);

  // 保持最新設定給 setInterval 讀取（避免 stale closure）
  const modeRef = useRef<LiveScanMode>(scanMode);
  const dexPresetRef = useRef(dexPreset);
  const cabinPresetRef = useRef(cabinPreset);
  const cabinPageRef = useRef(cabinPage);
  const cabinSlotRef = useRef(cabinSlotCounter);
  const alertGradeRef = useRef(alertMinGrade);
  const autoSaveRef = useRef(autoSave);

  useEffect(() => { modeRef.current = scanMode; }, [scanMode]);
  useEffect(() => {
    dexPresetRef.current = dexPreset;
    try { localStorage.setItem(DEX_PRESET_KEY, JSON.stringify(dexPreset)); } catch {}
  }, [dexPreset]);
  useEffect(() => {
    cabinPresetRef.current = cabinPreset;
    try { localStorage.setItem(CABIN_PRESET_KEY, JSON.stringify(cabinPreset)); } catch {}
  }, [cabinPreset]);
  useEffect(() => { cabinPageRef.current = cabinPage; }, [cabinPage]);
  useEffect(() => { cabinSlotRef.current = cabinSlotCounter; }, [cabinSlotCounter]);
  useEffect(() => { alertGradeRef.current = alertMinGrade; }, [alertMinGrade]);
  useEffect(() => { autoSaveRef.current = autoSave; }, [autoSave]);

  const lastScannedSigRef = useRef<Uint8Array | null>(null);
  const pendingSigRef = useRef<Uint8Array | null>(null);
  const stableTicksRef = useRef<number>(0);
  const isScanningFrameRef = useRef<boolean>(false);
  const lastResultKeyRef = useRef<string>('');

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

  const selectedSourceIdRef = useRef<string>(selectedSourceId);
  const sourcesRef = useRef<CaptureSourceItem[]>(sources);
  useEffect(() => {
    selectedSourceIdRef.current = selectedSourceId;
  }, [selectedSourceId]);
  useEffect(() => {
    sourcesRef.current = sources;
  }, [sources]);

  /** 取得實際遊戲視窗標題（即使畫面串流改用「整個螢幕」，Win32 輸入仍優先綁定遊戲 HWND！） */
  const resolveGameWindowTitle = useCallback((): string => {
    const list = sourcesRef.current;
    const picked = list.find((s) => s.id === selectedSourceIdRef.current);
    if (picked && !picked.isScreen) return picked.name;
    const gameWin = list.find(
      (s) => !s.isScreen && /藍色星原|蓝色星原|azur|promilia/i.test(s.name)
    );
    return gameWin ? gameWin.name : 'AzurPromilia';
  }, []);

  /** 目前串流來源是「整個螢幕」還是「單一視窗擷取」（決定點擊座標如何換算到遊戲客戶區） */
  const getStreamSpace = useCallback((): 'screen' | 'window' => {
    const picked = sourcesRef.current.find((s) => s.id === selectedSourceIdRef.current);
    return picked && !picked.isScreen ? 'window' : 'screen';
  }, []);

  /** 導航用畫面：優先直接擷取遊戲視窗客戶區，失敗才用串流（並裁成遊戲範圍） */
  const getNavFrame = useCallback(async () => {
    const title = resolveGameWindowTitle();
    const g = await grabGameFrameSmart({ gameTitle: title, preferBgWindow: true, fallbackVideo: null });
    if (g.frame) return g.frame;
    const v = videoRef.current;
    if (v && v.readyState >= 2 && v.videoWidth > 100) {
      return cropFrameToGameClient({ el: v, w: v.videoWidth, h: v.videoHeight }, getStreamSpace(), title);
    }
    return null;
  }, [getStreamSpace, resolveGameWindowTitle]);

  const refreshSources = useCallback(async (): Promise<string> => {
    if (!window.overlayAPI?.listCaptureSources) return '';
    const res = await window.overlayAPI.listCaptureSources();
    if (res.ok && res.sources.length) {
      setSources(res.sources);
      sourcesRef.current = res.sources;
      const gameWin = res.sources.find((s) =>
        /藍色星原|蓝色星原|azur|promilia/i.test(s.name)
      );
      const prevId = selectedSourceIdRef.current;
      const chosen =
        prevId && res.sources.some((s) => s.id === prevId)
          ? prevId
          : gameWin
          ? gameWin.id
          : res.sources[0].id;
      setSelectedSourceId(chosen);
      selectedSourceIdRef.current = chosen;
      return chosen;
    }
    return '';
  }, []);

  useEffect(() => {
    refreshSources();
  }, [refreshSources]);

  // 監聽全域緊急停止熱鍵（F10 / Alt+Q）— 只設中止旗標，由執行中腳本的 finally 唯一負責解鎖 isScriptRunning，避免雙腳本重疊！
  useEffect(() => {
    const api = window.overlayAPI;
    if (!api?.onScriptEmergencyStop) return;
    return api.onScriptEmergencyStop(() => {
      if (isScriptRunningRef.current) {
        scriptAbortRef.current = true;
        setScriptStatusText('🛑 正在透過 F10 / Alt+Q 緊急停止腳本...');
        onToast('🛑 已送出急停訊號，腳本將立刻停止！');
      }
    });
  }, [onToast]);

  const stopLiveScan = useCallback(() => {
    scriptAbortRef.current = true;
    if (loopTimerRef.current) {
      window.clearInterval(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      try { videoRef.current.pause(); } catch {}
      videoRef.current.srcObject = null;
    }
    window.overlayAPI?.releaseBgCapture?.().catch(() => {});
    setIsStreaming(false);
    setActiveAlertBanner('');
    setEngineMsg('已停止連掃，已歸還擷取資源');
    onStatusChange?.({
      running: isScriptRunningRef.current,
      mode: modeRef.current,
      scannedCount: scanLogs.length,
      lastText: '',
      alertText: '',
    });
  }, [onStatusChange, scanLogs.length]);

  useEffect(() => {
    const cleanupAll = () => {
      scriptAbortRef.current = true;
      if (loopTimerRef.current) {
        window.clearInterval(loopTimerRef.current);
        loopTimerRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        try { videoRef.current.pause(); } catch {}
        videoRef.current.srcObject = null;
      }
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
  }, []);

  const recordDexResult = useCallback(
    (res: FastDexScanResult) => {
      const normNo = normalizeDexNo(res.dexNo);
      const normalizedRes: FastDexScanResult = { ...res, dexNo: normNo };
      const key = `dex|${normNo}|${normalizedRes.name}|${normalizedRes.remainingRewards}`;
      if (key === lastResultKeyRef.current) return;
      lastResultKeyRef.current = key;

      const now = new Date();
      const timeText = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

      if (autoSaveRef.current) {
        onUpsertScannedKibo(normalizedRes);
      }

      const summary = `${normNo} ${normalizedRes.name}：${
        normalizedRes.remainingRewards === 0
          ? '已滿5隻'
          : `還差${normalizedRes.remainingRewards}隻`
      }`;

      setScanLogs((prev) => {
        // 重複掃到同一隻奇波 → 合併更新在同一個紀錄裡，不重複新增多條
        const existingIdx = prev.findIndex(
          (item) =>
            item.kind === 'dex' &&
            ((normNo !== 'NO.---' && normalizeDexNo(item.data.dexNo) === normNo) ||
              item.data.name === normalizedRes.name)
        );
        let next: ScanLogItem[];
        if (existingIdx >= 0) {
          const old = prev[existingIdx] as DexLogItem;
          const merged: DexLogItem = {
            ...old,
            timeText,
            repeatCount: (old.repeatCount || 1) + 1,
            data: {
              ...old.data,
              ...normalizedRes,
              name: !isPlaceholderKiboName(normalizedRes.name)
                ? normalizedRes.name
                : old.data.name,
              imageDataUrl: normalizedRes.imageDataUrl || old.data.imageDataUrl,
              region: normalizedRes.region || old.data.region,
              habitatDetails: normalizedRes.habitatDetails || old.data.habitatDetails,
              habitatImageDataUrl:
                normalizedRes.habitatImageDataUrl || old.data.habitatImageDataUrl,
            },
          };
          next = [merged, ...prev.filter((_, i) => i !== existingIdx)].slice(0, 60);
        } else {
          next = [
            {
              kind: 'dex',
              id: `${Date.now()}-${Math.random()}`,
              timeText,
              repeatCount: 1,
              data: normalizedRes,
            },
            ...prev.slice(0, 59),
          ];
        }
        onStatusChange?.({
          running: true,
          mode: 'dex',
          scannedCount: next.length,
          lastText: summary,
          alertText: '',
        });
        return next;
      });
    },
    [onStatusChange, onUpsertScannedKibo]
  );

  const recordCabinResult = useCallback(
    (res: FastCabinScanResult, customSlotLabel?: string) => {
      const potSig = Object.values(res.potentials).join(',');
      const boxPage = res.boxNumber ?? cabinPageRef.current;
      const slotLabel = customSlotLabel || `#${cabinSlotRef.current}`;
      const key = `cabin|${boxPage}|${slotLabel}|${res.speciesName}|${res.level}|${potSig}`;
      if (key === lastResultKeyRef.current) return;
      lastResultKeyRef.current = key;

      if (res.boxNumber && res.boxNumber !== cabinPageRef.current) {
        setCabinPage(res.boxNumber);
        cabinPageRef.current = res.boxNumber;
      }

      const now = new Date();
      const timeText = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

      if (!customSlotLabel) {
        setCabinSlotCounter((n) => n + 1);
      }

      if (autoSaveRef.current) {
        onAddScannedSpecimen(res, boxPage, slotLabel);
      }

      const alertHits = getHighPotentialBadges(res.potentials, alertGradeRef.current);
      const isGemAlert = !res.isLocked && alertHits.length > 0;
      const badgeStr = alertHits.map((b) => `${b.label.split(' ')[0]} ${b.grade}`).join(' / ');
      const alertText = isGemAlert
        ? `🚨 第${boxPage}箱 ${slotLabel} ${res.speciesName}【${badgeStr}】${
            res.hasCrown ? '未鎖定' : '無皇冠未鎖定'
          }！快上鎖防放生！`
        : '';

      if (isGemAlert) {
        setActiveAlertBanner(alertText);
      } else {
        setActiveAlertBanner('');
      }

      setScanLogs((prev) => {
        // 同箱同格位或同箱同隻個體 → 歸類更新在同一個紀錄中
        const existingIdx = prev.findIndex((item) => {
          if (item.kind !== 'cabin') return false;
          if (item.boxPage === boxPage && item.slotLabel === slotLabel) return true;
          const pSig = Object.values(item.data.potentials).join(',');
          return (
            item.boxPage === boxPage &&
            item.data.speciesName === res.speciesName &&
            item.data.level === res.level &&
            pSig === potSig
          );
        });
        let next: ScanLogItem[];
        if (existingIdx >= 0) {
          const old = prev[existingIdx] as CabinLogItem;
          const merged: CabinLogItem = {
            ...old,
            timeText,
            slotLabel,
            isGemAlert,
            repeatCount: (old.repeatCount || 1) + 1,
            data: {
              ...old.data,
              ...res,
              imageDataUrl: res.imageDataUrl || old.data.imageDataUrl,
            },
          };
          next = [merged, ...prev.filter((_, i) => i !== existingIdx)].slice(0, 60);
        } else {
          next = [
            {
              kind: 'cabin',
              id: `${Date.now()}-${Math.random()}`,
              timeText,
              boxPage,
              slotLabel,
              isGemAlert,
              repeatCount: 1,
              data: res,
            },
            ...prev.slice(0, 59),
          ];
        }
        onStatusChange?.({
          running: true,
          mode: 'cabin',
          scannedCount: next.length,
          lastText: `箱${boxPage} ${slotLabel} ${res.speciesName}${
            badgeStr ? ` [${badgeStr}]` : ''
          }${res.isLocked ? ' 🔒' : ''}`,
          alertText,
        });
        return next;
      });
    },
    [onAddScannedSpecimen, onStatusChange]
  );

  const ensureEngine = async (): Promise<WarmDexOcrEngine> => {
    if (!engineRef.current) {
      engineRef.current = new WarmDexOcrEngine();
    }
    setIsEngineWarming(true);
    try {
      await engineRef.current.ensureReady(
        lang,
        (msg, pct) => {
          setEngineMsg(msg);
          setEnginePct(pct);
        },
        ocrBackend
      );
      return engineRef.current;
    } finally {
      setIsEngineWarming(false);
    }
  };

  const startLiveScanWithMode = useCallback(
    async (targetMode: LiveScanMode) => {
      setScanMode(targetMode);
      modeRef.current = targetMode;
      lastScannedSigRef.current = null;
      pendingSigRef.current = null;
      stableTicksRef.current = 0;
      lastResultKeyRef.current = '';
      setActiveAlertBanner('');

      // 如果已經在串流中，直接無縫切換辨識模式即可！
      if (isStreaming && streamRef.current) {
        setEngineMsg(
          targetMode === 'dex'
            ? '已切換【星臨圖志連掃】！在遊戲裡一路點過奇波即可建立未滿5隻資料庫'
            : '已切換【奇波小屋連掃】！在遊戲裡點過奇波即自動建立潛能庫＋S~SSS警報'
        );
        onStatusChange?.({
          running: true,
          mode: targetMode,
          scannedCount: scanLogs.length,
          lastText: targetMode === 'dex' ? '星臨圖志待命中...' : '奇波小屋待命中...',
          alertText: '',
        });
        onToast(targetMode === 'dex' ? '已切換為星臨圖志連掃' : '已切換為奇波小屋潛能連掃');
        return;
      }

      let srcId = selectedSourceId;
      if (!srcId) {
        srcId = await refreshSources();
      }
      if (!srcId) {
        onToast('找不到可串流的視窗，請先啟動遊戲或按重新整理');
        return;
      }

      try {
        const engine = await ensureEngine();
        setEngineMsg('正在連接遊戲畫面即時串流...');

        const tryAcquire = async (id: string, bare = false) => {
          const mandatory: Record<string, unknown> = {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: id,
          };
          if (!bare) {
            mandatory.maxWidth = 3840;
            mandatory.maxHeight = 2160;
            mandatory.maxFrameRate = 10;
          }
          return navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { mandatory },
          } as unknown as MediaStreamConstraints);
        };

        let stream: MediaStream | null = null;
        let usedFallbackScreen = false;

        try {
          stream = await tryAcquire(srcId, false);
        } catch {
          // 許多 DX12 / 反外掛全螢幕無邊框遊戲（如 AzurPromilia）不允許 Chromium 單視窗擷取，
          // 自動無縫降級為「整個螢幕」DXGI Desktop Duplication（畫質 100% 清晰且不影響遊戲視窗綁定）！
          const screenSrc = sourcesRef.current.find((s) => s.isScreen);
          if (screenSrc && screenSrc.id !== srcId) {
            try {
              stream = await tryAcquire(screenSrc.id, false);
            } catch {
              stream = await tryAcquire(screenSrc.id, true);
            }
            usedFallbackScreen = true;
            setSelectedSourceId(screenSrc.id);
            selectedSourceIdRef.current = screenSrc.id;
          } else {
            stream = await tryAcquire(srcId, true);
          }
        }

        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        setTestImageUrl('');
        setIsStreaming(true);
        setEngineMsg(
          usedFallbackScreen
            ? '⚡ 已自動切換【整個螢幕 DXGI 串流】（DX12 遊戲專用），畫面已連線！'
            : targetMode === 'dex'
            ? '⚡ 星臨圖志連掃啟動！回遊戲打開圖志點過去即可（按 Alt+M 縮迷你條）'
            : '🏠 奇波小屋連掃啟動！回遊戲打開小屋逐隻點過，自動掃潛能＋防放生警報（按 Alt+M 縮迷你條）'
        );
        if (usedFallbackScreen) {
          onToast('已自動改用「整個螢幕」串流（DX12 遊戲不支援單視窗擷取），同時維持綁定遊戲視窗！');
        }
        onStatusChange?.({
          running: true,
          mode: targetMode,
          scannedCount: scanLogs.length,
          lastText: targetMode === 'dex' ? '請打開遊戲「星臨圖志」...' : '請打開遊戲「奇波小屋」...',
          alertText: '',
        });

        const canvases = getCanvases();

        loopTimerRef.current = window.setInterval(async () => {
          const video = videoRef.current;
          if (!video || video.readyState < 2 || video.videoWidth < 100) return;
          if (isScanningFrameRef.current) return;

          const activeMode = modeRef.current;
          const watchRoi =
            activeMode === 'dex' ? dexPresetRef.current.nameRoi : cabinPresetRef.current.potentialRoi;

          const curSig = computeRoiSignature(
            video,
            video.videoWidth,
            video.videoHeight,
            watchRoi,
            canvases.sigCanvas
          );

          const diffLast = diffSignatures(curSig, lastScannedSigRef.current);
          if (diffLast < 6.0) {
            pendingSigRef.current = null;
            stableTicksRef.current = 0;
            return;
          }

          const diffPending = diffSignatures(curSig, pendingSigRef.current);
          if (diffPending < 4.5) {
            stableTicksRef.current += 1;
          } else {
            pendingSigRef.current = curSig;
            stableTicksRef.current = 0;
            return;
          }

          if (stableTicksRef.current < 1) return;

          isScanningFrameRef.current = true;
          try {
            if (activeMode === 'dex') {
              const res = await engine.scanFrame(
                video,
                video.videoWidth,
                video.videoHeight,
                dexPresetRef.current,
                canvases
              );
              lastScannedSigRef.current = curSig;
              pendingSigRef.current = null;
              stableTicksRef.current = 0;
              if (res) recordDexResult(res);
            } else {
              const res = await engine.scanCabinFrame(
                video,
                video.videoWidth,
                video.videoHeight,
                cabinPresetRef.current,
                canvases
              );
              lastScannedSigRef.current = curSig;
              pendingSigRef.current = null;
              stableTicksRef.current = 0;
              if (res) recordCabinResult(res);
            }
          } catch (err) {
            console.error('Live scan error:', err);
          } finally {
            isScanningFrameRef.current = false;
          }
        }, 220);

        onToast(
          targetMode === 'dex'
            ? '⚡ 星臨圖志連掃已開啟！回遊戲點過奇波就會自動建立資料庫'
            : '🏠 奇波小屋潛能連掃已開啟！掃到無皇冠 S~SSS 會立刻警報'
        );
      } catch (err) {
        console.error(err);
        setEngineMsg(`串流啟動失敗：${err instanceof Error ? err.message : String(err)}`);
        onToast('無法串流該視窗，請確認遊戲為無邊框視窗化，或改選整個螢幕來源');
        stopLiveScan();
      }
    },
    [
      isStreaming,
      onStatusChange,
      onToast,
      recordCabinResult,
      recordDexResult,
      refreshSources,
      scanLogs.length,
      selectedSourceId,
      stopLiveScan,
    ]
  );

  // 支援從儀表板或頂部列一鍵觸發連掃
  const lastAutoTsRef = useRef<number>(0);
  useEffect(() => {
    if (autoStartRequest && autoStartRequest.ts !== lastAutoTsRef.current) {
      lastAutoTsRef.current = autoStartRequest.ts;
      startLiveScanWithMode(autoStartRequest.mode);
    }
  }, [autoStartRequest, startLiveScanWithMode]);

  // 工具函式：安全延遲（每秒檢查急停）
  const sleepCheckAbort = async (ms: number): Promise<boolean> => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (scriptAbortRef.current) return true;
      await new Promise((r) => setTimeout(r, Math.min(40, end - Date.now())));
    }
    return scriptAbortRef.current;
  };

  // 滑鼠手動移動防呆檢查（僅前景搶佔模式啟用；PostMessage / SendMessage 後台模式不搶滑鼠可自由操作電腦）
  const checkUserMovedMouse = async (): Promise<boolean> => {
    if (isBgInputMode(scriptInputMode)) return false;
    const api = window.overlayAPI;
    if (!api?.inputGetPos || !lastScriptCursorRef.current) return false;
    const cur = await api.inputGetPos();
    if (!cur.ok || typeof cur.x !== 'number' || typeof cur.y !== 'number') return false;
    const dist = Math.hypot(
      cur.x - lastScriptCursorRef.current.x,
      cur.y - lastScriptCursorRef.current.y
    );
    if (dist > 95) {
      scriptAbortRef.current = true;
      setScriptStatusText('🛑 偵測到手動移動滑鼠，已安全中止腳本！');
      onToast('🛑 偵測到手動移動滑鼠，腳本已自動停止');
      return true;
    }
    return false;
  };

  /** 👁️ 即時辨識目前遊戲所在頁面（優先使用無遮擋桌面瞬抓，不依賴視窗串流也不會被小助手視窗擋住！） */
  const detectPageNow = async () => {
    const canvases = getCanvases();
    try {
      // 1. 若有上傳靜態測試圖，直接測測試圖
      if (testImageUrl && testImgRef.current && testImgRef.current.naturalWidth > 100) {
        const info = await detectCurrentGamePage(
          testImgRef.current,
          testImgRef.current.naturalWidth,
          testImgRef.current.naturalHeight,
          canvases.sigCanvas
        );
        const msg = `${info.label}（${info.elapsedMs}ms）`;
        setDetectedPageLabel(msg);
        setScriptStatusText(`👁️ 頁面偵測：${msg}`);
        onToast(`目前測試圖畫面：${msg}`);
        return;
      }

      // 2. 優先直接擷取遊戲視窗客戶區（PrintWindow）：視窗化遊戲時不會讀到桌面或其他視窗
      if (window.overlayAPI?.captureBgWindow) {
        const g = await grabGameFrameSmart({
          gameTitle: resolveGameWindowTitle(),
          preferBgWindow: true,
          fallbackVideo: null,
        });
        if (g.frame) {
          const info = await detectCurrentGamePage(g.frame.el, g.frame.w, g.frame.h, canvases.sigCanvas);
          const warn = describeAspectWarning(g.frame.w, g.frame.h);
          const backendTag =
            g.captureBackend === 'wgc'
              ? `⚡WGC ${g.elapsedMs ?? 0}ms`
              : `🖼️PrintWindow ${g.elapsedMs ?? 0}ms`;
          setCaptureBackendBadge(backendTag);
          const msg = `${info.label}（${info.elapsedMs}ms）`;
          setDetectedPageLabel(msg);
          setScriptStatusText(`👁️ 頁面偵測：${msg}｜${backendTag}${warn ? `｜⚠️ ${warn}` : ''}`);
          onToast(`目前遊戲畫面：${msg}（${backendTag}）`);
          return;
        }
      }

      // 3. 備援：grabSource({ hideOverlay: true }) 瞬隱覆蓋層抓全螢幕，再裁成遊戲客戶區
      if (window.overlayAPI?.grabSource) {
        setScriptStatusText('👁️ 正在擷取無遮擋遊戲畫面辨識頁面...');
        const cap = await window.overlayAPI.grabSource({ hideOverlay: true });
        if (cap.ok && cap.dataUrl) {
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const im = new Image();
            im.onload = () => resolve(im);
            im.onerror = () => reject(new Error('擷取畫面解碼失敗'));
            im.src = cap.dataUrl!;
          });
          const f = await cropFrameToGameClient(
            { el: img, w: img.naturalWidth, h: img.naturalHeight },
            'screen',
            resolveGameWindowTitle()
          );
          const info = await detectCurrentGamePage(f.el, f.w, f.h, canvases.sigCanvas);
          const msg = `${info.label}（${info.elapsedMs}ms）`;
          setDetectedPageLabel(msg);
          setScriptStatusText(`👁️ 頁面偵測：${msg}`);
          onToast(`目前遊戲畫面：${msg}`);
          return;
        }
      }

      // 4. 備援：使用即時視訊串流
      if (!isStreaming) {
        await startLiveScanWithMode(scanMode);
      }
      if (await waitForVideoReady(2500)) {
        const v = videoRef.current!;
        const f = await cropFrameToGameClient(
          { el: v, w: v.videoWidth, h: v.videoHeight },
          getStreamSpace(),
          resolveGameWindowTitle()
        );
        const info = await detectCurrentGamePage(f.el, f.w, f.h, canvases.sigCanvas);
        const msg = `${info.label}（${info.elapsedMs}ms）`;
        setDetectedPageLabel(msg);
        setScriptStatusText(`👁️ 頁面偵測：${msg}`);
        onToast(`目前遊戲畫面：${msg}`);
        return;
      }
      onToast('找不到遊戲畫面，請確認遊戲沒有最小化');
    } catch (err) {
      const msg = `⚠️ 頁面偵測失敗：${err instanceof Error ? err.message : String(err)}`;
      setScriptStatusText(msg);
      onToast(msg);
    }
  };

  // 等待視訊串流解碼出第一幀（最多 3.5 秒），避免剛開啟串流時 videoWidth 還是 0 就直接卡住或失敗
  const waitForVideoReady = async (maxWaitMs = 3500): Promise<boolean> => {
    const end = Date.now() + maxWaitMs;
    while (Date.now() < end) {
      if (scriptAbortRef.current) return false;
      const v = videoRef.current;
      if (v && v.readyState >= 2 && v.videoWidth > 100) return true;
      await new Promise((r) => setTimeout(r, 80));
    }
    const v = videoRef.current;
    return Boolean(v && v.readyState >= 2 && v.videoWidth > 100);
  };

  /** 🧭 一鍵跨頁導航到任意指定地點（不限目前頁面） */
  const runNavigateOnly = async (target: NavTargetId, customText?: string) => {
    const api = window.overlayAPI;
    if (!api?.inputClickPct || !api?.inputKeyTap) {
      onToast('跨頁導航需在桌面版 (.exe) 使用');
      return;
    }
    if (isScriptRunningRef.current) {
      scriptAbortRef.current = true;
      setScriptStatusText('🛑 正在停止導航...');
      return;
    }
    if (target === 'custom_text' && !(customText || '').trim()) {
      onToast('請先輸入要透過 OCR 尋找並點擊的按鈕名稱');
      return;
    }

    scriptAbortRef.current = false;
    lastScriptCursorRef.current = null;
    isScriptRunningRef.current = true;
    setIsScriptRunning(true);
    setScriptStatusText('🧭 正在啟動遊戲畫面串流與輸入引擎...');
    let openedFallbackStream = false;
    const bgMode = isBgInputMode(scriptInputMode);

    try {
      const bgProbe = bgMode ? await getNavFrame() : null;
      if (!bgProbe) {
        openedFallbackStream = !streamRef.current;
        await startLiveScanWithMode(target === 'cabin' ? 'cabin' : 'dex');
        if (loopTimerRef.current) {
          window.clearInterval(loopTimerRef.current);
          loopTimerRef.current = null;
        }
        const videoReady = await waitForVideoReady(3500);
        const fallbackProbe = videoReady ? null : await getNavFrame();
        if (!videoReady && !fallbackProbe) {
          const msg = '⚠️ 無法取得遊戲畫面，請確認《藍色星原》已開啟且未最小化';
          setScriptStatusText(msg);
          onToast(msg);
          return;
        }
      }

      if (api.inputSetMode) {
        const modeRes = await api.inputSetMode({ mode: scriptInputMode });
        if (!modeRes.ok) {
          const msg = `⚠️ 輸入引擎啟動失敗：${modeRes.error || '未知錯誤'}`;
          setScriptStatusText(msg);
          onToast(msg);
          return;
        }
      }
      const gameTitle = resolveGameWindowTitle();
      if (api.inputBindWindow) {
        await api.inputBindWindow({
          title: gameTitle,
          focus: !bgMode,
        });
      }
      // getNavFrame 一律回傳遊戲客戶區畫面，因此導航點擊一律採 client 座標系（視窗化／全螢幕／背景皆精準）
      await api.inputSetSpace?.({ space: 'client' });
      await api.setCaptureInvisible?.(true);

      if (!bgMode) {
        api.toggleMini?.(true);
        await sleepCheckAbort(280);
      }

      const canvases = getCanvases();
      const navRes = await navigateToTargetPage({
        target,
        customText,
        getFrame: getNavFrame,
        scratchCanvas: canvases.sigCanvas,
        isAborted: () => scriptAbortRef.current,
        sleepCheckAbort,
        checkUserMovedMouse,
        onRecordCursor: (x, y) => {
          lastScriptCursorRef.current = { x, y };
        },
        onStatus: (msg) => {
          setScriptStatusText(msg);
          onStatusChange?.({
            running: true,
            mode: target === 'cabin' ? 'cabin' : 'dex',
            scannedCount: scanLogs.length,
            lastText: msg,
            alertText: '',
          });
        },
      });
      setScriptStatusText(navRes.message);
      setDetectedPageLabel(navRes.finalPage);
      onToast(navRes.message);
    } catch (err) {
      const msg = `⚠️ 導航發生錯誤：${err instanceof Error ? err.message : String(err)}`;
      setScriptStatusText(msg);
      onToast(msg);
    } finally {
      isScriptRunningRef.current = false;
      setIsScriptRunning(false);
      if (!bgMode) {
        api.toggleMini?.(false);
      }
      if (openedFallbackStream && streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        if (videoRef.current) {
          try { videoRef.current.pause(); } catch {}
          videoRef.current.srcObject = null;
        }
        setIsStreaming(false);
      }
      window.overlayAPI?.releaseBgCapture?.().catch(() => {});
      onStatusChange?.({
        running: Boolean(streamRef.current),
        mode: modeRef.current,
        scannedCount: scanLogs.length,
        lastText: '',
        alertText: '',
      });
    }
  };

  // 🤖 啟動腳本自動連掃（支援跨頁自動導航 & 星臨圖志→奇波小屋全自動串聯！）
  const startAutoScript = async (targetMode: LiveScanMode | 'both') => {
    const api = window.overlayAPI;
    if (!api?.inputClickPct || !api?.inputDragPct || !api?.inputWheelPct) {
      onToast('腳本自動點擊僅支援桌面版（請由 藍原小助手.exe 開啟）');
      return;
    }
    if (isScriptRunningRef.current) {
      scriptAbortRef.current = true;
      setScriptStatusText('🛑 正在停止腳本連掃...');
      return;
    }

    const initialMode: LiveScanMode = targetMode === 'cabin' ? 'cabin' : 'dex';
    scriptAbortRef.current = false;
    lastScriptCursorRef.current = null;
    isScriptRunningRef.current = true;
    setIsScriptRunning(true);
    setScriptStatusText('🤖 正在連接遊戲畫面與預熱輸入引擎...');
    // 立即通知主框架暫停背景自動監看，避免連掃與背景監看同時點擊同一顆鎖頭（鎖了又解！）
    onStatusChange?.({
      running: true,
      mode: initialMode,
      scannedCount: scanLogs.length,
      lastText: '🤖 正在啟動自動連掃...',
      alertText: '',
    });
    let completedNormally = false;

    try {
      const bgMode = isBgInputMode(scriptInputMode);
      // 優先嘗試背景 PrintWindow 擷取 + 預熱 OCR；背景模式下若直接抓得到遊戲畫面，完全不需啟動桌面串流也不需切換視窗！
      if (!engineRef.current) {
        await ensureEngine();
      }
      const bgDirectProbe = bgMode ? await getNavFrame() : null;
      if (!bgDirectProbe) {
        await startLiveScanWithMode(initialMode);
        if (loopTimerRef.current) {
          window.clearInterval(loopTimerRef.current);
          loopTimerRef.current = null;
        }
        const videoReady = await waitForVideoReady(3500);
        if (!engineRef.current) {
          await ensureEngine();
        }
        const bgFallbackProbe = videoReady ? null : await getNavFrame();
        if ((!videoReady && !bgFallbackProbe) || !engineRef.current) {
          const msg = '⚠️ 無法取得遊戲畫面，請確認《藍色星原》已開啟且勿最小化（可用其他視窗蓋住）';
          setScriptStatusText(msg);
          onToast(msg);
          return;
        }
      }

      // 設定仿 MAA Win32 輸入模式（Seize / PostMessage 後台 / PostMessage+游標）
      if (api.inputSetMode) {
        const modeRes = await api.inputSetMode({ mode: scriptInputMode });
        if (!modeRes.ok) {
          const msg = `⚠️ 輸入輔助引擎啟動失敗：${modeRes.error || '未知錯誤'}`;
          setScriptStatusText(msg);
          onToast(msg);
          return;
        }
        if (modeRes.isAdmin === false) {
          onToast('提示：目前非管理員權限，若遊戲無反應請雙擊「藍原小助手.exe」以管理員啟動');
        }
      }

      // 綁定實際遊戲視窗客戶區座標（即使畫面串流降級為整個螢幕，輸入仍精準綁定遊戲視窗 HWND！）
      const gameTitle = resolveGameWindowTitle();
      if (api.inputBindWindow) {
        const bindRes = await api.inputBindWindow({
          title: gameTitle,
          focus: !isBgInputMode(scriptInputMode),
        });
        if (bindRes.ok && bindRes.bound) {
          onToast(
            `已綁定遊戲視窗 ${bindRes.windowTitle || gameTitle} (${bindRes.width}×${bindRes.height})`
          );
        } else {
          onToast('未找到遊戲視窗，將以主螢幕座標執行');
        }
      }
      // 腳本內所有座標（導航、底部卡片、棲息地/訊息分頁、拖曳翻頁）皆以遊戲客戶區 0..1 計算
      await api.inputSetSpace?.({ space: 'client' });
      // 掃描期間啟用 WDA_EXCLUDEFROMCAPTURE，確保迷你 HUD 絕不會遮擋左上標題或底部卡片
      await api.setCaptureInvisible?.(true);

      const modeTitle =
        targetMode === 'both'
          ? '星臨圖志 → 奇波小屋全自動'
          : targetMode === 'dex'
          ? '星臨圖志'
          : '奇波小屋';

      // 前景模式才需要 3 秒倒數並縮成迷你 HUD；背景模式直接開始（不搶焦點、不干擾目前工作視窗）
      if (!bgMode) {
        for (let sec = 3; sec >= 1; sec--) {
          setScriptStatusText(`🤖 ${sec} 秒後開始【${modeTitle}】前景自動連掃（按 F10 或甩動滑鼠急停）...`);
          onStatusChange?.({
            running: true,
            mode: initialMode,
            scannedCount: scanLogs.length,
            lastText: `🤖 ${sec} 秒後自動連掃（F10 急停）...`,
            alertText: '',
          });
          if (await sleepCheckAbort(1000)) {
            return;
          }
        }
        api.toggleMini?.(true);
        if (api.inputBindWindow) {
          await api.inputBindWindow({ title: gameTitle, focus: true });
        }
        await sleepCheckAbort(300);
      } else {
        setScriptStatusText(
          `🌙 後台連掃啟動【${modeTitle}】（已鎖定 ${KIBO_DEX_CATALOG.length} 隻固定圖鑑・只掃 ID 與未捕獲數・按 F10 停止）`
        );
        onStatusChange?.({
          running: true,
          mode: initialMode,
          scannedCount: scanLogs.length,
          lastText: `🌙 後台連掃中（F10 停止）`,
          alertText: '',
        });
      }

      const engine = engineRef.current || (await ensureEngine());
      const canvases = getCanvases();

      const ensureNavigatedTo = async (navDest: NavTargetId, label: string): Promise<boolean> => {
        if (!autoNavEnabled && targetMode !== 'both') return true;
        const navRes = await navigateToTargetPage({
          target: navDest,
          getFrame: getNavFrame,
          scratchCanvas: canvases.sigCanvas,
          isAborted: () => scriptAbortRef.current,
          sleepCheckAbort,
          checkUserMovedMouse,
          onRecordCursor: (x, y) => {
            lastScriptCursorRef.current = { x, y };
          },
          onStatus: (msg) => {
            setScriptStatusText(msg);
            onStatusChange?.({
              running: true,
              mode: navDest === 'cabin' ? 'cabin' : 'dex',
              scannedCount: scanLogs.length,
              lastText: msg,
              alertText: '',
            });
          },
        });
        if (!navRes.ok) {
          setScriptStatusText(`⚠️ 無法自動前往「${label}」：${navRes.message}`);
          onToast(`⚠️ 自動導航未抵達「${label}」：${navRes.message}`);
          return false;
        }
        setScriptStatusText(`${navRes.message}，立即開始掃描...`);
        await sleepCheckAbort(750);
        return true;
      };

      const stages: LiveScanMode[] = targetMode === 'both' ? ['dex', 'cabin'] : [targetMode];

      for (const stage of stages) {
        if (scriptAbortRef.current) break;
        setScanMode(stage);
        modeRef.current = stage;

        if (stage === 'dex') {
          const arrived = await ensureNavigatedTo('dex_detail', '星臨圖志詳情');
          if (!arrived || scriptAbortRef.current) break;

          // ⚡ 動態偵測底部滑動列每一張完整卡片的精準中心 X ＋ 序列修補 NO.X ＋ 閉環驗證切換與棲息地分頁！
          const cardY = 0.885;
          const seenDexSet = new Set<string>();
          let currentDisplayedDexNo = '';
          let emptyRounds = 0;
          let totalProcessed = 0;
          // 全程改用純滑鼠滾輪捲動底部卡片（完全不觸發拖曳，從根本消除 Unity ScrollRect 回拉！），首輪自動校準方向
          let dexWheelSign: -1 | 1 = -1;
          let dexWheelCalibrated = false;

          for (let round = 0; round < scriptRounds; round++) {
          if (scriptAbortRef.current) break;

          const startFrame = await getNavFrame();
          if (!startFrame) break;

          // 動態找本畫面下方所有完整可見卡片（含彩色已獲取 & 黑影未獲取；已排除邊緣半截卡片）
          const visibleCards = await engine.readBottomStripCards(
            startFrame.el,
            startFrame.w,
            startFrame.h,
            canvases
          );

          // 若動態偵測沒抓到，退回預設 7 個點位
          const cardsToRun =
            visibleCards.length > 0
              ? visibleCards
              : [0.218, 0.304, 0.39, 0.476, 0.562, 0.648, 0.734].map((cx) => ({
                  centerX: cx,
                  isUnlocked: true,
                  cyanRatio: 0.2,
                  dexNo: undefined,
                  thumbnailUrl: undefined,
                }));

          let newInThisRound = 0;

          for (let i = 0; i < cardsToRun.length; i++) {
            if (scriptAbortRef.current) break;
            const card = cardsToRun[i];

            // 1. 若為「未獲取黑影」→ 優先對照 204 隻固定圖鑑建檔為 0/5（若為新奇波 NO.1~NO.350 亦合法收錄，零點擊！）
            if (!card.isUnlocked) {
              const cat = card.dexNo ? lookupKiboCatalog(card.dexNo) : null;
              const fallbackMatch = !cat && card.dexNo ? card.dexNo.match(/^NO\.(\d{1,3})([A-F]?)$/) : null;
              const fallbackNum = fallbackMatch ? parseInt(fallbackMatch[1], 10) : 0;
              const validDexNo = cat
                ? cat.dexNo
                : fallbackNum >= 1 && fallbackNum <= 350
                ? card.dexNo!
                : '';
              const validName = cat
                ? cat.name
                : validDexNo
                ? getCatalogKiboName(validDexNo)
                : '';
              if (validDexNo && !seenDexSet.has(validDexNo)) {
                seenDexSet.add(validDexNo);
                newInThisRound++;
                totalProcessed++;
                lastResultKeyRef.current = '';
                recordDexResult({
                  dexNo: validDexNo,
                  name: validName,
                  remainingRewards: 5,
                  capturedCount: 0,
                  hasOrangePill: true,
                  orangeRatio: 1,
                  imageDataUrl: card.thumbnailUrl,
                  rawNameText: validDexNo,
                  rawRewardText: '未獲取黑影 (0/5)',
                  elapsedMs: 15,
                });
                setScriptStatusText(`🤖 第 ${round + 1} 輪：已記錄未獲取 ${validDexNo} ${validName}（0/5・還差5隻）`);
              }
              continue;
            }

            // 2. 已獲取的彩色奇波：若該編號已掃過則略過
            if (card.dexNo && seenDexSet.has(card.dexNo)) {
              continue;
            }

            if (await checkUserMovedMouse()) break;

            // 閉環驗證點擊：先記住點擊前名稱區指紋，點完若沒變化自動補點一次（第一輪首張若原本已選中則不浪費補點）
            const fPreClick = await getNavFrame();
            const sigPreClick = fPreClick
              ? computeRoiSignature(
                  fPreClick.el,
                  fPreClick.w,
                  fPreClick.h,
                  dexPresetRef.current.nameRoi,
                  canvases.sigCanvas
                )
              : null;

            const clickRes = await api.inputClickPct({ rx: card.centerX, ry: cardY });
            if (clickRes.ok && typeof clickRes.x === 'number' && typeof clickRes.y === 'number') {
              lastScriptCursorRef.current = { x: clickRes.x, y: clickRes.y };
            }

            const jitter = Math.round((Math.random() - 0.5) * 90);
            if (await sleepCheckAbort(Math.max(500, scriptDelayMs + jitter))) break;

            const shouldExpectSwitch =
              Boolean(sigPreClick) &&
              !(round === 0 && i === 0) &&
              (!card.dexNo || card.dexNo !== currentDisplayedDexNo);

            if (shouldExpectSwitch && sigPreClick) {
              const fPostClick = await getNavFrame();
              if (fPostClick) {
                const sigPostClick = computeRoiSignature(
                  fPostClick.el,
                  fPostClick.w,
                  fPostClick.h,
                  dexPresetRef.current.nameRoi,
                  canvases.sigCanvas
                );
                if (diffSignatures(sigPreClick, sigPostClick) < 3.5) {
                  const retryClick = await api.inputClickPct({ rx: card.centerX, ry: cardY });
                  if (
                    retryClick.ok &&
                    typeof retryClick.x === 'number' &&
                    typeof retryClick.y === 'number'
                  ) {
                    lastScriptCursorRef.current = { x: retryClick.x, y: retryClick.y };
                  }
                  if (await sleepCheckAbort(600)) break;
                }
              }
            }

            let scanFrameData = await getNavFrame();
            if (scanFrameData) {
              lastResultKeyRef.current = '';
              let res = await engine.scanFrame(
                scanFrameData.el,
                scanFrameData.w,
                scanFrameData.h,
                dexPresetRef.current,
                canvases,
                { knownDexNo: card.dexNo }
              );
              // 若切換動畫剛結束首幀沒讀到標題，等 480ms 重讀一次避免漏掃
              if (!res && !scriptAbortRef.current) {
                if (await sleepCheckAbort(480)) break;
                scanFrameData = await getNavFrame();
                if (scanFrameData) {
                  res = await engine.scanFrame(
                    scanFrameData.el,
                    scanFrameData.w,
                    scanFrameData.h,
                    dexPresetRef.current,
                    canvases,
                    { knownDexNo: card.dexNo }
                  );
                }
              }

              if (res) {
                let enriched = res;
                // 若底部卡片讀出精準 NO.X 而標題沒讀到 NO.，以卡片編號補齊
                if (enriched.dexNo === 'NO.---' && card.dexNo) {
                  enriched = { ...enriched, dexNo: card.dexNo };
                }
                if (enriched.dexNo !== 'NO.---') {
                  currentDisplayedDexNo = enriched.dexNo;
                }

                // 若勾選「同時切換棲息地分頁」，閉環驗證切換到「棲息地」(0.568, 0.048) 抓取地區與地圖截圖，再閉環驗證切回「訊息」(0.430, 0.048)
                if (scanHabitatToo && !scriptAbortRef.current) {
                  const habClick = await api.inputClickPct({ rx: 0.568, ry: 0.048 });
                  if (habClick.ok && typeof habClick.x === 'number' && typeof habClick.y === 'number') {
                    lastScriptCursorRef.current = { x: habClick.x, y: habClick.y };
                  }
                  if (!(await sleepCheckAbort(420))) {
                    let fHab = await getNavFrame();
                    // 驗證真的切到「棲息地」分頁，若沒切到自動補點一次
                    if (fHab) {
                      const tabState = detectDexDetailTabsVisual(fHab.el, fHab.w, fHab.h, canvases.sigCanvas);
                      if (tabState.hasTabs && tabState.activeTab !== 'habitat') {
                        const retryHab = await api.inputClickPct({ rx: 0.568, ry: 0.048 });
                        if (retryHab.ok && typeof retryHab.x === 'number' && typeof retryHab.y === 'number') {
                          lastScriptCursorRef.current = { x: retryHab.x, y: retryHab.y };
                        }
                        await sleepCheckAbort(380);
                        fHab = await getNavFrame();
                      }
                    }

                    if (fHab) {
                      const hab = await engine.scanHabitatTab(
                        fHab.el,
                        fHab.w,
                        fHab.h,
                        canvases.nameCanvas
                      );
                      enriched = {
                        ...enriched,
                        region: hab.region || enriched.region,
                        habitatDetails: hab.habitatDetails,
                        habitatImageDataUrl: hab.habitatImageDataUrl,
                      };
                    }

                    // 切回「訊息」分頁並驗證真的回到訊息頁（避免卡在棲息地頁導致後面全部掃不到！）
                    const infoClick = await api.inputClickPct({ rx: 0.43, ry: 0.048 });
                    if (infoClick.ok && typeof infoClick.x === 'number' && typeof infoClick.y === 'number') {
                      lastScriptCursorRef.current = { x: infoClick.x, y: infoClick.y };
                    }
                    await sleepCheckAbort(320);
                    const fBack = await getNavFrame();
                    if (fBack) {
                      const backTab = detectDexDetailTabsVisual(fBack.el, fBack.w, fBack.h, canvases.sigCanvas);
                      if (backTab.hasTabs && backTab.activeTab !== 'info') {
                        const retryInfo = await api.inputClickPct({ rx: 0.43, ry: 0.048 });
                        if (retryInfo.ok && typeof retryInfo.x === 'number' && typeof retryInfo.y === 'number') {
                          lastScriptCursorRef.current = { x: retryInfo.x, y: retryInfo.y };
                        }
                        await sleepCheckAbort(320);
                      }
                    }
                  }
                }

                recordDexResult(enriched);
                const idKey = enriched.dexNo !== 'NO.---' ? enriched.dexNo : enriched.name;
                if (!seenDexSet.has(idKey)) {
                  newInThisRound++;
                  totalProcessed++;
                }
                seenDexSet.add(idKey);
                if (card.dexNo) seenDexSet.add(card.dexNo);

                setScriptStatusText(
                  `🤖 第 ${round + 1}/${scriptRounds} 輪（累計 ${totalProcessed} 隻）：${enriched.dexNo} ${enriched.name} → ${
                    enriched.remainingRewards === 0 ? '已滿5隻' : `還差${enriched.remainingRewards}隻`
                  }${enriched.region ? `・📍${enriched.region}` : ''}`
                );
              }
            }
          }

          if (newInThisRound === 0) {
            emptyRounds++;
          } else {
            emptyRounds = 0;
          }

          if (emptyRounds >= 2) {
            setScriptStatusText(
              targetMode === 'both'
                ? `✅ 星臨圖志完成（共 ${totalProcessed} 隻），即將跨頁前往奇波小屋...`
                : `✅ 已掃描至星臨圖志結尾（共處理 ${totalProcessed} 隻），自動結束！`
            );
            onToast(`✅ 星臨圖志連掃完成，共收錄 ${totalProcessed} 隻奇波！`);
            break;
          }

          if (scriptAbortRef.current || round === scriptRounds - 1) break;
          if (await checkUserMovedMouse()) break;

          // 改用純滑鼠滾輪捲動底部卡片列表（零拖曳、零按住左鍵，徹底根除 Unity ScrollRect 回拉問題！）
          // 並於第一輪透過底部卡片編號自動驗證滾輪方向（-1 或 +1），確保往較大編號前進！
          const stripRoi = { x: 0.18, y: 0.82, w: 0.62, h: 0.13 };
          const dexNoToOrder = (no?: string): number => {
            if (!no) return -1;
            const m = no.toUpperCase().match(/(\d{1,3})([A-F]?)/);
            if (!m) return -1;
            const base = parseInt(m[1], 10);
            const suf = m[2] ? (m[2].charCodeAt(0) - 64) * 0.05 : 0;
            return base + suf;
          };
          const measureStrip = (cards: { dexNo?: string }[]) => {
            const vals = cards.map((c) => dexNoToOrder(c.dexNo)).filter((v) => v > 0);
            if (vals.length === 0) return { count: 0, min: -1, max: -1 };
            return { count: vals.length, min: Math.min(...vals), max: Math.max(...vals) };
          };

          const beforeRange = measureStrip(cardsToRun);
          const fBeforeWheel = await getNavFrame();
          const sigBeforeWheel = fBeforeWheel
            ? computeRoiSignature(
                fBeforeWheel.el,
                fBeforeWheel.w,
                fBeforeWheel.h,
                stripRoi,
                canvases.sigCanvas
              )
            : null;

          const sendWheelAndCheck = async (notches: number, sign: -1 | 1) => {
            if (!api.inputWheelPct) return { movedForward: false, movedAny: false };
            const wRes = await api.inputWheelPct({
              rx: 0.5,
              ry: cardY,
              delta: sign * notches * 120,
            });
            if (wRes.ok && typeof wRes.x === 'number' && typeof wRes.y === 'number') {
              lastScriptCursorRef.current = { x: wRes.x, y: wRes.y };
            }
            if (await sleepCheckAbort(580)) return { movedForward: false, movedAny: false };

            const fNow = await getNavFrame();
            if (!fNow) return { movedForward: false, movedAny: false };
            const afterCards = await engine.readBottomStripCards(fNow.el, fNow.w, fNow.h, canvases);
            const afterRange = measureStrip(afterCards);
            if (beforeRange.count >= 2 && afterRange.count >= 2) {
              if (afterRange.max > beforeRange.max + 0.01 || afterRange.min > beforeRange.min + 0.01) {
                return { movedForward: true, movedAny: true };
              }
              if (afterRange.max < beforeRange.max - 0.01 || afterRange.min < beforeRange.min - 0.01) {
                return { movedForward: false, movedAny: true };
              }
              return { movedForward: false, movedAny: false };
            }
            if (sigBeforeWheel) {
              const sigAfter = computeRoiSignature(
                fNow.el,
                fNow.w,
                fNow.h,
                stripRoi,
                canvases.sigCanvas
              );
              const diff = diffSignatures(sigBeforeWheel, sigAfter);
              return { movedForward: diff >= 5.0, movedAny: diff >= 5.0 };
            }
            return { movedForward: true, movedAny: true };
          };

          setScriptStatusText(`🤖 使用滑鼠滾輪往後捲動底部圖志列表（準備第 ${round + 2} 輪）...`);
          let wheelCheck = await sendWheelAndCheck(5, dexWheelSign);

          if (wheelCheck.movedForward) {
            dexWheelCalibrated = true;
          } else if (!dexWheelCalibrated && !scriptAbortRef.current) {
            // 首輪若方向相反或未前進，自動反轉滾輪方向再試一次並鎖定正確方向！
            const flippedSign: -1 | 1 = dexWheelSign === -1 ? 1 : -1;
            setScriptStatusText('🤖 自動校準圖志滾輪方向中...');
            const flipNotches = wheelCheck.movedAny ? 8 : 6;
            const flipCheck = await sendWheelAndCheck(flipNotches, flippedSign);
            if (flipCheck.movedForward) {
              dexWheelSign = flippedSign;
              dexWheelCalibrated = true;
              wheelCheck = flipCheck;
            }
          } else if (dexWheelCalibrated && !wheelCheck.movedForward && !scriptAbortRef.current) {
            // 若遊戲靈敏度偏低導致 5 格沒跨出新卡片，補捲 4 格
            wheelCheck = await sendWheelAndCheck(4, dexWheelSign);
          }

          if (!wheelCheck.movedForward && !wheelCheck.movedAny && round === 0 && !scriptAbortRef.current) {
            setScriptStatusText(
              '⚠️ 底部列表未捲動！請確認已以系統管理員啟動「藍原小助手.exe」，且游標區域未被其他視窗擋住'
            );
            onToast('⚠️ 偵測到滾輪未生效，請確認管理員權限或改用 Seize 模式！');
          }
        }
      } else {
        const arrivedCabin = await ensureNavigatedTo('cabin', '奇波小屋');
        if (!arrivedCabin || scriptAbortRef.current) break;

        // 🏠 奇波小屋全部箱子 6×5 網格自動連掃（免點空格 ＋ 免點已鎖格 ＋ 點擊閉環重試 ＋ S~SSS 自動上鎖並驗證變金鎖 ＋ 自動繞回起始箱結束）
        const { cols, rows, x1, x2, y1, y2, nextBtnX, nextBtnY } = cabinGrid;
        const maxBoxes = Math.max(scriptRounds, 30);
        const detailPanelRoi = { x: 0.59, y: 0.13, w: 0.23, h: 0.43 };
        let curPage = cabinPageRef.current;
        let startBoxNum: number | null = null;
        const visitedBoxes = new Set<number>();
        let totalBoxesScanned = 0;
        let totalCabinScanned = 0;
        let totalSkippedLocked = 0;
        let totalAutoLocked = 0;
        let totalAutoUnlocked = 0;
        let clickedAnySlotYet = false;
        const effectiveUnlockActive =
          autoUnlockEnabled || (autoUnlockIgnored && ignoreLockList.length > 0);
        const unlockOnlyMode = effectiveUnlockActive && !autoLockGem && !autoLockRare && !keepShinyVariant;
        const parseSpeciesTokens = (arr: string[]) =>
          arr
            .map((s) => s.trim())
            .filter(Boolean)
            .map((tok) => {
              const cat = resolveCatalogEntry(tok, tok);
              return {
                raw: tok.replace(/\s+/g, ''),
                dexNo: cat?.dexNo || '',
                name: cat?.name || tok.replace(/\s+/g, ''),
              };
            });
        const parsedIgnoreTargets = parseSpeciesTokens(ignoreLockList);
        const parsedUnlockTargets = parseSpeciesTokens(
          unlockTargetInput.split(/[,，、;\n]+/)
        );
        const mergedCustomRareNames = [
          ...customRareList,
          ...customRareInput.split(/[,，、;\n]+/),
        ]
          .map((s) => s.trim())
          .filter(Boolean);

        /** 快速讀取左下「01 奇波小屋」箱號，確保整箱都已鎖時也能精準判斷是否繞回起始箱 */
        const readCurrentBoxNumber = async (): Promise<number | null> => {
          const f = await getNavFrame();
          if (!f || !window.overlayAPI?.winOcrRecognize) return null;
          const bRoi = cabinPresetRef.current.boxTitleRoi || DEFAULT_CABIN_PRESET.boxTitleRoi;
          const c = canvases.nameCanvas;
          const sx = Math.max(0, Math.round(bRoi.x * f.w));
          const sy = Math.max(0, Math.round(bRoi.y * f.h));
          const sw = Math.max(12, Math.round(bRoi.w * f.w));
          const sh = Math.max(12, Math.round(bRoi.h * f.h));
          c.width = sw * 2 + 24;
          c.height = sh * 2 + 24;
          const ctx = c.getContext('2d');
          if (!ctx) return null;
          ctx.fillStyle = '#f5f6f5';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(f.el, sx, sy, sw, sh, 12, 12, sw * 2, sh * 2);
          const ocr = await window.overlayAPI.winOcrRecognize({
            dataUrl: c.toDataURL('image/png'),
            lang: 'zh-Hant',
            withBoxes: false,
          });
          if (!ocr.ok || !ocr.text) return null;
          const bm = ocr.text.match(/(\d{1,2})/);
          return bm ? parseInt(bm[1], 10) : null;
        };

        for (let pageStep = 0; pageStep < maxBoxes; pageStep++) {
          if (scriptAbortRef.current) break;

          const detectedBox = await readCurrentBoxNumber();
          if (detectedBox !== null) {
            if (startBoxNum === null) {
              startBoxNum = detectedBox;
            } else if (pageStep > 0 && (detectedBox === startBoxNum || visitedBoxes.has(detectedBox))) {
              const doneMsg = `✅ 已繞回第 ${detectedBox} 箱，全部 ${totalBoxesScanned} 箱奇波小屋掃描完成（檢查 ${totalCabinScanned} 隻、跳過 ${totalSkippedLocked} 隻、自動上鎖 ${totalAutoLocked} 隻${
                totalAutoUnlocked > 0 ? `、自動解鎖 ${totalAutoUnlocked} 隻` : ''
              }）！`;
              setScriptStatusText(doneMsg);
              onToast(doneMsg);
              break;
            }
            curPage = detectedBox;
            visitedBoxes.add(detectedBox);
          }

          setCabinPage(curPage);
          cabinPageRef.current = curPage;
          totalBoxesScanned++;
          let scannedInBox = 0;
          let skippedLockedInBox = 0;

          // 預抓本箱畫面並立即同步預算出 30 格佔用／已鎖／閃光狀態（避免後續 getNavFrame 共用 clientCropCanvas 覆蓋 boxFrame！）
          const boxFrame = await getNavFrame();
          const preSlots: { occupied: boolean; locked: boolean; sparkle: boolean }[][] = [];
          if (boxFrame) {
            for (let rr = 0; rr < rows; rr++) {
              const rowArr: { occupied: boolean; locked: boolean; sparkle: boolean }[] = [];
              for (let cc = 0; cc < cols; cc++) {
                const prx = cols > 1 ? x1 + ((x2 - x1) * cc) / (cols - 1) : (x1 + x2) / 2;
                const pry = rows > 1 ? y1 + ((y2 - y1) * rr) / (rows - 1) : (y1 + y2) / 2;
                const occ = isCabinSlotOccupied(boxFrame.el, boxFrame.w, boxFrame.h, prx, pry, canvases.pillCanvas);
                const lck = occ
                  ? isCabinSlotLockedOnGrid(boxFrame.el, boxFrame.w, boxFrame.h, prx, pry, canvases.pillCanvas)
                  : false;
                const spk = occ
                  ? detectCabinSlotShinySparkle(boxFrame.el, boxFrame.w, boxFrame.h, prx, pry, canvases.pillCanvas)
                  : false;
                rowArr.push({ occupied: occ, locked: lck, sparkle: spk });
              }
              preSlots.push(rowArr);
            }
          }

          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              if (scriptAbortRef.current) break;
              if (await checkUserMovedMouse()) break;

              const rx = cols > 1 ? x1 + ((x2 - x1) * c) / (cols - 1) : (x1 + x2) / 2;
              const ry = rows > 1 ? y1 + ((y2 - y1) * r) / (rows - 1) : (y1 + y2) / 2;

              // 1. 實機校準空格偵測與智慧跳過（使用預計算快照，免受後續畫布覆寫）
              const snap = preSlots[r]?.[c];
              let slotHasSparkle = false;
              if (snap) {
                if (!snap.occupied) continue;
                slotHasSparkle = snap.sparkle;
                if (!effectiveUnlockActive && skipLockedCabinSlots && snap.locked) {
                  skippedLockedInBox++;
                  totalSkippedLocked++;
                  continue;
                }
                if (unlockOnlyMode && !snap.locked) {
                  skippedLockedInBox++;
                  totalSkippedLocked++;
                  continue;
                }
              }

              // 3. 閉環驗證點擊：記住點擊前右側雷達+名牌指紋，點擊後若未切換自動補點一次
              const fBeforeClick = await getNavFrame();
              const sigBeforeClick = fBeforeClick
                ? computeRoiSignature(
                    fBeforeClick.el,
                    fBeforeClick.w,
                    fBeforeClick.h,
                    detailPanelRoi,
                    canvases.sigCanvas
                  )
                : null;

              const clickRes = await api.inputClickPct({ rx, ry });
              if (clickRes.ok && typeof clickRes.x === 'number' && typeof clickRes.y === 'number') {
                lastScriptCursorRef.current = { x: clickRes.x, y: clickRes.y };
              }

              const jitter = Math.round((Math.random() - 0.5) * 80);
              if (await sleepCheckAbort(Math.max(460, scriptDelayMs + jitter))) break;

              let cabinFrame = await getNavFrame();
              if (clickedAnySlotYet && sigBeforeClick && cabinFrame) {
                const sigAfterClick = computeRoiSignature(
                  cabinFrame.el,
                  cabinFrame.w,
                  cabinFrame.h,
                  detailPanelRoi,
                  canvases.sigCanvas
                );
                if (diffSignatures(sigBeforeClick, sigAfterClick) < 2.5) {
                  const retryClick = await api.inputClickPct({ rx, ry });
                  if (
                    retryClick.ok &&
                    typeof retryClick.x === 'number' &&
                    typeof retryClick.y === 'number'
                  ) {
                    lastScriptCursorRef.current = { x: retryClick.x, y: retryClick.y };
                  }
                  if (await sleepCheckAbort(580)) break;
                  cabinFrame = await getNavFrame();
                }
              }
              clickedAnySlotYet = true;

              if (cabinFrame) {
                lastResultKeyRef.current = '';
                const res = await engine.scanCabinFrame(
                  cabinFrame.el,
                  cabinFrame.w,
                  cabinFrame.h,
                  cabinPresetRef.current,
                  canvases,
                  { centerX: rx, centerY: ry, gridShinySparkle: slotHasSparkle }
                );
                if (res) {
                  scannedInBox++;
                  totalCabinScanned++;
                  if (res.boxNumber) {
                    if (startBoxNum === null) startBoxNum = res.boxNumber;
                    curPage = res.boxNumber;
                    visitedBoxes.add(res.boxNumber);
                  }

                  const slotLabel = `第${r + 1}排第${c + 1}格`;
                  const hits = getHighPotentialBadges(res.potentials, alertGradeRef.current);
                  const hitText = hits.map((h) => `${h.label.split(' ')[0]}${h.grade}`).join('/');
                  const cleanSpName = (res.speciesName || '').replace(/\s+/g, '');
                  const normSpNo = res.dexNo ? normalizeDexNo(res.dexNo) : '';
                  const matchesTargetList = (
                    targets: { raw: string; dexNo: string; name: string }[]
                  ) =>
                    targets.some(
                      (t) =>
                        (t.dexNo && normSpNo && t.dexNo === normSpNo) ||
                        (cleanSpName &&
                          (cleanSpName === t.name ||
                            cleanSpName === t.raw ||
                            (t.raw.length >= 2 && cleanSpName.includes(t.raw))))
                    );

                  const inIgnoreList = matchesTargetList(parsedIgnoreTargets);
                  const isShinyHit = Boolean(res.isShinyOrVariant);
                  const customRareHit = getRareKiboInfo(
                    res.dexNo,
                    res.speciesName,
                    mergedCustomRareNames
                  );
                  const isSpeciesRare = Boolean(customRareHit);
                  const rareLabel =
                    (isShinyHit ? res.shinyReason || '閃光／異色／星彩' : '') ||
                    customRareHit?.reason ||
                    res.rareReason ||
                    '';

                  // 上鎖決策：
                  // 1. 閃光／異色／星彩 + keepShinyVariant → 永遠保留上鎖（即使奇波在「不練名單」中！）
                  // 2. 在「不練／不想要鎖定名單」中且非閃光／異色／星彩 → 不上鎖（即使有 S~SSS）
                  // 3. 一般奇波 → 有 S~SSS 或屬於稀有種則自動上鎖
                  const shouldAutoLock =
                    !res.isLocked &&
                    ((isShinyHit && keepShinyVariant) ||
                      (!inIgnoreList &&
                        ((hits.length > 0 && autoLockGem) || (isSpeciesRare && autoLockRare))));

                  const lockReasonText = [
                    isShinyHit ? `🌟${res.shinyReason || '閃光/星彩'}` : '',
                    !inIgnoreList ? hitText : '',
                    !inIgnoreList && isSpeciesRare ? `✨${rareLabel}` : '',
                    inIgnoreList && !isShinyHit ? '🚫不練名單' : '',
                  ]
                    .filter(Boolean)
                    .join(' + ');
                  let finalRes = res;
                  let justLockedThisSlot = false;
                  const lockRoi = cabinPresetRef.current.lockRoi || DEFAULT_CABIN_PRESET.lockRoi;
                  const lockRx = lockRoi.x + lockRoi.w / 2;
                  const lockRy = lockRoi.y + lockRoi.h / 2;

                  /**
                   * 絕對單擊安全協議（鎖頭是 Toggle 按鈕，任何重試補點都有把剛鎖好的解開的風險！）：
                   * - 嚴格只送出「唯一 1 次」點擊，絕不進入第二輪重試循環
                   * - 點擊後寫入跨元件冷卻時間戳（防止背景自動監看補點），並輪詢最多 1.05 秒驗證金鎖狀態
                   */
                  const toggleCabinLockSafely = async (targetLocked: boolean): Promise<boolean> => {
                    if (!api.inputClickPct || scriptAbortRef.current) return false;
                    (window as unknown as { __azurLastLockActionTs?: number }).__azurLastLockActionTs =
                      Date.now();
                    const clickOut = await api.inputClickPct({ rx: lockRx, ry: lockRy });
                    if (
                      clickOut.ok &&
                      typeof clickOut.x === 'number' &&
                      typeof clickOut.y === 'number'
                    ) {
                      lastScriptCursorRef.current = { x: clickOut.x, y: clickOut.y };
                    }
                    for (let poll = 0; poll < 3; poll++) {
                      if (await sleepCheckAbort(350)) return false;
                      const fChk = await getNavFrame();
                      if (!fChk) continue;
                      const goldNow = detectCabinLockGold(
                        fChk.el,
                        fChk.w,
                        fChk.h,
                        lockRoi,
                        canvases.pillCanvas
                      );
                      const gridNow = isCabinSlotLockedOnGrid(
                        fChk.el,
                        fChk.w,
                        fChk.h,
                        rx,
                        ry,
                        canvases.pillCanvas
                      );
                      const matched = targetLocked ? goldNow || gridNow : !goldNow && !gridNow;
                      if (matched) return true;
                    }
                    return false;
                  };

                  // 4a. 掃到未鎖目標（S~SSS / 稀有種 / 閃光星彩）→ 安全確認未鎖後只點一下並輪詢驗證！
                  if (shouldAutoLock) {
                    const alreadyGold =
                      detectCabinLockGold(
                        cabinFrame.el,
                        cabinFrame.w,
                        cabinFrame.h,
                        lockRoi,
                        canvases.pillCanvas
                      ) ||
                      isCabinSlotLockedOnGrid(
                        cabinFrame.el,
                        cabinFrame.w,
                        cabinFrame.h,
                        rx,
                        ry,
                        canvases.pillCanvas
                      );
                    if (!alreadyGold) {
                      const verifiedLocked = await toggleCabinLockSafely(true);
                      if (verifiedLocked) {
                        justLockedThisSlot = true;
                        totalAutoLocked++;
                        finalRes = { ...res, isLocked: true };
                        onToast(
                          `🔒 已自動鎖定（第${totalAutoLocked}隻）：第${curPage}箱 ${slotLabel} ${res.speciesName}【${lockReasonText}】`
                        );
                      }
                    } else {
                      finalRes = { ...res, isLocked: true };
                    }
                  }

                  // 4b. 🔓 自動解鎖邏輯（剛於 4a 上鎖的格位絕不進解鎖分支！）：
                  //    - 最優先保護：閃光／異色／星彩（只要開啟保留或保護盾，絕不解鎖！）
                  //    - 規則 A：「不練／不想要鎖定名單」中的普通奇波（且開啟 autoUnlockIgnored）→ 直接自動解鎖！
                  //    - 規則 B：進階通用解鎖規則（受 S~SSS / 稀有種 / 皇冠保護盾保護）
                  let unlockNote = '';
                  if (!justLockedThisSlot && effectiveUnlockActive && finalRes.isLocked) {
                    const blockedByShiny =
                      isShinyHit && (keepShinyVariant || protectShinyFromUnlock);
                    if (!blockedByShiny) {
                      let shouldUnlock = false;
                      let unlockReason = '';

                      if (inIgnoreList && autoUnlockIgnored) {
                        shouldUnlock = true;
                        unlockReason = '不練／不鎖名單（非閃光星彩）';
                      } else if (autoUnlockEnabled) {
                        const blockedByGem = protectGemFromUnlock && hits.length > 0;
                        const blockedByRare = protectRareFromUnlock && isSpeciesRare;
                        const blockedByCrown = protectCrownFromUnlock && finalRes.hasCrown;
                        if (!blockedByGem && !blockedByRare && !blockedByCrown) {
                          const inUnlockList = matchesTargetList(parsedUnlockTargets);
                          const maxPotRank = Math.max(
                            0,
                            ...(Object.values(finalRes.potentials) as PotentialGrade[]).map(
                              (g) => GRADE_RANK[g] || 0
                            )
                          );
                          const minKeepRank = GRADE_RANK[unlockBelowGrade] || GRADE_RANK.S;

                          if (unlockMode === 'list_only') {
                            if (parsedUnlockTargets.length > 0 && inUnlockList) {
                              shouldUnlock = true;
                              unlockReason = '符合指定解鎖名單';
                            }
                          } else if (unlockMode === 'no_high_potential') {
                            if (
                              hits.length === 0 &&
                              (parsedUnlockTargets.length === 0 || inUnlockList)
                            ) {
                              shouldUnlock = true;
                              unlockReason = '無 S~SSS 潛能';
                            }
                          } else if (unlockMode === 'below_grade') {
                            if (
                              maxPotRank < minKeepRank &&
                              (parsedUnlockTargets.length === 0 || inUnlockList)
                            ) {
                              shouldUnlock = true;
                              unlockReason = `最高潛能低於 ${unlockBelowGrade}`;
                            }
                          }
                        }
                      }

                      if (shouldUnlock) {
                        const stillGold =
                          detectCabinLockGold(
                            cabinFrame.el,
                            cabinFrame.w,
                            cabinFrame.h,
                            lockRoi,
                            canvases.pillCanvas
                          ) ||
                          isCabinSlotLockedOnGrid(
                            cabinFrame.el,
                            cabinFrame.w,
                            cabinFrame.h,
                            rx,
                            ry,
                            canvases.pillCanvas
                          );
                        if (stillGold) {
                          const verifiedUnlocked = await toggleCabinLockSafely(false);
                          if (verifiedUnlocked) {
                            totalAutoUnlocked++;
                            finalRes = { ...finalRes, isLocked: false };
                            unlockNote = `🔓已解鎖(${unlockReason})`;
                            onToast(
                              `🔓 已自動解鎖（第${totalAutoUnlocked}隻）：第${curPage}箱 ${slotLabel} ${finalRes.speciesName}【${unlockReason}】`
                            );
                          }
                        }
                      }
                    } else if (inIgnoreList && isShinyHit) {
                      unlockNote = `🌟閃光星彩保留`;
                    }
                  }

                  recordCabinResult(finalRes, slotLabel);
                  setScriptStatusText(
                    `🤖 第${curPage}箱 ${slotLabel}：${finalRes.speciesName} ${
                      finalRes.isLocked ? '🔒' : '🔓'
                    } ${unlockNote || lockReasonText || '(一般)'}｜上鎖 ${totalAutoLocked}${
                      effectiveUnlockActive ? ` / 解鎖 ${totalAutoUnlocked}` : ''
                    }`
                  );
                  if (pauseOnGem && !finalRes.isLocked && shouldAutoLock) {
                    setScriptStatusText(
                      `🚨 第${curPage}箱 ${slotLabel} 掃到未鎖目標【${finalRes.speciesName} ${lockReasonText}】自動鎖定未成功，已暫停請手動鎖定！`
                    );
                    onToast('🚨 目標奇波未能自動上鎖！腳本已暫停讓你手動鎖定');
                    scriptAbortRef.current = true;
                    break;
                  }
                }
              }
            }
            if (scriptAbortRef.current) break;
          }

          if (scriptAbortRef.current || pageStep === maxBoxes - 1) break;
          if (await checkUserMovedMouse()) break;

          // 點擊「→」下一箱按鈕（實機座標 x=0.568, y=0.466），若箱子沒換自動補按遊戲內鍵盤「D」鍵！
          const gridRoi = { x: 0.06, y: 0.1, w: 0.48, h: 0.72 };
          const fBeforeNext = await getNavFrame();
          const sigBeforeBox = fBeforeNext
            ? computeRoiSignature(
                fBeforeNext.el,
                fBeforeNext.w,
                fBeforeNext.h,
                gridRoi,
                canvases.sigCanvas
              )
            : null;

          setScriptStatusText(
            `🤖 第 ${curPage} 箱完成（掃 ${scannedInBox} / 略過已鎖 ${skippedLockedInBox}），切換下一箱...`
          );
          const nextClick = await api.inputClickPct({ rx: nextBtnX, ry: nextBtnY });
          if (nextClick.ok && typeof nextClick.x === 'number' && typeof nextClick.y === 'number') {
            lastScriptCursorRef.current = { x: nextClick.x, y: nextClick.y };
          }
          if (await sleepCheckAbort(850)) break;

          let boxChanged = true;
          const fAfterNext = await getNavFrame();
          if (sigBeforeBox && fAfterNext) {
            const sigAfterBox = computeRoiSignature(
              fAfterNext.el,
              fAfterNext.w,
              fAfterNext.h,
              gridRoi,
              canvases.sigCanvas
            );
            if (diffSignatures(sigBeforeBox, sigAfterBox) < 3.5) {
              boxChanged = false;
              if (api.inputKeyTap) {
                setScriptStatusText('🤖 點擊箭頭未換箱，自動補按鍵盤「D」鍵翻下一箱...');
                await api.inputKeyTap({ vk: 0x44 }); // 'D' key
                if (await sleepCheckAbort(820)) break;

                const fAfterKey = await getNavFrame();
                if (fAfterKey) {
                  const sigAfterKey = computeRoiSignature(
                    fAfterKey.el,
                    fAfterKey.w,
                    fAfterKey.h,
                    gridRoi,
                    canvases.sigCanvas
                  );
                  if (diffSignatures(sigBeforeBox, sigAfterKey) >= 3.5) {
                    boxChanged = true;
                  }
                }
              }
            }
          }

          if (!boxChanged) {
            if (pageStep === 0) {
              setScriptStatusText(
                '⚠️ 無法翻下一箱（可能只有 1 箱或遊戲未收到輸入，請確認以管理員開啟藍原小助手.exe）'
              );
              onToast('⚠️ 翻下一箱無變化，已停止（若有多箱請確認管理員權限）');
            } else {
              const doneMsg = `✅ 奇波小屋全部 ${totalBoxesScanned} 箱掃描完成（檢查 ${totalCabinScanned} 隻、跳過 ${totalSkippedLocked} 隻、自動上鎖 ${totalAutoLocked} 隻${
                totalAutoUnlocked > 0 ? `、自動解鎖 ${totalAutoUnlocked} 隻` : ''
              }）！`;
              setScriptStatusText(doneMsg);
              onToast(doneMsg);
            }
            break;
          }
          curPage++;
        }
      }
      }
      if (!scriptAbortRef.current) {
        completedNormally = true;
      }
    } catch (err) {
      const msg = `⚠️ 腳本執行異常：${err instanceof Error ? err.message : String(err)}`;
      setScriptStatusText(msg);
      onToast(msg);
    } finally {
      isScriptRunningRef.current = false;
      setIsScriptRunning(false);
      if (!isBgInputMode(scriptInputMode)) {
        api.toggleMini?.(false);
      }
      window.overlayAPI?.releaseBgCapture?.().catch(() => {});
      onStatusChange?.({
        running: Boolean(streamRef.current),
        mode: modeRef.current,
        scannedCount: scanLogs.length,
        lastText: '',
        alertText: '',
      });
      if (completedNormally && !scriptAbortRef.current) {
        setScriptStatusText('✅ 腳本連掃已全部完成！');
        onToast('✅ 腳本連掃已完成！');
      }
    }
  };

  // 🗂️ 整本星臨圖志翻頁掃描：用背景截圖（PrintWindow）＋徽章判定，列出所有未捕獲奇波並建檔為 0/5
  const startFullDexOverviewScan = async () => {
    const api = window.overlayAPI;
    if (!api?.inputClickPct || !api?.inputSetMode || !api?.inputBindWindow) {
      onToast('整本圖志掃描需要點擊遊戲，僅支援桌面版（請由 藍原小助手.exe 開啟）');
      return;
    }
    if (isScriptRunning) return;
    scriptAbortRef.current = false;
    lastScriptCursorRef.current = null;
    setIsScriptRunning(true);
    const status = (msg: string) => {
      setScriptStatusText(msg);
      onStatusChange?.({ running: true, mode: 'dex', scannedCount: scanLogs.length, lastText: msg, alertText: '' });
    };
    try {
      status('🗂️ 正在預熱辨識引擎...');
      const engine = await ensureEngine();
      const canvases = getCanvases();
      const modeRes = await api.inputSetMode({ mode: scriptInputMode });
      if (modeRes.ok && modeRes.isAdmin === false) {
        onToast('提示：目前非管理員權限，遊戲可能收不到點擊，請以「以系統管理員啟動藍原小助手.bat」開啟');
      }
      const gameTitle = resolveGameWindowTitle();
      const bind = await api.inputBindWindow({ title: gameTitle, focus: !isBgInputMode(scriptInputMode) });
      if (!bind.ok || !bind.bound) {
        status(`⚠️ 找不到遊戲視窗「${gameTitle}」`);
        onToast(`⚠️ 找不到遊戲視窗「${gameTitle}」`);
        return;
      }
      await api.inputSetSpace?.({ space: 'client' });
      await api.setCaptureInvisible?.(true);
      if (!isBgInputMode(scriptInputMode)) {
        api.toggleMini?.(true);
        await sleepCheckAbort(400);
      }

      const nav = await navigateToTargetPage({
        target: 'dex_grid',
        getFrame: getNavFrame,
        scratchCanvas: canvases.sigCanvas,
        isAborted: () => scriptAbortRef.current,
        sleepCheckAbort,
        checkUserMovedMouse,
        onRecordCursor: (x, y) => {
          lastScriptCursorRef.current = { x, y };
        },
        onStatus: status,
      });
      if (!nav.ok) {
        status(`⚠️ 無法前往星臨圖志總覽：${nav.message}`);
        onToast(`⚠️ 無法前往星臨圖志總覽：${nav.message}`);
        return;
      }

      const res = await scanAllDexOverviewPages({
        getFrame: getNavFrame,
        scanPage: (f) => engine.scanOverviewGrid21(f.el, f.w, f.h, canvases),
        click: async (rx, ry, f) => {
          await api.inputClickPct!({ rx, ry, space: f.space });
        },
        sleepCheckAbort,
        isAborted: () => scriptAbortRef.current,
        onStatus: status,
        sigCanvas: canvases.sigCanvas,
      });
      // 除錯用：DevTools 可查看最近一次整本掃描的完整結果（含每張卡的 OCR 原文）
      (window as unknown as { __lastDexFullScan?: unknown }).__lastDexFullScan = {
        ...res,
        silhouettes: res.silhouettes.map(({ thumbnailUrl, ...s }) => s),
      };

      if (autoSaveRef.current) {
        for (const s of res.silhouettes) {
          const fixedName = getCatalogKiboName(s.dexNo, `未獲取奇波 ${s.dexNo.replace('NO.', '')}`);
          onUpsertScannedKibo({
            dexNo: s.dexNo,
            name: fixedName,
            remainingRewards: 5,
            capturedCount: 0,
            hasOrangePill: true,
            orangeRatio: 1,
            imageDataUrl: s.thumbnailUrl,
            rawNameText: s.dexNo,
            rawRewardText: s.uncertain ? '總覽黑影 (0/5)・編號待確認' : '總覽黑影 (0/5)',
            elapsedMs: 10,
          });
        }
      }
      const list = res.silhouettes.map((s) => s.dexNo + (s.uncertain ? '?' : '')).join('、');
      status(`${res.message}${list ? `：${list}` : ''}`);
      onToast(res.message);
    } catch (err) {
      const msg = `⚠️ 整本圖志掃描異常：${err instanceof Error ? err.message : String(err)}`;
      status(msg);
      onToast(msg);
    } finally {
      isScriptRunningRef.current = false;
      setIsScriptRunning(false);
      window.overlayAPI?.releaseBgCapture?.().catch(() => {});
      if (!isBgInputMode(scriptInputMode)) {
        api.toggleMini?.(false);
      }
      onStatusChange?.({
        running: Boolean(streamRef.current),
        mode: scanMode,
        scannedCount: scanLogs.length,
        lastText: '整本圖志掃描已結束',
        alertText: '',
      });
    }
  };

  const scanCurrentNow = async () => {
    try {
      const engine = await ensureEngine();
      const canvases = getCanvases();
      const srcEl =
        isStreaming && videoRef.current && videoRef.current.videoWidth > 100
          ? { el: videoRef.current, w: videoRef.current.videoWidth, h: videoRef.current.videoHeight }
          : testImageUrl && testImgRef.current
          ? {
              el: testImgRef.current,
              w: testImgRef.current.naturalWidth,
              h: testImgRef.current.naturalHeight,
            }
          : null;

      if (!srcEl) {
        onToast('請先啟動連掃，或上傳一張遊戲截圖測試框位');
        return;
      }

      lastResultKeyRef.current = '';
      if (scanMode === 'dex') {
        const res = await engine.scanFrame(srcEl.el, srcEl.w, srcEl.h, dexPreset, canvases);
        if (res) {
          recordDexResult(res);
          onToast(
            `辨識成功：${res.dexNo} ${res.name} → ${
              res.remainingRewards === 0 ? '已滿 5 隻' : `還差 ${res.remainingRewards} 隻`
            }（${res.elapsedMs}ms）`
          );
        } else {
          onToast('未辨識到星臨圖志奇波名稱，請點「微調框位」確認綠框對準 NO.X 名稱');
        }
      } else {
        const res = await engine.scanCabinFrame(srcEl.el, srcEl.w, srcEl.h, cabinPreset, canvases);
        if (res) {
          recordCabinResult(res);
          const hi = res.highBadges.map((b) => `${b.label}${b.grade}`).join(' ');
          onToast(`已掃描小屋個體：${res.speciesName} ${hi || '(無S以上)'}（${res.elapsedMs}ms）`);
        } else {
          onToast('未辨識到小屋奇波名稱／潛能，請點「微調框位」對準名稱框與六維潛能框');
        }
      }
    } catch (err) {
      onToast(`掃描失敗：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  // 一鍵掃描星臨圖志 7×3（21格）總覽頁，直接把所有黑影卡片自動建立為 0/5 未捕獲
  const scanOverviewPage21 = async () => {
    try {
      const engine = await ensureEngine();
      const canvases = getCanvases();
      const srcEl =
        isStreaming && videoRef.current && videoRef.current.videoWidth > 100
          ? { el: videoRef.current, w: videoRef.current.videoWidth, h: videoRef.current.videoHeight }
          : testImageUrl && testImgRef.current
          ? {
              el: testImgRef.current,
              w: testImgRef.current.naturalWidth,
              h: testImgRef.current.naturalHeight,
            }
          : null;

      if (!srcEl) {
        onToast('請先啟動連掃（並打開遊戲 21 格總覽頁），或先上傳總覽頁截圖測試');
        return;
      }

      const res = await engine.scanOverviewGrid21(srcEl.el, srcEl.w, srcEl.h, canvases);
      if (autoSaveRef.current && res.silhouettes.length > 0) {
        for (const s of res.silhouettes) {
          const cat = lookupKiboCatalog(s.dexNo);
          if (!cat) continue;
          onUpsertScannedKibo({
            dexNo: cat.dexNo,
            name: cat.name,
            remainingRewards: 5,
            capturedCount: 0,
            hasOrangePill: true,
            orangeRatio: 1,
            imageDataUrl: s.thumbnailUrl,
            rawNameText: cat.dexNo,
            rawRewardText: '黑影 0/5',
            elapsedMs: res.elapsedMs,
          });
        }
      }
      onToast(
        `本頁 21 格掃描完成（${res.elapsedMs}ms）：已解鎖 ${res.unlockedCount} 隻、自動收錄未捕獲黑影 ${res.silhouettes.length} 隻（${res.silhouettes
          .map((s) => s.dexNo)
          .join(', ') || '無'}）！`
      );
    } catch (err) {
      onToast(`總覽頁掃描失敗：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleTestImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (isStreaming) stopLiveScan();
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setTestImageUrl(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const incompleteDexTotal = kibos.filter((k) => k.capturedCount < k.targetCount).length;
  const unprotectedGemsCount = cabinSpecimens.filter(
    (s) => !s.isLocked && !s.hasCrown && getHighPotentialBadges(s.potentials, 'S').length > 0
  ).length;

  const activeBox1 = scanMode === 'dex' ? dexPreset.nameRoi : cabinPreset.nameRoi;
  const activeBox2 = scanMode === 'dex' ? dexPreset.rewardRoi : cabinPreset.potentialRoi;

  const updateBox = (which: 1 | 2, patch: Partial<RoiBox>) => {
    if (scanMode === 'dex') {
      setDexPreset((prev) =>
        which === 1
          ? { ...prev, nameRoi: { ...prev.nameRoi, ...patch } }
          : { ...prev, rewardRoi: { ...prev.rewardRoi, ...patch } }
      );
    } else {
      setCabinPreset((prev) =>
        which === 1
          ? { ...prev, nameRoi: { ...prev.nameRoi, ...patch } }
          : { ...prev, potentialRoi: { ...prev.potentialRoi, ...patch } }
      );
    }
  };

  return (
    <div className="col">
      {/* 極品胚子即時紅字警報條 */}
      {activeAlertBanner && (
        <div
          className="card row-between"
          style={{
            background: 'rgba(225, 29, 72, 0.28)',
            borderColor: 'rgba(251, 113, 133, 0.95)',
            color: '#ffe4e6',
            fontWeight: 800,
            fontSize: 13,
            padding: '8px 12px',
          }}
        >
          <div className="row" style={{ gap: 8 }}>
            <AlertTriangle size={16} color="#fde047" />
            <span>{activeAlertBanner}</span>
          </div>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setActiveAlertBanner('')}
          >
            我已鎖定
          </button>
        </div>
      )}

      {/* 精簡主控台：一鍵自動掃描 ＋ 三分頁功能抽屜 */}
      <div
        className="card col"
        style={{
          gap: 10,
          borderColor: isScriptRunning
            ? 'rgba(253, 224, 71, 0.72)'
            : 'rgba(56, 189, 248, 0.28)',
          background: isScriptRunning
            ? 'linear-gradient(90deg, rgba(234, 179, 8, 0.12), rgba(14, 165, 233, 0.12))'
            : undefined,
        }}
      >
        {/* Row 1：核心一鍵任務 */}
        <div className="row-between wrap" style={{ gap: 8 }}>
          <div className="row wrap" style={{ gap: 7 }}>
            {!isScriptRunning ? (
              <>
                <button
                  className="btn btn-primary"
                  disabled={isEngineWarming}
                  onClick={() => startAutoScript('dex')}
                  title={`未滿5隻：${incompleteDexTotal} 種`}
                >
                  <Bot size={14} /> 連掃星臨圖志
                </button>
                <button
                  className="btn btn-success"
                  disabled={isEngineWarming}
                  onClick={() => startAutoScript('cabin')}
                  title={`小屋胚子：${cabinSpecimens.length} 隻`}
                >
                  <Home size={14} /> 連掃奇波小屋
                </button>
                <button
                  className="btn btn-secondary"
                  style={{
                    borderColor: 'rgba(253, 224, 71, 0.42)',
                    color: '#fef08a',
                    background: 'rgba(234, 179, 8, 0.1)',
                  }}
                  disabled={isEngineWarming}
                  onClick={() => startAutoScript('both')}
                  title="先連掃星臨圖志，再自動跨頁去奇波小屋連掃"
                >
                  <Zap size={13} /> 圖志→小屋全自動
                </button>
                <button
                  className="btn btn-secondary"
                  disabled={isEngineWarming}
                  onClick={startFullDexOverviewScan}
                  title="自動翻遍星臨圖志 7×3 總覽頁，找出所有未捕獲奇波"
                >
                  <BookOpen size={13} /> 總覽找未捕獲
                </button>
              </>
            ) : (
              <button
                className="btn btn-danger"
                onClick={() => {
                  scriptAbortRef.current = true;
                  setScriptStatusText('🛑 正在停止腳本...');
                }}
              >
                <Square size={13} /> 立即停止腳本 (F10)
              </button>
            )}
          </div>

          {/* 精簡現況摘要＋快速 S / SS / SSS 鎖定門檻切換 */}
          <div className="row wrap" style={{ gap: 6 }}>
            <div
              className="seg-tabs"
              style={{ padding: 2 }}
              title="快速切換奇波小屋自動上鎖與警報的最低潛能等級（自動記憶）"
            >
              <span className="muted" style={{ fontSize: 10.5, padding: '0 5px' }}>
                🔒 鎖定
              </span>
              {(['S', 'SS', 'SSS'] as const).map((g) => (
                <button
                  key={g}
                  className={`seg-tab ${lockMinGrade === g ? 'active' : ''}`}
                  style={{
                    padding: '2px 7px',
                    fontSize: 11,
                    color:
                      lockMinGrade === g
                        ? g === 'SSS'
                          ? '#fda4af'
                          : g === 'SS'
                          ? '#d8b4fe'
                          : '#fde047'
                        : undefined,
                  }}
                  disabled={isScriptRunning}
                  onClick={() => patchCabinRules({ lockMinGrade: g })}
                >
                  {g === 'SSS' ? 'SSS' : `${g}+`}
                </button>
              ))}
            </div>
            {captureBackendBadge && (
              <span
                className="tag"
                style={{
                  fontSize: 10.5,
                  color: captureBackendBadge.includes('WGC') ? '#34d399' : '#93c5fd',
                }}
              >
                {captureBackendBadge}
              </span>
            )}
            {keepShinyVariant && (
              <span
                className="tag tag-gold"
                style={{ fontSize: 10.5, cursor: 'pointer' }}
                onClick={() => toggleDrawer('rules')}
                title="點擊開啟小屋規則設定"
              >
                🌟 閃光星彩保留
              </span>
            )}
            {(autoUnlockEnabled || (autoUnlockIgnored && ignoreLockList.length > 0)) && (
              <span
                className="tag tag-rose"
                style={{ fontSize: 10.5, cursor: 'pointer' }}
                onClick={() => toggleDrawer('rules')}
                title="點擊調整不練／自動解鎖名單"
              >
                🔓 自動解鎖{ignoreLockList.length > 0 ? ` (${ignoreLockList.length}種不練)` : ''}
              </span>
            )}
          </div>
        </div>

        {/* Row 2：清爽三分頁抽屜切換列 */}
        <div className="row-between wrap" style={{ gap: 8 }}>
          <div className="seg-tabs">
            <button
              className={`seg-tab seg-tab-sm ${activeDrawer === 'rules' ? 'active' : ''}`}
              onClick={() => toggleDrawer('rules')}
            >
              <Lock size={12} /> 小屋鎖定／名單
              {ignoreLockList.length + customRareList.length > 0 && (
                <span className="muted" style={{ fontSize: 10.5 }}>
                  ({ignoreLockList.length + customRareList.length})
                </span>
              )}
            </button>
            <button
              className={`seg-tab seg-tab-sm ${activeDrawer === 'nav' ? 'active' : ''}`}
              onClick={() => toggleDrawer('nav')}
            >
              <Compass size={12} /> 跨頁導航 & 手動
              {isStreaming && (
                <span style={{ width: 6, height: 6, borderRadius: 99, background: '#34d399' }} />
              )}
            </button>
            <button
              className={`seg-tab seg-tab-sm ${activeDrawer === 'advanced' ? 'active' : ''}`}
              onClick={() => toggleDrawer('advanced')}
            >
              <Sliders size={12} /> 進階與校準
            </button>
          </div>

          <div className="row" style={{ gap: 6, fontSize: 11.5 }}>
            <select
              value={scriptInputMode}
              onChange={(e) =>
                setScriptInputMode(
                  e.target.value as
                    | 'seize'
                    | 'postmsg'
                    | 'sendmsg'
                    | 'postmsg_cursor'
                    | 'sendmsg_cursor'
                )
              }
              disabled={isScriptRunning}
              style={{ fontSize: 11, padding: '3px 7px' }}
              title="背景模式不切換遊戲視窗；預設使用游標瞬移 0.12 秒歸位"
            >
              <option value="postmsg_cursor">🌙 後台不切視窗（推薦）</option>
              <option value="postmsg">👻 純後台不動滑鼠</option>
              <option value="sendmsg_cursor">🌙 後台 SendMsg（瞬歸）</option>
              <option value="sendmsg">👻 純後台 SendMsg</option>
              <option value="seize">🎯 前景 Seize（最穩）</option>
            </select>
            {isStreaming && (
              <button className="btn btn-danger btn-sm" onClick={stopLiveScan}>
                <Square size={11} /> 停手動
              </button>
            )}
          </div>
        </div>

        {/* 精簡單行狀態列 */}
        {(scriptStatusText || isStreaming) && (
          <div className="status-bar">
            <div className="row" style={{ gap: 6, minWidth: 0 }}>
              <Activity size={12} color={isScriptRunning ? '#fde047' : '#34d399'} style={{ flexShrink: 0 }} />
              <span
                style={{
                  color: isScriptRunning ? '#fde047' : '#6ee7b7',
                  fontWeight: 600,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {scriptStatusText || engineMsg}
              </span>
            </div>
            <span className="muted" style={{ fontSize: 10.5, flexShrink: 0 }}>
              未滿 {incompleteDexTotal} · 小屋 {cabinSpecimens.length}
            </span>
          </div>
        )}

        {/* 抽屜 1：🔒 小屋鎖定／不練名單／閃光星彩與自動解鎖 */}
        {activeDrawer === 'rules' && (
          <div className="adv-drawer" style={{ fontSize: 12 }}>
            {/* 區塊 A：自動上鎖核心條件 */}
            <div className="sub-card col" style={{ gap: 8 }}>
              <div className="row-between wrap" style={{ gap: 6 }}>
                <span className="section-label" style={{ color: '#e0f2fe' }}>
                  <Lock size={12} color="#38bdf8" /> 自動上鎖規則
                </span>
                <div className="row" style={{ gap: 6 }}>
                  <span className="muted" style={{ fontSize: 11 }}>
                    鎖定潛能門檻：
                  </span>
                  <div className="seg-tabs" style={{ padding: 2 }}>
                    {(['S', 'SS', 'SSS'] as const).map((g) => (
                      <button
                        key={g}
                        className={`seg-tab ${lockMinGrade === g ? 'active' : ''}`}
                        style={{
                          padding: '2px 9px',
                          fontSize: 11,
                          color:
                            lockMinGrade === g
                              ? g === 'SSS'
                                ? '#fda4af'
                                : g === 'SS'
                                ? '#d8b4fe'
                                : '#fde047'
                              : undefined,
                        }}
                        disabled={isScriptRunning}
                        onClick={() => patchCabinRules({ lockMinGrade: g })}
                      >
                        {g === 'S' ? 'S 以上' : g === 'SS' ? 'SS 以上' : '僅 SSS'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="toggle-grid">
                <label className="row" style={{ gap: 5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={autoLockGem}
                    onChange={(e) => patchCabinRules({ autoLockGem: e.target.checked })}
                    disabled={isScriptRunning}
                  />
                  {lockMinGrade === 'SSS' ? '僅 SSS' : `${lockMinGrade} 以上`} 潛能自動上鎖
                </label>
                <label
                  className="row"
                  style={{ gap: 5, cursor: 'pointer' }}
                  title={`含全部 ${RARE_KIBO_SPECIES.length} 種官方稀有種（孵蛋稀有種、特殊種、完全體霸主）`}
                >
                  <input
                    type="checkbox"
                    checked={autoLockRare}
                    onChange={(e) => patchCabinRules({ autoLockRare: e.target.checked })}
                    disabled={isScriptRunning}
                  />
                  稀有種自動鎖 ({RARE_KIBO_SPECIES.length}種)
                </label>
                <label
                  className="row"
                  style={{ gap: 5, cursor: 'pointer', color: '#fef08a' }}
                  title="即使奇波在不練名單中，偵測到 ✦ 閃光星芒或星彩／異色標記仍強制保留上鎖"
                >
                  <input
                    type="checkbox"
                    checked={keepShinyVariant}
                    onChange={(e) => patchCabinRules({ keepShinyVariant: e.target.checked })}
                    disabled={isScriptRunning}
                  />
                  🌟 保留閃光／異色／星彩
                </label>
                <label
                  className="row"
                  style={{
                    gap: 5,
                    cursor: 'pointer',
                    opacity: autoUnlockEnabled || (autoUnlockIgnored && ignoreLockList.length > 0) ? 0.5 : 1,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={
                      skipLockedCabinSlots &&
                      !(autoUnlockEnabled || (autoUnlockIgnored && ignoreLockList.length > 0))
                    }
                    onChange={(e) => patchCabinRules({ skipLockedCabinSlots: e.target.checked })}
                    disabled={
                      isScriptRunning ||
                      autoUnlockEnabled ||
                      (autoUnlockIgnored && ignoreLockList.length > 0)
                    }
                  />
                  略過已鎖格（加速連掃）
                </label>
              </div>

              {/* 額外必鎖奇波 */}
              {autoLockRare && (
                <div className="col" style={{ gap: 5, paddingTop: 6, borderTop: '1px solid rgba(148, 163, 184, 0.12)' }}>
                  <div className="row wrap" style={{ gap: 6 }}>
                    <span className="muted" style={{ fontSize: 11.5 }}>
                      ➕ 額外必鎖（{customRareList.length}）：
                    </span>
                    <input
                      type="text"
                      placeholder="搜尋名稱或 NO.X 加入必鎖..."
                      value={mustLockPickerQuery}
                      onChange={(e) => setMustLockPickerQuery(e.target.value)}
                      disabled={isScriptRunning}
                      style={{ flex: 1, minWidth: 160, fontSize: 11.5, padding: '3px 8px' }}
                    />
                  </div>
                  {mustLockPickerQuery.trim() && (
                    <div className="row wrap" style={{ gap: 4, maxHeight: 72, overflowY: 'auto' }}>
                      {KIBO_DEX_CATALOG.filter((k) => {
                        const q = mustLockPickerQuery.trim().toLowerCase();
                        return (
                          k.name.toLowerCase().includes(q) ||
                          k.dexNo.toLowerCase().includes(q) ||
                          (k.nameHans || '').toLowerCase().includes(q)
                        );
                      })
                        .slice(0, 12)
                        .map((k) => {
                          const added = customRareList.includes(k.name);
                          return (
                            <button
                              key={k.dexNo}
                              className="btn btn-secondary btn-sm"
                              style={{ padding: '2px 7px', fontSize: 10.5 }}
                              disabled={added}
                              onClick={() => {
                                patchCabinRules({ customRareList: [...customRareList, k.name] });
                                setMustLockPickerQuery('');
                              }}
                            >
                              + {k.dexNo} {k.name}
                            </button>
                          );
                        })}
                    </div>
                  )}
                  {customRareList.length > 0 && (
                    <div className="row wrap" style={{ gap: 4 }}>
                      {customRareList.map((name) => (
                        <span key={name} className="tag tag-emerald" style={{ fontSize: 10.5 }}>
                          🔒 {name}
                          <button
                            className="chip-remove"
                            disabled={isScriptRunning}
                            onClick={() =>
                              patchCabinRules({
                                customRareList: customRareList.filter((x) => x !== name),
                              })
                            }
                          >
                            ✕
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 區塊 B：🚫 不練／不鎖名單 */}
            <div
              className="sub-card col"
              style={{
                gap: 7,
                borderColor:
                  ignoreLockList.length > 0 ? 'rgba(251, 113, 133, 0.38)' : undefined,
              }}
            >
              <div className="row-between wrap" style={{ gap: 6 }}>
                <span className="section-label" style={{ color: '#fda4af' }}>
                  🚫 不練／不鎖名單（{ignoreLockList.length} 種）
                </span>
                <label className="row" style={{ gap: 4, cursor: 'pointer', fontSize: 11.5 }}>
                  <input
                    type="checkbox"
                    checked={autoUnlockIgnored}
                    onChange={(e) => patchCabinRules({ autoUnlockIgnored: e.target.checked })}
                    disabled={isScriptRunning}
                  />
                  已鎖的自動解鎖（保留閃光星彩）
                </label>
              </div>
              <div className="row wrap" style={{ gap: 6 }}>
                <input
                  type="text"
                  placeholder="搜尋並點選不想練的奇波（名稱或 NO.X，例：小芽狐、焰哞哞）"
                  value={ignorePickerQuery}
                  onChange={(e) => setIgnorePickerQuery(e.target.value)}
                  disabled={isScriptRunning}
                  style={{ flex: 1, minWidth: 190, fontSize: 11.5, padding: '4px 8px' }}
                />
                {ignoreLockList.length > 0 && (
                  <button
                    className="btn btn-secondary btn-sm"
                    disabled={isScriptRunning}
                    onClick={() => patchCabinRules({ ignoreLockList: [] })}
                  >
                    清空
                  </button>
                )}
              </div>
              {ignorePickerQuery.trim() && (
                <div className="row wrap" style={{ gap: 4, maxHeight: 84, overflowY: 'auto' }}>
                  {KIBO_DEX_CATALOG.filter((k) => {
                    const q = ignorePickerQuery.trim().toLowerCase();
                    return (
                      k.name.toLowerCase().includes(q) ||
                      k.dexNo.toLowerCase().includes(q) ||
                      (k.nameHans || '').toLowerCase().includes(q)
                    );
                  })
                    .slice(0, 16)
                    .map((k) => {
                      const added = ignoreLockList.includes(k.name);
                      return (
                        <button
                          key={k.dexNo}
                          className="btn btn-secondary btn-sm"
                          style={{ padding: '2px 7px', fontSize: 10.5 }}
                          disabled={added}
                          onClick={() => {
                            patchCabinRules({ ignoreLockList: [...ignoreLockList, k.name] });
                            setIgnorePickerQuery('');
                          }}
                        >
                          + {k.dexNo} {k.name}
                        </button>
                      );
                    })}
                </div>
              )}
              {ignoreLockList.length > 0 ? (
                <div className="row wrap" style={{ gap: 4 }}>
                  {ignoreLockList.map((name) => (
                    <span key={name} className="tag tag-rose" style={{ fontSize: 10.5 }}>
                      {name}
                      <button
                        className="chip-remove"
                        disabled={isScriptRunning}
                        onClick={() =>
                          patchCabinRules({
                            ignoreLockList: ignoreLockList.filter((x) => x !== name),
                          })
                        }
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <span className="muted" style={{ fontSize: 11 }}>
                  加入名單的普通奇波即使有 S~SSS 也不鎖且會自動解鎖；閃光／異色／星彩仍強制保留。
                </span>
              )}
            </div>

            {/* 區塊 C：🔓 進階條件解鎖（預設收合，勾選才展開） */}
            <div
              className="sub-card col"
              style={{
                gap: 7,
                borderColor: autoUnlockEnabled ? 'rgba(251, 191, 36, 0.42)' : undefined,
              }}
            >
              <div className="row-between wrap" style={{ gap: 6 }}>
                <label
                  className="row"
                  style={{
                    gap: 5,
                    cursor: 'pointer',
                    fontWeight: 600,
                    color: autoUnlockEnabled ? '#fde047' : '#cbd5e1',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={autoUnlockEnabled}
                    onChange={(e) => patchCabinRules({ autoUnlockEnabled: e.target.checked })}
                    disabled={isScriptRunning}
                  />
                  🔓 依潛能條件批次解鎖其他已鎖奇波
                </label>
                {autoUnlockEnabled && !autoLockGem && !autoLockRare && !keepShinyVariant && (
                  <span className="tag tag-gold" style={{ fontSize: 10.5 }}>
                    純解鎖模式：略過未鎖格
                  </span>
                )}
              </div>

              {autoUnlockEnabled && (
                <>
                  <div className="row wrap" style={{ gap: 6 }}>
                    <select
                      value={unlockMode}
                      onChange={(e) =>
                        patchCabinRules({ unlockMode: e.target.value as CabinUnlockMode })
                      }
                      disabled={isScriptRunning}
                      style={{ fontSize: 11.5, padding: '3px 7px' }}
                    >
                      <option value="list_only">只解鎖下方指定名單（最安全）</option>
                      <option value="no_high_potential">
                        解鎖無 {lockMinGrade === 'SSS' ? 'SSS' : `${lockMinGrade}+`} 潛能的奇波
                      </option>
                      <option value="below_grade">解鎖最高潛能低於指定評級</option>
                    </select>
                    {unlockMode === 'below_grade' && (
                      <select
                        value={unlockBelowGrade}
                        onChange={(e) =>
                          patchCabinRules({ unlockBelowGrade: e.target.value as PotentialGrade })
                        }
                        disabled={isScriptRunning}
                        style={{ fontSize: 11.5, padding: '3px 7px' }}
                      >
                        <option value="A">低於 A（解 B 以下）</option>
                        <option value="S">低於 S（解 A 以下）</option>
                        <option value="SS">低於 SS（解單 S 以下）</option>
                        <option value="SSS">低於 SSS（解 SS 以下）</option>
                      </select>
                    )}
                    <input
                      type="text"
                      placeholder={
                        unlockMode === 'list_only'
                          ? '指定名單（逗號分隔）'
                          : '限縮名單（留空＝全部）'
                      }
                      value={unlockTargetInput}
                      onChange={(e) => patchCabinRules({ unlockTargetInput: e.target.value })}
                      disabled={isScriptRunning}
                      style={{ flex: 1, minWidth: 150, fontSize: 11.5, padding: '3px 7px' }}
                    />
                  </div>
                  <div className="row wrap" style={{ gap: 10, fontSize: 11.5 }}>
                    <span className="section-label" style={{ color: '#6ee7b7' }}>
                      <Shield size={11} /> 保護盾
                    </span>
                    <label className="row" style={{ gap: 4, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={protectShinyFromUnlock}
                        onChange={(e) =>
                          patchCabinRules({ protectShinyFromUnlock: e.target.checked })
                        }
                        disabled={isScriptRunning}
                      />
                      閃光／星彩
                    </label>
                    <label className="row" style={{ gap: 4, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={protectGemFromUnlock}
                        onChange={(e) =>
                          patchCabinRules({ protectGemFromUnlock: e.target.checked })
                        }
                        disabled={isScriptRunning}
                      />
                      {lockMinGrade === 'SSS' ? 'SSS' : `${lockMinGrade}+`} 潛能
                    </label>
                    <label className="row" style={{ gap: 4, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={protectRareFromUnlock}
                        onChange={(e) =>
                          patchCabinRules({ protectRareFromUnlock: e.target.checked })
                        }
                        disabled={isScriptRunning}
                      />
                      稀有種
                    </label>
                    <label className="row" style={{ gap: 4, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={protectCrownFromUnlock}
                        onChange={(e) =>
                          patchCabinRules({ protectCrownFromUnlock: e.target.checked })
                        }
                        disabled={isScriptRunning}
                      />
                      皇冠
                    </label>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* 抽屜 2：🧭 跨頁導航與手動監聽 */}
        {activeDrawer === 'nav' && (
          <div className="adv-drawer" style={{ fontSize: 12 }}>
            <div className="sub-card row-between wrap" style={{ gap: 8 }}>
              <div className="row wrap" style={{ gap: 6 }}>
                <span className="section-label" style={{ color: '#7dd3fc' }}>
                  <Compass size={12} /> 跨頁直達
                </span>
                <select
                  value={navTarget}
                  onChange={(e) => setNavTarget(e.target.value as NavTargetId)}
                  disabled={isScriptRunning}
                  style={{ fontSize: 11.5, padding: '4px 8px' }}
                >
                  {NAV_TARGETS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
                {navTarget === 'custom_text' && (
                  <input
                    type="text"
                    placeholder="按鈕文字（如：活動）"
                    value={navCustomText}
                    onChange={(e) => setNavCustomText(e.target.value)}
                    disabled={isScriptRunning}
                    style={{ width: 130, fontSize: 11.5, padding: '4px 8px' }}
                  />
                )}
                <button
                  className="btn btn-primary btn-sm"
                  disabled={isScriptRunning || isEngineWarming}
                  onClick={() => runNavigateOnly(navTarget, navCustomText)}
                >
                  <Navigation size={11} /> 前往
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={isScriptRunning || isEngineWarming}
                  onClick={detectPageNow}
                >
                  偵測目前頁面
                </button>
              </div>
              {detectedPageLabel && (
                <span className="tag" style={{ fontSize: 10.5 }}>
                  {detectedPageLabel}
                </span>
              )}
            </div>

            <div className="sub-card row-between wrap" style={{ gap: 8 }}>
              <div className="row wrap" style={{ gap: 6 }}>
                <span className="section-label">手動邊點邊掃</span>
                <button
                  className={`btn btn-sm ${isStreaming && scanMode === 'dex' ? 'btn-success' : 'btn-secondary'}`}
                  disabled={isEngineWarming || isScriptRunning}
                  onClick={() => startLiveScanWithMode('dex')}
                >
                  <BookOpen size={12} /> 手動圖志 ({incompleteDexTotal})
                </button>
                <button
                  className={`btn btn-sm ${isStreaming && scanMode === 'cabin' ? 'btn-success' : 'btn-secondary'}`}
                  disabled={isEngineWarming || isScriptRunning}
                  onClick={() => startLiveScanWithMode('cabin')}
                >
                  <Home size={12} /> 手動小屋 ({cabinSpecimens.length}
                  {unprotectedGemsCount > 0 ? '🚨' : ''})
                </button>
                {isStreaming && (
                  <button className="btn btn-danger btn-sm" onClick={stopLiveScan}>
                    <Square size={11} /> 停止
                  </button>
                )}
              </div>

              {scanMode === 'cabin' && (
                <div className="row" style={{ gap: 5, fontSize: 11.5 }}>
                  <span className="muted">箱號：第 {cabinPage} 箱</span>
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setCabinPage((p) => Math.max(1, p - 1));
                      setCabinSlotCounter(1);
                    }}
                  >
                    -1
                  </button>
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setCabinPage((p) => p + 1);
                      setCabinSlotCounter(1);
                    }}
                  >
                    +1
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 抽屜 3：⚙️ 進階參數、模板庫與校準 */}
        {activeDrawer === 'advanced' && (
          <div className="adv-drawer" style={{ fontSize: 12 }}>
            {/* 節奏與開關 */}
            <div className="sub-card col" style={{ gap: 8 }}>
              <div className="row-between wrap" style={{ gap: 8 }}>
                <div className="row wrap" style={{ gap: 8 }}>
                  <label className="row" style={{ gap: 4 }}>
                    <span className="muted">輪數</span>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={scriptRounds}
                      onChange={(e) => setScriptRounds(Math.max(1, Number(e.target.value) || 10))}
                      disabled={isScriptRunning}
                      style={{ width: 52, textAlign: 'center', padding: '3px 6px' }}
                    />
                  </label>
                  <label className="row" style={{ gap: 4 }}>
                    <span className="muted">間隔(ms)</span>
                    <input
                      type="number"
                      min={300}
                      max={2000}
                      step={50}
                      value={scriptDelayMs}
                      onChange={(e) => setScriptDelayMs(Math.max(300, Number(e.target.value) || 520))}
                      disabled={isScriptRunning}
                      style={{ width: 62, textAlign: 'center', padding: '3px 6px' }}
                    />
                  </label>
                </div>
                <div className="row wrap" style={{ gap: 6 }}>
                  <button
                    className="btn btn-secondary btn-sm"
                    disabled={isScriptRunning}
                    onClick={async () => {
                      const api = window.overlayAPI;
                      if (!api?.inputSetMode || !api?.inputBindWindow || !api?.inputClickPct) {
                        onToast('測試點擊僅在桌面版可用');
                        return;
                      }
                      const gameTitle = resolveGameWindowTitle();
                      const m = await api.inputSetMode({ mode: scriptInputMode });
                      const b = await api.inputBindWindow({
                        title: gameTitle,
                        focus: !isBgInputMode(scriptInputMode),
                      });
                      const clickPos =
                        scanMode === 'dex' ? { rx: 0.304, ry: 0.885 } : { rx: 0.172, ry: 0.145 };
                      const c = await api.inputClickPct({ ...clickPos, space: 'client' });
                      const info = `[${scriptInputMode}] 權限:${m.isAdmin ? '管理員✓' : '一般'}｜綁定:${
                        b.bound
                          ? `${b.windowTitle || gameTitle}(${b.className || 'win'}) ${b.width}×${b.height}`
                          : '主螢幕'
                      }｜送出:${c.sent ?? 1}`;
                      setScriptStatusText(`🧪 ${info}`);
                      onToast(`🧪 ${info}`);
                    }}
                  >
                    🧪 測點擊
                  </button>
                  <button
                    className="btn btn-secondary btn-sm"
                    disabled={isScriptRunning}
                    title="測試純後台 PostMessage 訊息鏈並檢查 WGC GPU 截圖延遲"
                    onClick={async () => {
                      if (isScriptRunning) return;
                      scriptAbortRef.current = false;
                      setIsScriptRunning(true);
                      try {
                        const rep = await runBgPostMessageDiagnostic({
                          gameTitle: resolveGameWindowTitle(),
                          restoreMode: scriptInputMode,
                          fallbackVideo: videoRef.current,
                          isAborted: () => scriptAbortRef.current,
                          scratchCanvas: getCanvases().sigCanvas,
                          onStatus: (m) => setScriptStatusText(m),
                        });
                        if (rep.captureBackend === 'wgc') {
                          setCaptureBackendBadge(`⚡WGC ${rep.captureMs}ms`);
                        } else if (rep.captureBackend === 'printwindow') {
                          setCaptureBackendBadge(`🖼️PrintWindow ${rep.captureMs}ms`);
                        }
                        setScriptStatusText(rep.summary);
                        onToast(rep.summary);
                      } finally {
                        setIsScriptRunning(false);
                      }
                    }}
                  >
                    👻 測純後台鏈
                  </button>
                </div>
              </div>

              <div className="toggle-grid">
                <label className="row" style={{ gap: 5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={autoNavEnabled}
                    onChange={(e) => setAutoNavEnabled(e.target.checked)}
                    disabled={isScriptRunning}
                  />
                  啟動前自動導航
                </label>
                <label className="row" style={{ gap: 5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={scanHabitatToo}
                    onChange={(e) => setScanHabitatToo(e.target.checked)}
                    disabled={isScriptRunning}
                  />
                  同步抓棲息地
                </label>
                <label className="row" style={{ gap: 5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={pauseOnGem}
                    onChange={(e) => setPauseOnGem(e.target.checked)}
                    disabled={isScriptRunning}
                  />
                  未鎖成功時暫停
                </label>
                <label className="row" style={{ gap: 5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={autoSave}
                    onChange={(e) => setAutoSave(e.target.checked)}
                  />
                  自動寫入資料庫
                </label>
                <label className="row" style={{ gap: 5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={showClickPoints}
                    onChange={(e) => setShowClickPoints(e.target.checked)}
                  />
                  顯示點擊座標點
                </label>
              </div>
            </div>

            {/* 擷取來源與 OCR 校準 */}
            <div className="sub-card row wrap" style={{ gap: 7 }}>
              <div className="row" style={{ flex: 1, minWidth: 170, gap: 5 }}>
                <Monitor size={13} color="#38bdf8" />
                <select
                  value={selectedSourceId}
                  onChange={(e) => setSelectedSourceId(e.target.value)}
                  disabled={isStreaming}
                  style={{ flex: 1, fontSize: 11.5, padding: '3px 7px' }}
                >
                  {sources.length === 0 && <option value="">（點右側重整視窗）</option>}
                  {sources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.isScreen ? '🖥️ ' : '🪟 '}
                      {s.name}
                    </option>
                  ))}
                </select>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={refreshSources}
                  disabled={isStreaming}
                  title="重新整理視窗列表"
                >
                  <RefreshCw size={12} />
                </button>
              </div>
              <select
                value={ocrBackend}
                onChange={(e) => setOcrBackend(e.target.value as OcrBackend)}
                disabled={isStreaming}
                style={{ fontSize: 11.5, padding: '3px 7px' }}
              >
                <option value="windows">WinRT OCR</option>
                <option value="tesseract">Tesseract</option>
              </select>
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value as typeof lang)}
                disabled={isStreaming}
                style={{ fontSize: 11.5, padding: '3px 7px' }}
              >
                <option value="chi_tra+eng">繁中</option>
                <option value="chi_sim+eng">簡中</option>
              </select>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setShowCalibrate(!showCalibrate)}
              >
                <Sliders size={12} /> {showCalibrate ? '收合框位' : '微調框位'}
              </button>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => testFileRef.current?.click()}
              >
                <Upload size={12} /> 測試圖
              </button>
              {(isStreaming || testImageUrl) && (
                <>
                  {scanMode === 'dex' && (
                    <button
                      className="btn btn-primary btn-sm"
                      disabled={isEngineWarming}
                      onClick={scanOverviewPage21}
                    >
                      掃總覽 21 格
                    </button>
                  )}
                  <button
                    className="btn btn-success btn-sm"
                    disabled={isEngineWarming}
                    onClick={scanCurrentNow}
                  >
                    <Zap size={12} /> 掃此幀
                  </button>
                </>
              )}
            </div>

            {/* 可折疊的小圖基準模板庫 */}
            <div className="sub-card col" style={{ gap: 6 }}>
              <button
                className="row-between"
                style={{ width: '100%', textAlign: 'left' }}
                onClick={() => setShowTemplates((v) => !v)}
              >
                <span className="section-label" style={{ color: '#7dd3fc' }}>
                  🎯 小圖基準模板庫（已收錄 {featureTemplates.length} 個・免 OCR 毫秒定位）
                </span>
                {showTemplates ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
              {showTemplates && (
                <div className="row wrap" style={{ gap: 6, paddingTop: 4 }}>
                  {RECOMMENDED_TEMPLATE_SLOTS.map((slot) => {
                    const saved = featureTemplates.find((t) => t.id === slot.id);
                    return (
                      <div
                        key={slot.id}
                        className="row"
                        style={{
                          gap: 6,
                          padding: '4px 8px',
                          borderRadius: 7,
                          background: saved ? 'rgba(16, 185, 129, 0.12)' : 'rgba(30, 41, 59, 0.55)',
                          border: saved
                            ? '1px solid rgba(52, 211, 153, 0.35)'
                            : '1px solid rgba(148, 163, 184, 0.18)',
                          fontSize: 11,
                        }}
                        title={slot.hint}
                      >
                        {saved?.previewUrl && (
                          <img
                            src={saved.previewUrl}
                            alt={slot.label}
                            style={{
                              width: 24,
                              height: 20,
                              objectFit: 'contain',
                              borderRadius: 4,
                              background: '#0f172a',
                            }}
                          />
                        )}
                        <span style={{ fontWeight: 600, color: saved ? '#6ee7b7' : '#cbd5e1' }}>
                          {slot.label}
                        </span>
                        <button
                          className="btn btn-secondary btn-sm"
                          style={{ padding: '2px 6px', fontSize: 10.5 }}
                          disabled={isScriptRunning}
                          onClick={async () => {
                            const f = await getNavFrame();
                            if (!f) {
                              onToast('找不到遊戲畫面，請確認遊戲未最小化');
                              return;
                            }
                            const tpl = captureFeatureTemplateFromFrame(f, {
                              id: slot.id,
                              label: slot.label,
                              category: slot.category,
                              roi: slot.defaultRoi,
                              searchPad: slot.searchPad,
                            });
                            setFeatureTemplates(upsertFeatureTemplate(tpl));
                            onToast(`✅ 已擷取基準模板「${slot.label}」(${tpl.w}×${tpl.h})`);
                          }}
                        >
                          {saved ? '重抓' : '擷取'}
                        </button>
                        {saved && (
                          <>
                            <button
                              className="btn btn-secondary btn-sm"
                              style={{ padding: '2px 6px', fontSize: 10.5 }}
                              disabled={isScriptRunning}
                              onClick={async () => {
                                const f = await getNavFrame();
                                if (!f) {
                                  onToast('找不到遊戲畫面');
                                  return;
                                }
                                const m = matchTemplateInFrame(f, saved);
                                const msg = `🎯 [${saved.label}] ${m.found ? '✅命中' : '❌未命中'}｜分數 ${m.score}｜${m.elapsedMs}ms`;
                                setScriptStatusText(msg);
                                onToast(msg);
                              }}
                            >
                              測
                            </button>
                            <button
                              className="chip-remove"
                              style={{ color: '#fda4af' }}
                              disabled={isScriptRunning}
                              onClick={() => {
                                setFeatureTemplates(deleteFeatureTemplate(slot.id));
                                onToast(`已移除模板「${slot.label}」`);
                              }}
                            >
                              ✕
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 固定隱藏的測試圖上傳 input */}
        <input
          ref={testFileRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleTestImageUpload}
        />

        {isEngineWarming && (
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${enginePct}%` }} />
          </div>
        )}
      </div>

      {/* 雙欄：左邊即時對齊畫面、右邊即時建庫紀錄流 */}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card col">
          <div className="row-between">
            <span style={{ fontWeight: 700, fontSize: 12 }}>
              {scanMode === 'dex' ? (
                <>
                  星臨圖志對齊（<span style={{ color: '#4ade80' }}>綠＝NO.X 名稱</span>・
                  <span style={{ color: '#fbbf24' }}>橘＝剩餘獎勵</span>）
                </>
              ) : (
                <>
                  奇波小屋對齊（<span style={{ color: '#4ade80' }}>綠＝奇波名稱</span>・
                  <span style={{ color: '#c084fc' }}>紫＝六維潛能區</span>）
                </>
              )}
            </span>
            {showCalibrate && (
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  if (scanMode === 'dex') setDexPreset(DEFAULT_DEX_PRESET);
                  else setCabinPreset(DEFAULT_CABIN_PRESET);
                  onToast('已重置預設框位');
                }}
              >
                <RotateCcw size={11} /> 重置預設
              </button>
            )}
          </div>

          <div
            style={{
              position: 'relative',
              width: '100%',
              aspectRatio: '16 / 9',
              background: '#020617',
              borderRadius: 8,
              overflow: 'hidden',
              border: '1px solid rgba(56, 189, 248, 0.35)',
            }}
          >
            <video
              ref={videoRef}
              muted
              playsInline
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                display: isStreaming ? 'block' : 'none',
              }}
            />

            {!isStreaming && testImageUrl && (
              <img
                ref={testImgRef}
                src={testImageUrl}
                alt="測試預覽"
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            )}

            {!isStreaming && !testImageUrl && (
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  color: '#64748b',
                  padding: 16,
                  textAlign: 'center',
                  fontSize: 12,
                }}
              >
                <Monitor size={24} color="#38bdf8" style={{ opacity: 0.7 }} />
                <div>點擊上方「連掃星臨圖志」或「連掃奇波小屋」即可開始</div>
              </div>
            )}

            {/* 框 1：名稱區（僅在有畫面或校準時顯示，避免待機空畫面雜亂） */}
            {(isStreaming || testImageUrl || showCalibrate) && (
              <div
                style={{
                  position: 'absolute',
                  left: `${activeBox1.x * 100}%`,
                  top: `${activeBox1.y * 100}%`,
                  width: `${activeBox1.w * 100}%`,
                  height: `${activeBox1.h * 100}%`,
                  border: '2px solid #4ade80',
                  background: 'rgba(74, 222, 128, 0.14)',
                  pointerEvents: 'none',
                }}
              />
            )}

            {/* 框 2：剩餘次數 / 六維潛能 */}
            {(isStreaming || testImageUrl || showCalibrate) && (
              <div
                style={{
                  position: 'absolute',
                  left: `${activeBox2.x * 100}%`,
                  top: `${activeBox2.y * 100}%`,
                  width: `${activeBox2.w * 100}%`,
                  height: `${activeBox2.h * 100}%`,
                  border: scanMode === 'dex' ? '2px solid #fbbf24' : '2px solid #c084fc',
                  background:
                    scanMode === 'dex'
                      ? 'rgba(251, 191, 36, 0.16)'
                      : 'rgba(192, 132, 252, 0.16)',
                  pointerEvents: 'none',
                }}
              />
            )}

            {/* 腳本點擊座標視覺預覽紅點 */}
            {(isStreaming || testImageUrl || showCalibrate) &&
              showClickPoints &&
              scanMode === 'dex' &&
              [0.218, 0.304, 0.39, 0.476, 0.562, 0.648, 0.734].map((rx, idx) => (
                <div
                  key={idx}
                  style={{
                    position: 'absolute',
                    left: `${rx * 100}%`,
                    top: '88.5%',
                    transform: 'translate(-50%, -50%)',
                    width: 14,
                    height: 14,
                    borderRadius: '50%',
                    background: 'rgba(244, 63, 94, 0.85)',
                    border: '1.5px solid #fde047',
                    color: '#fff',
                    fontSize: 9,
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    pointerEvents: 'none',
                  }}
                >
                  {idx + 1}
                </div>
              ))}

            {(isStreaming || testImageUrl || showCalibrate) &&
              showClickPoints &&
              scanMode === 'cabin' && (
                <>
                  {Array.from({ length: cabinGrid.rows }).flatMap((_, r) =>
                    Array.from({ length: cabinGrid.cols }).map((__, c) => {
                      const rx =
                        cabinGrid.cols > 1
                          ? cabinGrid.x1 + ((cabinGrid.x2 - cabinGrid.x1) * c) / (cabinGrid.cols - 1)
                          : (cabinGrid.x1 + cabinGrid.x2) / 2;
                      const ry =
                        cabinGrid.rows > 1
                          ? cabinGrid.y1 + ((cabinGrid.y2 - cabinGrid.y1) * r) / (cabinGrid.rows - 1)
                          : (cabinGrid.y1 + cabinGrid.y2) / 2;
                      return (
                        <div
                          key={`${r}-${c}`}
                          style={{
                            position: 'absolute',
                            left: `${rx * 100}%`,
                            top: `${ry * 100}%`,
                            transform: 'translate(-50%, -50%)',
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            background: 'rgba(192, 132, 252, 0.92)',
                            border: '1px solid #fff',
                            pointerEvents: 'none',
                          }}
                        />
                      );
                    })
                  )}
                  {/* 下一箱 → 按鈕點位標記 */}
                  <div
                    style={{
                      position: 'absolute',
                      left: `${cabinGrid.nextBtnX * 100}%`,
                      top: `${cabinGrid.nextBtnY * 100}%`,
                      transform: 'translate(-50%, -50%)',
                      width: 16,
                      height: 16,
                      borderRadius: '50%',
                      background: 'rgba(56, 189, 248, 0.9)',
                      border: '1.5px solid #fff',
                      color: '#0f172a',
                      fontSize: 10,
                      fontWeight: 900,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      pointerEvents: 'none',
                    }}
                  >
                    →
                  </div>
                  {/* 六角雷達圖 6 個潛能評級徽章框 */}
                  {POTENTIAL_KEYS.map((k) => {
                    const vr = cabinPreset.radarVertices[k];
                    return (
                      <div
                        key={k}
                        style={{
                          position: 'absolute',
                          left: `${vr.x * 100}%`,
                          top: `${vr.y * 100}%`,
                          width: `${vr.w * 100}%`,
                          height: `${vr.h * 100}%`,
                          border: '1.5px solid #fde047',
                          background: 'rgba(253, 224, 71, 0.16)',
                          pointerEvents: 'none',
                        }}
                      />
                    );
                  })}
                  {/* 金色鎖頭偵測框 */}
                  <div
                    style={{
                      position: 'absolute',
                      left: `${cabinPreset.lockRoi.x * 100}%`,
                      top: `${cabinPreset.lockRoi.y * 100}%`,
                      width: `${cabinPreset.lockRoi.w * 100}%`,
                      height: `${cabinPreset.lockRoi.h * 100}%`,
                      border: '1.5px solid #fb7185',
                      pointerEvents: 'none',
                    }}
                  />
                </>
              )}
          </div>

          {showCalibrate && (
            <div
              className="col"
              style={{
                padding: 8,
                borderRadius: 8,
                background: 'rgba(9, 15, 29, 0.72)',
                fontSize: 11,
              }}
            >
              {scanMode === 'cabin' && (
                <div className="col" style={{ gap: 6, marginBottom: 6 }}>
                  <label className="row" style={{ gap: 5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={cabinPreset.invertUi}
                      onChange={(e) =>
                        setCabinPreset({ ...cabinPreset, invertUi: e.target.checked })
                      }
                    />
                    小屋介面為深色背景白字（啟用反相強化）
                  </label>
                  <div className="row wrap" style={{ gap: 6 }}>
                    <span>小屋點擊網格：</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={cabinGrid.cols}
                      onChange={(e) =>
                        setCabinGrid({ ...cabinGrid, cols: Math.max(1, Number(e.target.value) || 5) })
                      }
                      style={{ width: 42, padding: '2px 4px' }}
                    />
                    <span>欄 ×</span>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={cabinGrid.rows}
                      onChange={(e) =>
                        setCabinGrid({ ...cabinGrid, rows: Math.max(1, Number(e.target.value) || 4) })
                      }
                      style={{ width: 42, padding: '2px 4px' }}
                    />
                    <span>列・範圍 X(</span>
                    <input
                      type="number"
                      step={0.02}
                      value={cabinGrid.x1}
                      onChange={(e) => setCabinGrid({ ...cabinGrid, x1: Number(e.target.value) })}
                      style={{ width: 48, padding: '2px 4px' }}
                    />
                    <span>~</span>
                    <input
                      type="number"
                      step={0.02}
                      value={cabinGrid.x2}
                      onChange={(e) => setCabinGrid({ ...cabinGrid, x2: Number(e.target.value) })}
                      style={{ width: 48, padding: '2px 4px' }}
                    />
                    <span>) Y(</span>
                    <input
                      type="number"
                      step={0.02}
                      value={cabinGrid.y1}
                      onChange={(e) => setCabinGrid({ ...cabinGrid, y1: Number(e.target.value) })}
                      style={{ width: 48, padding: '2px 4px' }}
                    />
                    <span>~</span>
                    <input
                      type="number"
                      step={0.02}
                      value={cabinGrid.y2}
                      onChange={(e) => setCabinGrid({ ...cabinGrid, y2: Number(e.target.value) })}
                      style={{ width: 48, padding: '2px 4px' }}
                    />
                    <span>)</span>
                  </div>
                </div>
              )}
              <div className="grid-2">
                <div className="col" style={{ gap: 4 }}>
                  <strong style={{ color: '#4ade80' }}>綠框：奇波名稱</strong>
                  {(['x', 'y', 'w', 'h'] as const).map((k) => (
                    <label key={k} className="row-between">
                      <span>
                        {k.toUpperCase()} ({Math.round(activeBox1[k] * 100)}%)
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={k === 'w' || k === 'h' ? 0.5 : 0.9}
                        step={0.005}
                        value={activeBox1[k]}
                        onChange={(e) => updateBox(1, { [k]: Number(e.target.value) })}
                        style={{ width: 110, padding: 0 }}
                      />
                    </label>
                  ))}
                </div>
                <div className="col" style={{ gap: 4 }}>
                  <strong style={{ color: scanMode === 'dex' ? '#fbbf24' : '#c084fc' }}>
                    {scanMode === 'dex' ? '橘框：還可獲得X次獎勵' : '紫框：六維潛能區'}
                  </strong>
                  {(['x', 'y', 'w', 'h'] as const).map((k) => (
                    <label key={k} className="row-between">
                      <span>
                        {k.toUpperCase()} ({Math.round(activeBox2[k] * 100)}%)
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={k === 'w' || k === 'h' ? 0.5 : 0.95}
                        step={0.005}
                        value={activeBox2[k]}
                        onChange={(e) => updateBox(2, { [k]: Number(e.target.value) })}
                        style={{ width: 110, padding: 0 }}
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 右側：即時建庫紀錄串流 */}
        <div className="card col">
          <div className="row-between">
            <span style={{ fontWeight: 700, fontSize: 12.5 }}>
              <CheckCircle2 size={13} color="#34d399" style={{ verticalAlign: -2, marginRight: 4 }} />
              即時建庫流（本次已掃 {scanLogs.length} 筆）
            </span>
            {scanLogs.length > 0 && (
              <button className="btn btn-secondary btn-sm" onClick={() => setScanLogs([])}>
                清除紀錄列
              </button>
            )}
          </div>

          {scanLogs.length === 0 ? (
            <div
              className="muted"
              style={{
                padding: '28px 12px',
                textAlign: 'center',
                background: 'rgba(15, 23, 42, 0.45)',
                borderRadius: 8,
                fontSize: 12,
              }}
            >
              點上方任一模式啟動後，在遊戲裡逐隻點過奇波，資料會自動流入這裡並寫進對應資料庫。
            </div>
          ) : (
            <div className="col" style={{ gap: 6, maxHeight: 330, overflowY: 'auto' }}>
              {scanLogs.map((item) =>
                item.kind === 'dex' ? (
                  <div
                    key={item.id}
                    className="row-between"
                    style={{
                      padding: '6px 9px',
                      borderRadius: 7,
                      background: 'rgba(15, 23, 42, 0.68)',
                      border:
                        item.data.remainingRewards === 0
                          ? '1px solid rgba(52, 211, 153, 0.35)'
                          : '1px solid rgba(251, 191, 36, 0.38)',
                    }}
                  >
                    <div>
                      <div className="row" style={{ gap: 7 }}>
                        <KiboAvatar
                          name={item.data.name}
                          dexNo={item.data.dexNo}
                          imageDataUrl={item.data.imageDataUrl}
                          size={34}
                          isSilhouette={item.data.capturedCount === 0}
                        />
                        <span className="tag" style={{ fontSize: 10 }}>圖志</span>
                        <span className="muted" style={{ fontSize: 10.5, fontFamily: 'Consolas, monospace' }}>
                          {item.data.dexNo}
                        </span>
                        {editingLogId === item.id ? (
                          <input
                            autoFocus
                            value={editLogName}
                            onChange={(e) => setEditLogName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && editLogName.trim()) {
                                const fixed = editLogName.trim();
                                saveOcrTypoFix(item.data.name, fixed);
                                const updatedRes = { ...item.data, name: fixed };
                                onUpsertScannedKibo(updatedRes);
                                setScanLogs((prev) =>
                                  prev.map((x) =>
                                    x.id === item.id && x.kind === 'dex'
                                      ? { ...x, data: updatedRes }
                                      : x
                                  )
                                );
                                setEditingLogId(null);
                                onToast(`已修正為「${fixed}」並記住錯字對照！`);
                              } else if (e.key === 'Escape') {
                                setEditingLogId(null);
                              }
                            }}
                            onBlur={() => setEditingLogId(null)}
                            style={{ width: 92, padding: '1px 5px', fontSize: 12 }}
                          />
                        ) : (
                          <>
                            <strong>{item.data.name}</strong>
                            <button
                              className="icon-btn"
                              style={{ padding: '1px 4px' }}
                              title="點此秒修錯字（會自動記憶修正規則）"
                              onClick={() => {
                                setEditingLogId(item.id);
                                setEditLogName(item.data.name);
                              }}
                            >
                              <Edit3 size={10} />
                            </button>
                          </>
                        )}
                        <span className="muted" style={{ fontSize: 10 }}>
                          ⚡{item.data.elapsedMs}ms
                          {item.repeatCount > 1 ? ` · 已歸併×${item.repeatCount}` : ''}
                        </span>
                      </div>
                      <div className="muted" style={{ fontSize: 10.5 }}>
                        {item.timeText}・{item.data.hasOrangePill ? '有剩餘獎勵' : '獎勵已領完'}
                      </div>
                    </div>
                    <span
                      className={`tag ${item.data.remainingRewards === 0 ? 'tag-emerald' : 'tag-rose'}`}
                    >
                      {item.data.remainingRewards === 0
                        ? '已滿 5/5 ✓'
                        : `還差 ${item.data.remainingRewards} 隻`}
                    </span>
                  </div>
                ) : (
                  <div
                    key={item.id}
                    className="row-between"
                    style={{
                      padding: '6px 9px',
                      borderRadius: 7,
                      background: item.isGemAlert
                        ? 'rgba(225, 29, 72, 0.2)'
                        : 'rgba(15, 23, 42, 0.68)',
                      border: item.isGemAlert
                        ? '1px solid rgba(251, 113, 133, 0.8)'
                        : '1px solid rgba(192, 132, 252, 0.32)',
                    }}
                  >
                    <div>
                      <div className="row wrap" style={{ gap: 6 }}>
                        <KiboAvatar
                          name={item.data.speciesName}
                          dexNo={item.data.dexNo}
                          imageDataUrl={item.data.imageDataUrl}
                          size={34}
                        />
                        <span className="tag" style={{ fontSize: 10, color: '#e9d5ff' }}>
                          箱{item.boxPage} {item.slotLabel}
                        </span>
                        <strong>{item.data.speciesName}</strong>
                        <span className="muted" style={{ fontSize: 10.5 }}>
                          Lv.{item.data.level} {item.data.isLocked ? '🔒' : '🔓'}
                          {item.data.hasCrown ? '👑' : ''}・⚡{item.data.elapsedMs}ms
                          {item.repeatCount > 1 ? ` · 已歸併×${item.repeatCount}` : ''}
                        </span>
                      </div>
                      <div className="row wrap" style={{ gap: 4, marginTop: 3 }}>
                        {item.data.highBadges.length > 0 ? (
                          item.data.highBadges.map((b) => (
                            <span key={b.key} className="tag tag-gold" style={{ fontSize: 10 }}>
                              {b.label} {b.grade}
                            </span>
                          ))
                        ) : (
                          <span className="muted" style={{ fontSize: 10.5 }}>
                            {item.timeText}・無 S 以上潛能
                          </span>
                        )}
                      </div>
                    </div>
                    {item.isGemAlert && (
                      <span className="tag tag-rose" style={{ flexShrink: 0 }}>
                        🚨 快鎖！
                      </span>
                    )}
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
