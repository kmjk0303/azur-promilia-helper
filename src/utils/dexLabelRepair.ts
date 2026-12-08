/**
 * 星臨圖志 7×3 總覽卡片「NO.X」編號的 OCR 清理與順序修正（純函式）。
 *
 * 實機 1280×720 測試時，卡片編號字只有約 10px 高，OCR 常見兩種錯：
 *   1. 「1」讀成 I / l / |（NO.11A → NO.IIA，原本的正則直接對不上而漏掉）
 *   2. 最後一位被吃掉（NO.68 → NO.6）
 * 圖鑑編號在閱讀順序（左→右、上→下）中是遞增的，變體（61A、83B）緊跟在本體後面，
 * 所以可以用左右鄰卡的編號檢查並修正。
 */

export interface DexNo {
  base: number;
  suffix: string;
}

export const formatDexNo = (n: DexNo) => `NO.${n.base}${n.suffix}`;

/** 把 OCR 常見誤讀字元換回數字（只在有 NO. 前綴時才做 I/L/|→1 替換，避免單純介面符號 "|" / "I" 被誤判成 NO.1！） */
export function normalizeDexLabelText(raw: string): string {
  let t = raw.replace(/\s+/g, '').toUpperCase();
  // 「NO」本身的 0／Q 誤讀
  t = t.replace(/^[N][0OQD]/, 'NO');
  // 編號區：NO. 之後到字串尾
  const m = t.match(/^(NO\.?)(.*)$/);
  if (!m) {
    return t.replace(/(?<=\d)[OQ]|[OQ](?=\d)/g, '0');
  }
  const body = m[2].replace(/[I|!\]\[L]/g, '1').replace(/(?<=\d)[OQ]|[OQ](?=\d)/g, '0');
  return 'NO.' + body;
}

export function parseDexLabel(raw: string): DexNo | null {
  const t = normalizeDexLabelText(raw);
  const m = t.match(/NO\.?(\d{1,3})([A-F]?)/) || t.match(/(\d{1,3})([A-F]?)/);
  if (!m) return null;
  const base = parseInt(m[1], 10);
  if (!Number.isFinite(base) || base <= 0) return null;
  return { base, suffix: m[2] || '' };
}

export interface RepairedDexNo {
  value: DexNo | null;
  /** 原本 OCR 讀到的值與最後採用的值不同 */
  repaired: boolean;
  /** 無法用鄰卡驗證，可能有誤 */
  uncertain: boolean;
}

const cmp = (a: DexNo, b: DexNo) => a.base - b.base || a.suffix.localeCompare(b.suffix);
const nextSuffix = (s: string) => (s ? String.fromCharCode(s.charCodeAt(0) + 1) : 'A');

/**
 * 以左右鄰卡修正每格編號。cells 依閱讀順序排列（一頁 21 格），null = 沒讀到／空格。
 * 只回傳每格最可信的值；鄰卡本身也可能讀錯，所以只拿「彼此一致」的鄰卡當依據。
 */
export function repairDexSequence(cells: (DexNo | null)[]): RepairedDexNo[] {
  const n = cells.length;
  // 錨點 = 彼此一致的最長鏈：位置 i<j 時編號必須遞增，且本體數字每格最多 +1（留 2 的跳號彈性）
  const fits = (i: number, j: number) => {
    const a = cells[i]!;
    const b = cells[j]!;
    const d = b.base - a.base;
    return cmp(a, b) < 0 && d >= 0 && d <= j - i + 2;
  };
  const best = new Array<number>(n).fill(0);
  const prev = new Array<number>(n).fill(-1);
  for (let j = 0; j < n; j++) {
    if (!cells[j]) continue;
    best[j] = 1;
    for (let i = 0; i < j; i++) {
      if (cells[i] && best[i] + 1 > best[j] && fits(i, j)) {
        best[j] = best[i] + 1;
        prev[j] = i;
      }
    }
  }
  const anchor = new Array<boolean>(n).fill(false);
  let end = -1;
  for (let j = 0; j < n; j++) if (cells[j] && (end < 0 || best[j] > best[end])) end = j;
  // 鏈太短（≤1）時沒有可信依據，不當錨點
  if (end >= 0 && best[end] >= 2) for (let j = end; j >= 0; j = prev[j]) anchor[j] = true;
  const nearest = (i: number, dir: -1 | 1): { v: DexNo; d: number } | null => {
    for (let j = i + dir, d = 1; j >= 0 && j < n; j += dir, d++) {
      if (anchor[j] && cells[j]) return { v: cells[j]!, d };
    }
    return null;
  };

  return cells.map((c, i) => {
    if (c && anchor[i]) return { value: c, repaired: false, uncertain: false };
    const p = nearest(i, -1);
    const q = nearest(i, 1);

    // 兩側緊鄰都有錨點：可以直接推算
    if (p && q && p.d === 1 && q.d === 1) {
      const gap = q.v.base - p.v.base;
      let guess: DexNo | null = null;
      if (gap === 2) guess = { base: p.v.base + 1, suffix: '' };
      else if (gap === 1) guess = { base: p.v.base, suffix: c?.base === p.v.base ? c.suffix || nextSuffix(p.v.suffix) : nextSuffix(p.v.suffix) };
      else if (gap === 0) guess = { base: p.v.base, suffix: nextSuffix(p.v.suffix) };
      if (guess) {
        const same = !!c && cmp(c, guess) === 0;
        return { value: guess, repaired: !same, uncertain: false };
      }
    }

    if (!c) return { value: null, repaired: false, uncertain: true };

    // 只有一側可參考：處理「最後一位被吃掉」（左鄰 67、讀到 6 → 68）
    const s = String(c.base);
    if (p && cmp(c, p.v) <= 0) {
      const cand = p.v.base + p.d;
      if (String(cand).startsWith(s)) return { value: { base: cand, suffix: c.suffix }, repaired: true, uncertain: false };
    }
    if (q && cmp(c, q.v) >= 0) {
      const cand = q.v.base - q.d;
      if (cand > 0 && String(cand).startsWith(s)) return { value: { base: cand, suffix: c.suffix }, repaired: true, uncertain: false };
    }
    if (p && q && p.v.base + p.d <= q.v.base - q.d) {
      // 介於兩錨點之間：數字位數不足時找唯一符合前綴的候選
      const cands: number[] = [];
      for (let k = p.v.base; k <= q.v.base; k++) if (String(k).startsWith(s) && k !== c.base) cands.push(k);
      if (c.base > p.v.base && c.base < q.v.base) return { value: c, repaired: false, uncertain: false };
      if (cands.length === 1) return { value: { base: cands[0], suffix: c.suffix }, repaired: true, uncertain: false };
    }
    const inOrder = (!p || cmp(p.v, c) < 0) && (!q || cmp(c, q.v) < 0);
    return { value: c, repaired: false, uncertain: !inOrder };
  });
}
