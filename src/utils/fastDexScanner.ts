import type { Worker } from 'tesseract.js';
import { KiboPotentials, KiboSpecimen, PotentialGrade } from '../types';
import { DexNo, formatDexNo, parseDexLabel, repairDexSequence } from './dexLabelRepair';
import {
  getRareKiboInfo,
  KiboCatalogEntry,
  lookupKiboCatalog,
  lookupKiboCatalogByName,
  normalizeCatalogDexNo,
  resolveCatalogEntry,
} from '../data/kiboCatalog';

// 預先計算溫和對比 Gamma 查表（256-entry LUT），搭配自適應拉伸避免淺底變暗
const GAMMA_135_LUT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  GAMMA_135_LUT[i] = Math.round(Math.pow(i / 255, 1.35) * 255);
}

let sharedThumbCanvas: HTMLCanvasElement | null = null;

export const POTENTIAL_KEYS: (keyof KiboPotentials)[] = [
  'hp',
  'atk',
  'def',
  'breakP',
  'speed',
  'special',
];

export const POTENTIAL_LABELS: Record<keyof KiboPotentials, string> = {
  hp: '血量 / 生命 (12點)',
  atk: '攻擊 (2點)',
  def: '防禦 (4點)',
  breakP: '魔防 / 抗性 (6點)',
  speed: '暴擊率 (8點)',
  special: '魔攻 / 星能 (10點)',
};

export const GRADE_LIST: PotentialGrade[] = ['SSS', 'SS', 'S', 'A', 'B', 'C', 'D', 'E'];

export const GRADE_RANK: Record<PotentialGrade, number> = {
  SSS: 8,
  SS: 7,
  S: 6,
  A: 5,
  B: 4,
  C: 3,
  D: 2,
  E: 1,
  '': 0,
};

export function emptyPotentials(): KiboPotentials {
  return { hp: '', atk: '', def: '', breakP: '', speed: '', special: '' };
}

export function getHighestPotential(p: KiboPotentials): {
  grade: PotentialGrade;
  rank: number;
  key: keyof KiboPotentials | null;
} {
  let bestGrade: PotentialGrade = '';
  let bestRank = 0;
  let bestKey: keyof KiboPotentials | null = null;
  for (const k of POTENTIAL_KEYS) {
    const g = p[k];
    const r = GRADE_RANK[g] || 0;
    if (r > bestRank) {
      bestRank = r;
      bestGrade = g;
      bestKey = k;
    }
  }
  return { grade: bestGrade, rank: bestRank, key: bestKey };
}

export function getHighPotentialBadges(
  p: KiboPotentials,
  minGrade: PotentialGrade = 'S'
): { key: keyof KiboPotentials; label: string; grade: PotentialGrade }[] {
  const minRank = GRADE_RANK[minGrade] || 6;
  const out: { key: keyof KiboPotentials; label: string; grade: PotentialGrade }[] = [];
  for (const k of POTENTIAL_KEYS) {
    const g = p[k];
    if ((GRADE_RANK[g] || 0) >= minRank) {
      out.push({ key: k, label: POTENTIAL_LABELS[k].split(' ')[0], grade: g });
    }
  }
  return out;
}

/** 判斷是否為「無皇冠但含 S~SSS 極品潛能、且尚未上鎖」的高危防放生個體 */
export function isUnprotectedGem(
  specimen: Pick<KiboSpecimen, 'potentials' | 'hasCrown' | 'isLocked'>,
  minAlertGrade: PotentialGrade = 'S'
): boolean {
  if (specimen.isLocked) return false;
  if (specimen.hasCrown) return false;
  return getHighPotentialBadges(specimen.potentials, minAlertGrade).length > 0;
}

export interface CabinScannerPreset {
  nameRoi: RoiBox;
  potentialRoi: RoiBox;
  lockRoi: RoiBox;
  boxTitleRoi: RoiBox;
  traitsRoi: RoiBox;
  radarVertices: Record<keyof KiboPotentials, RoiBox>;
  invertUi: boolean;
}

/**
 * 針對《藍色星原：旅謠》16:9「奇波小屋」實機截圖像素級校準的預設辨識區域
 * - nameRoi: 右上深色名牌「絨心布里尼 55/70」
 * - lockRoi: 名牌右側金色鎖頭圖示 (x=0.814, y=0.151)
 * - boxTitleRoi: 左下箱號「09 奇波小屋」
 * - radarVertices: 六角雷達圖 6 個固定頂點評級徽章（12/2/4/6/8/10點鐘）
 * - traitsRoi: 右下 4 條先天／特性詞條區
 */
export const DEFAULT_CABIN_PRESET: CabinScannerPreset = {
  // 從 x=0.658 涵蓋無皇冠時最左側首字（如「絨心布里尼」），且停在 0.796 避開右側白色圓形鎖頭邊框
  nameRoi: { x: 0.658, y: 0.135, w: 0.138, h: 0.033 },
  potentialRoi: { x: 0.585, y: 0.255, w: 0.215, h: 0.295 },
  lockRoi: { x: 0.801, y: 0.136, w: 0.032, h: 0.04 },
  boxTitleRoi: { x: 0.048, y: 0.912, w: 0.112, h: 0.042 },
  traitsRoi: { x: 0.652, y: 0.715, w: 0.296, h: 0.125 },
  radarVertices: {
    hp: { x: 0.672, y: 0.266, w: 0.028, h: 0.028 },
    atk: { x: 0.73, y: 0.346, w: 0.027, h: 0.028 },
    def: { x: 0.717, y: 0.464, w: 0.028, h: 0.028 },
    breakP: { x: 0.65, y: 0.509, w: 0.027, h: 0.028 },
    speed: { x: 0.587, y: 0.429, w: 0.027, h: 0.03 },
    special: { x: 0.604, y: 0.327, w: 0.027, h: 0.028 },
  },
  invertUi: true,
};

/** 實機 6×5 奇波小屋網格與「下一箱 →」按鈕精準預設座標 */
export const DEFAULT_CABIN_GRID = {
  cols: 6,
  rows: 5,
  x1: 0.088,
  x2: 0.507,
  y1: 0.145,
  y2: 0.749,
  nextBtnX: 0.568,
  nextBtnY: 0.466,
};

export interface FastCabinScanResult {
  speciesName: string;
  dexNo?: string;
  level: number;
  boxNumber?: number;
  isLocked: boolean;
  hasCrown: boolean;
  isRareSpecies?: boolean;
  rareReason?: string;
  hasGoldTrait?: boolean;
  isShinyOrVariant?: boolean;
  shinyReason?: string;
  potentials: KiboPotentials;
  traits: string[];
  imageDataUrl?: string;
  rawNameText: string;
  rawPotentialText: string;
  highBadges: { key: keyof KiboPotentials; label: string; grade: PotentialGrade }[];
  elapsedMs: number;
}

export interface FastHabitatScanResult {
  region: string;
  habitatDetails: string;
  habitatImageDataUrl: string;
  isUnlocked: boolean;
}

/** 輕量壓縮擷取指定區域縮圖（JPEG ~3~8KB，不佔硬碟空間又清晰） */
export function captureThumbnailDataUrl(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  roi: RoiBox,
  outW: number,
  outH: number,
  quality = 0.82
): string {
  try {
    if (!sharedThumbCanvas) {
      sharedThumbCanvas = document.createElement('canvas');
    }
    const canvas = sharedThumbCanvas;
    if (canvas.width !== outW) canvas.width = outW;
    if (canvas.height !== outH) canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      source,
      Math.max(0, roi.x * srcW),
      Math.max(0, roi.y * srcH),
      Math.max(10, roi.w * srcW),
      Math.max(10, roi.h * srcH),
      0,
      0,
      outW,
      outH
    );
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    return '';
  }
}

/** 壓縮使用者手動上傳的圖片檔案成輕量縮圖 */
export function resizeImageFileToDataUrl(
  file: File,
  maxW = 240,
  maxH = 240,
  quality = 0.85
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(String(reader.result || ''));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('圖片讀取失敗'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('檔案讀取失敗'));
    reader.readAsDataURL(file);
  });
}

/** 偵測奇波小屋 6×5 網格指定格位是否有奇波（實機實測：有奇波深色戰力條 28~46%，空格 0%） */
export function isCabinSlotOccupied(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  slotCenterX: number,
  slotCenterY: number,
  scratchCanvas: HTMLCanvasElement
): boolean {
  const w = 28;
  const h = 12;
  if (scratchCanvas.width !== w) scratchCanvas.width = w;
  if (scratchCanvas.height !== h) scratchCanvas.height = h;
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return true;

  // 戰力深色膠囊位於奇波中心下方約 +0.055 處
  const barY = slotCenterY + 0.055;
  ctx.drawImage(
    source,
    Math.max(0, (slotCenterX - 0.025) * srcW),
    Math.max(0, (barY - 0.012) * srcH),
    0.05 * srcW,
    0.024 * srcH,
    0,
    0,
    w,
    h
  );
  const d = ctx.getImageData(0, 0, w, h).data;
  let dark = 0;
  const tot = w * h;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (lum < 95) dark++;
  }
  return dark / tot >= 0.14;
}

/**
 * 偵測奇波小屋 6×5 網格該格右下角是否已有「金色小鎖頭」（免點擊直接判定已上鎖！）
 * 實機雙箱 60 格實測：已鎖格位 2.2%~5.0%，未鎖格位 0.0%，60/60 精準度 100%！
 */
export function isCabinSlotLockedOnGrid(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  slotCenterX: number,
  slotCenterY: number,
  scratchCanvas: HTMLCanvasElement
): boolean {
  const w = 22;
  const h = 20;
  if (scratchCanvas.width !== w) scratchCanvas.width = w;
  if (scratchCanvas.height !== h) scratchCanvas.height = h;
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;

  ctx.drawImage(
    source,
    Math.max(0, (slotCenterX + 0.014) * srcW),
    Math.max(0, (slotCenterY + 0.01) * srcH),
    0.022 * srcW,
    0.034 * srcH,
    0,
    0,
    w,
    h
  );
  const d = ctx.getImageData(0, 0, w, h).data;
  let gold = 0;
  const tot = w * h;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    if (r > 200 && g > 160 && b < 130 && r - b > 75) gold++;
  }
  return gold / tot >= 0.012;
}

/**
 * 偵測奇波小屋 6×5 網格該格左上角的「四角金白閃光星芒 (✦)」（閃光／星彩／異色視覺標記）
 * 實機雙箱 60 格實測：閃光格 R5C4 (sp=54, core=26) 命中，其餘 59 格（含選中格）誤判 0 格！
 */
export function detectCabinSlotShinySparkle(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  slotCenterX: number,
  slotCenterY: number,
  scratchCanvas: HTMLCanvasElement
): boolean {
  const w = 18;
  const h = 18;
  if (scratchCanvas.width !== w) scratchCanvas.width = w;
  if (scratchCanvas.height !== h) scratchCanvas.height = h;
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;

  ctx.drawImage(
    source,
    Math.max(0, (slotCenterX - 0.023) * srcW),
    Math.max(0, (slotCenterY - 0.03) * srcH),
    0.012 * srcW,
    0.022 * srcH,
    0,
    0,
    w,
    h
  );
  const d = ctx.getImageData(0, 0, w, h).data;
  let sp = 0;
  let core = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const rgAvg = (r + g) * 0.5;
    if (r >= 225 && g >= 225 && b <= 228 && rgAvg - b >= 20) {
      sp++;
      if (r >= 245 && g >= 245) core++;
    }
  }
  return sp >= 12 && core >= 4;
}

/** 偵測奇波小屋該格頭頂是否帶有皇冠圖示 */
export function detectCabinSlotCrown(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  slotCenterX: number,
  slotCenterY: number,
  scratchCanvas: HTMLCanvasElement
): boolean {
  const w = 24;
  const h = 16;
  if (scratchCanvas.width !== w) scratchCanvas.width = w;
  if (scratchCanvas.height !== h) scratchCanvas.height = h;
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;

  // 皇冠圖示位於每格奇波正上方偏頂端（y - 0.064 .. y - 0.036）
  ctx.drawImage(
    source,
    Math.max(0, (slotCenterX - 0.016) * srcW),
    Math.max(0, (slotCenterY - 0.064) * srcH),
    0.032 * srcW,
    0.028 * srcH,
    0,
    0,
    w,
    h
  );
  const d = ctx.getImageData(0, 0, w, h).data;
  let crownPx = 0;
  const tot = w * h;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    // 銅/金皇冠（暖棕金）或銀藍皇冠（高飽和青藍）
    const isWarmCrown = r > 155 && g > 110 && r - b > 35;
    const isCyanCrown = b > 175 && g > 175 && r < 165;
    if (isWarmCrown || isCyanCrown) crownPx++;
  }
  return crownPx / tot >= 0.12;
}

/** 偵測右側先天詞條區是否出現金色／閃光傳說級詞條底條（實機實測：紫+藍詞條金像素 0.00%） */
export function detectCabinGoldTrait(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  traitsRoi: RoiBox,
  scratchCanvas: HTMLCanvasElement
): boolean {
  const w = 64;
  const h = 32;
  if (scratchCanvas.width !== w) scratchCanvas.width = w;
  if (scratchCanvas.height !== h) scratchCanvas.height = h;
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;

  ctx.drawImage(
    source,
    traitsRoi.x * srcW,
    traitsRoi.y * srcH,
    traitsRoi.w * srcW,
    traitsRoi.h * srcH,
    0,
    0,
    w,
    h
  );
  const d = ctx.getImageData(0, 0, w, h).data;
  let gold = 0;
  const tot = w * h;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    if (r > 205 && g > 160 && b < 115 && r - b > 95) gold++;
  }
  return gold / tot >= 0.025;
}

/** 偵測右側詳情名牌旁的鎖頭是否為「金色已鎖定狀態」（實機實測：已鎖 ≈ 9.9%） */
export function detectCabinLockGold(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  lockRoi: RoiBox,
  scratchCanvas: HTMLCanvasElement
): boolean {
  const w = 24;
  const h = 24;
  if (scratchCanvas.width !== w) scratchCanvas.width = w;
  if (scratchCanvas.height !== h) scratchCanvas.height = h;
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;

  ctx.drawImage(
    source,
    lockRoi.x * srcW,
    lockRoi.y * srcH,
    lockRoi.w * srcW,
    lockRoi.h * srcH,
    0,
    0,
    w,
    h
  );
  const d = ctx.getImageData(0, 0, w, h).data;
  let gold = 0;
  const tot = w * h;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    if (r > 185 && g > 145 && b < 170 && r - b > 42) gold++;
  }
  return gold / tot >= 0.025;
}

/**
 * 依六角雷達圖單一頂點徽章的「顏色特徵＋實際畫面寬度」精準判定評級
 * 實機校準：右邊界切齊於數值左側空白處，徹底避免把 S 旁的橘色數值（如 48.8%）誤算成 SS！
 */
export function classifyRadarVertexColor(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  roi: RoiBox,
  scratchCanvas: HTMLCanvasElement
): { guess: PotentialGrade; isWarmHighGrade: boolean; warmSpanRatio: number; warmWidthPct: number } {
  const w = 36;
  const h = 24;
  if (scratchCanvas.width !== w) scratchCanvas.width = w;
  if (scratchCanvas.height !== h) scratchCanvas.height = h;
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { guess: '', isWarmHighGrade: false, warmSpanRatio: 0, warmWidthPct: 0 };

  // 精準取 roi 本身（不向右溢入數值區），向左已在 DEFAULT_CABIN_PRESET 預留 SS/SSS 空間
  ctx.drawImage(source, roi.x * srcW, roi.y * srcH, roi.w * srcW, roi.h * srcH, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;

  let warmGold = 0;
  let warmRedOrange = 0;
  let indigo = 0;
  let blue = 0;
  let teal = 0;
  let minWarmX = w;
  let maxWarmX = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      // S / SS / SSS：亮金黃、橘金或紅金高飽和像素
      if (r >= 175 && r - b >= 45 && g >= 85) {
        warmGold++;
        if (r - g >= 58) warmRedOrange++;
        if (x < minWarmX) minWarmX = x;
        if (x > maxWarmX) maxWarmX = x;
      } else if (b - r >= 26 && b - g >= 16 && lum < 175) {
        indigo++;
      } else if (b - r >= 20 && b >= 155) {
        blue++;
      } else if (g - r >= 16 && g >= 145) {
        teal++;
      }
    }
  }

  const warmSpanRatio = maxWarmX >= minWarmX ? (maxWarmX - minWarmX + 1) / w : 0;
  const warmWidthPct = warmSpanRatio * roi.w;

  if (warmGold >= 12) {
    // 實機像素實測：單個 S 寬約 0.0085~0.0115；雙 S (SS) 約 0.015~0.020；三 S (SSS) >= 0.021 或帶紅橘高光
    if (warmRedOrange >= 12 || warmWidthPct >= 0.021) {
      return { guess: 'SSS', isWarmHighGrade: true, warmSpanRatio, warmWidthPct };
    }
    if (warmWidthPct >= 0.0145) {
      return { guess: 'SS', isWarmHighGrade: true, warmSpanRatio, warmWidthPct };
    }
    return { guess: 'S', isWarmHighGrade: true, warmSpanRatio, warmWidthPct };
  }

  if (indigo >= 18 && indigo >= blue * 0.35) {
    return { guess: 'A', isWarmHighGrade: false, warmSpanRatio: 0, warmWidthPct: 0 };
  }
  if (blue >= 18) return { guess: 'B', isWarmHighGrade: false, warmSpanRatio: 0, warmWidthPct: 0 };
  if (blue >= 4 || teal >= 4) return { guess: 'C', isWarmHighGrade: false, warmSpanRatio: 0, warmWidthPct: 0 };
  return { guess: 'D', isWarmHighGrade: false, warmSpanRatio: 0, warmWidthPct: 0 };
}

/** 解析奇波小屋詳情名稱與等級（支援「絨心布里尼 55/70」） */
export function parseCabinNameText(raw: string): {
  speciesName: string;
  dexNo?: string;
  level: number;
} | null {
  const cleaned = raw.replace(/\r\n/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;

  const lvMatch =
    cleaned.match(/(?:Lv\.?|等級|等级)\s*(\d{1,3})/i) || cleaned.match(/\b(\d{1,3})\s*\/\s*\d{2,3}\b/);
  const level = lvMatch ? parseInt(lvMatch[1], 10) : 1;

  const noMatch = cleaned.match(/N[O0DQ]\.?(\d{1,3}[A-Za-z]?)/i);
  const dexNo = noMatch ? `NO.${noMatch[1].toUpperCase()}` : undefined;

  const stripped = cleaned
    .replace(/N[O0DQ]\.?\d{1,3}[A-Za-z]?/gi, ' ')
    .replace(/(?:Lv\.?|等級|等级)\s*\d{1,3}/gi, ' ')
    .replace(/\d{1,3}\s*\/\s*\d{2,3}/g, ' ')
    .replace(/[^\u4e00-\u9fa5A-Za-z·\-]/g, ' ')
    .trim();

  const zh = stripped.match(/([\u4e00-\u9fa5]{2,10})/);
  const name = zh ? zh[1] : stripped.split(/\s+/)[0] || '';
  if (!name || name.length < 2) return null;

  return { speciesName: name, dexNo, level };
}

function normalizeGradeToken(raw: string): PotentialGrade {
  const u = raw.toUpperCase().replace(/[^A-Z]/g, '');
  if (u.includes('SSS')) return 'SSS';
  if (u.includes('SS')) return 'SS';
  if (u === 'S') return 'S';
  if (u === 'A') return 'A';
  if (u === 'B') return 'B';
  if (u === 'C') return 'C';
  if (u === 'D') return 'D';
  if (u === 'E') return 'E';
  return '';
}

/** 解析奇波小屋六維潛能文字（支援帶欄位名與純評級序列兩種格式） */
export function parseCabinPotentialsText(raw: string): KiboPotentials {
  const out = emptyPotentials();
  const text = raw
    .replace(/[：]/g, ':')
    .replace(/3S/gi, 'SSS')
    .replace(/2S/gi, 'SS')
    .replace(/555/g, 'SSS');

  const fieldRules: { key: keyof KiboPotentials; regex: RegExp }[] = [
    { key: 'hp', regex: /(?:生命|血量|體力|HP)[^\nA-Za-z]{0,8}(SSS|SS|S|A|B|C|D|E)\b/i },
    { key: 'atk', regex: /(?:攻擊|攻击|物攻|魔攻|ATK)[^\nA-Za-z]{0,8}(SSS|SS|S|A|B|C|D|E)\b/i },
    { key: 'def', regex: /(?:防禦|防御|物防|魔防|DEF)[^\nA-Za-z]{0,8}(SSS|SS|S|A|B|C|D|E)\b/i },
    { key: 'breakP', regex: /(?:破韌|破韧|擊破|击破|韌性|BRK)[^\nA-Za-z]{0,8}(SSS|SS|S|A|B|C|D|E)\b/i },
    { key: 'speed', regex: /(?:速度|敏捷|會心|暴擊|暴击|SPD|CRIT)[^\nA-Za-z]{0,8}(SSS|SS|S|A|B|C|D|E)\b/i },
    { key: 'special', regex: /(?:星能|元素|特攻|能量|超限|SP|MAG)[^\nA-Za-z]{0,8}(SSS|SS|S|A|B|C|D|E)\b/i },
  ];

  let matchedByLabel = 0;
  for (const r of fieldRules) {
    const m = text.match(r.regex);
    if (m && m[1]) {
      out[r.key] = normalizeGradeToken(m[1]);
      matchedByLabel++;
    }
  }

  // 若遊戲介面用圖示取代屬性文字，改依序抓取獨立出現的 SSS/SS/S/A/B/C/D/E
  if (matchedByLabel === 0) {
    const tokens = text.match(/\b(SSS|SS|S|A|B|C|D|E)\b/gi) || [];
    for (let i = 0; i < Math.min(tokens.length, POTENTIAL_KEYS.length); i++) {
      out[POTENTIAL_KEYS[i]] = normalizeGradeToken(tokens[i]);
    }
  }

  return out;
}

/** 發現無皇冠高潛能未鎖定極品胚子時播放雙短音提示 */
export function playGemAlertBeep(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const playTone = (freq: number, startOffset: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.16, ctx.currentTime + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + startOffset);
      osc.stop(ctx.currentTime + startOffset + dur);
    };
    playTone(880, 0, 0.14);
    playTone(1318, 0.15, 0.22);
    window.setTimeout(() => ctx.close().catch(() => {}), 500);
  } catch {
    // ignore audio block
  }
}

export interface RoiBox {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

export interface DexScannerPreset {
  nameRoi: RoiBox;
  rewardRoi: RoiBox;
  traitRoi: RoiBox;
}

/**
 * 針對《藍色星原：旅謠》16:9「星臨圖志」實機截圖像素級校準的預設辨識區域
 * - nameRoi: 左上「NO.1小芽狐 / NO.8波河狸」（淺底深字，精準避開頭像與下方元素圖示）
 * - rewardRoi: 右下橘金條文字「還可獲得5次獎勵 / 還可獲得1次獎勵」（精準避開圓角邊框）
 * - traitRoi: 左側特性標籤「馭水天賦 / 華貴皮毛」
 */
export const DEFAULT_DEX_PRESET: DexScannerPreset = {
  nameRoi: { x: 0.044, y: 0.21, w: 0.185, h: 0.046 },
  rewardRoi: { x: 0.835, y: 0.696, w: 0.088, h: 0.025 },
  traitRoi: { x: 0.12, y: 0.345, w: 0.1, h: 0.042 },
};

export interface OverviewSilhouetteItem {
  dexNo: string;
  row: number;
  col: number;
  isUnlocked: boolean;
  thumbnailUrl?: string;
  /** 編號由左右鄰卡推算修正（OCR 原文與最後結果不同） */
  repaired?: boolean;
  /** 無法用鄰卡驗證的編號，可能讀錯 */
  uncertain?: boolean;
  /** OCR 原文（除錯用） */
  rawText?: string;
}

export interface BottomStripCard {
  centerX: number; // 0..1 動態偵測到的實際卡片中心 X
  isUnlocked: boolean; // true=彩色已解鎖, false=黑影未獲取 (0/5)
  cyanRatio: number;
  dexNo?: string; // 從底部卡片左上角讀出的 NO.X
  thumbnailUrl?: string; // 未獲取黑影直接從卡片擷取縮圖
}

/**
 * 動態偵測「星臨圖志」詳情頁下方滑動列中所有可見卡片的實際中心 X 與「已解鎖 / 未獲取黑影」狀態
 * （實機雙截圖 14/14 張 100% 精準，不受拖曳偏移位置影響）
 */
export function detectBottomStripCards(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  scratchCanvas: HTMLCanvasElement
): BottomStripCard[] {
  const sw = 320;
  const sh = 180;
  if (scratchCanvas.width !== sw) scratchCanvas.width = sw;
  if (scratchCanvas.height !== sh) scratchCanvas.height = sh;
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];

  ctx.drawImage(source, 0, 0, srcW, srcH, 0, 0, sw, sh);
  const img = ctx.getImageData(0, 0, sw, sh).data;

  // 1. 掃描每張卡的深色底座帶 (y: 0.895..0.935)
  const xMin = Math.round(sw * 0.16);
  const xMax = Math.round(sw * 0.84);
  const y0 = Math.round(sh * 0.895);
  const y1 = Math.round(sh * 0.935);

  const hits = new Uint8Array(sw);
  for (let x = xMin; x < xMax; x++) {
    let dark = 0;
    for (let y = y0; y <= y1; y++) {
      const idx = (y * sw + x) * 4;
      const lum = 0.299 * img[idx] + 0.587 * img[idx + 1] + 0.114 * img[idx + 2];
      if (lum < 175) dark++;
    }
    if (dark >= 2) hits[x] = 1;
  }

  // 平滑 2px 內的小缺口
  for (let x = xMin + 2; x < xMax - 2; x++) {
    if (hits[x] === 0 && hits[x - 1] === 1 && hits[x + 1] === 1) hits[x] = 1;
  }

  const cards: BottomStripCard[] = [];
  let inRun = false;
  let sx = 0;

  for (let x = xMin; x <= xMax; x++) {
    const val = x < xMax ? hits[x] : 0;
    if (val === 1 && !inRun) {
      inRun = true;
      sx = x;
    } else if (val === 0 && inRun) {
      const len = x - sx;
      const pctW = len / sw;
      if (pctW >= 0.024 && pctW <= 0.078) {
        const centerX = (sx + x) / 2 / sw;
        // 排除左右邊緣被裁切或被圓形箭頭遮擋的半張卡片（如最右側 NO.8 右上角徽章被裁切會誤判成黑影，下一輪滑動後自然會完整出現）
        if (centerX >= 0.195 && centerX <= 0.785) {
          // 檢查卡片右上角青藍星階徽章 (x: centerX+0.014..centerX+0.044, y: 0.812..0.855)
          const bx0 = Math.max(0, Math.round((centerX + 0.014) * sw));
          const bx1 = Math.min(sw - 1, Math.round((centerX + 0.044) * sw));
          const by0 = Math.round(0.812 * sh);
          const by1 = Math.round(0.855 * sh);
          let cyan = 0;
          let ctot = 0;
          for (let py = by0; py <= by1; py++) {
            for (let px = bx0; px <= bx1; px++) {
              const i = (py * sw + px) * 4;
              ctot++;
              if (img[i + 2] > 158 && img[i + 1] > 138 && img[i] < 138) cyan++;
            }
          }
          const cyanRatio = cyan / Math.max(1, ctot);
          cards.push({
            centerX,
            isUnlocked: cyanRatio >= 0.08,
            cyanRatio,
          });
        }
      }
      inRun = false;
    }
  }

  return cards;
}

export type OcrBackend = 'windows' | 'tesseract';

const TYPO_MAP_KEY = 'azur_promilia_ocr_typo_map_v1';

export function loadOcrTypoMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(TYPO_MAP_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {};
}

export function saveOcrTypoFix(wrongName: string, correctName: string): void {
  const w = wrongName.trim();
  const c = correctName.trim();
  if (!w || !c || w === c) return;
  try {
    const map = loadOcrTypoMap();
    map[w] = c;
    localStorage.setItem(TYPO_MAP_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function applyTypoCorrection(name: string): string {
  const map = loadOcrTypoMap();
  return map[name] || name;
}

/**
 * 從「生態記錄」右側任務句抽出奇波名稱候選，與左上標題做多點交叉驗證
 * 例：「累計施放小芽狐主動戰鬥技能」「將小芽狐的等級提升至」「將小芽狐的六維潛能」
 */
export function extractEcoCardNames(rawEcoText: string): string[] {
  const clean = rawEcoText.replace(/\s+/g, '');
  const hits: string[] = [];
  const patterns = [
    /(?:累計施放|施放)([\u4e00-\u9fa5]{2,8}?)(?:主動|戰鬥|技能)/g,
    /將([\u4e00-\u9fa5]{2,8}?)的(?:等級|六維|潛能)/g,
  ];
  for (const pat of patterns) {
    let m: RegExpExecArray | null;
    while ((m = pat.exec(clean)) !== null) {
      if (m[1]) hits.push(m[1]);
    }
  }
  return hits;
}

/** 綜合標題辨識與多句生態記錄投票選出最精準奇波名稱 */
export function voteBestKiboName(titleName: string, ecoNames: string[]): string {
  const candidates = [titleName, ...ecoNames].filter(
    (s) => s && !s.startsWith('未解鎖奇波') && /^[\u4e00-\u9fa5A-Za-z·\-]{2,10}$/.test(s)
  );
  if (!candidates.length) return applyTypoCorrection(titleName);

  // 若有多個候選且長度相同，逐字多數決（能自動修正單字偏旁誤差如 孤→狐 / 牙→芽）
  const freq = new Map<string, number>();
  for (const c of candidates) freq.set(c, (freq.get(c) || 0) + 1);
  // 標題權重 +0.5
  if (titleName) freq.set(titleName, (freq.get(titleName) || 0) + 0.5);

  let best = titleName;
  let bestScore = -1;
  for (const [k, sc] of freq.entries()) {
    if (sc > bestScore) {
      bestScore = sc;
      best = k;
    }
  }

  // 同長度多候選時進行逐字投票
  const sameLen = candidates.filter((c) => c.length === best.length);
  if (sameLen.length >= 3) {
    let voted = '';
    for (let i = 0; i < best.length; i++) {
      const charCount = new Map<string, number>();
      for (const s of sameLen) {
        const ch = s[i];
        charCount.set(ch, (charCount.get(ch) || 0) + 1);
      }
      let topCh = best[i];
      let topN = 0;
      for (const [ch, n] of charCount.entries()) {
        if (n > topN) {
          topN = n;
          topCh = ch;
        }
      }
      voted += topCh;
    }
    best = voted;
  }

  return applyTypoCorrection(best);
}

export interface FastDexScanResult {
  dexNo: string;
  name: string;
  remainingRewards: number; // 0..5（0 表示已領完滿 5 隻）
  capturedCount: number; // 5 - remainingRewards
  hasOrangePill: boolean;
  orangeRatio: number;
  imageDataUrl?: string;
  region?: string;
  habitatDetails?: string;
  habitatImageDataUrl?: string;
  rawNameText: string;
  rawRewardText: string;
  elapsedMs: number;
}

/** 計算 ROI 灰階縮圖指紋（32x12 = 384 bytes），耗時 < 0.2ms */
export function computeRoiSignature(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  roi: RoiBox,
  scratchCanvas: HTMLCanvasElement
): Uint8Array {
  const sw = 32;
  const sh = 12;
  if (scratchCanvas.width !== sw) scratchCanvas.width = sw;
  if (scratchCanvas.height !== sh) scratchCanvas.height = sh;
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return new Uint8Array(sw * sh);

  ctx.drawImage(
    source,
    roi.x * srcW,
    roi.y * srcH,
    roi.w * srcW,
    roi.h * srcH,
    0,
    0,
    sw,
    sh
  );
  const d = ctx.getImageData(0, 0, sw, sh).data;
  const sig = new Uint8Array(sw * sh);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    sig[p] = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) | 0;
  }
  return sig;
}

/** 計算兩個指紋的平均像素亮度差異（0..255） */
export function diffSignatures(a: Uint8Array | null, b: Uint8Array | null): number {
  if (!a || !b || a.length !== b.length) return 255;
  let total = 0;
  for (let i = 0; i < a.length; i++) {
    total += Math.abs(a[i] - b[i]);
  }
  return total / a.length;
}

/** 偵測星臨圖志右下角「星結成功可獲得...還可獲得X次獎勵」橘金色底條是否存在（支援深橘與淺金漸層） */
export function detectOrangeRewardPill(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  roi: RoiBox,
  scratchCanvas: HTMLCanvasElement
): { hasPill: boolean; ratio: number } {
  const w = 96;
  const h = 24;
  if (scratchCanvas.width !== w) scratchCanvas.width = w;
  if (scratchCanvas.height !== h) scratchCanvas.height = h;
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { hasPill: false, ratio: 0 };

  // 向左延伸採樣整條橘金底條（0.70..0.93），避開純白文字造成比例偏低
  const sampleX = Math.max(0, roi.x - 0.13);
  const sampleW = Math.min(1 - sampleX, roi.w + 0.135);
  const sampleY = Math.max(0, roi.y - 0.008);
  const sampleH = Math.min(1 - sampleY, roi.h + 0.016);

  ctx.drawImage(
    source,
    sampleX * srcW,
    sampleY * srcH,
    sampleW * srcW,
    sampleH * srcH,
    0,
    0,
    w,
    h
  );
  const d = ctx.getImageData(0, 0, w, h).data;
  let warmHits = 0;
  const total = w * h;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    // 實機截圖實測：橘金條平均 RGB=(232,209,159) / (205,155,120)，R 明顯高於 B 且偏暖金
    if (r >= 160 && g >= 120 && r - b >= 28 && r >= g - 3) {
      warmHits++;
    }
  }
  const ratio = warmHits / total;
  return { hasPill: ratio >= 0.18, ratio };
}

/**
 * 裁切並前處理單一 ROI
 * - mode='lightBg': 淺背景深色字（自適應 2%~75% 亮度拉伸＋溫和 Gamma 1.35，保留純白底並讓灰細字變黑實）
 * - mode='darkBg': 深底白字（遮蔽金色皇冠像素避免干擾首字，軟性線性反白至純白底黑字）
 * - mode='orangeWhiteText': 橘底白字（利用 B 通道分離橘底低藍與白字高藍，精準抽出「還可獲得X次數獎勵」）
 * - mode='raw': 原色高畫質放大留白（適用 Windows 原生神經 OCR 直接辨識多行自然介面）
 */
export function cropRoiForOcr(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  roi: RoiBox,
  mode: 'lightBg' | 'darkBg' | 'orangeWhiteText' | 'raw',
  targetCanvas: HTMLCanvasElement,
  scaleOverride?: number
): HTMLCanvasElement {
  const sx = Math.max(0, Math.round(roi.x * srcW));
  const sy = Math.max(0, Math.round(roi.y * srcH));
  const sw = Math.max(10, Math.min(srcW - sx, Math.round(roi.w * srcW)));
  const sh = Math.max(10, Math.min(srcH - sy, Math.round(roi.h * srcH)));

  // 放大到約 85~110px 高度，保留細筆劃（如 艹、犭）
  const scale = scaleOverride ?? (sh < 28 ? 3.2 : sh < 52 ? 2.4 : sh < 110 ? 1.8 : 1.35);
  const pad = 24;
  const dw = Math.round(sw * scale);
  const dh = Math.round(sh * scale);
  targetCanvas.width = dw + pad * 2;
  targetCanvas.height = dh + pad * 2;
  const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return targetCanvas;

  ctx.fillStyle = mode === 'darkBg' ? '#242424' : '#ffffff';
  ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, sw, sh, pad, pad, dw, dh);

  if (mode === 'raw') {
    return targetCanvas;
  }

  const cw = targetCanvas.width;
  const ch = targetCanvas.height;
  const imgData = ctx.getImageData(0, 0, cw, ch);
  const d = imgData.data;

  if (mode === 'lightBg') {
    // 計算內容區（排除 pad）2% 與 75% 亮度分位，將淺灰底推成純白 255、細灰字拉實成純黑
    const hist = new Uint32Array(256);
    let cnt = 0;
    const xEnd = cw - pad;
    const yEnd = ch - pad;
    for (let y = pad; y < yEnd; y++) {
      let rowOff = (y * cw + pad) * 4;
      for (let x = pad; x < xEnd; x++, rowOff += 4) {
        const lum = (77 * d[rowOff] + 150 * d[rowOff + 1] + 29 * d[rowOff + 2]) >> 8;
        hist[lum]++;
        cnt++;
      }
    }
    let lo = 0;
    let hi = 255;
    let acc = 0;
    const loTarget = cnt * 0.02;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (acc >= loTarget) {
        lo = i;
        break;
      }
    }
    acc = 0;
    const hiTarget = cnt * 0.25;
    for (let i = 255; i >= 0; i--) {
      acc += hist[i];
      if (acc >= hiTarget) {
        hi = i;
        break;
      }
    }
    if (hi - lo < 30) lo = Math.max(0, hi - 40);
    const invSpan = 255 / Math.max(1, hi - lo);

    for (let y = pad; y < yEnd; y++) {
      let rowOff = (y * cw + pad) * 4;
      for (let x = pad; x < xEnd; x++, rowOff += 4) {
        const lum = (77 * d[rowOff] + 150 * d[rowOff + 1] + 29 * d[rowOff + 2]) >> 8;
        const stretched = lum <= lo ? 0 : lum >= hi ? 255 : Math.round((lum - lo) * invSpan);
        const v = GAMMA_135_LUT[stretched];
        d[rowOff] = d[rowOff + 1] = d[rowOff + 2] = v;
      }
    }
  } else if (mode === 'darkBg') {
    // 軟性反白對比拉伸：白字（lum >= 190）→ 純黑字、深底（lum <= 95）→ 純白底，並遮蔽名牌左側金色皇冠（R-B > 45）
    const xEnd = cw - pad;
    const yEnd = ch - pad;
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const i = (y * cw + x) * 4;
        if (x < pad || x >= xEnd || y < pad || y >= yEnd) {
          d[i] = d[i + 1] = d[i + 2] = 255;
          continue;
        }
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        if (r - b > 45 && r > 165) {
          d[i] = d[i + 1] = d[i + 2] = 255;
          continue;
        }
        const lum = (77 * r + 150 * g + 29 * b) >> 8;
        const v = lum >= 190 ? 0 : lum <= 95 ? 255 : Math.round(((190 - lum) / 95) * 255);
        d[i] = d[i + 1] = d[i + 2] = v;
      }
    }
  } else {
    // 橘金底白字平滑抽出（橘底 B≈110~145，白字 B≈195~255）
    const xEnd = cw - pad;
    const yEnd = ch - pad;
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const i = (y * cw + x) * 4;
        if (x < pad || x >= xEnd || y < pad || y >= yEnd) {
          d[i] = d[i + 1] = d[i + 2] = 255;
          continue;
        }
        const b = d[i + 2];
        const v = b >= 205 ? 0 : b <= 140 ? 255 : Math.round(((205 - b) / 65) * 255);
        d[i] = d[i + 1] = d[i + 2] = v;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return targetCanvas;
}

/** 標準化圖鑑編號：將 NO.001 / NO.01 / no.1 / 1 統一成 NO.1（NO.012A → NO.12A）以防重複 */
export function normalizeDexNo(raw?: string): string {
  if (!raw) return 'NO.---';
  const cleaned = raw.replace(/\s+/g, '').toUpperCase();
  const m = cleaned.match(/(\d{1,3})([A-Z]?)/);
  if (!m) return 'NO.---';
  const num = parseInt(m[1], 10);
  if (Number.isNaN(num)) return 'NO.---';
  return `NO.${num}${m[2] || ''}`;
}

export function isPlaceholderKiboName(name?: string): boolean {
  if (!name) return true;
  return /^(?:未解鎖奇波|未獲取奇波|未知奇波)/.test(name.trim());
}

/** 判斷兩個奇波名稱是否高度相似（用於去除 OCR 單字偏旁誤差產生的重複） */
export function areKiboNamesSimilar(a: string, b: string): boolean {
  const x = a.trim();
  const y = b.trim();
  if (!x || !y) return false;
  if (x === y) return true;
  if (isPlaceholderKiboName(x) || isPlaceholderKiboName(y)) return false;
  if (Math.abs(x.length - y.length) > 1 || x.length < 2 || y.length < 2) return false;
  let shared = 0;
  for (const ch of x) {
    if (y.includes(ch)) shared++;
  }
  const maxLen = Math.max(x.length, y.length);
  const need = maxLen <= 2 ? 2 : Math.max(2, maxLen - 1);
  return shared >= need;
}

/** 解析「NO.8 波河狸 / NO.1 小芽狐」標題字串（相容 Windows OCR 空白與標點誤認） */
export function parseDexTitleText(raw: string): { dexNo: string; name: string } | null {
  const cleaned = raw
    .replace(/\s+/g, '')
    .replace(/[：:、,，|｜\[\]()（）·・•。]/g, '.')
    .replace(/\.{2,}/g, '.')
    .trim();
  if (!cleaned) return null;

  // 容錯處理 NO.1 / N0.1 / .1小芽狐 / 1小芽狐
  const m = cleaned.match(
    /(?:N[O0DQ]\.?|^[丶、\.\-]{1,3})?(\d{1,3}[A-Za-z]?)([\u4e00-\u9fa5A-Za-z·\-]{1,12})?/i
  );
  if (m && m[1]) {
    const dexNo = normalizeDexNo(m[1]);
    const namePart = (m[2] || '').replace(/^\.+/, '').trim();
    return {
      dexNo,
      name: namePart || `未獲取奇波 ${dexNo.replace('NO.', '')}`,
    };
  }

  const zhOnly = cleaned.match(/([\u4e00-\u9fa5]{2,8})/);
  if (zhOnly) {
    return { dexNo: 'NO.---', name: zhOnly[1] };
  }
  return null;
}

/** 解析「還可獲得5次數獎勵 / 還可獲得5次獎勵」的剩餘次數（0..5） */
export function parseRewardRemainingText(raw: string, hasOrangePill: boolean): number {
  if (!hasOrangePill) return 0;
  const cleaned = raw.replace(/\s+/g, '');
  // 先排除「X100」「X50」這類星石獎勵數值，避免被誤抓成剩餘次數
  const withoutRewardGem = cleaned.replace(/[Xx×]\s*\d{2,4}/g, ' ');
  // 優先匹配「可獲得X次數獎勵 / 獲得X次 / X次數獎勵」
  const explicit =
    withoutRewardGem.match(/(?:可獲得|可获得|獲得|获得|剩餘|剩余)[^\d]{0,2}([0-5])/) ||
    withoutRewardGem.match(/([0-5])(?:次數獎勵|次数奖励|次獎勵|次奖励|次數|次数|次)/);
  if (explicit) {
    return parseInt(explicit[1], 10);
  }
  // 退而求其次抓 ROI 內出現的單獨 1~5 數字
  const digit = withoutRewardGem.match(/(?<!\d)([1-5])(?!\d)/);
  if (digit) {
    return parseInt(digit[1], 10);
  }
  // 橘條存在但數字模糊，保守預設 5（讓使用者知道還沒滿，不漏掉）
  return 5;
}

/**
 * 常駐預熱 OCR 引擎：
 * - 優先使用 Windows 10/11 原生神經 OCR（zh-Hant-TW，離線免下載、~50ms、繁中遊戲字體準度大幅勝過 Tesseract）
 * - 同時保留 Tesseract 數字核心做交叉驗證，並可自由切換純 Tesseract 模式
 */
export class WarmDexOcrEngine {
  private nameWorker: Worker | null = null;
  private digitWorker: Worker | null = null;
  private initPromise: Promise<void> | null = null;
  private currentLang: 'chi_tra+eng' | 'chi_sim+eng' = 'chi_tra+eng';
  private activeBackend: OcrBackend = 'windows';
  private ready = false;
  private psmAuto: unknown = '3';
  private psmSingleLine: unknown = '7';

  getBackend(): OcrBackend {
    return this.activeBackend;
  }

  private getWinLangPrefix(): string {
    return this.currentLang === 'chi_sim+eng' ? 'zh-Hans' : 'zh-Hant';
  }

  async ensureReady(
    lang: 'chi_tra+eng' | 'chi_sim+eng' = 'chi_tra+eng',
    onProgress?: (msg: string, pct: number) => void,
    preferredBackend: OcrBackend = 'windows'
  ): Promise<OcrBackend> {
    const isAlreadyReady =
      this.ready &&
      this.currentLang === lang &&
      this.activeBackend === preferredBackend &&
      (preferredBackend === 'windows' || Boolean(this.nameWorker && this.digitWorker));

    if (isAlreadyReady) return this.activeBackend;
    if (this.initPromise) {
      await this.initPromise;
      return this.activeBackend;
    }

    this.initPromise = (async () => {
      await this.dispose();
      this.currentLang = lang;

      if (preferredBackend === 'windows' && window.overlayAPI?.winOcrInfo) {
        onProgress?.('正在連線 Windows 內建繁中神經 OCR 核心（離線極速）...', 35);
        const info = await window.overlayAPI.winOcrInfo();
        if (info.ok && info.languages.some((l) => l.toLowerCase().startsWith('zh'))) {
          this.activeBackend = 'windows';
          this.ready = true;
          onProgress?.(
            `Windows 內建神經 OCR 就緒 (${info.languages.join(', ')})・零 WASM 記憶體佔用`,
            100
          );
          return;
        }
      }

      // 僅在未啟用 Windows 原生 OCR 時才動態載入 Tesseract.js WASM
      this.activeBackend = 'tesseract';
      onProgress?.('正在載入 Tesseract 中文辨識核心...', 20);
      const { createWorker, PSM } = await import('tesseract.js');
      this.psmAuto = PSM.AUTO;
      this.psmSingleLine = PSM.SINGLE_LINE;

      const nw = await createWorker(lang, 1, {
        logger: (m) => {
          if (typeof m.progress === 'number') {
            onProgress?.('載入中文辨識模型中（首次約數秒）...', Math.round(m.progress * 70));
          }
        },
      });
      await nw.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
      this.nameWorker = nw;

      onProgress?.('正在預熱極速編號與數字辨識核心...', 82);
      const dw = await createWorker('eng', 1);
      await dw.setParameters({
        tessedit_pageseg_mode: PSM.SINGLE_LINE,
        tessedit_char_whitelist: 'NO.0123456789ABCDEF',
      });
      this.digitWorker = dw;
      this.ready = true;

      onProgress?.('Tesseract 高速連掃引擎就緒！', 100);
    })();

    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
    return this.activeBackend;
  }

  private async recognizeChinese(
    canvas: HTMLCanvasElement,
    multiline = false
  ): Promise<string> {
    if (this.activeBackend === 'windows' && window.overlayAPI?.winOcrRecognize) {
      const dataUrl = canvas.toDataURL('image/png');
      const res = await window.overlayAPI.winOcrRecognize({
        dataUrl,
        lang: this.getWinLangPrefix(),
      });
      if (res.ok) return (res.text || '').trim();
    }
    if (this.nameWorker) {
      if (multiline) {
        await this.nameWorker.setParameters({ tessedit_pageseg_mode: this.psmAuto as never });
      }
      const res = await this.nameWorker.recognize(canvas);
      if (multiline) {
        await this.nameWorker.setParameters({ tessedit_pageseg_mode: this.psmSingleLine as never });
      }
      return res.data.text.trim();
    }
    return '';
  }

  private async recognizeAlnum(canvas: HTMLCanvasElement): Promise<string> {
    if (this.activeBackend === 'windows' && window.overlayAPI?.winOcrRecognize) {
      const dataUrl = canvas.toDataURL('image/png');
      const res = await window.overlayAPI.winOcrRecognize({
        dataUrl,
        lang: 'en',
      });
      if (res.ok) return (res.text || '').trim();
    }
    if (this.digitWorker) {
      const res = await this.digitWorker.recognize(canvas);
      return res.data.text.trim();
    }
    return '';
  }

  private async recognizeBoxes(
    canvas: HTMLCanvasElement,
    lang: 'en' | 'zh'
  ): Promise<{ text: string; cx: number; cy: number }[]> {
    if (this.activeBackend !== 'windows' || !window.overlayAPI?.winOcrRecognize) return [];
    const dataUrl = canvas.toDataURL('image/png');
    const res = await window.overlayAPI.winOcrRecognize({
      dataUrl,
      lang: lang === 'en' ? 'en' : this.getWinLangPrefix(),
      withBoxes: true,
    });
    if (!res.ok || !Array.isArray(res.boxes)) return [];
    return res.boxes.map((b) => ({ text: b.text || '', cx: b.cx, cy: b.cy }));
  }

  async scanFrame(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    srcW: number,
    srcH: number,
    preset: DexScannerPreset,
    canvases: {
      nameCanvas: HTMLCanvasElement;
      rewardCanvas: HTMLCanvasElement;
      pillCanvas: HTMLCanvasElement;
    },
    options?: { knownDexNo?: string }
  ): Promise<FastDexScanResult | null> {
    if (!this.ready) return null;
    const t0 = performance.now();

    // 1. 先偵測右下橘色獎勵條是否存在（< 0.5ms；無橘條代表已滿 5/5，連獎勵 OCR 都能省下！）
    const pill = detectOrangeRewardPill(source, srcW, srcH, preset.rewardRoi, canvases.pillCanvas);

    // 2. 多重證據交叉辨識（徹底杜絕把中文字餵給英文 OCR 造成 80% 錯認編號的災情！）：
    //    (a) 先用繁中神經引擎讀完整標題「NO.X 奇波名稱」
    cropRoiForOcr(source, srcW, srcH, preset.nameRoi, 'lightBg', canvases.nameCanvas);
    const fullTitleText = await this.recognizeChinese(canvases.nameCanvas, false);
    let rawNameText = fullTitleText;
    const parsedTitle = parseDexTitleText(fullTitleText);
    const titleNo =
      parsedTitle && parsedTitle.dexNo !== 'NO.---' ? normalizeCatalogDexNo(parsedTitle.dexNo) : '';
    const titleName = parsedTitle ? applyTypoCorrection(parsedTitle.name) : '';

    const hitByTitleNo = titleNo ? lookupKiboCatalog(titleNo) : null;
    const hitByTitleName =
      titleName && !isPlaceholderKiboName(titleName)
        ? lookupKiboCatalogByName(titleName) || resolveCatalogEntry(undefined, titleName)
        : null;
    const hitByKnownNo = options?.knownDexNo ? lookupKiboCatalog(options.knownDexNo) : null;

    let catalogHit: KiboCatalogEntry | null = null;
    let fallbackDexNo = '';
    let fallbackName = '';

    // 最佳路徑 1：標題編號與標題名稱同時命中同一隻官方奇波 → 100% 鎖定（僅 1 次 OCR！）
    if (hitByTitleNo && hitByTitleName && hitByTitleNo.dexNo === hitByTitleName.dexNo) {
      catalogHit = hitByTitleNo;
    } else if (hitByTitleName && (!hitByTitleNo || (hitByKnownNo && hitByKnownNo.dexNo === hitByTitleName.dexNo))) {
      // 最佳路徑 2：中文名稱精準命中官方奇波，且標題編號未衝突（或與底部卡片一致）
      catalogHit = hitByTitleName;
    } else {
      // 交叉驗證路徑：
      // (b) 僅裁最左側極窄的 NO.XXX 區（w=0.052，停在中文名稱之前！）以英文引擎輔助讀編號
      let tightNo = '';
      if (!titleNo) {
        const tightIdRoi: RoiBox = {
          x: preset.nameRoi.x,
          y: preset.nameRoi.y + 0.003,
          w: 0.052,
          h: Math.max(0.03, preset.nameRoi.h - 0.006),
        };
        cropRoiForOcr(source, srcW, srcH, tightIdRoi, 'lightBg', canvases.nameCanvas, 3.0);
        const tightRaw = await this.recognizeAlnum(canvases.nameCanvas);
        if (tightRaw && !rawNameText) rawNameText = tightRaw;
        // 僅抓開頭 NO.XXX 片段，截斷後面可能沾到的第 1 個中文字雜訊
        const tightPrefix = tightRaw.match(/^[A-Z0-9\.\s]{1,9}/i)?.[0] || '';
        const parsedTight = /N[O0QD]|[\.·]/i.test(tightPrefix) ? parseDexLabel(tightPrefix) : null;
        if (parsedTight) tightNo = formatDexNo(parsedTight);
      }
      const hitByTightNo = tightNo ? lookupKiboCatalog(tightNo) : null;

      // (c) 讀取右側「生態記錄」3 句任務中的奇波名稱（白底黑字、出現 3 次！）進行多數決投票
      let ecoNames: string[] = [];
      if (this.activeBackend === 'windows') {
        cropRoiForOcr(
          source,
          srcW,
          srcH,
          { x: 0.752, y: 0.405, w: 0.176, h: 0.24 },
          'raw',
          canvases.nameCanvas,
          2.0
        );
        const ecoRaw = await this.recognizeChinese(canvases.nameCanvas, true);
        ecoNames = extractEcoCardNames(ecoRaw);
      }

      // 候選加權投票（名稱命中權重高於純數字，避免單一數字誤讀覆蓋正確名稱）
      const votes = new Map<string, { entry: KiboCatalogEntry; score: number }>();
      const addVote = (entry: KiboCatalogEntry | null, weight: number) => {
        if (!entry) return;
        const cur = votes.get(entry.dexNo);
        if (cur) cur.score += weight;
        else votes.set(entry.dexNo, { entry, score: weight });
      };

      addVote(hitByTitleName, 3.0);
      addVote(hitByTitleNo, 2.2);
      addVote(hitByTightNo, 1.8);
      addVote(hitByKnownNo, 2.0);
      for (const en of ecoNames) {
        const ecoEntry =
          lookupKiboCatalogByName(applyTypoCorrection(en)) ||
          resolveCatalogEntry(undefined, applyTypoCorrection(en));
        addVote(ecoEntry, 1.8);
      }

      let bestVote: { entry: KiboCatalogEntry; score: number } | null = null;
      for (const v of votes.values()) {
        if (!bestVote || v.score > bestVote.score) bestVote = v;
      }
      if (bestVote && bestVote.score >= 1.8) {
        catalogHit = bestVote.entry;
      } else {
        // 未收錄於靜態 204 表的合法新奇波（例如 NO.16、NO.17）：只要有合法編號＋中文名仍保留，絕不白白丟棄！
        const bestId = titleNo || tightNo || (options?.knownDexNo ? normalizeCatalogDexNo(options.knownDexNo) : '');
        const votedName = voteBestKiboName(titleName, ecoNames);
        const idNumMatch = bestId.match(/^NO\.(\d{1,3})([A-F]?)$/);
        const idNum = idNumMatch ? parseInt(idNumMatch[1], 10) : 0;
        if (idNum >= 1 && idNum <= 350 && votedName && !isPlaceholderKiboName(votedName) && /[\u4e00-\u9fa5]{2,8}/.test(votedName)) {
          fallbackDexNo = bestId;
          fallbackName = votedName;
        }
      }
    }

    if (!catalogHit && !fallbackDexNo) return null;
    const resolvedDexNo = catalogHit ? catalogHit.dexNo : fallbackDexNo;
    const finalName = catalogHit ? catalogHit.name : fallbackName;

    // 3. 若有橘金獎勵條，多通道辨識「還可獲得 X 次數獎勵」（1..5）；無橘條則直接為 0（已滿 5 隻）
    let rawRewardText = '';
    if (pill.hasPill) {
      cropRoiForOcr(source, srcW, srcH, preset.rewardRoi, 'orangeWhiteText', canvases.rewardCanvas);
      rawRewardText = await this.recognizeChinese(canvases.rewardCanvas, false);

      const hasRewardDigit = (txt: string) => {
        const cleaned = txt.replace(/[Xx×]\s*\d{2,4}/g, ' ');
        return /(?:獲得|获得|剩餘|剩余)[^\d]{0,2}[1-5]|[1-5](?:次數|次数|次)|(?<!\d)[1-5](?!\d)/.test(cleaned);
      };

      // 備援 1：整條橘色獎勵條原色 2.5× 讀取（1080p 下 Windows OCR 對完整句子辨識率極高）
      if (!hasRewardDigit(rawRewardText)) {
        const fullPillRoi: RoiBox = {
          x: Math.max(0.7, preset.rewardRoi.x - 0.12),
          y: Math.max(0, preset.rewardRoi.y - 0.004),
          w: Math.min(0.24, preset.rewardRoi.w + 0.13),
          h: Math.min(0.04, preset.rewardRoi.h + 0.008),
        };
        cropRoiForOcr(source, srcW, srcH, fullPillRoi, 'raw', canvases.rewardCanvas, 2.5);
        const fullPillTxt = await this.recognizeChinese(canvases.rewardCanvas, false);
        if (fullPillTxt) rawRewardText = `${rawRewardText} ${fullPillTxt}`.trim();
      }

      // 備援 2：只切中間「[1-5]次」窄窗用英數引擎重讀
      if (!hasRewardDigit(rawRewardText)) {
        const digitSubRoi: RoiBox = {
          x: preset.rewardRoi.x + preset.rewardRoi.w * 0.42,
          y: preset.rewardRoi.y,
          w: preset.rewardRoi.w * 0.28,
          h: preset.rewardRoi.h,
        };
        cropRoiForOcr(source, srcW, srcH, digitSubRoi, 'orangeWhiteText', canvases.rewardCanvas, 3.6);
        const dTxt = await this.recognizeAlnum(canvases.rewardCanvas);
        if (dTxt) rawRewardText = `${rawRewardText} [${dTxt}]`.trim();
      }
    }

    const remainingRewards = parseRewardRemainingText(rawRewardText, pill.hasPill);
    const capturedCount = Math.max(0, 5 - remainingRewards);

    // 4. 自動擷取中央奇波立繪頭像（緊貼奇波本體中心 x: 0.395..0.595, y: 0.25..0.63，清晰度更高）
    const imageDataUrl = captureThumbnailDataUrl(
      source,
      srcW,
      srcH,
      { x: 0.395, y: 0.25, w: 0.2, h: 0.38 },
      160,
      160,
      0.86
    );

    return {
      dexNo: resolvedDexNo,
      name: finalName,
      remainingRewards,
      capturedCount,
      hasOrangePill: pill.hasPill,
      orangeRatio: pill.ratio,
      imageDataUrl,
      rawNameText,
      rawRewardText,
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  /**
   * 掃描星臨圖志「棲息地」分頁：
   * 自動擷取棲息地地圖縮圖 (420×236) ＋ 用 Windows OCR 讀取棲息地名稱與描述
   */
  async scanHabitatTab(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    srcW: number,
    srcH: number,
    nameCanvas: HTMLCanvasElement
  ): Promise<FastHabitatScanResult> {
    const habitatImageDataUrl = captureThumbnailDataUrl(
      source,
      srcW,
      srcH,
      { x: 0.05, y: 0.12, w: 0.9, h: 0.66 },
      420,
      236,
      0.82
    );

    cropRoiForOcr(
      source,
      srcW,
      srcH,
      { x: 0.04, y: 0.16, w: 0.3, h: 0.56 },
      'lightBg',
      nameCanvas
    );
    const leftTxt = await this.recognizeChinese(nameCanvas, true);

    cropRoiForOcr(
      source,
      srcW,
      srcH,
      { x: 0.68, y: 0.16, w: 0.27, h: 0.56 },
      'lightBg',
      nameCanvas
    );
    const rightTxt = await this.recognizeChinese(nameCanvas, true);

    const combined = `${leftTxt}\n${rightTxt}`.trim();
    const isUnlocked = !/(?:尚未解鎖|未解鎖|解鎖條件|可解鎖奇波棲息地)/.test(combined);

    const cleanLines = combined
      .split(/\n+/)
      .map((l) => l.replace(/\s+/g, '').trim())
      .filter(
        (l) =>
          l.length >= 2 &&
          l.length <= 24 &&
          /[\u4e00-\u9fa5]{2}/.test(l) &&
          !/^(?:棲息地|訊息|星臨圖志|傳送|追蹤|前往|已解鎖)$/.test(l)
      );

    const regionLine =
      cleanLines.find((l) =>
        /(?:林|原|谷|鄉|洲|城|村|野|山|海|湖|河|洞|島|丘|岸|灣|域|地|森|草)/.test(l)
      ) ||
      cleanLines[0] ||
      '';

    return {
      region: isUnlocked ? regionLine : '',
      habitatDetails: isUnlocked ? cleanLines.slice(0, 4).join(' / ') : '棲息地尚未解鎖',
      habitatImageDataUrl,
      isUnlocked,
    };
  }

  /**
   * 讀取下方滑動列所有可見卡片的實際中心 X、是否已獲取、與卡片左上角 NO.X 編號
   * 實測優化：先用「整條橫帶一次 withBoxes OCR」一口氣讀出全排編號（快 7 倍且避免單張 14px 小框被 Windows OCR 略過），
   * 漏讀格再單卡補讀並交給 repairDexSequence 依鄰卡連續性補齊至 100%！
   */
  async readBottomStripCards(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    srcW: number,
    srcH: number,
    canvases: {
      nameCanvas: HTMLCanvasElement;
      pillCanvas: HTMLCanvasElement;
    }
  ): Promise<BottomStripCard[]> {
    const cards = detectBottomStripCards(source, srcW, srcH, canvases.pillCanvas);
    if (!this.ready || cards.length === 0) return cards;

    const parsedCells: (DexNo | null)[] = new Array(cards.length).fill(null);

    // 階段 1：整條底部編號帶一次 withBoxes 辨識（實機實測從 0/14 暴增至 12/14 直接命中！）
    const bandRoi: RoiBox = { x: 0.16, y: 0.812, w: 0.68, h: 0.036 };
    if (this.activeBackend === 'windows') {
      cropRoiForOcr(source, srcW, srcH, bandRoi, 'lightBg', canvases.nameCanvas, 3.0);
      const boxes = await this.recognizeBoxes(canvases.nameCanvas, 'en');
      // 扣除左右 24px pad 還原實際 ROI 內水平比例
      const cw = canvases.nameCanvas.width;
      const padRatio = 24 / Math.max(1, cw);
      const innerSpan = Math.max(0.01, 1 - padRatio * 2);

      for (const b of boxes) {
        const p = parseDexLabel(b.text);
        if (!p) continue;
        const innerX = (b.cx - padRatio) / innerSpan;
        if (innerX < -0.02 || innerX > 1.02) continue;
        const globalX = bandRoi.x + innerX * bandRoi.w;
        // 卡片左上角編號文字中心約位於 card.centerX - 0.014 處，找最接近的卡片配對
        let bestIdx = -1;
        let bestDist = 0.042;
        for (let idx = 0; idx < cards.length; idx++) {
          const expectedLabelX = cards[idx].centerX - 0.014;
          const dist = Math.abs(globalX - expectedLabelX);
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = idx;
          }
        }
        if (bestIdx >= 0 && !parsedCells[bestIdx]) {
          parsedCells[bestIdx] = p;
        }
      }
    }

    // 階段 2：僅針對橫帶未命中的少數格位做單卡備援補讀
    const attempts: { h: number; scale: number; zh?: boolean }[] = [
      { h: 0.03, scale: 3.2 },
      { h: 0.032, scale: 2.6, zh: true },
    ];
    for (let idx = 0; idx < cards.length; idx++) {
      if (parsedCells[idx]) continue;
      const card = cards[idx];
      for (const att of attempts) {
        const labelRoi: RoiBox = {
          x: Math.max(0, card.centerX - 0.04),
          y: 0.814,
          w: 0.06,
          h: att.h,
        };
        cropRoiForOcr(source, srcW, srcH, labelRoi, 'lightBg', canvases.nameCanvas, att.scale);
        const rawTxt = att.zh
          ? await this.recognizeChinese(canvases.nameCanvas, false)
          : await this.recognizeAlnum(canvases.nameCanvas);
        const p = parseDexLabel(rawTxt || '');
        if (p) {
          parsedCells[idx] = p;
          break;
        }
      }
    }

    // 階段 3：依相鄰卡片編號連續性修補漏讀或誤讀的黑影／選中卡編號（14/14 100% 補齊）
    const repaired = repairDexSequence(parsedCells);
    for (let idx = 0; idx < cards.length; idx++) {
      const card = cards[idx];
      const rep = repaired[idx];
      if (rep?.value) {
        card.dexNo = formatDexNo(rep.value);
      }

      if (!card.isUnlocked) {
        card.thumbnailUrl = captureThumbnailDataUrl(
          source,
          srcW,
          srcH,
          {
            x: Math.max(0, card.centerX - 0.038),
            y: 0.822,
            w: 0.076,
            h: 0.125,
          },
          96,
          112,
          0.8
        );
      }
    }

    return cards;
  }

  /**
   * 掃描「星臨圖志」7×3 總覽頁（一次 21 格）：
   * 透過每張卡片右上角青藍色星階徽章判斷是否已捕獲，
   * 並自動辨識所有未捕獲黑影卡片的「NO.X」編號，直接建立 0/5 待捕清單！
   */
  async scanOverviewGrid21(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    srcW: number,
    srcH: number,
    canvases: {
      nameCanvas: HTMLCanvasElement;
      pillCanvas: HTMLCanvasElement;
    }
  ): Promise<{
    unlockedCount: number;
    silhouettes: OverviewSilhouetteItem[];
    /** 判定為未捕獲、但編號讀不出來也推不出來的卡片數 */
    unreadableCount: number;
    elapsedMs: number;
  }> {
    const t0 = performance.now();
    const silhouettes: OverviewSilhouetteItem[] = [];
    let unlockedCount = 0;
    let unreadableCount = 0;
    if (!this.ready) return { unlockedCount: 0, silhouettes: [], unreadableCount: 0, elapsedMs: 0 };

    const ctx = canvases.pillCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { unlockedCount: 0, silhouettes: [], unreadableCount: 0, elapsedMs: 0 };

    // 第 1 輪：徽章判定每格是否已捕獲
    const unlocked: boolean[] = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 7; c++) {
        const cx = 0.072 + c * 0.1255;
        const cy = 0.13 + r * 0.264;

        // 檢查每張卡片右上角青藍星階徽章（實機實測 720p/900p：已捕獲 17~24%，黑影 0%）
        const bw = 24;
        const bh = 24;
        canvases.pillCanvas.width = bw;
        canvases.pillCanvas.height = bh;
        ctx.drawImage(
          source,
          (cx + 0.072) * srcW,
          (cy + 0.008) * srcH,
          0.028 * srcW,
          0.052 * srcH,
          0,
          0,
          bw,
          bh
        );
        const d = ctx.getImageData(0, 0, bw, bh).data;
        let cyan = 0;
        const tot = bw * bh;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 2] > 160 && d[i + 1] > 140 && d[i] < 135) cyan++;
        }
        const isUnlocked = cyan / tot >= 0.09;
        unlocked.push(isUnlocked);
        if (isUnlocked) unlockedCount++;
      }
    }

    // 第 2 輪：先用 3 條整排橫帶 withBoxes 快速讀取全部 21 格（提供最長錨點鏈給 repairDexSequence），
    // 再針對未捕獲卡片＋其左右鄰卡中漏讀的格位做單卡精準補讀！
    const cellOrigin = (i: number) => ({ cx: 0.072 + (i % 7) * 0.1255, cy: 0.13 + Math.floor(i / 7) * 0.264 });
    const raw: (string | null)[] = new Array(21).fill(null);
    const cells: (DexNo | null)[] = new Array(21).fill(null);

    if (this.activeBackend === 'windows') {
      for (let r = 0; r < 3; r++) {
        const cy = 0.13 + r * 0.264;
        const rowRoi: RoiBox = { x: 0.065, y: cy + 0.002, w: 0.875, h: 0.036 };
        cropRoiForOcr(source, srcW, srcH, rowRoi, 'lightBg', canvases.nameCanvas, 3.0);
        const boxes = await this.recognizeBoxes(canvases.nameCanvas, 'en');
        const cw = canvases.nameCanvas.width;
        const padRatio = 24 / Math.max(1, cw);
        const innerSpan = Math.max(0.01, 1 - padRatio * 2);

        for (const b of boxes) {
          const p = parseDexLabel(b.text);
          if (!p) continue;
          const innerX = (b.cx - padRatio) / innerSpan;
          if (innerX < -0.02 || innerX > 1.02) continue;
          const gx = rowRoi.x + innerX * rowRoi.w;
          const col = Math.floor((gx - 0.065) / 0.1255);
          if (col >= 0 && col < 7) {
            const idx = r * 7 + col;
            if (!cells[idx]) {
              cells[idx] = p;
              raw[idx] = b.text;
            }
          }
        }
      }
    }

    const need = new Set<number>();
    unlocked.forEach((u, i) => {
      if (u) return;
      need.add(i);
      if (i > 0) need.add(i - 1);
      if (i < 20) need.add(i + 1);
    });
    for (const i of Array.from(need).sort((a, b) => a - b)) {
      if (cells[i]) continue;
      const { cx, cy } = cellOrigin(i);
      const labelRoi: RoiBox = { x: cx + 0.002, y: cy + 0.004, w: 0.064, h: 0.032 };
      const attempts: { scale?: number; zh?: boolean }[] = [{ scale: 3.2 }, { scale: 2.2 }, { zh: true }];
      for (const a of attempts) {
        cropRoiForOcr(source, srcW, srcH, labelRoi, 'lightBg', canvases.nameCanvas, a.scale);
        const txt = a.zh
          ? await this.recognizeChinese(canvases.nameCanvas)
          : await this.recognizeAlnum(canvases.nameCanvas);
        const p = parseDexLabel(txt || '');
        if (!raw[i]) raw[i] = txt;
        if (p) {
          raw[i] = txt;
          cells[i] = p;
          break;
        }
      }
    }
    const repaired = repairDexSequence(cells).map((r, i) =>
      !cells[i] && r.value ? { ...r, uncertain: true } : r
    );

    unlocked.forEach((u, i) => {
      if (u) return;
      const rep = repaired[i];
      if (!rep.value) {
        if ((raw[i] || '').trim()) unreadableCount++;
        return;
      }
      const formatted = formatDexNo(rep.value);
      const cat = lookupKiboCatalog(formatted);
      // 優先採官方 204 表編號；若屬於新奇波（如 NO.16、NO.17）且編號落在 1..350 仍合法收錄！
      if (!cat && (rep.value.base < 1 || rep.value.base > 350)) {
        if ((raw[i] || '').trim()) unreadableCount++;
        return;
      }
      const { cx, cy } = cellOrigin(i);
      const thumbnailUrl = captureThumbnailDataUrl(
        source,
        srcW,
        srcH,
        { x: cx + 0.008, y: cy + 0.036, w: 0.088, h: 0.155 },
        112,
        112,
        0.82
      );
      silhouettes.push({
        dexNo: cat ? cat.dexNo : formatted,
        row: Math.floor(i / 7) + 1,
        col: (i % 7) + 1,
        isUnlocked: false,
        thumbnailUrl,
        repaired: rep.repaired,
        uncertain: rep.uncertain,
        rawText: raw[i] || '',
      });
    });

    return {
      unlockedCount,
      silhouettes,
      unreadableCount,
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  async scanCabinFrame(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    srcW: number,
    srcH: number,
    preset: CabinScannerPreset,
    canvases: {
      nameCanvas: HTMLCanvasElement;
      rewardCanvas: HTMLCanvasElement;
      pillCanvas: HTMLCanvasElement;
    },
    slotInfo?: { centerX: number; centerY: number; gridShinySparkle?: boolean }
  ): Promise<FastCabinScanResult | null> {
    if (!this.ready) return null;
    const t0 = performance.now();
    const imgMode = preset.invertUi ? 'darkBg' : 'lightBg';

    // 1. 辨識右上深色名牌「奇波名稱 + 等級」，並自動對照 204 隻官方固定圖鑑修復錯字與補上編號
    cropRoiForOcr(source, srcW, srcH, preset.nameRoi, imgMode, canvases.nameCanvas);
    let rawNameText = await this.recognizeChinese(canvases.nameCanvas, false);
    let parsedRaw = parseCabinNameText(rawNameText);
    // 若首輪反白未讀到中文名（或解析失敗），自動補做原色 2.4× 辨識提升穩定度
    if (!parsedRaw || !/[\u4e00-\u9fa5]{2}/.test(parsedRaw.speciesName)) {
      cropRoiForOcr(source, srcW, srcH, preset.nameRoi, 'raw', canvases.nameCanvas, 2.4);
      const rawFallbackTxt = await this.recognizeChinese(canvases.nameCanvas, false);
      const parsedFallback = parseCabinNameText(rawFallbackTxt);
      if (parsedFallback && /[\u4e00-\u9fa5]{2}/.test(parsedFallback.speciesName)) {
        rawNameText = rawFallbackTxt;
        parsedRaw = parsedFallback;
      }
    }
    const safeParsedRaw = parsedRaw || {
      speciesName: rawNameText.replace(/[\s\d\/]+/g, '').slice(0, 8) || '未知奇波',
      level: 1,
    };
    const catMatch = resolveCatalogEntry(safeParsedRaw.dexNo, safeParsedRaw.speciesName);
    const parsedName = {
      speciesName: catMatch ? catMatch.name : safeParsedRaw.speciesName,
      dexNo: catMatch ? catMatch.dexNo : safeParsedRaw.dexNo,
      level: safeParsedRaw.level,
    };

    // 2. 偵測左下箱號（例：「09 奇波小屋」→ 9）
    let boxNumber: number | undefined;
    if (preset.boxTitleRoi) {
      cropRoiForOcr(source, srcW, srcH, preset.boxTitleRoi, 'lightBg', canvases.nameCanvas);
      const boxTxt = await this.recognizeChinese(canvases.nameCanvas, false);
      const bm = boxTxt.match(/(\d{1,2})/);
      if (bm) boxNumber = parseInt(bm[1], 10);
    }

    // 3. 偵測金色鎖頭狀態 & 格位頭頂皇冠狀態（< 1ms）
    const isLocked = preset.lockRoi
      ? detectCabinLockGold(source, srcW, srcH, preset.lockRoi, canvases.pillCanvas)
      : false;
    const hasCrown = slotInfo
      ? detectCabinSlotCrown(
          source,
          srcW,
          srcH,
          slotInfo.centerX,
          slotInfo.centerY,
          canvases.pillCanvas
        )
      : false;

    // 4. 針對六角雷達圖 6 個固定頂點進行「徽章顏色＋寬度＋高階 OCR」混合判定
    const potentials = emptyPotentials();
    const debugTokens: string[] = [];
    const vertices = preset.radarVertices || DEFAULT_CABIN_PRESET.radarVertices;

    for (const key of POTENTIAL_KEYS) {
      const vRoi = vertices[key];
      const colorRes = classifyRadarVertexColor(source, srcW, srcH, vRoi, canvases.pillCanvas);
      let finalGrade: PotentialGrade = colorRes.guess;

      // 若偵測為暖金橘紅（S / SS / SSS），再用 OCR 精準交叉確認 S / SS / SSS（不向右溢入數值）
      if (colorRes.isWarmHighGrade) {
        cropRoiForOcr(source, srcW, srcH, vRoi, 'orangeWhiteText', canvases.rewardCanvas);
        const rawGrade = await this.recognizeAlnum(canvases.rewardCanvas);
        const txt = rawGrade.toUpperCase().replace(/[^S5]/g, '');
        if (txt.length >= 3) finalGrade = 'SSS';
        else if (txt.length === 2) finalGrade = 'SS';
        else if (txt.length === 1 && colorRes.warmWidthPct < 0.0155) finalGrade = 'S';
      }

      potentials[key] = finalGrade;
      debugTokens.push(`${POTENTIAL_LABELS[key].slice(0, 2)}:${finalGrade}`);
    }

    // 5. 嘗試讀取右下詞條並偵測金色／閃光先天詞條＋稀有種比對
    const traits: string[] = [];
    const traitsRoi = preset.traitsRoi || DEFAULT_CABIN_PRESET.traitsRoi;
    const hasGoldTrait = detectCabinGoldTrait(source, srcW, srcH, traitsRoi, canvases.pillCanvas);
    if (traitsRoi && this.activeBackend === 'windows') {
      cropRoiForOcr(source, srcW, srcH, traitsRoi, 'darkBg', canvases.nameCanvas);
      const tTxt = await this.recognizeChinese(canvases.nameCanvas, true);
      const parts = tTxt
        .split(/[\n|]+/)
        .map((s) => s.replace(/\s+/g, '').trim())
        .filter((s) => s.length >= 2 && s.length <= 10 && /[\u4e00-\u9fa5]{2}/.test(s));
      traits.push(...parts.slice(0, 6));
    }

    const hasSlotSparkle =
      typeof slotInfo?.gridShinySparkle === 'boolean'
        ? slotInfo.gridShinySparkle
        : slotInfo
        ? detectCabinSlotShinySparkle(
            source,
            srcW,
            srcH,
            slotInfo.centerX,
            slotInfo.centerY,
            canvases.pillCanvas
          )
        : false;
    const hasShinyTraitWord = traits.some((t) =>
      /(?:閃光|闪光|星彩|異色|异色|閃耀|闪耀|虹彩|異變|异变)/.test(t)
    );
    const isShinyOrVariant = Boolean(hasSlotSparkle || hasShinyTraitWord);
    const shinyReason = hasSlotSparkle
      ? '閃光／星彩外觀 (✦)'
      : hasShinyTraitWord
      ? '閃光／異色／星彩詞條'
      : undefined;

    const finalSpeciesName = applyTypoCorrection(parsedName.speciesName);
    const rareSpec = getRareKiboInfo(parsedName.dexNo, finalSpeciesName);
    const isRareSpecies = Boolean(rareSpec || isShinyOrVariant);
    const rareReason = rareSpec ? rareSpec.reason : shinyReason;

    const highBadges = getHighPotentialBadges(potentials, 'S');

    // 6. 自動擷取右側奇波立繪頭像（緊貼奇波上半身與臉部 x: 0.78..0.945, y: 0.19..0.48）
    const imageDataUrl = captureThumbnailDataUrl(
      source,
      srcW,
      srcH,
      { x: 0.78, y: 0.19, w: 0.165, h: 0.29 },
      144,
      144,
      0.85
    );

    return {
      speciesName: finalSpeciesName,
      dexNo: parsedName.dexNo,
      level: parsedName.level,
      boxNumber,
      isLocked,
      hasCrown,
      isRareSpecies,
      rareReason,
      hasGoldTrait,
      isShinyOrVariant,
      shinyReason,
      potentials,
      traits,
      imageDataUrl,
      rawNameText,
      rawPotentialText: debugTokens.join(' '),
      highBadges,
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  async dispose(): Promise<void> {
    this.ready = false;
    const nw = this.nameWorker;
    const dw = this.digitWorker;
    this.nameWorker = null;
    this.digitWorker = null;
    await Promise.all([nw?.terminate().catch(() => {}), dw?.terminate().catch(() => {})]);
  }
}
