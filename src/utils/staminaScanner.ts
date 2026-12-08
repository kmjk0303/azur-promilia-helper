import { cropRoiForOcr, RoiBox } from './fastDexScanner';
import { adaptCanonRoi } from './gameNavigator';
import { grabGameFrameSmart } from './homesteadAuto';

/**
 * ⚡《藍色星原：旅謠》原初之流（星原體力）自動辨識引擎：
 * - 官方體力上限為 300（每 6 分鐘回 1 點，亦相容舊版/低等級上限 160~360）
 * - 只掃描畫面頂部資源列（避免誤讀任務區的 50/60、33/50 等進度分數）
 * - 雙重對比（深底白字 + 淺底深字）自動嘗試，支援背景 WGC GPU / PrintWindow 擷取
 */

export interface StaminaScanResult {
  found: boolean;
  current: number;
  max: number;
  rawText: string;
  elapsedMs: number;
}

/** 合法的遊戲體力上限集合（杜絕誤判 10/30、33/50、50/60、日期等非體力分數） */
const VALID_STAMINA_CAPS = new Set([160, 180, 200, 220, 240, 260, 280, 300, 320, 360]);

/** 高優先官方上限（若同列同時出現多個分數，優先取 300 / 240 / 180） */
const PRIORITY_CAPS = new Set([300, 240, 180, 200]);

/** 體力所在頂部右側資源列 ROI（16:9 校準，右對齊自適應寬螢幕） */
export const STAMINA_TOP_RIGHT_ROI: RoiBox = { x: 0.54, y: 0.008, w: 0.42, h: 0.095 };

/** 從 OCR 原文嚴格解析體力分數（例：145/300、360 / 300、0/240） */
export function parseStaminaText(raw: string): { current: number; max: number } | null {
  if (!raw) return null;
  // 清理常見數字 OCR 誤差（先修 O/o→0 再修全形斜線與豎線，避免 145|3OO 無法匹配）
  const normalized = raw
    .replace(/[Oo]/g, '0')
    .replace(/[／\\]/g, '/')
    .replace(/(\d)\s*[|｜lI]\s*(\d{3})\b/g, '$1/$2')
    .replace(/,/g, '')
    .replace(/\s*\/\s*/g, '/');

  const re = /\b(\d{1,4})\/(\d{3})\b/g;
  const candidates: { current: number; max: number; priority: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(normalized))) {
    const cur = parseInt(m[1], 10);
    const max = parseInt(m[2], 10);
    if (!Number.isFinite(cur) || !Number.isFinite(max)) continue;
    if (!VALID_STAMINA_CAPS.has(max)) continue;
    // 允許喝原初水滴溢出至 2000，但排除異常大數
    if (cur < 0 || cur > 2000) continue;
    candidates.push({
      current: cur,
      max,
      priority: max === 300 ? 3 : PRIORITY_CAPS.has(max) ? 2 : 1,
    });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.priority - a.priority);
  return { current: candidates[0].current, max: candidates[0].max };
}

async function ocrCanvasForStamina(canvas: HTMLCanvasElement): Promise<string> {
  const api = window.overlayAPI;
  if (!api?.winOcrRecognize) return '';
  const dataUrl = canvas.toDataURL('image/png');
  // 優先英文數字核心（對斜線與數字 0-9 最精準）；須確認真的解析出合法體力上限才提前返回
  const enRes = await api.winOcrRecognize({ dataUrl, lang: 'en', withBoxes: false });
  if (enRes.ok && enRes.text && parseStaminaText(enRes.text)) {
    return enRes.text;
  }
  const zhRes = await api.winOcrRecognize({ dataUrl, lang: 'zh-Hant', withBoxes: false });
  return [enRes.ok ? enRes.text : '', zhRes.ok ? zhRes.text : ''].filter(Boolean).join(' ');
}

/**
 * 從單一遊戲畫面自動辨識體力數值（原初之流 XXX/300）
 */
export async function scanStaminaFromFrame(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  workCanvas?: HTMLCanvasElement
): Promise<StaminaScanResult> {
  const t0 = performance.now();
  const canvas = workCanvas || document.createElement('canvas');
  const roi = adaptCanonRoi(STAMINA_TOP_RIGHT_ROI, srcW / Math.max(1, srcH), 'right');

  // 1. 深底白字模式（大地圖、副本、ESC 選單頂部深色膠囊最常見）
  cropRoiForOcr(source, srcW, srcH, roi, 'darkBg', canvas);
  const rawDark = await ocrCanvasForStamina(canvas);
  const hitDark = parseStaminaText(rawDark);
  if (hitDark) {
    return {
      found: true,
      current: hitDark.current,
      max: hitDark.max,
      rawText: rawDark.trim(),
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  // 2. 淺底深字模式（亮色背景介面備援）
  cropRoiForOcr(source, srcW, srcH, roi, 'lightBg', canvas);
  const rawLight = await ocrCanvasForStamina(canvas);
  const hitLight = parseStaminaText(rawLight);
  if (hitLight) {
    return {
      found: true,
      current: hitLight.current,
      max: hitLight.max,
      rawText: rawLight.trim(),
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  return {
    found: false,
    current: 0,
    max: 300,
    rawText: [rawDark, rawLight].filter(Boolean).join(' | ').trim(),
    elapsedMs: Math.round(performance.now() - t0),
  };
}

/**
 * 一鍵背景擷取目前遊戲視窗並即時辨識體力（走 WGC GPU / PrintWindow，不搶焦點與滑鼠）
 */
export async function scanStaminaFromGameNow(gameTitle = 'AzurPromilia'): Promise<{
  ok: boolean;
  current?: number;
  max?: number;
  rawText?: string;
  captureBackend?: string;
  elapsedMs: number;
  message: string;
}> {
  const t0 = performance.now();
  const grabbed = await grabGameFrameSmart({
    gameTitle,
    preferBgWindow: true,
    fallbackVideo: null,
  });

  if (!grabbed.frame) {
    return {
      ok: false,
      elapsedMs: Math.round(performance.now() - t0),
      message: grabbed.isMinimized
        ? '遊戲被最小化了，請還原視窗（可用其他視窗蓋住）再辨識體力'
        : grabbed.error || '找不到《藍色星原》視窗，無法辨識體力',
    };
  }

  const res = await scanStaminaFromFrame(grabbed.frame.el, grabbed.frame.w, grabbed.frame.h);
  const backendTag = grabbed.captureBackend === 'wgc' ? 'WGC' : 'DWM';
  if (!res.found) {
    return {
      ok: false,
      rawText: res.rawText,
      captureBackend: backendTag,
      elapsedMs: Math.round(performance.now() - t0),
      message: `目前遊戲畫面右上角未偵測到體力數字（請開啟大地圖、副本或 ESC 選單再試）`,
    };
  }

  return {
    ok: true,
    current: res.current,
    max: res.max,
    rawText: res.rawText,
    captureBackend: backendTag,
    elapsedMs: Math.round(performance.now() - t0),
    message: `⚡ 已辨識星原體力：${res.current}/${res.max}（${backendTag}・${Math.round(
      performance.now() - t0
    )}ms）`,
  };
}
