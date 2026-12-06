import { computeRoiSignature, diffSignatures, RoiBox } from './fastDexScanner';
import { findTextButtonOnScreen, NavFrame } from './gameNavigator';
import { BgInputMode, grabGameFrameSmart } from './homesteadAuto';
import {
  FeatureTemplate,
  getFeatureTemplateById,
  matchTemplateInFrame,
  TemplateMatchResult,
} from './templateMatcher';

/**
 * 參考 ok-script / ok-wuthering-waves 設計的「任務狀態機引擎（Task Engine）」：
 * - 統一管理畫面擷取（WGC GPU 優先 -> PrintWindow 備援）、模板匹配、OCR 找字、點擊驗證、逾時等待、重試與急停
 * - 將「跨頁導航、圖志連掃、家園收菜、後台訊息診斷」解耦為獨立可排隊的 AutomationTask
 */

export interface TaskRunResult {
  ok: boolean;
  message: string;
  data?: Record<string, unknown>;
}

export interface AutomationTask {
  id: string;
  name: string;
  maxRetries?: number;
  run: (ctx: TaskContext) => Promise<TaskRunResult>;
}

export interface TaskRunnerOptions {
  gameTitle: string;
  inputMode: BgInputMode;
  fallbackVideo?: HTMLVideoElement | null;
  isAborted: () => boolean;
  onStatus?: (msg: string) => void;
  onRecordCursor?: (x: number, y: number) => void;
  scratchCanvas?: HTMLCanvasElement;
}

export interface TaskContext {
  readonly gameTitle: string;
  readonly inputMode: BgInputMode;
  lastCaptureBackend: 'wgc' | 'printwindow' | 'dxgi' | 'none';
  lastCaptureMs: number;
  isAborted: () => boolean;
  log: (msg: string) => void;
  sleep: (ms: number) => Promise<boolean>;
  getFrame: () => Promise<NavFrame | null>;
  waitUntil: <T>(
    pred: (frame: NavFrame) => Promise<T | null | false> | T | null | false,
    timeoutMs?: number,
    intervalMs?: number
  ) => Promise<T | null>;
  findFeature: (
    idOrTpl: string | FeatureTemplate,
    frame?: NavFrame | null,
    threshold?: number
  ) => Promise<TemplateMatchResult | null>;
  waitFeature: (
    idOrTpl: string | FeatureTemplate,
    timeoutMs?: number,
    threshold?: number
  ) => Promise<TemplateMatchResult | null>;
  click: (rx: number, ry: number, opts?: { space?: 'client' | 'screen' | 'window'; waitAfterMs?: number }) => Promise<boolean>;
  drag: (rx1: number, ry1: number, rx2: number, ry2: number, steps?: number) => Promise<boolean>;
  wheel: (rx: number, ry: number, delta: number) => Promise<boolean>;
  keyTap: (vk: number, waitAfterMs?: number) => Promise<boolean>;
  findAndClickFeature: (
    idOrTpl: string | FeatureTemplate,
    opts?: { threshold?: number; timeoutMs?: number; waitAfterMs?: number }
  ) => Promise<TemplateMatchResult | null>;
  findAndClickText: (
    keywords: string[],
    opts?: { waitAfterMs?: number; frame?: NavFrame | null }
  ) => Promise<{ matched: string; rx: number; ry: number } | null>;
  measureScreenDelta: (before: NavFrame, after: NavFrame, roi?: RoiBox) => number;
}

export function createTaskContext(opts: TaskRunnerOptions): TaskContext {
  const sigCanvas = opts.scratchCanvas || document.createElement('canvas');

  const ctx: TaskContext = {
    gameTitle: opts.gameTitle,
    inputMode: opts.inputMode,
    lastCaptureBackend: 'none',
    lastCaptureMs: 0,
    isAborted: opts.isAborted,
    log: (msg: string) => opts.onStatus?.(msg),

    sleep: async (ms: number): Promise<boolean> => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (opts.isAborted()) return true;
        await new Promise((r) => setTimeout(r, Math.min(40, end - Date.now())));
      }
      return opts.isAborted();
    },

    getFrame: async (): Promise<NavFrame | null> => {
      const res = await grabGameFrameSmart({
        gameTitle: opts.gameTitle,
        preferBgWindow: true,
        fallbackVideo: opts.fallbackVideo || null,
      });
      if (res.sourceKind === 'bg_wgc') ctx.lastCaptureBackend = 'wgc';
      else if (res.sourceKind === 'bg_printwindow') ctx.lastCaptureBackend = 'printwindow';
      else if (res.sourceKind === 'video_dxgi') ctx.lastCaptureBackend = 'dxgi';
      else ctx.lastCaptureBackend = 'none';
      if (typeof res.elapsedMs === 'number') ctx.lastCaptureMs = res.elapsedMs;
      return res.frame;
    },

    waitUntil: async <T,>(
      pred: (frame: NavFrame) => Promise<T | null | false> | T | null | false,
      timeoutMs = 3500,
      intervalMs = 220
    ): Promise<T | null> => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() <= deadline) {
        if (opts.isAborted()) return null;
        const f = await ctx.getFrame();
        if (f) {
          const hit = await pred(f);
          if (hit) return hit;
        }
        if (await ctx.sleep(intervalMs)) return null;
      }
      return null;
    },

    findFeature: async (
      idOrTpl: string | FeatureTemplate,
      frame?: NavFrame | null,
      threshold?: number
    ): Promise<TemplateMatchResult | null> => {
      const tpl = typeof idOrTpl === 'string' ? getFeatureTemplateById(idOrTpl) : idOrTpl;
      if (!tpl) return null;
      const f = frame || (await ctx.getFrame());
      if (!f) return null;
      const m = matchTemplateInFrame(f, tpl, threshold);
      return m.found ? m : null;
    },

    waitFeature: async (
      idOrTpl: string | FeatureTemplate,
      timeoutMs = 3000,
      threshold?: number
    ): Promise<TemplateMatchResult | null> => {
      const tpl = typeof idOrTpl === 'string' ? getFeatureTemplateById(idOrTpl) : idOrTpl;
      if (!tpl) return null;
      return ctx.waitUntil((f) => {
        const m = matchTemplateInFrame(f, tpl, threshold);
        return m.found ? m : null;
      }, timeoutMs, 180);
    },

    click: async (rx, ry, cOpts) => {
      const api = window.overlayAPI;
      if (!api?.inputClickPct) return false;
      const res = await api.inputClickPct({ rx, ry, space: cOpts?.space ?? 'client' });
      if (res.ok && typeof res.x === 'number' && typeof res.y === 'number') {
        opts.onRecordCursor?.(res.x, res.y);
      }
      if (cOpts?.waitAfterMs) await ctx.sleep(cOpts.waitAfterMs);
      return Boolean(res.ok);
    },

    drag: async (rx1, ry1, rx2, ry2, steps = 26) => {
      const api = window.overlayAPI;
      if (!api?.inputDragPct) return false;
      const res = await api.inputDragPct({ rx1, ry1, rx2, ry2, steps, space: 'client' });
      if (res.ok && typeof res.x === 'number' && typeof res.y === 'number') {
        opts.onRecordCursor?.(res.x, res.y);
      }
      return Boolean(res.ok);
    },

    wheel: async (rx, ry, delta) => {
      const api = window.overlayAPI;
      if (!api?.inputWheelPct) return false;
      const res = await api.inputWheelPct({ rx, ry, delta, space: 'client' });
      if (res.ok && typeof res.x === 'number' && typeof res.y === 'number') {
        opts.onRecordCursor?.(res.x, res.y);
      }
      return Boolean(res.ok);
    },

    keyTap: async (vk, waitAfterMs = 240) => {
      const api = window.overlayAPI;
      if (!api?.inputKeyTap) return false;
      const res = await api.inputKeyTap({ vk });
      if (waitAfterMs > 0) await ctx.sleep(waitAfterMs);
      return Boolean(res.ok);
    },

    findAndClickFeature: async (idOrTpl, fOpts) => {
      const hit = fOpts?.timeoutMs
        ? await ctx.waitFeature(idOrTpl, fOpts.timeoutMs, fOpts.threshold)
        : await ctx.findFeature(idOrTpl, null, fOpts?.threshold);
      if (!hit) return null;
      await ctx.click(hit.rx, hit.ry, { waitAfterMs: fOpts?.waitAfterMs ?? 380 });
      return hit;
    },

    findAndClickText: async (keywords, tOpts) => {
      const f = tOpts?.frame || (await ctx.getFrame());
      if (!f) return null;
      const btn = await findTextButtonOnScreen(f.el, f.w, f.h, keywords);
      if (!btn) return null;
      await ctx.click(btn.cx, btn.cy, { space: f.space, waitAfterMs: tOpts?.waitAfterMs ?? 420 });
      return { matched: btn.text, rx: btn.cx, ry: btn.cy };
    },

    measureScreenDelta: (before, after, roi = { x: 0.05, y: 0.08, w: 0.9, h: 0.84 }) => {
      const s1 = computeRoiSignature(before.el, before.w, before.h, roi, sigCanvas);
      const s2 = computeRoiSignature(after.el, after.w, after.h, roi, sigCanvas);
      return diffSignatures(s1, s2);
    },
  };

  return ctx;
}

/**
 * 依序執行任務佇列（支援失敗重試、急停檢查與統一狀態回報）
 */
export async function runTaskQueue(
  tasks: AutomationTask[],
  opts: TaskRunnerOptions
): Promise<{ ok: boolean; results: { id: string; name: string; result: TaskRunResult }[] }> {
  const ctx = createTaskContext(opts);
  const results: { id: string; name: string; result: TaskRunResult }[] = [];

  for (let i = 0; i < tasks.length; i++) {
    if (ctx.isAborted()) break;
    const task = tasks[i];
    const retries = Math.max(0, task.maxRetries ?? 1);
    let lastRes: TaskRunResult = { ok: false, message: '未執行' };

    for (let attempt = 0; attempt <= retries; attempt++) {
      if (ctx.isAborted()) {
        lastRes = { ok: false, message: '已中止' };
        break;
      }
      ctx.log(
        attempt === 0
          ? `⚙️ 執行任務 [${i + 1}/${tasks.length}]：${task.name}...`
          : `🔁 重試任務（第 ${attempt} 次）：${task.name}...`
      );
      try {
        lastRes = await task.run(ctx);
        if (lastRes.ok) break;
      } catch (err) {
        lastRes = {
          ok: false,
          message: err instanceof Error ? err.message : String(err),
        };
      }
      if (attempt < retries) await ctx.sleep(450);
    }

    results.push({ id: task.id, name: task.name, result: lastRes });
    if (!lastRes.ok) {
      return { ok: false, results };
    }
  }

  return { ok: !ctx.isAborted(), results };
}

export interface BgChainDiagnosticReport {
  ok: boolean;
  captureBackend: 'wgc' | 'printwindow' | 'dxgi' | 'none';
  captureMs: number;
  wheelDelta: number;
  wheelWorked: boolean;
  keyDelta: number;
  keyWorked: boolean;
  clickDelta: number;
  clickWorked: boolean;
  summary: string;
}

/**
 * 🧪 實測升級後的 ok-script 純後台 PostMessage 訊息鏈（全程完全不動實體滑鼠、不切遊戲視窗）
 * 同時顯示背景截圖後端（WGC GPU vs PrintWindow）與延遲毫秒數！
 */
export async function runBgPostMessageDiagnostic(
  opts: Omit<TaskRunnerOptions, 'inputMode'> & { restoreMode: BgInputMode }
): Promise<BgChainDiagnosticReport> {
  const api = window.overlayAPI;
  const ctx = createTaskContext({ ...opts, inputMode: 'postmsg' });
  const emptyReport = (summary: string): BgChainDiagnosticReport => ({
    ok: false,
    captureBackend: ctx.lastCaptureBackend,
    captureMs: ctx.lastCaptureMs,
    wheelDelta: 0,
    wheelWorked: false,
    keyDelta: 0,
    keyWorked: false,
    clickDelta: 0,
    clickWorked: false,
    summary,
  });

  if (!api?.inputSetMode || !api?.inputBindWindow) {
    return emptyReport('僅桌面版 (.exe) 支援純後台訊息鏈測試');
  }

  try {
    await api.inputSetMode({ mode: 'postmsg' });
    const bind = await api.inputBindWindow({ title: opts.gameTitle, focus: false });
    if (!bind.ok || !bind.bound) {
      return emptyReport(`找不到遊戲視窗「${opts.gameTitle}」`);
    }
    await api.inputSetSpace?.({ space: 'client' });

    ctx.log('🧪 [1/3] 測試背景截圖（WGC GPU / PrintWindow）...');
    const f0 = await ctx.getFrame();
    if (!f0) {
      return emptyReport('無法取得背景遊戲畫面（請確認遊戲未最小化）');
    }
    const backendLabel =
      ctx.lastCaptureBackend === 'wgc'
        ? `⚡WGC(GPU) ${ctx.lastCaptureMs}ms`
        : ctx.lastCaptureBackend === 'printwindow'
        ? `🖼️PrintWindow ${ctx.lastCaptureMs}ms`
        : ctx.lastCaptureBackend;

    // 1. 純後台滾輪測試（下方條帶區）
    ctx.log(`🧪 [1/3] ${backendLabel}｜測試純後台滾輪（不動滑鼠）...`);
    await ctx.wheel(0.5, 0.88, -360);
    await ctx.sleep(360);
    const fWheel = await ctx.getFrame();
    const wheelDelta = fWheel ? ctx.measureScreenDelta(f0, fWheel) : 0;
    const wheelWorked = wheelDelta >= 3.5;

    // 2. 純後台按鍵測試（'D' 鍵 0x44）
    const fKeyBefore = fWheel || f0;
    ctx.log('🧪 [2/3] 測試純後台按鍵 D（不動滑鼠）...');
    await ctx.keyTap(0x44, 380);
    const fKeyAfter = await ctx.getFrame();
    const keyDelta = fKeyAfter ? ctx.measureScreenDelta(fKeyBefore, fKeyAfter) : 0;
    const keyWorked = keyDelta >= 3.5;

    // 3. 純後台點擊測試（底部第二張卡位置 0.304, 0.885）
    const fClickBefore = fKeyAfter || fKeyBefore;
    ctx.log('🧪 [3/3] 測試純後台點擊（不動滑鼠）...');
    await ctx.click(0.304, 0.885, { waitAfterMs: 380 });
    const fClickAfter = await ctx.getFrame();
    const clickDelta = fClickAfter ? ctx.measureScreenDelta(fClickBefore, fClickAfter) : 0;
    const clickWorked = clickDelta >= 3.5;

    const summary =
      `${backendLabel}｜純後台(不動滑鼠)實測：` +
      `滾輪${wheelWorked ? '✅' : '❌'}(Δ${wheelDelta.toFixed(1)}) / ` +
      `按鍵${keyWorked ? '✅' : '❌'}(Δ${keyDelta.toFixed(1)}) / ` +
      `點擊${clickWorked ? '✅' : '❌'}(Δ${clickDelta.toFixed(1)})` +
      (!wheelWorked && !keyWorked && !clickWorked
        ? ' → 此 Unity 頁面需用「後台游標瞬歸」模式'
        : '');

    return {
      ok: true,
      captureBackend: ctx.lastCaptureBackend,
      captureMs: ctx.lastCaptureMs,
      wheelDelta,
      wheelWorked,
      keyDelta,
      keyWorked,
      clickDelta,
      clickWorked,
      summary,
    };
  } finally {
    await api.inputSetMode({ mode: opts.restoreMode });
  }
}
