import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Camera,
  Check,
  ClipboardPaste,
  Crop,
  Monitor,
  Play,
  RefreshCw,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  AppData,
  CaptureSourceItem,
  DamageBuild,
  GachaRecord,
  KiboEntry,
  MaterialInventory,
} from '../types';
import {
  applyParsedDamageToBuild,
  extractGeneralNumbers,
  OcrMode,
  parseDamageOcr,
  ParsedDamageMatch,
  ParsedGachaMatch,
  ParsedKiboMatch,
  ParsedMaterialMatch,
  parseGachaOcr,
  parseKiboOcr,
  parseMaterialOcr,
} from '../utils/ocrParser';
import { calculateDamage } from '../utils/calculations';
import { FastCabinScanResult, FastDexScanResult } from '../utils/fastDexScanner';
import { LiveDexScannerPanel, LiveScanMode, LiveScanStatus } from './LiveDexScannerPanel';

interface OcrCaptureTabProps {
  isActive?: boolean;
  data: AppData;
  incomingImage: { dataUrl: string; sourceName?: string; ts: number } | null;
  autoStartLiveRequest?: { mode: LiveScanMode; ts: number } | null;
  onApplyKibos: (updater: (prev: KiboEntry[]) => KiboEntry[]) => void;
  onUpsertScannedKibo: (res: FastDexScanResult) => void;
  onAddScannedSpecimen: (res: FastCabinScanResult, boxPage: number, slotLabel: string) => void;
  onLiveScanStatusChange?: (status: LiveScanStatus) => void;
  onApplyMaterials: (patch: Partial<MaterialInventory>) => void;
  onApplyGacha: (patch: {
    starStones?: number;
    limitedTickets?: number;
    standardTickets?: number;
    addRecords?: GachaRecord[];
  }) => void;
  onApplyDamageBuild: (slot: 0 | 1, build: DamageBuild) => void;
  onToast: (msg: string) => void;
}

interface RectPct {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const OcrCaptureTab: React.FC<OcrCaptureTabProps> = React.memo(({
  isActive = true,
  data,
  incomingImage,
  autoStartLiveRequest,
  onApplyKibos,
  onUpsertScannedKibo,
  onAddScannedSpecimen,
  onLiveScanStatusChange,
  onApplyMaterials,
  onApplyGacha,
  onApplyDamageBuild,
  onToast,
}) => {
  const [captureSubTab, setCaptureSubTab] = useState<'live' | 'manual'>('live');
  const [imageUrl, setImageUrl] = useState<string>('');

  useEffect(() => {
    if (autoStartLiveRequest) {
      setCaptureSubTab('live');
    }
  }, [autoStartLiveRequest]);
  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [sources, setSources] = useState<CaptureSourceItem[]>([]);
  const [showSources, setShowSources] = useState(false);

  // 裁切選區（相對顯示圖片百分比 0~1）
  const [cropRect, setCropRect] = useState<RectPct | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  // OCR 設定與狀態
  const [mode, setMode] = useState<OcrMode>('kibo');
  const [lang, setLang] = useState<'chi_tra+eng' | 'chi_sim+eng' | 'eng'>('chi_tra+eng');
  const [invertDarkUi, setInvertDarkUi] = useState(true);
  const [highContrast, setHighContrast] = useState(true);
  const [upscale2x, setUpscale2x] = useState(true);
  const [preprocessedPreview, setPreprocessedPreview] = useState<string>('');

  const [isRunning, setIsRunning] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [rawText, setRawText] = useState('');

  // 解析結果
  const [kiboMatches, setKiboMatches] = useState<ParsedKiboMatch[]>([]);
  const [matMatches, setMatMatches] = useState<ParsedMaterialMatch[]>([]);
  const [gachaMatch, setGachaMatch] = useState<ParsedGachaMatch>({ detectedPulls: [] });
  const [damageMatch, setDamageMatch] = useState<ParsedDamageMatch>({});
  const [selectedNumIndices, setSelectedNumIndices] = useState<number[]>([]);
  const [targetKiboCountGoal, setTargetKiboCountGoal] = useState(5);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // 接收 Alt+S 或首頁傳入的快速截圖
  useEffect(() => {
    if (incomingImage?.dataUrl) {
      setCaptureSubTab('manual');
      setImageUrl(incomingImage.dataUrl);
      setSourceLabel(incomingImage.sourceName || '快速截圖');
      setCropRect(null);
      setPreprocessedPreview('');
    }
  }, [incomingImage]);

  // 支援 Ctrl+V 直接貼上截圖（僅在「自動掃描」分頁啟動時攔截，避免干擾其他分頁的剪貼簿操作）
  useEffect(() => {
    if (!isActive) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              setCaptureSubTab('manual');
              setImageUrl(reader.result);
              setSourceLabel('剪貼簿貼上截圖');
              setCropRect(null);
              setPreprocessedPreview('');
              onToast('已從剪貼簿載入截圖！可框選區域後開始辨識');
            }
          };
          reader.readAsDataURL(blob);
          e.preventDefault();
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [isActive, onToast]);

  const runParsers = (text: string) => {
    setKiboMatches(parseKiboOcr(text, data.kibos));
    setMatMatches(parseMaterialOcr(text, data.materials));
    setGachaMatch(parseGachaOcr(text, data.characters));
    setDamageMatch(parseDamageOcr(text));
    const nums = extractGeneralNumbers(text);
    setSelectedNumIndices(nums.map((_, i) => i));
  };

  const generalNumbers = useMemo(() => extractGeneralNumbers(rawText), [rawText]);

  const generalStats = useMemo(() => {
    const picked = generalNumbers.filter((_, i) => selectedNumIndices.includes(i));
    const sum = picked.reduce((a, b) => a + b.value, 0);
    const avg = picked.length ? sum / picked.length : 0;
    const max = picked.length ? Math.max(...picked.map((p) => p.value)) : 0;
    const min = picked.length ? Math.min(...picked.map((p) => p.value)) : 0;
    return { count: picked.length, sum, avg, max, min };
  }, [generalNumbers, selectedNumIndices]);

  const handleQuickScreenCapture = async () => {
    if (!window.overlayAPI?.grabSource) {
      onToast('目前為瀏覽器預覽模式，請使用 Ctrl+V 貼上截圖或上傳圖片');
      return;
    }
    const res = await window.overlayAPI.grabSource({ hideOverlay: true });
    if (res.ok && res.dataUrl) {
      setImageUrl(res.dataUrl);
      setSourceLabel(res.sourceName || '主螢幕擷取');
      setCropRect(null);
      setPreprocessedPreview('');
      onToast('已擷取遊戲畫面！可滑鼠拖曳框選區域進行辨識');
    } else {
      onToast(`擷取失敗：${res.error || '未知錯誤'}`);
    }
  };

  const handleLoadSources = async () => {
    if (!window.overlayAPI?.listCaptureSources) {
      onToast('視窗列表僅在桌面覆蓋版可用，請使用 Ctrl+V 或上傳圖片');
      return;
    }
    const res = await window.overlayAPI.listCaptureSources();
    if (res.ok) {
      setSources(res.sources);
      setShowSources(true);
    } else {
      onToast(`無法取得視窗列表：${res.error}`);
    }
  };

  const handleCaptureSpecificSource = async (src: CaptureSourceItem) => {
    setShowSources(false);
    if (!window.overlayAPI?.grabSource) return;
    const res = await window.overlayAPI.grabSource({ sourceId: src.id, hideOverlay: true });
    if (res.ok && res.dataUrl) {
      setImageUrl(res.dataUrl);
      setSourceLabel(src.name);
      setCropRect(null);
      setPreprocessedPreview('');
      onToast(`已擷取視窗「${src.name}」`);
    } else {
      onToast(`擷取失敗：${res.error}`);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageUrl(reader.result);
        setSourceLabel(file.name);
        setCropRect(null);
        setPreprocessedPreview('');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // 滑鼠框選事件（以實際渲染的 <img> 邊界為準，避免直圖/方圖被外層容器拉伸偏移）
  const getRelativePos = (e: React.MouseEvent) => {
    const el = imgRef.current || stageRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x, y };
  };

  const onMouseDownStage = (e: React.MouseEvent) => {
    if (!imageUrl) return;
    const pos = getRelativePos(e);
    setDragStart(pos);
    setCropRect({ x: pos.x, y: pos.y, w: 0, h: 0 });
  };

  const onMouseMoveStage = (e: React.MouseEvent) => {
    if (!dragStart) return;
    const pos = getRelativePos(e);
    const x = Math.min(dragStart.x, pos.x);
    const y = Math.min(dragStart.y, pos.y);
    const w = Math.abs(pos.x - dragStart.x);
    const h = Math.abs(pos.y - dragStart.y);
    setCropRect({ x, y, w, h });
  };

  const onMouseUpStage = () => {
    if (!dragStart) return;
    setDragStart(null);
    if (cropRect && (cropRect.w < 0.015 || cropRect.h < 0.015)) {
      setCropRect(null);
    }
  };

  // 影像前處理（裁切 + 放大 + 灰階 + 反相/對比增強）
  const buildProcessedCanvasDataUrl = async (): Promise<string> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const sx = cropRect ? Math.round(cropRect.x * img.naturalWidth) : 0;
        const sy = cropRect ? Math.round(cropRect.y * img.naturalHeight) : 0;
        const sw = cropRect
          ? Math.max(10, Math.round(cropRect.w * img.naturalWidth))
          : img.naturalWidth;
        const sh = cropRect
          ? Math.max(10, Math.round(cropRect.h * img.naturalHeight))
          : img.naturalHeight;

        const scale = upscale2x && sw < 1200 ? 2 : 1;
        const canvas = document.createElement('canvas');
        canvas.width = sw * scale;
        canvas.height = sh * scale;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('無法建立 Canvas'));

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

        if (invertDarkUi || highContrast) {
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const d = imgData.data;
          for (let i = 0; i < d.length; i += 4) {
            // 灰階亮度
            let lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            if (invertDarkUi) {
              lum = 255 - lum;
            }
            if (highContrast) {
              // 增強對比度
              lum = (lum - 128) * 1.65 + 128;
              lum = Math.max(0, Math.min(255, lum));
            }
            d[i] = lum;
            d[i + 1] = lum;
            d[i + 2] = lum;
          }
          ctx.putImageData(imgData, 0, 0);
        }

        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('載入截圖失敗'));
      img.src = imageUrl;
    });
  };

  const runOcr = async () => {
    if (!imageUrl) {
      onToast('請先擷取畫面、Ctrl+V 貼上截圖或上傳圖片');
      return;
    }
    setIsRunning(true);
    setProgressPct(5);
    setProgressText('正在進行影像強化與裁切...');

    try {
      const processedUrl = await buildProcessedCanvasDataUrl();
      setPreprocessedPreview(processedUrl);

      let text = '';
      if (window.overlayAPI?.winOcrRecognize) {
        setProgressPct(45);
        setProgressText('正在使用 Windows 內建神經 OCR 辨識...');
        const winLang =
          lang === 'eng' ? 'en' : lang === 'chi_sim+eng' ? 'zh-Hans' : 'zh-Hant';
        const winRes = await window.overlayAPI.winOcrRecognize({
          dataUrl: processedUrl,
          lang: winLang,
        });
        if (winRes.ok && winRes.text) {
          text = winRes.text;
        }
      }

      if (!text) {
        setProgressText(`正在載入 OCR 引擎（${lang}，首次使用將下載語言檔）...`);
        const { createWorker } = await import('tesseract.js');
        const worker = await createWorker(lang, 1, {
          logger: (m) => {
            if (m.status) {
              const labelMap: Record<string, string> = {
                'loading tesseract core': '載入 OCR 核心...',
                'initializing tesseract': '初始化辨識引擎...',
                'loading language traineddata': '下載/載入中文語言模型...',
                'initializing api': '準備文字辨識...',
                'recognizing text': '正在辨識圖片中的文字與數字...',
              };
              setProgressText(labelMap[m.status] || m.status);
            }
            if (typeof m.progress === 'number') {
              setProgressPct(Math.round(m.progress * 100));
            }
          },
        });

        try {
          const res = await worker.recognize(processedUrl);
          text = res.data.text;
        } finally {
          await worker.terminate();
        }
      }

      setRawText(text);
      runParsers(text);
      setProgressPct(100);
      setProgressText('辨識與自動解析完成！');
      onToast('圖片辨識完成，請確認下方解析結果後一鍵套用！');
    } catch (err) {
      console.error(err);
      setProgressText(`辨識失敗：${err instanceof Error ? err.message : String(err)}`);
      onToast('OCR 辨識發生錯誤，若首次執行請確認網路連線以下載語言包');
    } finally {
      setIsRunning(false);
    }
  };

  const applyKiboChanges = () => {
    const selected = kiboMatches.filter((m) => m.selected);
    if (!selected.length) {
      onToast('沒有勾選任何奇波項目');
      return;
    }
    const existingMap = new Map(selected.filter((m) => !m.isNew).map((m) => [m.kiboId, m]));
    const newItems = selected.filter((m) => m.isNew);

    onApplyKibos((prev) => {
      const updated = prev.map((k) => {
        const hit = existingMap.get(k.id);
        if (!hit) return k;
        const nextCount =
          hit.action === 'set'
            ? hit.detectedCount
            : Math.min(99, k.capturedCount + hit.detectedCount);
        return { ...k, capturedCount: nextCount };
      });
      const existingNames = new Set(updated.map((k) => k.name));
      const created: KiboEntry[] = newItems
        .filter((m) => !existingNames.has(m.kiboName))
        .map((m, idx) => ({
          id: `kibo-manual-ocr-${Date.now()}-${idx}`,
          dexNo: 'NO.---',
          name: m.kiboName,
          aliases: [],
          family: '未分類',
          elements: ['通用'],
          region: '',
          tier: 'T1',
          combatRole: '',
          mountType: '無',
          homesteadJobs: [],
          traits: [],
          capturedCount: Math.max(0, m.detectedCount),
          targetCount: Math.max(1, m.targetCount || 5),
          notes: '手動確認新增',
        }));
      return [...created, ...updated];
    });
    onToast(
      `已套用 ${selected.length} 項奇波資料${newItems.length ? `（含自動新增 ${newItems.length} 隻）` : ''}！`
    );
  };

  const applyMaterialChanges = () => {
    const selected = matMatches.filter((m) => m.selected);
    if (!selected.length) {
      onToast('沒有勾選任何素材項目');
      return;
    }
    const patch: Partial<MaterialInventory> = {};
    for (const m of selected) {
      patch[m.key] = m.detectedValue;
    }
    onApplyMaterials(patch);
    onToast(`已同步 ${selected.length} 項素材數量至養成背包！`);
  };

  const applyGachaChanges = () => {
    const addRecords: GachaRecord[] = gachaMatch.detectedPulls.map((p, idx) => ({
      id: `ocr-g-${Date.now()}-${idx}`,
      banner: 'limited',
      itemName: p.name,
      rarity: p.rarity,
      isUp: p.rarity === 5,
      pityAtPull: Math.max(1, data.gacha.pity.limited || 1),
      date: new Date().toISOString().slice(0, 10),
    }));
    onApplyGacha({
      starStones: gachaMatch.starStones,
      limitedTickets: gachaMatch.limitedTickets,
      standardTickets: gachaMatch.standardTickets,
      addRecords: addRecords.length ? addRecords : undefined,
    });
    if (addRecords.length) {
      setGachaMatch((prev) => ({ ...prev, detectedPulls: [] }));
    }
    onToast('已將辨識出的星石 / 抽卡紀錄同步至抽卡計算器！');
  };

  const previewDamageBuild = useMemo(
    () => applyParsedDamageToBuild(data.damageBuilds[0], damageMatch),
    [data.damageBuilds, damageMatch]
  );
  const previewDamageCalc = useMemo(() => calculateDamage(previewDamageBuild), [previewDamageBuild]);

  return (
    <div className="col">
      {/* 精簡子模式切換列 */}
      <div className="row-between wrap" style={{ gap: 8 }}>
        <div className="seg-tabs">
          <button
            className={`seg-tab ${captureSubTab === 'live' ? 'active' : ''}`}
            onClick={() => setCaptureSubTab('live')}
          >
            <Sparkles size={13} /> 自動連掃 & 即時建庫
          </button>
          <button
            className={`seg-tab ${captureSubTab === 'manual' ? 'active' : ''}`}
            onClick={() => setCaptureSubTab('manual')}
          >
            <Camera size={13} /> 單張截圖框選
          </button>
        </div>
        <span className="muted" style={{ fontSize: 11 }}>
          {captureSubTab === 'live'
            ? '急停快捷鍵 F10 / Alt+Q'
            : '快捷鍵 Alt+S 抓圖 · Ctrl+V 貼上'}
        </span>
      </div>

      {/* 保持 LiveDexScannerPanel 掛載且不用 display:none，避免切分頁時凍結 <video> 串流 */}
      <div
        style={
          captureSubTab === 'live'
            ? { display: 'block' }
            : {
                position: 'fixed',
                left: 0,
                top: 0,
                width: 16,
                height: 9,
                opacity: 0.01,
                pointerEvents: 'none',
                overflow: 'hidden',
                zIndex: -1,
              }
        }
      >
        <LiveDexScannerPanel
          kibos={data.kibos}
          cabinSpecimens={data.cabinSpecimens}
          autoStartRequest={autoStartLiveRequest}
          onUpsertScannedKibo={onUpsertScannedKibo}
          onAddScannedSpecimen={onAddScannedSpecimen}
          onStatusChange={onLiveScanStatusChange}
          onToast={onToast}
        />
      </div>

      {captureSubTab === 'manual' && (
      <>
      {/* 頂部抓圖控制列 */}
      <div className="card">
        <div className="row-between wrap" style={{ marginBottom: 10 }}>
          <div className="card-title" style={{ marginBottom: 0 }}>
            <Camera size={16} color="#38bdf8" />
            截圖抓取辨識 & 自動計算工作台
          </div>
          <span className="muted" style={{ fontSize: 11.5 }}>
            快捷鍵 <span className="kbd">Alt+S</span> 全螢幕抓圖 / <span className="kbd">Ctrl+V</span> 貼上截圖
          </span>
        </div>

        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn btn-primary" onClick={handleQuickScreenCapture}>
            <Camera size={14} /> 擷取遊戲畫面（自動避開本視窗）
          </button>
          <button className="btn btn-secondary" onClick={handleLoadSources}>
            <Monitor size={14} /> 選擇特定視窗擷取
          </button>
          <button
            className="btn btn-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={14} /> 上傳截圖檔案
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleFileUpload}
          />
          <span className="tag" style={{ color: '#bae6fd' }}>
            <ClipboardPaste size={12} /> 支援 Win+Shift+S 後直接 Ctrl+V
          </span>
        </div>
      </div>

      {/* 視窗選擇器 Modal */}
      {showSources && (
        <div className="modal-backdrop" onClick={() => setShowSources(false)}>
          <div className="modal-box col" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
            <div className="row-between">
              <div style={{ fontWeight: 700, fontSize: 14 }}>選擇要擷取的遊戲視窗或螢幕</div>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowSources(false)}>
                關閉
              </button>
            </div>
            <div className="grid-3">
              {sources.map((s) => (
                <button
                  key={s.id}
                  className="card col"
                  style={{ padding: 8, textAlign: 'left', cursor: 'pointer' }}
                  onClick={() => handleCaptureSpecificSource(s)}
                >
                  <img
                    src={s.thumbnail}
                    alt={s.name}
                    style={{ width: '100%', height: 90, objectFit: 'cover', borderRadius: 6 }}
                  />
                  <div
                    style={{
                      fontSize: 11.5,
                      fontWeight: 600,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={s.name}
                  >
                    {s.isScreen ? '🖥️ ' : '🪟 '}
                    {s.name}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 主操作區：左邊圖片框選 + 前處理、右邊模式切換與計算結果 */}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        {/* 左側：截圖預覽與框選 */}
        <div className="card col">
          <div className="row-between">
            <span style={{ fontWeight: 700, fontSize: 12.5 }}>
              <Crop size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
              1. 滑鼠拖曳框選要辨識的區域
              {sourceLabel && <span className="muted">（{sourceLabel}）</span>}
            </span>
            {cropRect && (
              <button className="btn btn-secondary btn-sm" onClick={() => setCropRect(null)}>
                清除框選
              </button>
            )}
          </div>

          {!imageUrl ? (
            <div
              style={{
                height: 230,
                borderRadius: 10,
                border: '1px dashed rgba(56, 189, 248, 0.4)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                color: '#94a3b8',
                background: 'rgba(9, 15, 29, 0.55)',
                padding: 16,
                textAlign: 'center',
              }}
            >
              <Camera size={28} color="#38bdf8" />
              <div>尚無截圖，請點擊上方「擷取遊戲畫面」或直接按 Ctrl+V 貼上截圖</div>
              <div style={{ fontSize: 11 }}>
                建議框選「奇波圖鑑格」、「背包素材欄」、「抽卡星石」或「角色屬性面板」以獲得最高辨識率
              </div>
            </div>
          ) : (
            <div
              ref={stageRef}
              className="cropper-stage"
              style={{ alignSelf: 'flex-start', width: 'fit-content' }}
              onMouseDown={onMouseDownStage}
              onMouseMove={onMouseMoveStage}
              onMouseUp={onMouseUpStage}
              onMouseLeave={onMouseUpStage}
            >
              <img ref={imgRef} src={imageUrl} alt="遊戲截圖預覽" draggable={false} />
              {cropRect && cropRect.w > 0 && cropRect.h > 0 && (
                <div
                  className="crop-rect"
                  style={{
                    left: `${cropRect.x * 100}%`,
                    top: `${cropRect.y * 100}%`,
                    width: `${cropRect.w * 100}%`,
                    height: `${cropRect.h * 100}%`,
                  }}
                />
              )}
            </div>
          )}

          {/* OCR 參數與執行 */}
          <div
            className="col"
            style={{
              padding: 9,
              borderRadius: 8,
              background: 'rgba(9, 15, 29, 0.65)',
              border: '1px solid rgba(148, 163, 184, 0.16)',
            }}
          >
            <div className="row-between wrap" style={{ gap: 6 }}>
              <div className="row wrap" style={{ gap: 10, fontSize: 11.5 }}>
                <label className="row" style={{ gap: 4, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={invertDarkUi}
                    onChange={(e) => setInvertDarkUi(e.target.checked)}
                  />
                  深色介面反相
                </label>
                <label className="row" style={{ gap: 4, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={highContrast}
                    onChange={(e) => setHighContrast(e.target.checked)}
                  />
                  高對比強化
                </label>
                <label className="row" style={{ gap: 4, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={upscale2x}
                    onChange={(e) => setUpscale2x(e.target.checked)}
                  />
                  2x 放大
                </label>
              </div>

              <select
                value={lang}
                onChange={(e) => setLang(e.target.value as typeof lang)}
                style={{ fontSize: 11.5, padding: '4px 7px' }}
              >
                <option value="chi_tra+eng">繁體中文 + 數字</option>
                <option value="chi_sim+eng">簡體中文 + 數字</option>
                <option value="eng">僅數字 / 英文（最快）</option>
              </select>
            </div>

            <button
              className="btn btn-primary"
              disabled={isRunning || !imageUrl}
              onClick={runOcr}
              style={{ width: '100%', padding: '8px 12px' }}
            >
              {isRunning ? (
                <>
                  <RefreshCw size={14} /> 辨識中 ({progressPct}%) — {progressText}
                </>
              ) : (
                <>
                  <Play size={14} /> 2. 開始辨識圖片並自動計算
                </>
              )}
            </button>

            {isRunning && (
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${progressPct}%` }} />
              </div>
            )}

            {preprocessedPreview && (
              <div className="row" style={{ gap: 8, fontSize: 11 }}>
                <span className="muted">前處理預覽：</span>
                <img
                  src={preprocessedPreview}
                  alt="前處理預覽"
                  style={{
                    maxHeight: 44,
                    maxWidth: 180,
                    borderRadius: 4,
                    border: '1px solid rgba(148,163,184,0.3)',
                  }}
                />
              </div>
            )}
          </div>

          {/* 原始辨識文字（可手動微調再重新解析） */}
          <div className="col" style={{ gap: 5 }}>
            <div className="row-between">
              <span className="muted" style={{ fontSize: 11.5 }}>
                辨識文字結果（可直接修改錯字後點「重新計算」）：
              </span>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  runParsers(rawText);
                  onToast('已重新解析文字並更新計算結果');
                }}
              >
                <Wand2 size={12} /> 重新解析計算
              </button>
            </div>
            <textarea
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="OCR 辨識出的文字會顯示在這裡，你也可以手動貼上文字進行測試，例如：森彩靈蝶 4/5、水岩靈 5/5、星石 12800、攻擊力 2350 暴擊率 68% 暴擊傷害 170%..."
              style={{ width: '100%', resize: 'vertical', fontFamily: 'Consolas, monospace' }}
            />
          </div>
        </div>

        {/* 右側：五大智慧計算模式 */}
        <div className="card col">
          <div className="card-title" style={{ marginBottom: 4 }}>
            <Calculator size={15} color="#fde047" />
            3. 選擇計算模式並一鍵套用
          </div>

          <div className="pill-tabs">
            <button
              className={`pill-tab ${mode === 'kibo' ? 'active' : ''}`}
              onClick={() => setMode('kibo')}
            >
              奇波滿5隻 ({kiboMatches.length})
            </button>
            <button
              className={`pill-tab ${mode === 'material' ? 'active' : ''}`}
              onClick={() => setMode('material')}
            >
              素材計算 ({matMatches.length})
            </button>
            <button
              className={`pill-tab ${mode === 'gacha' ? 'active' : ''}`}
              onClick={() => setMode('gacha')}
            >
              抽卡資源
            </button>
            <button
              className={`pill-tab ${mode === 'damage' ? 'active' : ''}`}
              onClick={() => setMode('damage')}
            >
              面板傷害
            </button>
            <button
              className={`pill-tab ${mode === 'general' ? 'active' : ''}`}
              onClick={() => setMode('general')}
            >
              萬用數字計算 ({generalNumbers.length})
            </button>
          </div>

          {/* 模式 1：奇波未滿 5 隻自動計算 */}
          {mode === 'kibo' && (
            <div className="col">
              <div className="muted" style={{ fontSize: 11.5 }}>
                自動比對截圖中的奇波名稱與「X/5」捕獲數（支援簡繁體別稱），算完還差幾隻後一鍵更新圖鑑：
              </div>
              {kiboMatches.length === 0 ? (
                <div
                  className="muted"
                  style={{
                    padding: 20,
                    textAlign: 'center',
                    background: 'rgba(15,23,42,0.45)',
                    borderRadius: 8,
                  }}
                >
                  尚未在文字中匹配到圖鑑奇波。請框選含奇波名稱與捕獲進度的區域，或在左下文字框補字後按「重新解析計算」。
                </div>
              ) : (
                <>
                  <div className="col" style={{ gap: 6, maxHeight: 310, overflowY: 'auto' }}>
                    {kiboMatches.map((m, idx) => {
                      const nextCount =
                        m.action === 'set' ? m.detectedCount : m.currentCount + m.detectedCount;
                      const remainAfter = Math.max(0, m.targetCount - nextCount);
                      return (
                        <div
                          key={m.kiboId}
                          className="row-between"
                          style={{
                            padding: '7px 9px',
                            borderRadius: 8,
                            background: 'rgba(15, 23, 42, 0.65)',
                            border: '1px solid rgba(56, 189, 248, 0.25)',
                          }}
                        >
                          <label className="row" style={{ gap: 7, cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={m.selected}
                              onChange={(e) => {
                                const next = [...kiboMatches];
                                next[idx] = { ...m, selected: e.target.checked };
                                setKiboMatches(next);
                              }}
                            />
                            <div>
                              <div style={{ fontWeight: 700 }}>
                                {m.kiboName}{' '}
                                {m.isNew ? (
                                  <span className="tag tag-gold" style={{ fontSize: 10 }}>
                                    自動新增
                                  </span>
                                ) : (
                                  <span className="muted" style={{ fontWeight: 400, fontSize: 11 }}>
                                    (原 {m.currentCount}/{m.targetCount})
                                  </span>
                                )}
                              </div>
                              <div className="muted" style={{ fontSize: 11 }}>
                                {m.confidenceText} → 更新後{' '}
                                <strong style={{ color: remainAfter === 0 ? '#34d399' : '#fda4af' }}>
                                  {remainAfter === 0 ? '已滿 5 隻！' : `還差 ${remainAfter} 隻`}
                                </strong>
                              </div>
                            </div>
                          </label>
                          <div className="row" style={{ gap: 5 }}>
                            <select
                              value={m.action}
                              onChange={(e) => {
                                const next = [...kiboMatches];
                                next[idx] = {
                                  ...m,
                                  action: e.target.value as 'set' | 'increment',
                                };
                                setKiboMatches(next);
                              }}
                              style={{ fontSize: 11, padding: '3px 5px' }}
                            >
                              <option value="set">設為</option>
                              <option value="increment">增加 +</option>
                            </select>
                            <input
                              type="number"
                              min={0}
                              max={99}
                              value={m.detectedCount}
                              onChange={(e) => {
                                const next = [...kiboMatches];
                                next[idx] = { ...m, detectedCount: Number(e.target.value) };
                                setKiboMatches(next);
                              }}
                              style={{ width: 52, textAlign: 'center' }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <button className="btn btn-success" onClick={applyKiboChanges}>
                    <Check size={14} /> 一鍵套用勾選結果到奇波追蹤器
                  </button>
                </>
              )}
            </div>
          )}

          {/* 模式 2：素材背包辨識與差額計算 */}
          {mode === 'material' && (
            <div className="col">
              <div className="muted" style={{ fontSize: 11.5 }}>
                從背包截圖辨識「歷練書、星幣、元素結晶核心、技能卷軸、首領回響」持有數並同步至養成計算器：
              </div>
              {matMatches.length === 0 ? (
                <div
                  className="muted"
                  style={{
                    padding: 20,
                    textAlign: 'center',
                    background: 'rgba(15,23,42,0.45)',
                    borderRadius: 8,
                  }}
                >
                  尚未辨識到素材關鍵字與數字（例如「歷練書 120」「星幣 580000」）。
                </div>
              ) : (
                <>
                  <div className="col" style={{ gap: 6 }}>
                    {matMatches.map((m, idx) => (
                      <div
                        key={m.key}
                        className="row-between"
                        style={{
                          padding: '7px 9px',
                          borderRadius: 8,
                          background: 'rgba(15, 23, 42, 0.65)',
                        }}
                      >
                        <label className="row" style={{ gap: 7 }}>
                          <input
                            type="checkbox"
                            checked={m.selected}
                            onChange={(e) => {
                              const next = [...matMatches];
                              next[idx] = { ...m, selected: e.target.checked };
                              setMatMatches(next);
                            }}
                          />
                          <div>
                            <div style={{ fontWeight: 700 }}>{m.label}</div>
                            <div className="muted" style={{ fontSize: 11 }}>
                              原持有：{m.currentValue.toLocaleString()} → 變化：
                              {m.detectedValue - m.currentValue >= 0 ? '+' : ''}
                              {(m.detectedValue - m.currentValue).toLocaleString()}
                            </div>
                          </div>
                        </label>
                        <input
                          type="number"
                          value={m.detectedValue}
                          onChange={(e) => {
                            const next = [...matMatches];
                            next[idx] = { ...m, detectedValue: Number(e.target.value) };
                            setMatMatches(next);
                          }}
                          style={{ width: 96, textAlign: 'right' }}
                        />
                      </div>
                    ))}
                  </div>
                  <button className="btn btn-success" onClick={applyMaterialChanges}>
                    <Check size={14} /> 一鍵同步素材庫存
                  </button>
                </>
              )}
            </div>
          )}

          {/* 模式 3：抽卡星石 / 紀錄辨識計算 */}
          {mode === 'gacha' && (
            <div className="col">
              <div className="muted" style={{ fontSize: 11.5 }}>
                擷取抽卡介面或十連紀錄，自動換算可抽次數與距離 90 抽保底差額：
              </div>
              <div className="grid-3">
                <div className="card" style={{ padding: 9 }}>
                  <div className="muted" style={{ fontSize: 11 }}>
                    辨識星石
                  </div>
                  <input
                    type="number"
                    value={gachaMatch.starStones ?? data.gacha.starStones}
                    onChange={(e) =>
                      setGachaMatch({ ...gachaMatch, starStones: Number(e.target.value) })
                    }
                    style={{ width: '100%', marginTop: 4 }}
                  />
                </div>
                <div className="card" style={{ padding: 9 }}>
                  <div className="muted" style={{ fontSize: 11 }}>
                    限定抽卡券
                  </div>
                  <input
                    type="number"
                    value={gachaMatch.limitedTickets ?? data.gacha.limitedTickets}
                    onChange={(e) =>
                      setGachaMatch({ ...gachaMatch, limitedTickets: Number(e.target.value) })
                    }
                    style={{ width: '100%', marginTop: 4 }}
                  />
                </div>
                <div className="card" style={{ padding: 9 }}>
                  <div className="muted" style={{ fontSize: 11 }}>
                    純粹憶痕（常駐）
                  </div>
                  <input
                    type="number"
                    value={gachaMatch.standardTickets ?? data.gacha.standardTickets}
                    onChange={(e) =>
                      setGachaMatch({ ...gachaMatch, standardTickets: Number(e.target.value) })
                    }
                    style={{ width: '100%', marginTop: 4 }}
                  />
                </div>
              </div>

              {(() => {
                const stones = gachaMatch.starStones ?? data.gacha.starStones;
                const lt = gachaMatch.limitedTickets ?? data.gacha.limitedTickets;
                const totalLimitedPulls = Math.floor(stones / 160) + lt;
                const needToPity = Math.max(0, 90 - data.gacha.pity.limited);
                const shortage = Math.max(0, needToPity - totalLimitedPulls);
                return (
                  <div
                    className="card"
                    style={{ background: 'rgba(15,23,42,0.6)', fontSize: 12 }}
                  >
                    <div>
                      換算限定池可抽總數：
                      <strong style={{ color: '#fde047', fontSize: 15 }}>
                        {' '}
                        {totalLimitedPulls} 抽
                      </strong>
                    </div>
                    <div className="muted" style={{ marginTop: 3 }}>
                      目前水位 {data.gacha.pity.limited}/90（距保底還差 {needToPity} 抽）→{' '}
                      {shortage === 0 ? (
                        <span style={{ color: '#34d399', fontWeight: 700 }}>已足夠觸發保底！</span>
                      ) : (
                        <span style={{ color: '#fda4af', fontWeight: 700 }}>
                          還缺 {shortage} 抽（約 {(shortage * 160).toLocaleString()} 星石）
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              {gachaMatch.detectedPulls.length > 0 && (
                <div className="col" style={{ gap: 4 }}>
                  <div className="muted" style={{ fontSize: 11.5 }}>
                    截圖中偵測到的角色（同步時將記入抽卡歷史）：
                  </div>
                  <div className="row wrap" style={{ gap: 5 }}>
                    {gachaMatch.detectedPulls.map((p, i) => (
                      <span key={i} className={`tag ${p.rarity === 5 ? 'tag-gold' : ''}`}>
                        {p.rarity}★ {p.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <button className="btn btn-success" onClick={applyGachaChanges}>
                <Sparkles size={14} /> 同步至抽卡保底計算器
              </button>
            </div>
          )}

          {/* 模式 4：角色面板傷害試算 */}
          {mode === 'damage' && (
            <div className="col">
              <div className="muted" style={{ fontSize: 11.5 }}>
                框選角色屬性面板（攻擊力、暴擊率、暴擊傷害、屬性增傷、超限強度），即時計算期望傷害：
              </div>
              <div className="grid-2">
                <div>
                  <label className="field-label">攻擊力 (ATK)</label>
                  <input
                    type="number"
                    value={previewDamageBuild.atk}
                    onChange={(e) =>
                      setDamageMatch({ ...damageMatch, atk: Number(e.target.value) })
                    }
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label className="field-label">暴擊率 (%)</label>
                  <input
                    type="number"
                    value={previewDamageBuild.critRate}
                    onChange={(e) =>
                      setDamageMatch({ ...damageMatch, critRate: Number(e.target.value) })
                    }
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label className="field-label">暴擊傷害 (%)</label>
                  <input
                    type="number"
                    value={previewDamageBuild.critDmg}
                    onChange={(e) =>
                      setDamageMatch({ ...damageMatch, critDmg: Number(e.target.value) })
                    }
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label className="field-label">屬性 / 傷害加成 (%)</label>
                  <input
                    type="number"
                    value={previewDamageBuild.dmgBonus}
                    onChange={(e) =>
                      setDamageMatch({ ...damageMatch, dmgBonus: Number(e.target.value) })
                    }
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              <div className="grid-3">
                <div className="card" style={{ padding: 9, textAlign: 'center' }}>
                  <div className="muted" style={{ fontSize: 11 }}>
                    暴擊傷害
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 16, color: '#38bdf8' }}>
                    {previewDamageCalc.crit.toLocaleString()}
                  </div>
                </div>
                <div className="card" style={{ padding: 9, textAlign: 'center' }}>
                  <div className="muted" style={{ fontSize: 11 }}>
                    期望傷害
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 16, color: '#fde047' }}>
                    {previewDamageCalc.expected.toLocaleString()}
                  </div>
                </div>
                <div className="card" style={{ padding: 9, textAlign: 'center' }}>
                  <div className="muted" style={{ fontSize: 11 }}>
                    超限期望
                  </div>
                  <div style={{ fontWeight: 800, fontSize: 16, color: '#34d399' }}>
                    {previewDamageCalc.overlimitExpected.toLocaleString()}
                  </div>
                </div>
              </div>

              <div className="row">
                <button
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => {
                    onApplyDamageBuild(0, previewDamageBuild);
                    onToast('已帶入「配置 A」傷害試算器！');
                  }}
                >
                  套用到配置 A
                </button>
                <button
                  className="btn btn-secondary"
                  style={{ flex: 1 }}
                  onClick={() => {
                    onApplyDamageBuild(1, { ...previewDamageBuild, label: '配置 B（截圖導入）' });
                    onToast('已帶入「配置 B」進行 A/B 對比！');
                  }}
                >
                  套用到配置 B 對比
                </button>
              </div>
            </div>
          )}

          {/* 模式 5：萬用數字擷取與快速計算 */}
          {mode === 'general' && (
            <div className="col">
              <div className="muted" style={{ fontSize: 11.5 }}>
                點擊下方從圖片擷取出的任意數字可開關納入計算（適合臨時加總素材、計算星石抽數或滿 5 隻差額）：
              </div>
              {generalNumbers.length === 0 ? (
                <div
                  className="muted"
                  style={{
                    padding: 20,
                    textAlign: 'center',
                    background: 'rgba(15,23,42,0.45)',
                    borderRadius: 8,
                  }}
                >
                  尚未擷取到任何數字。
                </div>
              ) : (
                <>
                  <div className="row wrap" style={{ gap: 6, maxHeight: 130, overflowY: 'auto' }}>
                    {generalNumbers.map((n, idx) => {
                      const active = selectedNumIndices.includes(idx);
                      return (
                        <button
                          key={idx}
                          className={`pill-tab ${active ? 'active' : ''}`}
                          onClick={() =>
                            setSelectedNumIndices((prev) =>
                              prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
                            )
                          }
                        >
                          {n.raw}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid-2">
                    <div className="card" style={{ padding: 9 }}>
                      <div className="muted" style={{ fontSize: 11 }}>
                        總和（已選 {generalStats.count} 個）
                      </div>
                      <div style={{ fontWeight: 800, fontSize: 18, color: '#38bdf8' }}>
                        {generalStats.sum.toLocaleString()}
                      </div>
                    </div>
                    <div className="card" style={{ padding: 9 }}>
                      <div className="muted" style={{ fontSize: 11 }}>
                        平均值 / 最大值
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 15, color: '#fde047' }}>
                        {Number(generalStats.avg.toFixed(1)).toLocaleString()} /{' '}
                        {generalStats.max.toLocaleString()}
                      </div>
                    </div>
                  </div>
                  <div className="card" style={{ padding: 9, fontSize: 12 }}>
                    <div className="row-between">
                      <span>若為星石總和 → 約可抽：</span>
                      <strong style={{ color: '#fde047' }}>
                        {Math.floor(generalStats.sum / 160)} 抽（餘 {generalStats.sum % 160} 星石）
                      </strong>
                    </div>
                    <div className="row-between" style={{ marginTop: 5 }}>
                      <span className="row" style={{ gap: 5 }}>
                        若各數字為奇波已捕獲數，目標
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={targetKiboCountGoal}
                          onChange={(e) => setTargetKiboCountGoal(Number(e.target.value) || 5)}
                          style={{ width: 46, padding: '2px 5px', textAlign: 'center' }}
                        />
                        隻 → 共還缺：
                      </span>
                      <strong style={{ color: '#fda4af' }}>
                        {generalNumbers
                          .filter((_, i) => selectedNumIndices.includes(i))
                          .reduce(
                            (sum, n) => sum + Math.max(0, targetKiboCountGoal - n.value),
                            0
                          )}{' '}
                        隻
                      </strong>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      </>
      )}
    </div>
  );
});
