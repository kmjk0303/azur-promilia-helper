import { RoiBox } from './fastDexScanner';
import { NavFrame } from './gameNavigator';

/**
 * 參考 ok-script / ok-wuthering-waves 的「小圖特徵模板匹配（Template Matching）」引擎：
 * - 純 TypeScript + Canvas 零外部 WASM 依賴，單次搜尋僅需 ~2~6ms（比全畫面 OCR 快 10~30 倍）
 * - 使用統一標準化空間（640×360）抽取樣板，跨解析度（720p / 1080p / 2K / 4K）皆可通用
 * - 結合「零均值歸一化互相關（ZNCC）」＋「RGB 色彩相似度」，抗亮度變化又能辨識元素/按鈕色澤
 * - 支援使用者直接從遊戲即時畫面一鍵擷取任何按鈕／圖標作為基準模板並持久化保存
 */

export type TemplateCategory = 'nav' | 'homestead' | 'dex' | 'cabin' | 'custom';

export interface FeatureTemplate {
  id: string;
  label: string;
  category: TemplateCategory;
  /** 擷取時的標準 0..1 區域（寬高與位置） */
  roi: RoiBox;
  /** 搜尋區在 roi 四周額外擴展的比例（0..0.4，預設 0.08；0.5 代表全畫面搜尋） */
  searchPad: number;
  /** 標準化空間下的樣板像素寬高（最大 32×32，確保搜尋 < 6ms） */
  w: number;
  h: number;
  /** RGB 平坦陣列的 Base64（每像素 3 bytes） */
  rgbB64: string;
  /** 介面預覽用 PNG DataURL */
  previewUrl?: string;
  /** 判定命中的最低分數（0..1，預設 0.78） */
  threshold: number;
  createdAt: number;
}

export interface TemplateMatchResult {
  found: boolean;
  score: number;
  zncc: number;
  colorSim: number;
  /** 命中中心點（0..1 客戶區比例） */
  rx: number;
  ry: number;
  /** 命中框位（0..1 客戶區比例） */
  box: RoiBox;
  elapsedMs: number;
}

export interface RecommendedTemplateSlot {
  id: string;
  label: string;
  category: TemplateCategory;
  defaultRoi: RoiBox;
  searchPad: number;
  hint: string;
}

/** 推薦可一鍵從目前遊戲畫面擷取的常用基準圖標槽位 */
export const RECOMMENDED_TEMPLATE_SLOTS: RecommendedTemplateSlot[] = [
  {
    id: 'tpl_homestead_claim',
    label: '家園一鍵收穫／領取鈕',
    category: 'homestead',
    defaultRoi: { x: 0.76, y: 0.82, w: 0.16, h: 0.09 },
    searchPad: 0.14,
    hint: '切到家園或生產總覽頁面，讓「一鍵領取／收穫」按鈕出現在畫面右下角後點擊擷取',
  },
  {
    id: 'tpl_homestead_basket',
    label: '家園田地收穫籃圖標',
    category: 'homestead',
    defaultRoi: { x: 0.45, y: 0.45, w: 0.06, h: 0.09 },
    searchPad: 0.45,
    hint: '把成熟作物的收穫籃圖標置於畫面中央附近後擷取，之後可全畫面匹配收菜',
  },
  {
    id: 'tpl_dex_entry',
    label: '星臨圖志入口圖標',
    category: 'nav',
    defaultRoi: { x: 0.02, y: 0.02, w: 0.12, h: 0.06 },
    searchPad: 0.1,
    hint: '開啟「星臨圖志」頁面時擷取左上標題圖標，供跨頁導航毫秒級確認已抵達',
  },
  {
    id: 'tpl_cabin_entry',
    label: '奇波小屋入口／標題圖標',
    category: 'cabin',
    defaultRoi: { x: 0.02, y: 0.02, w: 0.13, h: 0.06 },
    searchPad: 0.1,
    hint: '開啟「奇波小屋」頁面時擷取左上標題圖標，供跨頁導航毫秒級確認已抵達',
  },
  {
    id: 'tpl_close_x',
    label: '子頁面右上關閉 ✕ 鈕',
    category: 'nav',
    defaultRoi: { x: 0.945, y: 0.02, w: 0.045, h: 0.065 },
    searchPad: 0.06,
    hint: '任一子頁面（圖志／小屋／結算視窗）右上角關閉鈕，跨頁返回超穩定',
  },
];

const STORAGE_KEY = 'azur_promilia_feature_templates_v1';
const CANON_W = 640;
const CANON_H = 360;

let sharedWorkCanvas: HTMLCanvasElement | null = null;
function getWorkCanvas(): HTMLCanvasElement {
  if (!sharedWorkCanvas) sharedWorkCanvas = document.createElement('canvas');
  return sharedWorkCanvas;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** 載入所有已儲存的特徵模板 */
export function loadFeatureTemplates(): FeatureTemplate[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter((t) => t && typeof t.id === 'string' && typeof t.rgbB64 === 'string');
  } catch {
    return [];
  }
}

/** 儲存特徵模板列表 */
export function saveFeatureTemplates(list: FeatureTemplate[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore quota error
  }
}

/** 新增或覆蓋單一特徵模板並立即保存 */
export function upsertFeatureTemplate(tpl: FeatureTemplate): FeatureTemplate[] {
  const list = loadFeatureTemplates();
  const idx = list.findIndex((t) => t.id === tpl.id);
  const next = idx >= 0 ? list.map((t, i) => (i === idx ? tpl : t)) : [tpl, ...list];
  saveFeatureTemplates(next);
  return next;
}

/** 刪除指定特徵模板 */
export function deleteFeatureTemplate(id: string): FeatureTemplate[] {
  const next = loadFeatureTemplates().filter((t) => t.id !== id);
  saveFeatureTemplates(next);
  return next;
}

/** 依 ID 取得已儲存模板 */
export function getFeatureTemplateById(id: string): FeatureTemplate | null {
  return loadFeatureTemplates().find((t) => t.id === id) || null;
}

/**
 * 從目前遊戲畫面擷取指定 0..1 ROI 建立基準特徵模板
 * 自動縮放到標準 640×360 尺度（最大 32×32），同時產出清晰縮圖供預覽
 */
export function captureFeatureTemplateFromFrame(
  frame: NavFrame,
  opts: {
    id: string;
    label: string;
    category: TemplateCategory;
    roi: RoiBox;
    searchPad?: number;
    threshold?: number;
  }
): FeatureTemplate {
  const sx = Math.max(0, Math.round(opts.roi.x * frame.w));
  const sy = Math.max(0, Math.round(opts.roi.y * frame.h));
  const sw = Math.max(4, Math.min(frame.w - sx, Math.round(opts.roi.w * frame.w)));
  const sh = Math.max(4, Math.min(frame.h - sy, Math.round(opts.roi.h * frame.h)));

  // 計算標準化 640×360 座標系下的樣板像素大小（上限 32×32，兼顧速度與辨識度）
  const rawCanonW = Math.max(8, Math.round(opts.roi.w * CANON_W));
  const rawCanonH = Math.max(8, Math.round(opts.roi.h * CANON_H));
  const downScale = Math.min(1, 32 / Math.max(rawCanonW, rawCanonH));
  const tw = Math.max(8, Math.round(rawCanonW * downScale));
  const th = Math.max(8, Math.round(rawCanonH * downScale));

  const canvas = getWorkCanvas();
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(frame.el, sx, sy, sw, sh, 0, 0, tw, th);
  const rgba = ctx.getImageData(0, 0, tw, th).data;
  const rgb = new Uint8Array(tw * th * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    rgb[j] = rgba[i];
    rgb[j + 1] = rgba[i + 1];
    rgb[j + 2] = rgba[i + 2];
  }

  // 另存一張 72px 內清晰預覽圖
  const pw = Math.min(96, Math.max(36, Math.round((sw / Math.max(sw, sh)) * 84)));
  const ph = Math.min(72, Math.max(28, Math.round((sh / Math.max(sw, sh)) * 84)));
  canvas.width = pw;
  canvas.height = ph;
  ctx.drawImage(frame.el, sx, sy, sw, sh, 0, 0, pw, ph);
  const previewUrl = canvas.toDataURL('image/png');

  return {
    id: opts.id,
    label: opts.label,
    category: opts.category,
    roi: opts.roi,
    searchPad: opts.searchPad ?? 0.1,
    w: tw,
    h: th,
    rgbB64: bytesToBase64(rgb),
    previewUrl,
    threshold: opts.threshold ?? 0.78,
    createdAt: Date.now(),
  };
}

/**
 * 在遊戲畫面中以粗到精（Coarse-to-Fine）ZNCC ＋ 色彩相似度搜尋特徵模板
 * 單次搜尋耗時通常僅 2~6ms，支援任意解析度縮放
 */
export function matchTemplateInFrame(
  frame: NavFrame,
  tpl: FeatureTemplate,
  overrideThreshold?: number
): TemplateMatchResult {
  const t0 = performance.now();
  const threshold = overrideThreshold ?? tpl.threshold ?? 0.78;
  const tw = tpl.w;
  const th = tpl.h;
  const tplRgb = base64ToBytes(tpl.rgbB64);
  const nPix = tw * th;
  if (tplRgb.length < nPix * 3) {
    return {
      found: false,
      score: 0,
      zncc: 0,
      colorSim: 0,
      rx: tpl.roi.x + tpl.roi.w / 2,
      ry: tpl.roi.y + tpl.roi.h / 2,
      box: tpl.roi,
      elapsedMs: 0,
    };
  }

  // 計算樣板灰階與均值/標準差
  const tplGray = new Float32Array(nPix);
  let tSum = 0;
  for (let i = 0; i < nPix; i++) {
    const g = tplRgb[i * 3] * 0.299 + tplRgb[i * 3 + 1] * 0.587 + tplRgb[i * 3 + 2] * 0.114;
    tplGray[i] = g;
    tSum += g;
  }
  const tMean = tSum / nPix;
  let tVar = 0;
  for (let i = 0; i < nPix; i++) {
    const d = tplGray[i] - tMean;
    tplGray[i] = d;
    tVar += d * d;
  }
  const tStd = Math.sqrt(tVar);

  // 決定搜尋區域（在 roi 四周擴展 searchPad，再映射到與樣板完全一致的像素尺度）
  const pad = Math.max(0.02, Math.min(0.5, tpl.searchPad ?? 0.1));
  const rx0 = Math.max(0, tpl.roi.x - pad);
  const ry0 = Math.max(0, tpl.roi.y - pad);
  const rx1 = Math.min(1, tpl.roi.x + tpl.roi.w + pad);
  const ry1 = Math.min(1, tpl.roi.y + tpl.roi.h + pad);
  const searchRw = Math.max(tpl.roi.w, rx1 - rx0);
  const searchRh = Math.max(tpl.roi.h, ry1 - ry0);

  // 保持「每單位比例對應像素數」與擷取模板時完全相同
  const pxPerRx = tw / Math.max(0.005, tpl.roi.w);
  const pxPerRy = th / Math.max(0.005, tpl.roi.h);
  const sw = Math.max(tw, Math.min(420, Math.round(searchRw * pxPerRx)));
  const sh = Math.max(th, Math.min(260, Math.round(searchRh * pxPerRy)));

  const canvas = getWorkCanvas();
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(
    frame.el,
    Math.round(rx0 * frame.w),
    Math.round(ry0 * frame.h),
    Math.max(4, Math.round(searchRw * frame.w)),
    Math.max(4, Math.round(searchRh * frame.h)),
    0,
    0,
    sw,
    sh
  );
  const imgData = ctx.getImageData(0, 0, sw, sh).data;
  const imgGray = new Float32Array(sw * sh);
  for (let i = 0, p = 0; i < imgGray.length; i++, p += 4) {
    imgGray[i] = imgData[p] * 0.299 + imgData[p + 1] * 0.587 + imgData[p + 2] * 0.114;
  }

  const evalAt = (ox: number, oy: number): { score: number; zncc: number; colorSim: number } => {
    let sum = 0;
    for (let y = 0; y < th; y++) {
      const row = (oy + y) * sw + ox;
      for (let x = 0; x < tw; x++) sum += imgGray[row + x];
    }
    const mean = sum / nPix;

    let cov = 0;
    let varI = 0;
    let colorDiff = 0;
    for (let y = 0; y < th; y++) {
      const iRow = (oy + y) * sw + ox;
      const tRow = y * tw;
      for (let x = 0; x < tw; x++) {
        const di = imgGray[iRow + x] - mean;
        const dt = tplGray[tRow + x];
        cov += di * dt;
        varI += di * di;

        const ip = (iRow + x) * 4;
        const tp = (tRow + x) * 3;
        colorDiff +=
          Math.abs(imgData[ip] - tplRgb[tp]) +
          Math.abs(imgData[ip + 1] - tplRgb[tp + 1]) +
          Math.abs(imgData[ip + 2] - tplRgb[tp + 2]);
      }
    }

    const denom = tStd * Math.sqrt(varI);
    const zncc = denom > 1e-4 ? Math.max(0, Math.min(1, cov / denom)) : 0;
    const colorSim = Math.max(0, 1 - colorDiff / (nPix * 3 * 120));
    const score = tStd > 4 ? zncc * 0.72 + colorSim * 0.28 : colorSim;
    return { score, zncc, colorSim };
  };

  const maxX = Math.max(0, sw - tw);
  const maxY = Math.max(0, sh - th);
  const stride = maxX > 16 || maxY > 16 ? 2 : 1;

  let bestX = 0;
  let bestY = 0;
  let best = { score: -1, zncc: 0, colorSim: 0 };

  // Coarse search
  for (let y = 0; y <= maxY; y += stride) {
    for (let x = 0; x <= maxX; x += stride) {
      const r = evalAt(x, y);
      if (r.score > best.score) {
        best = r;
        bestX = x;
        bestY = y;
      }
    }
  }

  // Fine search around peak
  if (stride > 1) {
    const fx0 = Math.max(0, bestX - stride);
    const fx1 = Math.min(maxX, bestX + stride);
    const fy0 = Math.max(0, bestY - stride);
    const fy1 = Math.min(maxY, bestY + stride);
    for (let y = fy0; y <= fy1; y++) {
      for (let x = fx0; x <= fx1; x++) {
        const r = evalAt(x, y);
        if (r.score > best.score) {
          best = r;
          bestX = x;
          bestY = y;
        }
      }
    }
  }

  const hitX = rx0 + (bestX / sw) * searchRw;
  const hitY = ry0 + (bestY / sh) * searchRh;
  const hitW = (tw / sw) * searchRw;
  const hitH = (th / sh) * searchRh;

  return {
    found: best.score >= threshold,
    score: Number(best.score.toFixed(3)),
    zncc: Number(best.zncc.toFixed(3)),
    colorSim: Number(best.colorSim.toFixed(3)),
    rx: hitX + hitW / 2,
    ry: hitY + hitH / 2,
    box: { x: hitX, y: hitY, w: hitW, h: hitH },
    elapsedMs: Math.round(performance.now() - t0),
  };
}
