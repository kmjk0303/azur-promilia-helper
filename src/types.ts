export type ElementType =
  | '風'
  | '火'
  | '水'
  | '雷'
  | '冰'
  | '木'
  | '地'
  | '光'
  | '暗'
  | '通用';

export type CharacterRole = '猛攻' | '爆發' | '增幅' | '支援' | '破壞';

export type HomesteadJob =
  | '澆水'
  | '耕作'
  | '手工'
  | '鍛造'
  | '採集'
  | '元素石爐'
  | '牧場'
  | '搬運';

export interface KiboEntry {
  id: string;
  dexNo: string; // e.g. NO.013
  name: string;
  aliases?: string[]; // 簡繁/別稱，幫助 OCR 精準比對
  family: string; // e.g. 普生類 / 異生類 / 特殊類
  elements: ElementType[];
  region: string; // 棲息地
  tier: 'T0' | 'T0.5' | 'T1' | 'T2';
  combatRole: string;
  mountType?: '飛行' | '陸行' | '水上' | '無';
  homesteadJobs: { job: HomesteadJob; level: number }[];
  traits: string[]; // 詞條/天賦
  capturedCount: number; // 目前已捕獲隻數
  targetCount: number; // 目標隻數，預設 5
  imageDataUrl?: string; // 奇波縮圖（自動擷取或手動上傳）
  habitatDetails?: string; // 棲息地細節（傳送點 / 時段等）
  habitatImageDataUrl?: string; // 棲息地地圖截圖（自動擷取或手動上傳）
  notes?: string;
}

export type PotentialGrade = 'SSS' | 'SS' | 'S' | 'A' | 'B' | 'C' | 'D' | 'E' | '';

export interface KiboPotentials {
  hp: PotentialGrade; // 生命 / 血量
  atk: PotentialGrade; // 攻擊
  def: PotentialGrade; // 防禦
  breakP: PotentialGrade; // 破韌 / 擊破
  speed: PotentialGrade; // 速度 / 敏捷
  special: PotentialGrade; // 星能 / 元素
}

export interface KiboSpecimen {
  id: string;
  speciesName: string; // 奇波種類名稱
  dexNo?: string;
  boxPage: number; // 所在頁數 / 箱號
  slotLabel: string; // 格位描述（例：第2排第4格 / #12）
  level: number;
  potentials: KiboPotentials;
  hasCrown: boolean; // 遊戲內有無皇冠（主潛能高）
  isLocked: boolean; // 遊戲內是否已鎖定（防快速放生）
  traits: string[];
  imageDataUrl?: string; // 奇波個體縮圖
  notes?: string;
  scannedAt: number;
}

export interface HabitatPin {
  id: string;
  mapId: string;
  kiboId: string; // 關聯到 KiboEntry.id
  x: number; // 0..1 地圖相對 X
  y: number; // 0..1 地圖相對 Y
  note?: string; // 傳送點 / 白天夜晚 / 備註
}

export interface HabitatMapLayer {
  id: string;
  name: string; // 例：普羅米利亞大世界 / 弗利斯城邦 / 青華鄉
  imageDataUrl?: string; // 玩家擷取或上傳的大世界地圖截圖
}

export interface HatchTask {
  id: string;
  eggName: string;
  element: ElementType;
  startedAt: number; // timestamp ms
  durationMinutes: number;
  notes?: string;
}

export interface CharacterEntry {
  id: string;
  name: string;
  aliases?: string[];
  rarity: 4 | 5;
  elements: ElementType[];
  role: CharacterRole;
  weapon: string;
  tier: 'T0' | 'T0.5' | 'T1' | 'T2';
  sigilType: string; // 印記機制
  owned: boolean;
  currentLevel: number;
  targetLevel: number;
  skillLevel: number;
  targetSkillLevel: number;
  ascension: number; // 0~6
  targetAscension: number;
  notes?: string;
}

export interface MaterialInventory {
  expBook: number; // 星原歷練書
  starCoin: number; // 星幣
  elementCore: number; // 元素結晶核心
  skillScroll: number; // 技能進階卷軸
  bossDrop: number; // 世界首領回響
}

export interface StaminaState {
  current: number;
  max: number;
  regenMinutesPerPoint: number; // e.g. 6 分鐘回 1 點
  updatedAt: number; // timestamp ms
}

export interface TodoItem {
  id: string;
  title: string;
  category: '每日' | '每週' | '家園' | '捕獲';
  completed: boolean;
}

export type BannerType = 'limited' | 'standard' | 'novice';

export interface GachaRecord {
  id: string;
  banner: BannerType;
  itemName: string;
  rarity: 3 | 4 | 5;
  isUp?: boolean;
  pityAtPull: number;
  date: string;
}

export interface GachaState {
  starStones: number; // 星石
  limitedTickets: number; // 限定抽卡券
  standardTickets: number; // 純粹憶痕
  dailyIncome: number; // 每日預估星石
  daysPlanned: number; // 預計存幾天
  pity: {
    limited: number;
    limitedGuaranteed: boolean;
    standard: number;
    standardTotal: number; // 用於 50 抽自選里程碑
    novice: number;
    noviceTotal: number;
  };
  records: GachaRecord[];
}

export interface SavedTeam {
  id: string;
  name: string;
  characterIds: [string, string, string];
  kiboIds: [string, string, string];
  notes?: string;
}

export interface DamageBuild {
  label: string;
  atk: number;
  skillMultiplier: number; // %
  critRate: number; // %
  critDmg: number; // %
  dmgBonus: number; // %
  overlimitBonus: number; // 超限增傷 %
  enemyDefMult: number; // 防禦係數 0.1 ~ 1.0 (預設 0.5)
  enemyResPercent: number; // 敵人抗性 % (預設 10)
}

export interface AppData {
  version: number;
  updatedAt: number;
  kibos: KiboEntry[];
  cabinSpecimens: KiboSpecimen[];
  habitatMaps: HabitatMapLayer[];
  habitatPins: HabitatPin[];
  hatchTasks: HatchTask[];
  characters: CharacterEntry[];
  materials: MaterialInventory;
  stamina: StaminaState;
  todos: TodoItem[];
  gacha: GachaState;
  teams: SavedTeam[];
  damageBuilds: [DamageBuild, DamageBuild];
}

export type TabKey =
  | 'dashboard'
  | 'kibo'
  | 'ocr'
  | 'planner'
  | 'gacha'
  | 'team'
  | 'settings';

export interface OverlayWindowState {
  isClickThrough: boolean;
  isMiniMode: boolean;
  isAlwaysOnTop: boolean;
  opacity: number;
}

export interface CaptureSourceItem {
  id: string;
  name: string;
  isScreen: boolean;
  thumbnail: string;
}

export interface CaptureResult {
  ok: boolean;
  dataUrl?: string;
  width?: number;
  height?: number;
  sourceName?: string;
  error?: string;
}

export interface GithubUpdateResult {
  ok: boolean;
  repo: string;
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseName?: string;
  releaseNotes?: string;
  publishedAt?: string;
  releaseUrl?: string;
  downloadUrl?: string;
  assetName?: string;
  assetSizeBytes?: number;
  checkedAt: number;
  note?: string;
  error?: string;
}

declare global {
  interface Window {
    overlayAPI?: {
      isElectron: boolean;
      getState: () => Promise<OverlayWindowState>;
      setOpacity: (val: number) => Promise<number>;
      setAlwaysOnTop: (val: boolean) => Promise<boolean>;
      setClickThrough: (val: boolean) => Promise<boolean>;
      setCaptureInvisible?: (val: boolean) => Promise<boolean>;
      setIgnoreMouseTemp: (ignore: boolean) => void;
      toggleMini: (val?: boolean) => Promise<boolean>;
      minimize: () => Promise<void>;
      hide: () => Promise<void>;
      quit: () => Promise<void>;
      onStateChanged: (cb: (state: OverlayWindowState) => void) => () => void;
      listCaptureSources: () => Promise<{ ok: boolean; sources: CaptureSourceItem[]; error?: string }>;
      grabSource: (opts?: { sourceId?: string | null; hideOverlay?: boolean }) => Promise<CaptureResult>;
      onQuickCaptureResult: (cb: (res: CaptureResult) => void) => () => void;
      winOcrInfo?: () => Promise<{ ok: boolean; languages: string[]; error?: string }>;
      winOcrRecognize?: (payload: {
        dataUrl: string;
        lang?: string;
        withBoxes?: boolean;
      }) => Promise<{
        ok: boolean;
        text: string;
        lines?: string[];
        boxes?: {
          text: string;
          x: number;
          y: number;
          w: number;
          h: number;
          cx: number;
          cy: number;
        }[];
        error?: string;
      }>;
      inputSetMode?: (payload: {
        mode: 'seize' | 'postmsg' | 'sendmsg' | 'postmsg_cursor' | 'sendmsg_cursor';
      }) => Promise<{ ok: boolean; mode?: string; isAdmin?: boolean; error?: string }>;
      inputBindWindow?: (payload: {
        title?: string;
        focus?: boolean;
      }) => Promise<{
        ok: boolean;
        bound?: boolean;
        className?: string;
        windowTitle?: string;
        left?: number;
        top?: number;
        width?: number;
        height?: number;
        error?: string;
      }>;
      inputGetPos?: () => Promise<{ ok: boolean; x?: number; y?: number; error?: string }>;
      /** 設定預設座標空間：畫面是遊戲客戶區 (client)、整個主螢幕 (screen) 或含標題列的視窗擷取 (window) */
      inputSetSpace?: (payload: { space: InputCoordSpace }) => Promise<{ ok: boolean; space?: string; error?: string }>;
      /** 取得遊戲客戶區在「整個螢幕」或「視窗擷取」畫面中的位置（0..1 比例） */
      inputClientCrop?: (opts: { space: 'screen' | 'window'; title?: string }) => Promise<{
        ok: boolean;
        x?: number;
        y?: number;
        w?: number;
        h?: number;
        isIconic?: boolean;
        error?: string;
      }>;
      inputClickPct?: (payload: {
        rx: number;
        ry: number;
        space?: InputCoordSpace;
      }) => Promise<{ ok: boolean; x?: number; y?: number; tx?: number; ty?: number; sent?: number; error?: string }>;
      inputDragPct?: (payload: {
        rx1: number;
        ry1: number;
        rx2: number;
        ry2: number;
        steps?: number;
        space?: InputCoordSpace;
      }) => Promise<{ ok: boolean; x?: number; y?: number; error?: string }>;
      inputWheelPct?: (payload: {
        rx: number;
        ry: number;
        delta: number;
        space?: InputCoordSpace;
      }) => Promise<{ ok: boolean; x?: number; y?: number; error?: string }>;
      inputKeyTap?: (payload: { vk: number }) => Promise<{ ok: boolean; error?: string }>;
      inputSaveFocus?: () => Promise<{ ok: boolean; hasSaved?: boolean; error?: string }>;
      inputRestoreFocus?: () => Promise<{ ok: boolean; restored?: boolean; error?: string }>;
      captureBgWindow?: (opts?: {
        title?: string;
        maxWidth?: number;
      }) => Promise<{
        ok: boolean;
        dataUrl?: string;
        width?: number;
        height?: number;
        isBlack?: boolean;
        isForeground?: boolean;
        isMinimized?: boolean;
        captureBackend?: 'wgc' | 'printwindow';
        windowTitle?: string;
        elapsedMs?: number;
        error?: string;
      }>;
      releaseBgCapture?: () => Promise<{ ok: boolean; released?: boolean; error?: string }>;
      onAppBeforeQuit?: (cb: () => void) => () => void;
      onScriptEmergencyStop?: (cb: () => void) => () => void;
      loadData: () => Promise<{ ok: boolean; data: AppData | null; error?: string }>;
      saveData: (data: AppData) => Promise<{ ok: boolean; path?: string; error?: string }>;
      onDataSynced?: (cb: (data: AppData) => void) => () => void;
      toggleMapOverlay?: (forceOpen?: boolean) => Promise<boolean>;
      setMapOverlayClickThrough?: (val: boolean) => Promise<boolean>;
      setMapOverlayIgnoreTemp?: (ignore: boolean) => void;
      openExternal?: (url: string) => Promise<{ ok: boolean; error?: string }>;
      getAppVersion?: () => Promise<string>;
      checkGithubUpdate?: (opts?: { repo?: string }) => Promise<GithubUpdateResult>;
      exportJson: (payload: { defaultName: string; content: string }) => Promise<{ ok: boolean; filePath?: string; canceled?: boolean; error?: string }>;
      importJson: () => Promise<{ ok: boolean; content?: string; filePath?: string; canceled?: boolean; error?: string }>;
    };
  }
}

export type InputCoordSpace = 'client' | 'screen' | 'window';
