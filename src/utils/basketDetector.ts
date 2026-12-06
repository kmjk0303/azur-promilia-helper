/**
 * 家園中樞「收菜籃子」圖示偵測（純函式，不依賴 DOM，方便用實機截圖離線測試）。
 *
 * 家園中樞主畫面沒有「一鍵領取」之類的文字按鈕：可收取的產出是以「白色圓底 + 編織籃」圖示
 * 標在建築按鈕旁（例如「建築管理」右側、「奇波牧場」上方）。點一下籃子就會領取並跳出
 * 「~收獲物品~」結算視窗。牧場籃子收完就消失；建築管理籃子因採集持續進行而常駐。
 *
 * 偵測方式：把畫面縮到固定高度 WORK_H 的灰階圖，用圓形遮罩的 NCC（正規化互相關）樣板比對，
 * 再用顏色檢查（圓內有棕色籃身、外圈是白色圓底）排除誤判。所有座標都以畫面高度為基準縮放，
 * 所以同為 16:9 的 1280×720 / 1600×900 / 1920×1080 / 2560×1440 都能用同一份樣板。
 */

export interface RgbaImage {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

export interface WorkImage {
  w: number;
  h: number;
  gray: Float32Array;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
}

export interface BasketHit {
  /** 籃子中心，0–1 比例（相對於傳入的畫面） */
  rx: number;
  ry: number;
  score: number;
  brown: number;
  white: number;
}

/** 偵測用的工作高度（像素）。籃子圓半徑 ≈ 畫面高度 × 0.029 ≈ 10.5px */
export const WORK_H = 360;
export const TPL_R = 10;
const TPL_SIZE = TPL_R * 2 + 1;

/** 面積平均縮圖：輸出灰階與 RGB 三通道（浮點） */
export function downscaleToWork(img: RgbaImage, workH = WORK_H): WorkImage {
  const s = img.height / workH;
  const w = Math.max(1, Math.round(img.width / s));
  const h = workH;
  const n = w * h;
  const r = new Float32Array(n);
  const g = new Float32Array(n);
  const b = new Float32Array(n);
  const cnt = new Float32Array(n);
  const d = img.data;
  for (let sy = 0; sy < img.height; sy++) {
    const wy = Math.min(h - 1, Math.floor(sy / s));
    let si = sy * img.width * 4;
    for (let sx = 0; sx < img.width; sx++, si += 4) {
      const wi = wy * w + Math.min(w - 1, Math.floor(sx / s));
      r[wi] += d[si];
      g[wi] += d[si + 1];
      b[wi] += d[si + 2];
      cnt[wi]++;
    }
  }
  const gray = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const c = cnt[i] || 1;
    r[i] /= c;
    g[i] /= c;
    b[i] /= c;
    gray[i] = 0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i];
  }
  return { w, h, gray, r, g, b };
}

/** 圓形遮罩內的位移表 */
const MASK: { dx: number; dy: number }[] = [];
for (let dy = -TPL_R; dy <= TPL_R; dy++) {
  for (let dx = -TPL_R; dx <= TPL_R; dx++) {
    if (dx * dx + dy * dy <= TPL_R * TPL_R) MASK.push({ dx, dy });
  }
}

/** 開發用：從工作圖取出以 (cx,cy) 為中心的樣板（TPL_SIZE×TPL_SIZE 灰階） */
export function extractPatch(work: WorkImage, cx: number, cy: number): number[] {
  const out: number[] = [];
  for (let y = -TPL_R; y <= TPL_R; y++) {
    for (let x = -TPL_R; x <= TPL_R; x++) {
      const px = Math.min(work.w - 1, Math.max(0, Math.round(cx + x)));
      const py = Math.min(work.h - 1, Math.max(0, Math.round(cy + y)));
      out.push(work.gray[py * work.w + px]);
    }
  }
  return out;
}

/**
 * 籃子樣板（TPL_SIZE×TPL_SIZE 灰階，每像素 2 位 hex），
 * 由 2026-12-03 實機 1280×720 截圖中兩個籃子平均而來（scripts/basket-template 產生）。
 */
export const BASKET_TEMPLATE_HEX =
  'bec4c496939bbad6e9f0efe8d6c2a28d7e7d7c7e7cc3c2b2a0c3e8f5fbfbfafcfbfcf5efcca28b7e7d7bbfa2b0dbd1b0b5b7dfd2f6fafdfdfcf6e2b2917b72a4b1e0d3b97271676dbfd0fcfcfbfdfcfae5b39179a7dcf7daaf94659e63b6cdf7b7a1c4d5eff8e4ad85caedcc85799691dbbde5c4a3939886a8b5dff7d39edff8a493818fb8bb805d4873a4dfb78dc2c3fceeb4f5fbd1b6a1a3cc9d97a0845c676d746276c0dbf7d2f5fac1a29f979ad5cbd1ae51856561516d73b6d8e3edbfb7a3a4978288abbac3d3c7a4718b607f95bbe5e4b9aeaa9e985b645c76a7a59a8f9e6c647d77c8dbecb9c5606f5c557f76927ba1b4a399715979a1bbf2f6f8a6965d714643445d7a98bbaa6a70725b9ec3f2f4fbaea5697981807b5576776f5f937a565c96fbece9f6c9a2645c618785958c927e78606e528cb6f9dee7eee3a07c58686a71706182716c70635ba7d4f7bfe3eaf4a58e656e7b7a84988b966b73646bb0f2e49cc8e7ead0ad62656b798a81886e6c6c5a9fbbeeb18d72cae1e9d5af816f5d7b63645f645d96d4f0c991847991d4e7e9f1d8c2a57f7d8795a8effaebc9938780858596cde3e6eaf2f8fbfbfbfcfaf1deb59086807e';

function decodeTemplate(hex: string): Float32Array | null {
  if (hex.length !== TPL_SIZE * TPL_SIZE * 2) return null;
  const t = new Float32Array(TPL_SIZE * TPL_SIZE);
  for (let i = 0; i < t.length; i++) t[i] = parseInt(hex.substr(i * 2, 2), 16);
  return t;
}

export interface BasketDetectOptions {
  /** NCC 門檻 */
  minScore?: number;
  /** 圓內棕色籃身比例下限 */
  minBrown?: number;
  /** 外圈白色圓底比例下限 */
  minWhite?: number;
  /** 搜尋範圍（0–1 比例），預設整個畫面扣掉頂部標題列 */
  region?: { x: number; y: number; w: number; h: number };
  /** 自訂樣板（測試用） */
  template?: number[] | Float32Array;
}

const isBrown = (r: number, g: number, b: number) =>
  r > 95 && r < 225 && r > g + 18 && g > b + 8 && r - b > 45;
const isWhite = (r: number, g: number, b: number) =>
  r > 205 && g > 205 && b > 195 && Math.max(r, g, b) - Math.min(r, g, b) < 30;

export function findHarvestBaskets(img: RgbaImage | WorkImage, opts: BasketDetectOptions = {}): BasketHit[] {
  const work: WorkImage = 'gray' in img ? img : downscaleToWork(img);
  const tplRaw = opts.template ? Float32Array.from(opts.template) : decodeTemplate(BASKET_TEMPLATE_HEX);
  if (!tplRaw) return [];
  // 實機校準（720p／900p）：真籃子 NCC 0.845–0.866、棕 ≥0.36、白 ≥0.49；其他物件 NCC ≤0.68 且棕 ≈0
  const minScore = opts.minScore ?? 0.74;
  const minBrown = opts.minBrown ?? 0.18;
  const minWhite = opts.minWhite ?? 0.3;
  const region = opts.region ?? { x: 0, y: 0.12, w: 1, h: 0.86 };

  // 零均值樣板（只取遮罩內）
  const tz = new Float32Array(MASK.length);
  let tMean = 0;
  for (let k = 0; k < MASK.length; k++) {
    const { dx, dy } = MASK[k];
    tz[k] = tplRaw[(dy + TPL_R) * TPL_SIZE + (dx + TPL_R)];
    tMean += tz[k];
  }
  tMean /= MASK.length;
  let tVar = 0;
  for (let k = 0; k < MASK.length; k++) {
    tz[k] -= tMean;
    tVar += tz[k] * tz[k];
  }
  if (tVar <= 0) return [];

  const { w, h, gray } = work;
  const n = MASK.length;
  const offs = new Int32Array(n);
  for (let k = 0; k < n; k++) offs[k] = MASK[k].dy * w + MASK[k].dx;

  const x0 = Math.max(TPL_R, Math.floor(region.x * w));
  const x1 = Math.min(w - 1 - TPL_R, Math.ceil((region.x + region.w) * w));
  const y0 = Math.max(TPL_R, Math.floor(region.y * h));
  const y1 = Math.min(h - 1 - TPL_R, Math.ceil((region.y + region.h) * h));

  const scores = new Float32Array(w * h);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const c = y * w + x;
      let sum = 0;
      let sum2 = 0;
      let sumIT = 0;
      for (let k = 0; k < n; k++) {
        const v = gray[c + offs[k]];
        sum += v;
        sum2 += v * v;
        sumIT += v * tz[k];
      }
      const vVar = sum2 - (sum * sum) / n;
      if (vVar < 50 * n) continue; // 太平坦（純色區域）
      scores[c] = sumIT / Math.sqrt(vVar * tVar);
    }
  }

  // 區域極大值 + 顏色驗證
  const hits: BasketHit[] = [];
  const nms = TPL_R + 3;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const sc = scores[y * w + x];
      if (sc < minScore) continue;
      let isMax = true;
      for (let yy = Math.max(y0, y - nms); yy <= Math.min(y1, y + nms) && isMax; yy++) {
        for (let xx = Math.max(x0, x - nms); xx <= Math.min(x1, x + nms); xx++) {
          const o = scores[yy * w + xx];
          if (o > sc || (o === sc && (yy < y || (yy === y && xx < x)))) {
            isMax = false;
            break;
          }
        }
      }
      if (!isMax) continue;

      let brown = 0;
      let inner = 0;
      let white = 0;
      let ring = 0;
      for (let dy = -TPL_R; dy <= TPL_R; dy++) {
        for (let dx = -TPL_R; dx <= TPL_R; dx++) {
          const d2 = dx * dx + dy * dy;
          const i = (y + dy) * w + (x + dx);
          const r = work.r[i];
          const g = work.g[i];
          const b = work.b[i];
          if (d2 <= (TPL_R * 0.75) ** 2) {
            inner++;
            if (isBrown(r, g, b)) brown++;
          } else if (d2 <= TPL_R * TPL_R) {
            ring++;
            if (isWhite(r, g, b)) white++;
          }
        }
      }
      const brownRatio = inner ? brown / inner : 0;
      const whiteRatio = ring ? white / ring : 0;
      if (brownRatio < minBrown || whiteRatio < minWhite) continue;
      hits.push({
        rx: (x + 0.5) / w,
        ry: (y + 0.5) / h,
        score: Math.round(sc * 1000) / 1000,
        brown: Math.round(brownRatio * 1000) / 1000,
        white: Math.round(whiteRatio * 1000) / 1000,
      });
    }
  }
  return hits.sort((a, b) => b.score - a.score);
}

/**
 * 「~收獲物品~」結算視窗是否開著：面板左右兩條沒有道具的區域（x 0.18–0.25、0.78–0.84，y 0.40–0.80）
 * 幾乎全是米白色；家園中樞地圖在同位置是草地／水面。兩條都 ≥ 80% 米白才算。
 */
export function isHarvestPopupOpen(img: RgbaImage | WorkImage): boolean {
  const work: WorkImage = 'gray' in img ? img : downscaleToWork(img);
  const strip = (xa: number, xb: number) => {
    let light = 0;
    let tot = 0;
    for (let y = Math.floor(0.4 * work.h); y < 0.8 * work.h; y++) {
      for (let x = Math.floor(xa * work.w); x < xb * work.w; x++) {
        const i = y * work.w + x;
        tot++;
        if (work.r[i] > 222 && work.g[i] > 216 && work.b[i] > 200) light++;
      }
    }
    return tot ? light / tot : 0;
  };
  return strip(0.18, 0.25) >= 0.8 && strip(0.78, 0.84) >= 0.8;
}

function sourceToWork(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  scratchCanvas: HTMLCanvasElement
): WorkImage | null {
  // 直接縮到工作尺寸再取像素，避免 2560×1440 全尺寸 getImageData
  const ww = Math.max(1, Math.round((srcW * WORK_H) / srcH));
  scratchCanvas.width = ww;
  scratchCanvas.height = WORK_H;
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, srcW, srcH, 0, 0, ww, WORK_H);
  const id = ctx.getImageData(0, 0, ww, WORK_H);
  return downscaleToWork({ data: id.data, width: ww, height: WORK_H });
}

export function isHarvestPopupOpenInSource(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  scratchCanvas: HTMLCanvasElement
): boolean {
  const work = sourceToWork(source, srcW, srcH, scratchCanvas);
  return work ? isHarvestPopupOpen(work) : false;
}

/** 給瀏覽器端用：把影像來源畫到 canvas 取得像素後偵測 */
export function findHarvestBasketsInSource(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  scratchCanvas: HTMLCanvasElement,
  opts?: BasketDetectOptions
): BasketHit[] {
  const work = sourceToWork(source, srcW, srcH, scratchCanvas);
  return work ? findHarvestBaskets(work, opts) : [];
}
