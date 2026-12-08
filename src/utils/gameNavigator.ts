import { computeRoiSignature, cropRoiForOcr, diffSignatures, RoiBox } from './fastDexScanner';
import type { InputCoordSpace } from '../types';
import { getFeatureTemplateById, matchTemplateInFrame } from './templateMatcher';

export type GamePageId =
  | 'dex_detail_info'
  | 'dex_detail_habitat'
  | 'dex_grid'
  | 'dex_hub'
  | 'cabin'
  | 'kibo_menu'
  | 'esc_menu'
  | 'world_map'
  | 'other_subpage'
  | 'overworld';

export type NavTargetId =
  | 'dex_detail'
  | 'dex_grid'
  | 'cabin'
  | 'esc_menu'
  | 'homestead'
  | 'homestead_hub'
  | 'bag'
  | 'team'
  | 'character'
  | 'quest'
  | 'commission'
  | 'shop'
  | 'starcourt'
  | 'achievement'
  | 'custom_text';

export interface OcrBox {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

export interface DetectedPageInfo {
  page: GamePageId;
  label: string;
  pageTitle: string;
  escBoxes: OcrBox[];
  elapsedMs: number;
}

export interface NavTargetMeta {
  id: NavTargetId;
  label: string;
  shortLabel: string;
  escKeywords?: string[];
  escFallback?: { rx: number; ry: number };
  overworldHotkeyVk?: number; // 大世界直達快捷鍵（若有的話）
  titleKeywords?: string[];
}

/** 針對《藍色星原：旅謠》16:9 實機截圖校準的所有目的地與快捷鍵表 */
export const NAV_TARGETS: NavTargetMeta[] = [
  {
    id: 'dex_detail',
    label: '📖 星臨圖志（奇波詳情連掃頁）',
    shortLabel: '星臨圖志詳情',
    escKeywords: ['星臨圖志', '圖志', '星雲圖志'],
    escFallback: { rx: 0.701, ry: 0.916 },
  },
  {
    id: 'dex_grid',
    label: '🗂️ 星臨圖志（奇波 7×3 總覽頁）',
    shortLabel: '星臨圖志總覽',
    escKeywords: ['星臨圖志', '圖志', '星雲圖志'],
    escFallback: { rx: 0.701, ry: 0.916 },
  },
  {
    id: 'cabin',
    label: '🏠 奇波小屋（倉庫潛能掃描頁）',
    shortLabel: '奇波小屋',
    escKeywords: ['奇波'],
    escFallback: { rx: 0.903, ry: 0.056 },
    overworldHotkeyVk: 0x50, // P
    titleKeywords: ['奇波小屋', '小屋'],
  },
  {
    id: 'esc_menu',
    label: '📋 ESC 主選單',
    shortLabel: 'ESC 主選單',
  },
  {
    id: 'homestead',
    label: '🏡 家園',
    shortLabel: '家園',
    escKeywords: ['家園'],
    escFallback: { rx: 0.403, ry: 0.916 },
    titleKeywords: ['家園'],
  },
  {
    id: 'homestead_hub',
    label: '🏛️ 家園中樞',
    shortLabel: '家園中樞',
    escKeywords: ['家園中樞', '家園中', '中樞'],
    escFallback: { rx: 0.302, ry: 0.916 },
    titleKeywords: ['家園中樞', '中樞'],
  },
  {
    id: 'bag',
    label: '🎒 背包',
    shortLabel: '背包',
    escKeywords: ['背包'],
    escFallback: { rx: 0.602, ry: 0.916 },
    overworldHotkeyVk: 0x42, // B
    titleKeywords: ['背包'],
  },
  {
    id: 'team',
    label: '⚔️ 編隊 (L)',
    shortLabel: '編隊',
    escKeywords: ['編隊'],
    escFallback: { rx: 0.703, ry: 0.056 },
    overworldHotkeyVk: 0x4c, // L
    titleKeywords: ['編隊'],
  },
  {
    id: 'character',
    label: '👤 角色 (C)',
    shortLabel: '角色',
    escKeywords: ['角色'],
    escFallback: { rx: 0.935, ry: 0.056 },
    overworldHotkeyVk: 0x43, // C
    titleKeywords: ['角色'],
  },
  {
    id: 'quest',
    label: '📜 任務 (J)',
    shortLabel: '任務',
    escKeywords: ['任務'],
    escFallback: { rx: 0.668, ry: 0.056 },
    overworldHotkeyVk: 0x4a, // J
    titleKeywords: ['任務'],
  },
  {
    id: 'commission',
    label: '✨ 委託',
    shortLabel: '委託',
    escKeywords: ['委託'],
    escFallback: { rx: 0.886, ry: 0.793 },
    titleKeywords: ['委託'],
  },
  {
    id: 'shop',
    label: '🛒 商城',
    shortLabel: '商城',
    escKeywords: ['商城'],
    escFallback: { rx: 0.758, ry: 0.793 },
    titleKeywords: ['商城'],
  },
  {
    id: 'starcourt',
    label: '🌟 星源之庭',
    shortLabel: '星源之庭',
    escKeywords: ['星源之庭', '之庭', '星源'],
    escFallback: { rx: 0.802, ry: 0.916 },
    titleKeywords: ['星源之庭', '星源'],
  },
  {
    id: 'achievement',
    label: '🏆 成就',
    shortLabel: '成就',
    escKeywords: ['成就'],
    escFallback: { rx: 0.902, ry: 0.916 },
    titleKeywords: ['成就'],
  },
  {
    id: 'custom_text',
    label: '🔍 自訂按鈕文字（OCR 即時定位點擊）',
    shortLabel: '自訂文字',
  },
];

export const PAGE_LABELS: Record<GamePageId, string> = {
  dex_detail_info: '星臨圖志・奇波詳情（訊息）',
  dex_detail_habitat: '星臨圖志・奇波詳情（棲息地）',
  dex_grid: '星臨圖志・7×3 奇波總覽',
  dex_hub: '星臨圖志・分類入口',
  cabin: '奇波小屋',
  kibo_menu: '奇波主介面',
  esc_menu: 'ESC 主選單',
  world_map: '遊戲內大地圖',
  other_subpage: '其他功能頁面',
  overworld: '大世界／主畫面',
};

/** 程式內所有固定比例座標都是以 16:9 遊戲畫面校準的 */
export const CANON_ASPECT = 16 / 9;

type AnchorX = 'left' | 'center' | 'right';

/**
 * 依 16:9 座標的位置推斷遊戲 UI 的對齊方式（實機量測 ESC 選單驗證）：
 * - 底部功能列（家園中樞／背包／星臨圖志…）置中對齊
 * - 右上圖示列、右下商城／委託、右上關閉 X 靠右對齊
 * - 左上頭像／標題靠左對齊
 */
function inferAnchorX(rx: number, ry: number): AnchorX {
  if (ry >= 0.85) return 'center';
  if (rx >= 0.7) return 'right';
  if (rx <= 0.25 && ry <= 0.15) return 'left';
  return 'center';
}

/**
 * 把「16:9 校準座標」換算成目前遊戲客戶區的實際比例座標。
 * 遊戲 UI 依高度等比縮放後再貼齊左／中／右；視窗化（含標題列）或 21:9 螢幕時畫面比 16:9 寬，
 * 不換算的話右上與底部按鈕會整排點歪 1~3%。
 */
export function adaptCanonPoint(
  rx: number,
  ry: number,
  frameAspect: number,
  anchor: AnchorX = inferAnchorX(rx, ry)
): { rx: number; ry: number } {
  if (!Number.isFinite(frameAspect) || frameAspect <= 0) return { rx, ry };
  if (Math.abs(frameAspect - CANON_ASPECT) < 0.01) return { rx, ry };
  if (frameAspect > CANON_ASPECT) {
    const s = CANON_ASPECT / frameAspect;
    const x = anchor === 'left' ? rx * s : anchor === 'right' ? 1 - (1 - rx) * s : 0.5 + (rx - 0.5) * s;
    return { rx: x, ry };
  }
  // 比 16:9 窄（例如 16:10）：改以寬度縮放，上方元素貼齊頂端、下方元素貼齊底部
  const t = frameAspect / CANON_ASPECT;
  const y = ry <= 0.33 ? ry * t : ry >= 0.67 ? 1 - (1 - ry) * t : 0.5 + (ry - 0.5) * t;
  return { rx, ry: y };
}

/** 同上，換算 ROI 方框 */
export function adaptCanonRoi(roi: RoiBox, frameAspect: number, anchor?: AnchorX): RoiBox {
  const a = anchor ?? inferAnchorX(roi.x + roi.w / 2, roi.y + roi.h / 2);
  const p1 = adaptCanonPoint(roi.x, roi.y, frameAspect, a);
  const p2 = adaptCanonPoint(roi.x + roi.w, roi.y + roi.h, frameAspect, a);
  return { x: p1.rx, y: p1.ry, w: p2.rx - p1.rx, h: p2.ry - p1.ry };
}

/** 遊戲畫面比例偏離 16:9 超過 3% 時回傳提示字串（掃描用的 ROI 也是以 16:9 校準） */
export function describeAspectWarning(frameW: number, frameH: number): string {
  if (!frameW || !frameH) return '';
  const a = frameW / frameH;
  if (Math.abs(a - CANON_ASPECT) / CANON_ASPECT <= 0.03) return '';
  return `遊戲畫面比例為 ${a.toFixed(2)}:1（建議 16:9 = 1.78:1）。導航點擊已自動換算，但圖志／小屋掃描框以 16:9 校準，請把遊戲改成「全螢幕」或「無邊框視窗」以獲得最佳辨識率。`;
}

const VK_ESC = 0x1b;
const VK_P = 0x50;
const CLOSE_X_BTN = { rx: 0.973, ry: 0.044 };
const ESC_BOTTOM_KEYWORDS = ['幫助', '心得', '家園', '中樞', '背包', '圖志', '之庭', '成就'];

let navCanvas: HTMLCanvasElement | null = null;
function getNavCanvas(): HTMLCanvasElement {
  if (!navCanvas) navCanvas = document.createElement('canvas');
  return navCanvas;
}

/** 專門抽出深色半透明底上的亮白字（例如 ESC 選單底部列「·星臨圖志·」「·背包·」） */
function cropWhiteTextForOcr(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  roi: RoiBox,
  scale = 2.5,
  whiteHigh = 195,
  whiteLow = 130
): { canvas: HTMLCanvasElement; padRatioX: number; padRatioY: number } {
  const canvas = getNavCanvas();
  const sx = Math.max(0, Math.round(roi.x * srcW));
  const sy = Math.max(0, Math.round(roi.y * srcH));
  const sw = Math.max(12, Math.round(roi.w * srcW));
  const sh = Math.max(12, Math.round(roi.h * srcH));

  const pad = 20;
  const dw = Math.round(sw * scale);
  const dh = Math.round(sh * scale);
  canvas.width = dw + pad * 2;
  canvas.height = dh + pad * 2;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { canvas, padRatioX: 0, padRatioY: 0 };

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, sw, sh, pad, pad, dw, dh);

  const imgData = ctx.getImageData(pad, pad, dw, dh);
  const d = imgData.data;
  const span = Math.max(1, whiteHigh - whiteLow);
  for (let i = 0; i < d.length; i += 4) {
    const lum = (77 * d[i] + 150 * d[i + 1] + 29 * d[i + 2]) >> 8;
    let v = 255;
    if (lum >= whiteHigh) v = 0;
    else if (lum > whiteLow) v = Math.round(((whiteHigh - lum) / span) * 255);
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(imgData, pad, pad);

  return {
    canvas,
    padRatioX: pad / canvas.width,
    padRatioY: pad / canvas.height,
  };
}

/** 將 ROI 內回傳的 OCR boxes 轉換成全畫面 0..1 座標 */
function mapRoiBoxesToFullScreen(
  boxes: OcrBox[],
  roi: RoiBox,
  padRatioX: number,
  padRatioY: number
): OcrBox[] {
  const innerW = Math.max(0.01, 1 - padRatioX * 2);
  const innerH = Math.max(0.01, 1 - padRatioY * 2);
  return boxes.map((b) => {
    const lx = Math.max(0, Math.min(1, (b.x - padRatioX) / innerW));
    const ly = Math.max(0, Math.min(1, (b.y - padRatioY) / innerH));
    const lw = Math.max(0, Math.min(1, b.w / innerW));
    const lh = Math.max(0, Math.min(1, b.h / innerH));
    const fx = roi.x + lx * roi.w;
    const fy = roi.y + ly * roi.h;
    const fw = lw * roi.w;
    const fh = lh * roi.h;
    return {
      text: b.text,
      x: fx,
      y: fy,
      w: fw,
      h: fh,
      cx: fx + fw / 2,
      cy: fy + fh / 2,
    };
  });
}

async function runWinOcrRoi(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  roi: RoiBox,
  mode: 'lightBg' | 'whiteOnDark',
  withBoxes = false
): Promise<{ text: string; boxes: OcrBox[] }> {
  const api = window.overlayAPI;
  if (!api?.winOcrRecognize) return { text: '', boxes: [] };

  let canvas: HTMLCanvasElement;
  let padRatioX = 0;
  let padRatioY = 0;

  if (mode === 'whiteOnDark') {
    const scale = roi.h < 0.08 ? 2.8 : roi.h < 0.25 ? 1.8 : 1.0;
    const res = cropWhiteTextForOcr(source, srcW, srcH, roi, scale, 192, 128);
    canvas = res.canvas;
    padRatioX = res.padRatioX;
    padRatioY = res.padRatioY;
  } else {
    canvas = getNavCanvas();
    if (roi.w >= 0.8 && roi.h >= 0.6) {
      // 大範圍全圖搜尋：縮放到 960px 寬平衡速度與準度（~40ms）
      const targetW = Math.min(960, Math.round(roi.w * srcW));
      const targetH = Math.max(120, Math.round((targetW * roi.h * srcH) / Math.max(1, roi.w * srcW)));
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(
          source,
          roi.x * srcW,
          roi.y * srcH,
          roi.w * srcW,
          roi.h * srcH,
          0,
          0,
          targetW,
          targetH
        );
      }
    } else {
      cropRoiForOcr(source, srcW, srcH, roi, 'lightBg', canvas);
      padRatioX = 20 / Math.max(1, canvas.width);
      padRatioY = 20 / Math.max(1, canvas.height);
    }
  }

  const dataUrl = canvas.toDataURL('image/png');
  const res = await api.winOcrRecognize({ dataUrl, lang: 'zh-Hant', withBoxes });
  if (!res.ok) return { text: '', boxes: [] };
  const mappedBoxes =
    withBoxes && Array.isArray(res.boxes)
      ? mapRoiBoxesToFullScreen(res.boxes, roi, padRatioX, padRatioY)
      : [];
  return { text: (res.text || '').replace(/\s+/g, ''), boxes: mappedBoxes };
}

/** 偵測星臨圖志詳情頁上方「訊息 / 棲息地」雙膠囊分頁（哪一個是目前啟用中的白色膠囊） */
export function detectDexDetailTabsVisual(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  scratchCanvas: HTMLCanvasElement
): { hasTabs: boolean; activeTab: 'info' | 'habitat' } {
  const w = 60;
  const h = 14;
  if (scratchCanvas.width !== w) scratchCanvas.width = w;
  if (scratchCanvas.height !== h) scratchCanvas.height = h;
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { hasTabs: false, activeTab: 'info' };

  // 實機截圖校準：雙分頁膠囊在 x: 0.375..0.625, y: 0.032..0.064（16:9，置中對齊，依實際比例換算）
  const pill = adaptCanonRoi({ x: 0.375, y: 0.032, w: 0.25, h: 0.032 }, srcW / srcH, 'center');
  ctx.drawImage(source, pill.x * srcW, pill.y * srcH, pill.w * srcW, pill.h * srcH, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;

  let leftSum = 0;
  let leftCnt = 0;
  let rightSum = 0;
  let rightCnt = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const lum = (77 * d[idx] + 150 * d[idx + 1] + 29 * d[idx + 2]) >> 8;
      if (x >= 4 && x <= 25) {
        leftSum += lum;
        leftCnt++;
      } else if (x >= 34 && x <= 55) {
        rightSum += lum;
        rightCnt++;
      }
    }
  }
  const leftAvg = leftCnt ? leftSum / leftCnt : 0;
  const rightAvg = rightCnt ? rightSum / rightCnt : 0;
  const diff = Math.abs(leftAvg - rightAvg);
  // 實機詳情頁中，選中的膠囊為純白(lum ~ 225)，未選中為深灰(lum ~ 105)，差值 > 55！
  const hasTabs = diff >= 45 && Math.max(leftAvg, rightAvg) >= 185 && Math.min(leftAvg, rightAvg) <= 165;
  return {
    hasTabs,
    activeTab: leftAvg >= rightAvg ? 'info' : 'habitat',
  };
}

/**
 * 辨識目前遊戲停留在哪一個頁面（耗時約 35~90ms）
 */
export async function detectCurrentGamePage(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  scratchCanvas: HTMLCanvasElement
): Promise<DetectedPageInfo> {
  const t0 = performance.now();
  const navFrame: NavFrame = { el: source, w: srcW, h: srcH, space: 'client' };

  // 0. 參考 ok-script：優先用已收集的「基準小圖模板」做毫秒級特徵匹配（~3ms，免 OCR！）
  const tplCabin = getFeatureTemplateById('tpl_cabin_entry');
  if (tplCabin && matchTemplateInFrame(navFrame, tplCabin, Math.max(0.8, tplCabin.threshold)).found) {
    return {
      page: 'cabin',
      label: `${PAGE_LABELS.cabin} (模板)`,
      pageTitle: '奇波小屋',
      escBoxes: [],
      elapsedMs: Math.round(performance.now() - t0),
    };
  }
  const tplDex = getFeatureTemplateById('tpl_dex_entry');
  if (tplDex && matchTemplateInFrame(navFrame, tplDex, Math.max(0.8, tplDex.threshold)).found) {
    const tabVisual = detectDexDetailTabsVisual(source, srcW, srcH, scratchCanvas);
    if (tabVisual.hasTabs) {
      const page: GamePageId =
        tabVisual.activeTab === 'habitat' ? 'dex_detail_habitat' : 'dex_detail_info';
      return {
        page,
        label: `${PAGE_LABELS[page]} (模板)`,
        pageTitle: '星臨圖志',
        escBoxes: [],
        elapsedMs: Math.round(performance.now() - t0),
      };
    }
  }

  // 1. 讀取左上角標題（星臨圖志 / 奇波小屋 / 其他子頁）
  const aspect = srcW / srcH;
  const titleRoi: RoiBox = adaptCanonRoi({ x: 0.032, y: 0.015, w: 0.165, h: 0.064 }, aspect, 'left');
  const titleLight = await runWinOcrRoi(source, srcW, srcH, titleRoi, 'lightBg', false);
  const tLight = titleLight.text;

  // 1a. 奇波小屋
  if (/奇波小屋|奇波屋|小屋/.test(tLight)) {
    return {
      page: 'cabin',
      label: PAGE_LABELS.cabin,
      pageTitle: '奇波小屋',
      escBoxes: [],
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  // 1b. 星臨圖志系列（詳情訊息 / 詳情棲息地 / 7×3 總覽 / 分類入口）
  if (/星臨圖志|圖志|星雲圖志/.test(tLight)) {
    const tabVisual = detectDexDetailTabsVisual(source, srcW, srcH, scratchCanvas);
    if (tabVisual.hasTabs) {
      const page: GamePageId =
        tabVisual.activeTab === 'habitat' ? 'dex_detail_habitat' : 'dex_detail_info';
      return {
        page,
        label: PAGE_LABELS[page],
        pageTitle: '星臨圖志',
        escBoxes: [],
        elapsedMs: Math.round(performance.now() - t0),
      };
    }

    // 檢查右上「屬性加成總覽」判斷是否為 7×3 總覽網格頁
    const topRight = await runWinOcrRoi(
      source,
      srcW,
      srcH,
      adaptCanonRoi({ x: 0.77, y: 0.015, w: 0.15, h: 0.062 }, aspect, 'right'),
      'lightBg',
      false
    );
    if (/屬性|加成|總覽/.test(topRight.text)) {
      return {
        page: 'dex_grid',
        label: PAGE_LABELS.dex_grid,
        pageTitle: '星臨圖志',
        escBoxes: [],
        elapsedMs: Math.round(performance.now() - t0),
      };
    }

    // 檢查上方「訊息/棲息地」文字作為備援（避免特殊背景下視覺差值略低）
    const topCenter = await runWinOcrRoi(
      source,
      srcW,
      srcH,
      adaptCanonRoi({ x: 0.36, y: 0.018, w: 0.28, h: 0.062 }, aspect, 'center'),
      'lightBg',
      false
    );
    if (/訊息|棲息地/.test(topCenter.text)) {
      const page: GamePageId =
        tabVisual.activeTab === 'habitat' ? 'dex_detail_habitat' : 'dex_detail_info';
      return {
        page,
        label: PAGE_LABELS[page],
        pageTitle: '星臨圖志',
        escBoxes: [],
        elapsedMs: Math.round(performance.now() - t0),
      };
    }

    return {
      page: 'dex_hub',
      label: PAGE_LABELS.dex_hub,
      pageTitle: '星臨圖志',
      escBoxes: [],
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  // 1c. 奇波主介面（按 P 後若先到奇波選單而非直接進小屋）
  if (/^奇波/.test(tLight) && tLight.length <= 6) {
    return {
      page: 'kibo_menu',
      label: PAGE_LABELS.kibo_menu,
      pageTitle: tLight,
      escBoxes: [],
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  // 2. 檢查 ESC 主選單底部白字按鈕列（同時取回所有按鈕精準座標！）
  const escBotRoi: RoiBox = { x: 0.02, y: 0.914, w: 0.96, h: 0.048 };
  const escBot = await runWinOcrRoi(source, srcW, srcH, escBotRoi, 'whiteOnDark', true);
  let escHitCount = 0;
  for (const kw of ESC_BOTTOM_KEYWORDS) {
    if (escBot.text.includes(kw)) escHitCount++;
  }
  if (escHitCount >= 2) {
    return {
      page: 'esc_menu',
      label: PAGE_LABELS.esc_menu,
      pageTitle: 'ESC 主選單',
      escBoxes: escBot.boxes,
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  // 3. 檢查是否為遊戲內大地圖，或其他深底/淺底功能子頁面
  const worldMapRe = /(地圖|世界地圖|區域地圖|探索度|普羅米利亞|新芽山谷|阿爾法|夏露露|弗利斯|青華鄉)/;
  if (worldMapRe.test(tLight)) {
    return {
      page: 'world_map',
      label: PAGE_LABELS.world_map,
      pageTitle: tLight.slice(0, 10),
      escBoxes: [],
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  const knownSubpageRe =
    /(背包|角色|編隊|任務|活動|遊記|觀測|活躍|家園|中樞|星源之庭|成就|商城|委託|旅錄|圖鑑|設定|郵件)/;
  if (knownSubpageRe.test(tLight)) {
    const m = tLight.match(knownSubpageRe);
    return {
      page: 'other_subpage',
      label: `子頁面（${m ? m[1] : tLight.slice(0, 6)}）`,
      pageTitle: m ? m[1] : tLight.slice(0, 8),
      escBoxes: [],
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  const titleDark = await runWinOcrRoi(source, srcW, srcH, titleRoi, 'whiteOnDark', false);
  if (/奇波小屋|奇波屋/.test(titleDark.text)) {
    return {
      page: 'cabin',
      label: PAGE_LABELS.cabin,
      pageTitle: '奇波小屋',
      escBoxes: [],
      elapsedMs: Math.round(performance.now() - t0),
    };
  }
  if (worldMapRe.test(titleDark.text)) {
    return {
      page: 'world_map',
      label: PAGE_LABELS.world_map,
      pageTitle: titleDark.text.slice(0, 10),
      escBoxes: [],
      elapsedMs: Math.round(performance.now() - t0),
    };
  }
  if (knownSubpageRe.test(titleDark.text)) {
    const m = titleDark.text.match(knownSubpageRe);
    return {
      page: 'other_subpage',
      label: `子頁面（${m ? m[1] : titleDark.text.slice(0, 6)}）`,
      pageTitle: m ? m[1] : titleDark.text.slice(0, 8),
      escBoxes: [],
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  // 4. 預設判定為大世界／主畫面
  return {
    page: 'overworld',
    label: PAGE_LABELS.overworld,
    pageTitle: '',
    escBoxes: [],
    elapsedMs: Math.round(performance.now() - t0),
  };
}

/** 在「星臨圖志 7×3 總覽頁」自動找出第一張已獲取奇波卡片中心點（不會誤點未解鎖黑影！） */
export function findFirstUnlockedGridCard(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  scratchCanvas: HTMLCanvasElement
): { rx: number; ry: number } {
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return adaptCanonPoint(0.12, 0.235, srcW / srcH, 'center');

  const bw = 20;
  const bh = 20;
  scratchCanvas.width = bw;
  scratchCanvas.height = bh;

  const aspect = srcW / srcH;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 7; c++) {
      const cx = 0.072 + c * 0.1255;
      const cy = 0.13 + r * 0.264;
      const probe = adaptCanonRoi({ x: cx + 0.072, y: cy + 0.008, w: 0.028, h: 0.052 }, aspect, 'center');
      ctx.drawImage(
        source,
        probe.x * srcW,
        probe.y * srcH,
        probe.w * srcW,
        probe.h * srcH,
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
      if (cyan / tot >= 0.09) {
        return adaptCanonPoint(cx + 0.05, cy + 0.105, aspect, 'center');
      }
    }
  }
  return adaptCanonPoint(0.12, 0.235, aspect, 'center');
}

/** 在指定畫面區域內用 Windows OCR 即時搜尋關鍵字按鈕，回傳最匹配按鈕的全畫面中心座標 */
export async function findTextButtonOnScreen(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  keywords: string[],
  region: RoiBox = { x: 0.02, y: 0.02, w: 0.96, h: 0.95 }
): Promise<OcrBox | null> {
  const cleanKws = keywords.map((k) => k.replace(/\s+/g, '')).filter(Boolean);
  if (!cleanKws.length) return null;

  const pickBest = (boxes: OcrBox[]): OcrBox | null => {
    for (const kw of cleanKws) {
      const exact = boxes.find((b) => b.text.replace(/[·•.\s]/g, '') === kw);
      if (exact) return exact;
    }
    for (const kw of cleanKws) {
      const inc = boxes.find((b) => b.text.replace(/[·•.\s]/g, '').includes(kw));
      if (inc) return inc;
    }
    return null;
  };

  // 先掃淺底深字（主畫面卡片與淺色介面）
  const light = await runWinOcrRoi(source, srcW, srcH, region, 'lightBg', true);
  const hitLight = pickBest(light.boxes);
  if (hitLight) return hitLight;

  // 若沒找到，再掃深底白字（ESC 選單與深色按鈕）
  const dark = await runWinOcrRoi(source, srcW, srcH, region, 'whiteOnDark', true);
  return pickBest(dark.boxes);
}

function matchBoxFromList(
  boxes: OcrBox[],
  keywords: string[],
  excludeKeywords: string[] = []
): OcrBox | null {
  const usable = boxes.filter((b) => {
    const t = b.text.replace(/[·•.\s]/g, '');
    return !excludeKeywords.some((ex) => t.includes(ex));
  });
  for (const kw of keywords) {
    const cleanKw = kw.replace(/\s+/g, '');
    const hit = usable.find((b) => b.text.replace(/[·•.\s]/g, '').includes(cleanKw));
    if (hit) return hit;
  }
  return null;
}

export interface NavFrame {
  el: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;
  w: number;
  h: number;
  /** 這張畫面的座標空間；client = 已是遊戲客戶區（PrintWindow 或已裁切），點擊時直接對應遊戲視窗 */
  space?: InputCoordSpace;
}

let clientCropCanvas: HTMLCanvasElement | null = null;

/**
 * 把「整個螢幕」或「視窗擷取（含標題列）」的串流畫面裁成只剩遊戲客戶區。
 * 視窗化（非全螢幕）遊戲時，頁面辨識的 ROI 與點擊座標都以遊戲客戶區為準，不裁切會整個偏掉。
 * 取不到視窗位置時原樣回傳（space 照舊），點擊端仍會依 space 換算。
 */
export async function cropFrameToGameClient(
  frame: NavFrame,
  space: 'screen' | 'window',
  gameTitle = 'AzurPromilia'
): Promise<NavFrame> {
  const api = window.overlayAPI;
  if (!api?.inputClientCrop) return { ...frame, space };
  const r = await api.inputClientCrop({ space, title: gameTitle });
  if (!r.ok || r.x == null || r.y == null || !r.w || !r.h) return { ...frame, space };
  // 客戶區已覆蓋整個畫面（無邊框全螢幕）：免裁切
  if (Math.abs(r.x) < 0.002 && Math.abs(r.y) < 0.002 && r.w > 0.996 && r.h > 0.996) {
    return { ...frame, space: 'client' };
  }
  const sx = Math.max(0, r.x * frame.w);
  const sy = Math.max(0, r.y * frame.h);
  const sw = Math.min(frame.w - sx, r.w * frame.w);
  const sh = Math.min(frame.h - sy, r.h * frame.h);
  if (sw < 100 || sh < 60) return { ...frame, space };
  if (!clientCropCanvas) clientCropCanvas = document.createElement('canvas');
  const c = clientCropCanvas;
  c.width = Math.round(sw);
  c.height = Math.round(sh);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { ...frame, space };
  ctx.drawImage(frame.el, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return { el: c, w: c.width, h: c.height, space: 'client' };
}

export interface NavigateOptions {
  target: NavTargetId;
  customText?: string;
  getVideo?: () => HTMLVideoElement | null;
  /** getVideo 串流的來源種類（整個螢幕 / 單一視窗），用來把畫面裁成遊戲客戶區 */
  videoSpace?: 'screen' | 'window';
  gameTitle?: string;
  getFrame?: () => Promise<NavFrame | null>;
  scratchCanvas: HTMLCanvasElement;
  isAborted: () => boolean;
  sleepCheckAbort: (ms: number) => Promise<boolean>;
  checkUserMovedMouse: () => Promise<boolean>;
  onRecordCursor: (x: number, y: number) => void;
  onStatus: (msg: string) => void;
  maxSteps?: number;
}

export interface NavigateResult {
  ok: boolean;
  aborted?: boolean;
  finalPage: GamePageId;
  stepsTaken: number;
  message: string;
}

/**
 * MAA 式跨頁面閉環自動導航引擎：
 * 無論遊戲目前停在哪一個頁面，自動辨識現況 → 退回/切換 → OCR 定位點擊 → 閉環驗證直到抵達指定目的地！
 */
export async function navigateToTargetPage(opts: NavigateOptions): Promise<NavigateResult> {
  const api = window.overlayAPI;
  if (!api?.inputClickPct || !api?.inputKeyTap) {
    return {
      ok: false,
      finalPage: 'overworld',
      stepsTaken: 0,
      message: '需在桌面版使用自動導航功能',
    };
  }

  const maxSteps = opts.maxSteps ?? 10;
  const targetMeta = NAV_TARGETS.find((t) => t.id === opts.target);
  const targetLabel =
    opts.target === 'custom_text'
      ? `按鈕「${opts.customText || ''}」`
      : targetMeta?.shortLabel || opts.target;

  // 目前畫面的座標空間（每次 readFrame 更新），點擊時一併送出，確保點在遊戲客戶區的正確位置
  let frameSpace: InputCoordSpace | undefined;
  let frameAspect = CANON_ASPECT;
  let aspectWarned = false;

  const clickAt = async (rx: number, ry: number) => {
    const res = await api.inputClickPct!({ rx, ry, space: frameSpace });
    if (res.ok && typeof res.x === 'number' && typeof res.y === 'number') {
      opts.onRecordCursor(res.x, res.y);
    }
    return res;
  };

  /** 點擊 16:9 校準座標（自動依目前畫面比例換算） */
  const clickCanon = async (rx: number, ry: number, anchor?: AnchorX) => {
    const p = adaptCanonPoint(rx, ry, frameAspect, anchor);
    return clickAt(p.rx, p.ry);
  };

  const readFrame = async (): Promise<NavFrame | null> => {
    let f: NavFrame | null = null;
    if (opts.getFrame) {
      f = await opts.getFrame();
    } else {
      const v = opts.getVideo?.();
      if (v && v.readyState >= 2 && v.videoWidth > 100) {
        f = await cropFrameToGameClient(
          { el: v, w: v.videoWidth, h: v.videoHeight },
          opts.videoSpace || 'screen',
          opts.gameTitle
        );
      }
    }
    if (f) {
      frameSpace = f.space;
      frameAspect = f.w / Math.max(1, f.h);
      if (!aspectWarned) {
        const warn = describeAspectWarning(f.w, f.h);
        if (warn) {
          aspectWarned = true;
          opts.onStatus(`⚠️ ${warn}`);
        }
      }
    }
    return f;
  };

  /** 安全退出當前子頁：先送 ESC，若畫面無變化再點擊右上角 X 關閉鈕 */
  const stepBackSafely = async (frame: NavFrame) => {
    const fullRoi: RoiBox = { x: 0.03, y: 0.02, w: 0.94, h: 0.92 };
    const sigBefore = computeRoiSignature(frame.el, frame.w, frame.h, fullRoi, opts.scratchCanvas);
    await api.inputKeyTap!({ vk: VK_ESC });
    if (await opts.sleepCheckAbort(950)) return;

    const afterFrame = await readFrame();
    if (!afterFrame) return;
    const sigAfter = computeRoiSignature(
      afterFrame.el,
      afterFrame.w,
      afterFrame.h,
      fullRoi,
      opts.scratchCanvas
    );
    if (diffSignatures(sigBefore, sigAfter) < 4.0) {
      // ESC 未反應時補點右上角關閉 X
      await clickCanon(CLOSE_X_BTN.rx, CLOSE_X_BTN.ry, 'right');
      await opts.sleepCheckAbort(950);
    }
  };

  /**
   * 大世界 → 開 ESC 主選單。大世界滑鼠是拿來轉視角的，點 HUD 圖示沒用（實測），只能按 ESC；
   * 背景點擊模式下 worker 會把遊戲閃到前景約 0.3 秒按鍵再切回。
   */
  const openEscMenuFromOverworld = async (_frame: NavFrame) => {
    await api.inputKeyTap!({ vk: VK_ESC });
    await opts.sleepCheckAbort(1150);
  };

  let lastPage: GamePageId = 'overworld';
  let triedOverworldHotkey = false;
  let clickedEscGenericTarget = false;

  for (let step = 1; step <= maxSteps; step++) {
    if (opts.isAborted()) {
      return { ok: false, aborted: true, finalPage: lastPage, stepsTaken: step - 1, message: '已中止導航' };
    }
    if (await opts.checkUserMovedMouse()) {
      return { ok: false, aborted: true, finalPage: lastPage, stepsTaken: step - 1, message: '偵測到移動滑鼠，已停止導航' };
    }

    const frame = await readFrame();
    if (!frame) {
      return { ok: false, finalPage: lastPage, stepsTaken: step - 1, message: '尚未連線遊戲畫面串流或背景視窗' };
    }

    const detected = await detectCurrentGamePage(frame.el, frame.w, frame.h, opts.scratchCanvas);
    lastPage = detected.page;

    // ── 檢查是否已抵達目標頁 ──
    if (opts.target === 'dex_detail' && detected.page === 'dex_detail_info') {
      return {
        ok: true,
        finalPage: detected.page,
        stepsTaken: step - 1,
        message: `✅ 已抵達「${PAGE_LABELS.dex_detail_info}」`,
      };
    }
    if (opts.target === 'dex_grid' && detected.page === 'dex_grid') {
      return {
        ok: true,
        finalPage: detected.page,
        stepsTaken: step - 1,
        message: `✅ 已抵達「${PAGE_LABELS.dex_grid}」`,
      };
    }
    if (opts.target === 'cabin' && detected.page === 'cabin') {
      return {
        ok: true,
        finalPage: detected.page,
        stepsTaken: step - 1,
        message: `✅ 已抵達「${PAGE_LABELS.cabin}」`,
      };
    }
    if (opts.target === 'esc_menu' && detected.page === 'esc_menu') {
      return {
        ok: true,
        finalPage: detected.page,
        stepsTaken: step - 1,
        message: `✅ 已抵達「${PAGE_LABELS.esc_menu}」`,
      };
    }
    if (
      targetMeta?.titleKeywords &&
      detected.page === 'other_subpage' &&
      targetMeta.titleKeywords.some((kw) => detected.pageTitle.includes(kw))
    ) {
      return {
        ok: true,
        finalPage: detected.page,
        stepsTaken: step - 1,
        message: `✅ 已抵達「${targetLabel}」`,
      };
    }
    // 僅針對點擊 ESC 選單後會傳送進入 3D 場景的「家園」目標（無 2D 頁面標題），離開 ESC 主選單即視為抵達；
    // 其餘有明確 titleKeywords 的子頁面（如家園中樞、背包、商城等）必須真的匹配標題，避免誤在大世界執行點擊！
    if (
      clickedEscGenericTarget &&
      detected.page !== 'esc_menu' &&
      (opts.target === 'homestead' || !targetMeta?.titleKeywords?.length)
    ) {
      return {
        ok: true,
        finalPage: detected.page,
        stepsTaken: step - 1,
        message: `✅ 已前往「${targetLabel}」（目前畫面：${detected.label}）`,
      };
    }

    // ── 自訂文字 OCR 導航 ──
    if (opts.target === 'custom_text') {
      const kw = (opts.customText || '').trim();
      if (!kw) {
        return { ok: false, finalPage: detected.page, stepsTaken: step - 1, message: '請輸入要前往的按鈕名稱' };
      }
      opts.onStatus(`🧭 [${step}/${maxSteps}] 目前在「${detected.label}」，正在畫面搜尋「${kw}」...`);
      const hitFromEsc = detected.escBoxes.length ? matchBoxFromList(detected.escBoxes, [kw]) : null;
      const hit =
        hitFromEsc ||
        (await findTextButtonOnScreen(frame.el, frame.w, frame.h, [kw]));
      if (hit) {
        opts.onStatus(`🧭 [${step}/${maxSteps}] 找到「${hit.text}」(${Math.round(hit.cx * 100)}%, ${Math.round(hit.cy * 100)}%) → 點擊！`);
        await clickAt(hit.cx, hit.cy);
        await opts.sleepCheckAbort(750);
        return {
          ok: true,
          finalPage: detected.page,
          stepsTaken: step,
          message: `✅ 已透過 OCR 定位並點擊「${hit.text}」`,
        };
      }
      // 當前畫面找不到：先退到 ESC 選單再找一次
      if (detected.page !== 'esc_menu') {
        opts.onStatus(`🧭 [${step}/${maxSteps}] 畫面未見「${kw}」，先返回 ESC 主選單尋找...`);
        if (detected.page === 'overworld') {
          await openEscMenuFromOverworld(frame);
        } else {
          await stepBackSafely(frame);
        }
        continue;
      }
      return {
        ok: false,
        finalPage: detected.page,
        stepsTaken: step,
        message: `畫面與 ESC 選單都找不到按鈕「${kw}」`,
      };
    }

    // ── 目標：星臨圖志（詳情 / 總覽） ──
    if (opts.target === 'dex_detail' || opts.target === 'dex_grid') {
      if (detected.page === 'dex_detail_habitat') {
        if (opts.target === 'dex_detail') {
          opts.onStatus(`🧭 [${step}/${maxSteps}] 目前在棲息地分頁 → 切回「訊息」分頁...`);
          await clickCanon(0.43, 0.048, 'center');
          await opts.sleepCheckAbort(680);
          continue;
        } else {
          opts.onStatus(`🧭 [${step}/${maxSteps}] 從詳情頁返回 7×3 總覽網格...`);
          await stepBackSafely(frame);
          continue;
        }
      }

      if (detected.page === 'dex_detail_info' && opts.target === 'dex_grid') {
        opts.onStatus(`🧭 [${step}/${maxSteps}] 從詳情頁返回 7×3 總覽網格...`);
        await stepBackSafely(frame);
        continue;
      }

      if (detected.page === 'dex_grid' && opts.target === 'dex_detail') {
        const cardPos = findFirstUnlockedGridCard(frame.el, frame.w, frame.h, opts.scratchCanvas);
        opts.onStatus(`🧭 [${step}/${maxSteps}] 在星臨圖志總覽頁 → 點擊首張已解鎖奇波進入詳情...`);
        await clickAt(cardPos.rx, cardPos.ry);
        await opts.sleepCheckAbort(1200);
        continue;
      }

      if (detected.page === 'dex_hub') {
        opts.onStatus(`🧭 [${step}/${maxSteps}] 在星臨圖志入口頁 → OCR 尋找「奇波」入口...`);
        const kiboBtn = await findTextButtonOnScreen(
          frame.el,
          frame.w,
          frame.h,
          ['奇波圖志', '奇波'],
          { x: 0.04, y: 0.12, w: 0.92, h: 0.78 }
        );
        if (kiboBtn) {
          await clickAt(kiboBtn.cx, kiboBtn.cy);
        } else {
          // 備援點擊常見左側主分類卡位置
          await clickCanon(0.24, 0.48, 'center');
        }
        await opts.sleepCheckAbort(1250);
        continue;
      }

      if (detected.page === 'esc_menu') {
        const hit = matchBoxFromList(detected.escBoxes, ['星臨圖志', '圖志', '星雲圖志']);
        const p = hit
          ? { rx: hit.cx, ry: Math.max(0.88, Math.min(0.94, hit.cy)) }
          : adaptCanonPoint(0.701, 0.916, frameAspect, 'center');
        opts.onStatus(`🧭 [${step}/${maxSteps}] 在 ESC 主選單 → 點擊「星臨圖志」(${Math.round(p.rx * 100)}%, ${Math.round(p.ry * 100)}%)...`);
        await clickAt(p.rx, p.ry);
        await opts.sleepCheckAbort(1350);
        continue;
      }

      if (detected.page === 'overworld') {
        opts.onStatus(`🧭 [${step}/${maxSteps}] 在大世界畫面 → 按 ESC 開啟主選單...`);
        await openEscMenuFromOverworld(frame);
        continue;
      }

      // 在奇波小屋或其他子頁面 → 安全退回上一層
      opts.onStatus(`🧭 [${step}/${maxSteps}] 目前在「${detected.label}」→ 返回上一層前往星臨圖志...`);
      await stepBackSafely(frame);
      continue;
    }

    // ── 目標：奇波小屋 ──
    if (opts.target === 'cabin') {
      if (detected.page === 'kibo_menu') {
        opts.onStatus(`🧭 [${step}/${maxSteps}] 在奇波主介面 → OCR 尋找「奇波小屋」入口...`);
        const cabinBtn = await findTextButtonOnScreen(
          frame.el,
          frame.w,
          frame.h,
          ['奇波小屋', '小屋'],
          { x: 0.02, y: 0.08, w: 0.96, h: 0.88 }
        );
        if (cabinBtn) {
          await clickAt(cabinBtn.cx, cabinBtn.cy);
          await opts.sleepCheckAbort(1200);
          continue;
        }
        // 若畫面沒有文字「奇波小屋」，嘗試按一次 P 或退回
        await stepBackSafely(frame);
        continue;
      }

      if (detected.page === 'esc_menu') {
        opts.onStatus(`🧭 [${step}/${maxSteps}] 在 ESC 主選單 → 點擊右上「奇波 (P)」...`);
        await clickCanon(0.903, 0.056, 'right');
        await opts.sleepCheckAbort(1250);
        continue;
      }

      if (detected.page === 'overworld') {
        if (!triedOverworldHotkey) {
          triedOverworldHotkey = true;
          opts.onStatus(`🧭 [${step}/${maxSteps}] 在大世界畫面 → 按快捷鍵 P 開啟奇波／奇波小屋...`);
          await api.inputKeyTap({ vk: VK_P });
          await opts.sleepCheckAbort(1200);
          continue;
        } else {
          opts.onStatus(`🧭 [${step}/${maxSteps}] 按 ESC 開啟主選單尋找奇波...`);
          await openEscMenuFromOverworld(frame);
          continue;
        }
      }

      opts.onStatus(`🧭 [${step}/${maxSteps}] 目前在「${detected.label}」→ 返回上一層前往奇波小屋...`);
      await stepBackSafely(frame);
      continue;
    }

    // ── 目標：ESC 主選單 ──
    if (opts.target === 'esc_menu') {
      if (detected.page === 'overworld') {
        opts.onStatus(`🧭 [${step}/${maxSteps}] 在大世界畫面 → 按 ESC 開啟主選單...`);
        await openEscMenuFromOverworld(frame);
      } else {
        opts.onStatus(`🧭 [${step}/${maxSteps}] 目前在「${detected.label}」→ 返回 ESC 主選單...`);
        await stepBackSafely(frame);
      }
      continue;
    }

    // ── 其他 ESC 選單目標（家園 / 背包 / 編隊 / 角色 / 任務 / 委託 / 商城 / 星源之庭 / 成就） ──
    if (detected.page === 'esc_menu' && targetMeta) {
      // 「家園」目標：已在家園時 ESC 選單那顆按鈕是「離開家園」，點下去會被傳送出去，必須排除
      const exclude = opts.target === 'homestead' ? ['中樞', '離開'] : [];
      if (
        opts.target === 'homestead' &&
        detected.escBoxes.some((b) => b.text.replace(/[·•.\s]/g, '').includes('離開家園'))
      ) {
        await stepBackSafely(frame); // 關掉 ESC 選單（背景模式 ESC 無效時改點右上 X）
        return {
          ok: true,
          finalPage: 'overworld',
          stepsTaken: step,
          message: '✅ 目前已在家園中（ESC 選單顯示「離開家園」），不需傳送',
        };
      }
      const hit = targetMeta.escKeywords
        ? matchBoxFromList(detected.escBoxes, targetMeta.escKeywords, exclude)
        : null;
      opts.onStatus(`🧭 [${step}/${maxSteps}] 在 ESC 主選單 → 點擊「${targetLabel}」...`);
      if (hit) {
        await clickAt(hit.cx, hit.cy);
      } else if (opts.target === 'homestead') {
        // OCR 找不到「家園」時不盲點：備援位置在家園內是「離開家園」
        return {
          ok: false,
          finalPage: detected.page,
          stepsTaken: step,
          message: 'ESC 選單上找不到「家園」按鈕（OCR 未辨識到），為避免誤點「離開家園」已停止',
        };
      } else {
        await clickCanon(targetMeta.escFallback?.rx ?? 0.5, targetMeta.escFallback?.ry ?? 0.5);
      }
      clickedEscGenericTarget = true;
      await opts.sleepCheckAbort(900);
      continue;
    }

    if (detected.page === 'overworld') {
      if (targetMeta?.overworldHotkeyVk && !triedOverworldHotkey) {
        triedOverworldHotkey = true;
        opts.onStatus(`🧭 [${step}/${maxSteps}] 在大世界畫面 → 按快捷鍵直達「${targetLabel}」...`);
        await api.inputKeyTap({ vk: targetMeta.overworldHotkeyVk });
        await opts.sleepCheckAbort(900);
        continue;
      }
      opts.onStatus(`🧭 [${step}/${maxSteps}] 在大世界畫面 → 按 ESC 開啟主選單...`);
      await openEscMenuFromOverworld(frame);
      continue;
    }

    opts.onStatus(`🧭 [${step}/${maxSteps}] 目前在「${detected.label}」→ 返回主選單前往「${targetLabel}」...`);
    await stepBackSafely(frame);
  }

  return {
    ok: false,
    finalPage: lastPage,
    stepsTaken: maxSteps,
    message: `導航超過 ${maxSteps} 步尚未抵達「${targetLabel}」（目前頁面：${PAGE_LABELS[lastPage]}）`,
  };
}
