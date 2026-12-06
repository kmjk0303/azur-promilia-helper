import { computeRoiSignature, diffSignatures, OverviewSilhouetteItem, RoiBox } from './fastDexScanner';
import { adaptCanonPoint, NavFrame } from './gameNavigator';

/**
 * 🗂️ 星臨圖志 7×3 總覽「整本翻頁掃描」：
 * 先按左箭頭倒回第 1 頁，再一路按右箭頭到最後一頁，每頁用徽章判定已捕獲／未捕獲並讀出未捕獲的 NO.X。
 * 翻頁後畫面沒變化（簽章差異很小）就代表到頭了。
 *
 * 2026-12-03 實機 1280×720 實測：共 11 頁、185 格，左右箭頭在畫面邊緣垂直置中。
 */

/** 左右翻頁箭頭（16:9 校準，貼齊左右邊） */
export const DEX_GRID_PREV_ARROW = { rx: 0.031, ry: 0.493 };
export const DEX_GRID_NEXT_ARROW = { rx: 0.967, ry: 0.493 };
/** 用來判斷有沒有翻頁的卡片區域 */
const GRID_SIG_ROI: RoiBox = { x: 0.07, y: 0.12, w: 0.86, h: 0.72 };

export interface DexPageScanResult {
  unlockedCount: number;
  silhouettes: OverviewSilhouetteItem[];
  unreadableCount: number;
}

export interface FullDexScanOptions {
  getFrame: () => Promise<NavFrame | null>;
  scanPage: (frame: NavFrame) => Promise<DexPageScanResult>;
  click: (rx: number, ry: number, frame: NavFrame) => Promise<void>;
  sleepCheckAbort: (ms: number) => Promise<boolean>;
  isAborted: () => boolean;
  onStatus: (msg: string) => void;
  onPage?: (page: number, res: DexPageScanResult) => void;
  sigCanvas: HTMLCanvasElement;
  maxPages?: number;
}

export interface FullDexScanResult {
  ok: boolean;
  pages: number;
  capturedCount: number;
  silhouettes: OverviewSilhouetteItem[];
  unreadableCount: number;
  message: string;
}

export async function scanAllDexOverviewPages(opts: FullDexScanOptions): Promise<FullDexScanResult> {
  const maxPages = opts.maxPages ?? 40;
  const sigOf = (f: NavFrame) => computeRoiSignature(f.el, f.w, f.h, GRID_SIG_ROI, opts.sigCanvas);

  /** 點箭頭後等畫面翻頁並穩定；回傳新畫面，若畫面沒變（已到頭）回傳 null */
  const turn = async (arrow: { rx: number; ry: number }, anchor: 'left' | 'right'): Promise<NavFrame | null> => {
    const before = await opts.getFrame();
    if (!before) return null;
    const sig0 = sigOf(before);
    const p = adaptCanonPoint(arrow.rx, arrow.ry, before.w / before.h, anchor);
    /** 輪詢畫面：翻頁後（與 sig0 差異大）且連續兩張穩定就回傳 */
    const waitTurned = async (polls: number, firstDelay: number): Promise<NavFrame | null | 'abort'> => {
      let lastSig: Uint8Array | null = null;
      let changed = false;
      for (let t = 0; t < polls; t++) {
        if (await opts.sleepCheckAbort(t === 0 ? firstDelay : 200)) return 'abort';
        const f = await opts.getFrame();
        if (!f) return 'abort';
        const s = sigOf(f);
        // TEMP debug
        ((globalThis as unknown as { __turnDbg?: string[] }).__turnDbg ??= []).push(
          `${Date.now() % 100000} d0=${diffSignatures(s, sig0).toFixed(1)} dl=${lastSig ? diffSignatures(s, lastSig).toFixed(1) : '-'} ${f.w}x${f.h}`
        );
        if (diffSignatures(s, sig0) >= 6) changed = true;
        // 已翻頁且連續兩張畫面幾乎一樣 → 翻頁動畫結束
        if (changed && lastSig && diffSignatures(s, lastSig) < 2) return f;
        lastSig = s;
      }
      return changed ? await opts.getFrame() : null;
    };
    // 實機偶爾會吃掉一次點擊（第 5→6 頁實測過），沒反應就再點一次，兩次都沒變才算到頭。
    // 全螢幕實測過「點擊其實有效、只是畫面晚到」：補點前先多等一下再看，避免一次翻兩頁。
    for (let attempt = 0; attempt < 2; attempt++) {
      await opts.click(p.rx, p.ry, before);
      const r = await waitTurned(14, 650);
      if (r === 'abort') return null;
      if (r) return r;
      const late = await waitTurned(6, 1200);
      if (late === 'abort') return null;
      if (late) return late;
    }
    return null;
  };

  // 1. 倒回第 1 頁
  let rewinds = 0;
  for (; rewinds < maxPages; rewinds++) {
    if (opts.isAborted()) break;
    opts.onStatus(`🗂️ 倒回圖志第 1 頁...（已往前 ${rewinds} 頁）`);
    if (!(await turn(DEX_GRID_PREV_ARROW, 'left'))) break;
  }
  if (opts.isAborted()) {
    return { ok: false, pages: 0, capturedCount: 0, silhouettes: [], unreadableCount: 0, message: '已中止' };
  }

  // 2. 逐頁掃描
  const byNo = new Map<string, OverviewSilhouetteItem>();
  let captured = 0;
  let unreadable = 0;
  let pages = 0;
  let frame = await opts.getFrame();
  while (frame && pages < maxPages && !opts.isAborted()) {
    pages++;
    opts.onStatus(`🗂️ 掃描圖志第 ${pages} 頁...`);
    const res = await opts.scanPage(frame);
    captured += res.unlockedCount;
    unreadable += res.unreadableCount;
    for (const s of res.silhouettes) if (!byNo.has(s.dexNo)) byNo.set(s.dexNo, s);
    opts.onPage?.(pages, res);
    opts.onStatus(
      `🗂️ 第 ${pages} 頁：已捕獲 ${res.unlockedCount}、未捕獲 ${res.silhouettes.length}` +
        (res.silhouettes.length ? `（${res.silhouettes.map((s) => s.dexNo).join('、')}）` : '')
    );
    frame = await turn(DEX_GRID_NEXT_ARROW, 'right');
    // 最後一頁通常不滿 21 格；若停在滿格頁，多半是翻頁沒偵測到，再試一次
    if (!frame && !opts.isAborted() && res.unlockedCount + res.silhouettes.length >= 21) {
      opts.onStatus(`🗂️ 第 ${pages} 頁是滿頁卻翻不動，再確認一次...`);
      frame = await turn(DEX_GRID_NEXT_ARROW, 'right');
    }
  }

  const silhouettes = Array.from(byNo.values());
  const aborted = opts.isAborted();
  const message =
    `${aborted ? '⏹️ 已中止' : '✅ 圖志掃描完成'}：共 ${pages} 頁，已捕獲 ${captured} 隻、未捕獲 ${silhouettes.length} 隻` +
    (unreadable ? `，另有 ${unreadable} 張卡片編號讀不出來` : '') +
    (silhouettes.some((s) => s.uncertain) ? `（${silhouettes.filter((s) => s.uncertain).length} 個編號無法驗證，請人工確認）` : '');
  return { ok: !aborted, pages, capturedCount: captured, silhouettes, unreadableCount: unreadable, message };
}
