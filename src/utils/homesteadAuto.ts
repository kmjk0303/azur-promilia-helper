import {
  adaptCanonPoint,
  cropFrameToGameClient,
  findTextButtonOnScreen,
  navigateToTargetPage,
  NavFrame,
} from './gameNavigator';
import { findHarvestBasketsInSource, isHarvestPopupOpenInSource } from './basketDetector';
import { getFeatureTemplateById, matchTemplateInFrame } from './templateMatcher';

/** 「~收獲物品~」結算視窗右上角的 X（16:9 校準） */
const HARVEST_POPUP_CLOSE_X = { rx: 0.966, ry: 0.247 };

export type BgInputMode = 'seize' | 'postmsg' | 'sendmsg' | 'postmsg_cursor' | 'sendmsg_cursor';

export interface GrabBgFrameResult {
  frame: NavFrame | null;
  sourceKind: 'bg_wgc' | 'bg_printwindow' | 'video_dxgi' | 'none';
  captureBackend?: 'wgc' | 'printwindow';
  isForeground?: boolean;
  isMinimized?: boolean;
  isBlack?: boolean;
  windowTitle?: string;
  elapsedMs?: number;
  error?: string;
}

export function loadDataUrlAsImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('影像解碼失敗'));
    img.src = dataUrl;
  });
}

/**
 * 雙通道智慧遊戲畫面擷取：
 * 1. 優先透過 Win32 DWM PrintWindow(PW_RENDERFULLCONTENT) 直接擷取「在背景被其他視窗遮住的遊戲視窗」
 * 2. 若遊戲處於前景或 PrintWindow 返回黑畫面，無縫回落至 DXGI 視訊串流
 */
export async function grabGameFrameSmart(opts: {
  gameTitle?: string;
  preferBgWindow?: boolean;
  fallbackVideo?: HTMLVideoElement | null;
  maxWidth?: number;
}): Promise<GrabBgFrameResult> {
  const api = window.overlayAPI;
  const title = opts.gameTitle || 'AzurPromilia';

  if (opts.preferBgWindow !== false && api?.captureBgWindow) {
    const bg = await api.captureBgWindow({ title, maxWidth: opts.maxWidth || 1280 });
    if (bg.ok && bg.dataUrl && !bg.isBlack) {
      try {
        const img = await loadDataUrlAsImage(bg.dataUrl);
        const backend = bg.captureBackend === 'wgc' ? 'wgc' : 'printwindow';
        return {
          frame: { el: img, w: img.naturalWidth, h: img.naturalHeight, space: 'client' },
          sourceKind: backend === 'wgc' ? 'bg_wgc' : 'bg_printwindow',
          captureBackend: backend,
          isForeground: bg.isForeground,
          isMinimized: false,
          isBlack: false,
          windowTitle: bg.windowTitle,
          elapsedMs: bg.elapsedMs,
        };
      } catch {
        // fall through
      }
    } else if (bg.isMinimized) {
      return {
        frame: null,
        sourceKind: 'none',
        isMinimized: true,
        windowTitle: bg.windowTitle,
        error: '遊戲視窗已最小化至工作列！背景運作請讓其他視窗蓋住遊戲，切勿按最小化',
      };
    }
  }

  const v = opts.fallbackVideo;
  if (v && v.readyState >= 2 && v.videoWidth > 100) {
    // 監看串流是「整個主螢幕」：裁成遊戲客戶區，視窗化遊戲時頁面辨識與點擊才會對齊
    const cropped = await cropFrameToGameClient(
      { el: v, w: v.videoWidth, h: v.videoHeight },
      'screen',
      title
    );
    return {
      frame: cropped,
      sourceKind: 'video_dxgi',
      isForeground: true,
      isMinimized: false,
      isBlack: false,
    };
  }

  return {
    frame: null,
    sourceKind: 'none',
    error: '找不到《藍色星原》視窗或無法擷取畫面',
  };
}

export const DEFAULT_HARVEST_KEYWORDS = [
  '一鍵領取',
  '全部領取',
  '一鍵收穫',
  '全部收穫',
  '一鍵收取',
  '一鍵產出',
  '領取全部',
  '領取獎勵',
  '一鍵派遣',
  '全部派遣',
  '再次派遣',
  '重新派遣',
  '收穫',
  '領取',
  '收成',
  '確認',
  '確定',
];

export interface HomesteadHarvestOptions {
  gameTitle?: string;
  inputMode: BgInputMode;
  restoreFocusAfter: boolean;
  customKeywords?: string[];
  fallbackVideo?: HTMLVideoElement | null;
  scratchCanvas: HTMLCanvasElement;
  isAborted: () => boolean;
  onStatus: (msg: string) => void;
}

export interface HomesteadHarvestResult {
  ok: boolean;
  clickedCount: number;
  clickedLabels: string[];
  message: string;
}

/**
 * 🏡 家園中樞自動收菜／一鍵領取與派遣引擎（支援遊戲在背景時運作！）：
 * 1. 若採用背景訊息模式（PostMessage / SendMessage）→ 全程不搶滑鼠與焦點
 * 2. 若採用 Seize 模式（對應 Unity RawInput）→ 記住目前視窗焦點 → 執行收菜 → 完成自動切回原本視窗！
 */
export async function runHomesteadAutoHarvest(
  opts: HomesteadHarvestOptions
): Promise<HomesteadHarvestResult> {
  const api = window.overlayAPI;
  if (!api?.inputClickPct || !api?.inputKeyTap || !api?.inputBindWindow || !api?.inputSetMode) {
    return { ok: false, clickedCount: 0, clickedLabels: [], message: '需在桌面版 (.exe) 執行' };
  }

  const gameTitle = opts.gameTitle || 'AzurPromilia';
  // 本遊戲（Unity）會忽略訊息裡的座標、改讀真實游標位置，純 PostMessage/SendMessage 點不到東西（2026-12-03 實測）。
  // 舊設定一律升級成 *_cursor 版本：遊戲保持在背景，點擊瞬間把游標移過去再放回原位。
  const inputMode: BgInputMode =
    opts.inputMode === 'postmsg' ? 'postmsg_cursor' : opts.inputMode === 'sendmsg' ? 'sendmsg_cursor' : opts.inputMode;
  const isBgMsg = inputMode !== 'seize';
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const sleepCheckAbort = async (ms: number) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (opts.isAborted()) return true;
      await sleep(Math.min(50, end - Date.now()));
    }
    return opts.isAborted();
  };

  let savedFocus = false;
  const clickedLabels: string[] = [];

  try {
    opts.onStatus('🏡 準備執行家園自動收菜...');

    // 1. 先測一次背景畫面確認遊戲有開且未最小化
    const preCheck = await grabGameFrameSmart({
      gameTitle,
      preferBgWindow: true,
      fallbackVideo: opts.fallbackVideo,
    });
    if (preCheck.isMinimized) {
      return {
        ok: false,
        clickedCount: 0,
        clickedLabels: [],
        message: preCheck.error || '遊戲被最小化，無法背景擷取',
      };
    }

    // 2. 若為前景模式且勾選「完成切回原視窗」，先記住使用者原本正在用的視窗（Chrome / 影片等）
    if (!isBgMsg && opts.restoreFocusAfter && api.inputSaveFocus) {
      const sf = await api.inputSaveFocus();
      savedFocus = Boolean(sf.ok && sf.hasSaved);
    }

    await api.inputSetMode({ mode: inputMode });
    const bind = await api.inputBindWindow({ title: gameTitle, focus: !isBgMsg });
    if (!bind.ok || !bind.bound) {
      return {
        ok: false,
        clickedCount: 0,
        clickedLabels: [],
        message: `找不到遊戲視窗「${gameTitle}」`,
      };
    }
    if (!isBgMsg) {
      await sleepCheckAbort(260);
    }

    const getFrame = async (): Promise<NavFrame | null> => {
      const r = await grabGameFrameSmart({
        gameTitle,
        preferBgWindow: true,
        fallbackVideo: opts.fallbackVideo,
      });
      return r.frame;
    };

    // 3. 自動跨頁導航到「家園中樞」（不論目前在大世界、圖志、小屋或 ESC 選單！）
    const navRes = await navigateToTargetPage({
      target: 'homestead_hub',
      getFrame,
      scratchCanvas: opts.scratchCanvas,
      isAborted: opts.isAborted,
      sleepCheckAbort,
      checkUserMovedMouse: async () => false,
      onRecordCursor: () => {},
      onStatus: opts.onStatus,
      maxSteps: 8,
    });

    if (!navRes.ok) {
      return {
        ok: false,
        clickedCount: 0,
        clickedLabels: [],
        message: `無法前往家園中樞：${navRes.message}`,
      };
    }

    if (await sleepCheckAbort(750)) {
      return { ok: false, clickedCount: 0, clickedLabels: [], message: '已中止收菜' };
    }

    // 4a. 收菜籃子：中樞主畫面沒有文字按鈕，可收取的產出是「白圓底編織籃」圖示（建築管理旁、奇波牧場上方…）。
    //     每個籃子點一次 → 跳出「~收獲物品~」結算視窗 → Esc 關閉。
    //     建築管理的籃子因採集持續進行會常駐，所以同一位置本輪只點一次，避免無限循環。
    const closePopupIfOpen = async (frame: NavFrame | null): Promise<boolean> => {
      if (!frame || !isHarvestPopupOpenInSource(frame.el, frame.w, frame.h, opts.scratchCanvas)) return false;
      opts.onStatus('🧺 關閉「收獲物品」結算視窗...');
      await api.inputKeyTap!({ vk: 0x1b });
      await sleepCheckAbort(900);
      // 背景點擊模式下 Unity 收不到鍵盤 → 視窗還在就優先用「關閉 ✕ 模板」或校準座標點右上角 X
      const after = await getFrame();
      if (after && isHarvestPopupOpenInSource(after.el, after.w, after.h, opts.scratchCanvas)) {
        const closeTpl = getFeatureTemplateById('tpl_close_x');
        const closeHit = closeTpl ? matchTemplateInFrame(after, closeTpl) : null;
        if (closeHit?.found) {
          await api.inputClickPct!({ rx: closeHit.rx, ry: closeHit.ry, space: after.space });
        } else {
          const x = adaptCanonPoint(HARVEST_POPUP_CLOSE_X.rx, HARVEST_POPUP_CLOSE_X.ry, after.w / after.h, 'center');
          await api.inputClickPct!({ rx: x.rx, ry: x.ry, space: after.space });
        }
        await sleepCheckAbort(900);
      }
      return true;
    };
    const clickedBaskets: { rx: number; ry: number }[] = [];
    for (let round = 1; round <= 10; round++) {
      if (opts.isAborted()) break;
      const frame = await getFrame();
      if (!frame) break;
      if (await closePopupIfOpen(frame)) continue;
      const aspect = frame.w / frame.h;
      const basket = findHarvestBasketsInSource(frame.el, frame.w, frame.h, opts.scratchCanvas).find(
        (b) => !clickedBaskets.some((c) => Math.hypot((c.rx - b.rx) * aspect, c.ry - b.ry) < 0.05)
      );
      if (basket) {
        opts.onStatus(
          `🧺 找到收菜籃子（${Math.round(basket.rx * 100)}%, ${Math.round(basket.ry * 100)}%，相似度 ${basket.score}）→ 點擊領取`
        );
        await api.inputClickPct({ rx: basket.rx, ry: basket.ry, space: frame.space });
        clickedBaskets.push(basket);
        clickedLabels.push('收菜籃子');
        if (await sleepCheckAbort(1800)) break;
        await closePopupIfOpen(await getFrame());
        continue;
      }
      // 若使用者擷取過自訂「收穫籃小圖模板」，亦於此處以毫秒級模板匹配補強
      const customBasketTpl = getFeatureTemplateById('tpl_homestead_basket');
      const customHit = customBasketTpl ? matchTemplateInFrame(frame, customBasketTpl) : null;
      if (
        customHit?.found &&
        !clickedBaskets.some((c) => Math.hypot((c.rx - customHit.rx) * aspect, c.ry - customHit.ry) < 0.05)
      ) {
        opts.onStatus(
          `🎯 模板匹配到自訂收穫籃（相似度 ${customHit.score}，${customHit.elapsedMs}ms）→ 點擊領取`
        );
        await api.inputClickPct({ rx: customHit.rx, ry: customHit.ry, space: frame.space });
        clickedBaskets.push({ rx: customHit.rx, ry: customHit.ry });
        clickedLabels.push('自訂收穫籃模板');
        if (await sleepCheckAbort(1800)) break;
        await closePopupIfOpen(await getFrame());
        continue;
      }
      break;
    }

    // 4b. 優先檢查「家園一鍵收穫／領取鈕」基準小圖模板（~3ms），未命中再由 Windows OCR 搜尋文字按鈕
    const customList = (opts.customKeywords || []).map((k) => k.trim()).filter(Boolean);
    const allKeywords = [...customList, ...DEFAULT_HARVEST_KEYWORDS];

    for (let round = 1; round <= 8; round++) {
      if (opts.isAborted()) break;
      const frame = await getFrame();
      if (!frame) break;
      const space = frame.space;

      const claimTpl = getFeatureTemplateById('tpl_homestead_claim');
      const claimHit = claimTpl ? matchTemplateInFrame(frame, claimTpl) : null;
      if (claimHit?.found) {
        opts.onStatus(
          `🎯 [第 ${round}/8 步] 模板命中「${claimTpl!.label}」（分數 ${claimHit.score}，${claimHit.elapsedMs}ms）→ 點擊領取`
        );
        await api.inputClickPct({ rx: claimHit.rx, ry: claimHit.ry, space });
        clickedLabels.push(claimTpl!.label);
        if (await sleepCheckAbort(1200)) break;
        await closePopupIfOpen(await getFrame());
        continue;
      }

      opts.onStatus(`🏡 [第 ${round}/8 步] OCR 搜尋收菜／領取／派遣按鈕...`);
      const hit = await findTextButtonOnScreen(
        frame.el,
        frame.w,
        frame.h,
        allKeywords,
        { x: 0.03, y: 0.1, w: 0.94, h: 0.86 }
      );

      if (!hit) {
        // 檢查是否有「獲得獎勵 / 點擊空白處關閉」結算彈窗
        const dismissHit = await findTextButtonOnScreen(
          frame.el,
          frame.w,
          frame.h,
          ['點擊空白', '獲得物品', '獲得獎勵', '空白處繼續', '收獲物品', '收穫物品'],
          { x: 0.15, y: 0.15, w: 0.7, h: 0.78 }
        );
        if (dismissHit) {
          opts.onStatus('🏡 關閉獎勵彈窗...');
          await api.inputClickPct({ rx: 0.5, ry: 0.88, space });
          if (await sleepCheckAbort(650)) break;
          continue;
        }
        break;
      }

      opts.onStatus(`🏡 找到「${hit.text}」→ 自動點擊！`);
      await api.inputClickPct({ rx: hit.cx, ry: hit.cy, space });
      clickedLabels.push(hit.text);
      if (await sleepCheckAbort(750)) break;
    }

    const msg =
      clickedLabels.length > 0
        ? `✅ 家園收菜完成！共點擊 ${clickedLabels.length} 次（${Array.from(new Set(clickedLabels)).join('、')}）`
        : '✅ 已進入家園中樞巡檢（目前無待領取／待收穫按鈕）';
    opts.onStatus(msg);
    return {
      ok: true,
      clickedCount: clickedLabels.length,
      clickedLabels,
      message: msg,
    };
  } catch (err) {
    const msg = `⚠️ 家園收菜異常：${err instanceof Error ? err.message : String(err)}`;
    opts.onStatus(msg);
    return { ok: false, clickedCount: clickedLabels.length, clickedLabels, message: msg };
  } finally {
    // 5. 若剛才切過前景，自動切回使用者原本正在看的視窗！
    if (savedFocus && api.inputRestoreFocus) {
      await sleep(220);
      await api.inputRestoreFocus();
    }
    // 輸入模式是全域設定：收菜結束後恢復預設，避免之後的自動上鎖等動作誤用背景訊息模式
    if (opts.inputMode !== 'seize') {
      await api.inputSetMode({ mode: 'seize' }).catch(() => undefined);
    }
  }
}
