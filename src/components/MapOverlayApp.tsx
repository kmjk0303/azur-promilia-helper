import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  ExternalLink,
  Globe,
  List,
  Lock,
  MapPin,
  Plus,
  RotateCcw,
  Sliders,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { AppData, HabitatPin } from '../types';
import { createEmptyData } from '../data/seedData';
import { loadAppData, mergeWithDefaults, saveAppData } from '../utils/storage';
import {
  COMMUNITY_KIBO_HABITATS,
  lookupCommunityHabitat,
  ONLINE_MAP_PRESETS,
} from '../data/kiboHabitatRef';

type OverlayMode = 'pins' | 'online';
type FilterKind = 'zero' | 'incomplete' | 'all';

export const MapOverlayApp: React.FC = () => {
  const [data, setData] = useState<AppData>(() => createEmptyData());
  const [mode, setMode] = useState<OverlayMode>('pins');
  const [filterKind, setFilterKind] = useState<FilterKind>('incomplete');
  const [selectedMapId, setSelectedMapId] = useState<string>('ingame-default');

  // 穿透 vs 標記編輯
  const [placeMode, setPlaceMode] = useState<boolean>(false);
  const [placeKiboId, setPlaceKiboId] = useState<string>('');
  const [placeNote, setPlaceNote] = useState<string>('');
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);

  // 透明標記對齊校正（對應遊戲內縮放與平移）
  const [showAlign, setShowAlign] = useState<boolean>(false);
  const [alignX, setAlignX] = useState<number>(0); // -30..30 %
  const [alignY, setAlignY] = useState<number>(0); // -30..30 %
  const [alignScale, setAlignScale] = useState<number>(1); // 0.5..2.0

  // 右側未捕獲側欄 & 線上素素地圖設定
  const [showSidebar, setShowSidebar] = useState<boolean>(true);
  const [onlineUrl, setOnlineUrl] = useState<string>(ONLINE_MAP_PRESETS[0].url);
  const [onlineOpacity, setOnlineOpacity] = useState<number>(0.88);
  const [searchRef, setSearchRef] = useState<string>('');
  const [toast, setToast] = useState<string>('');
  const toastTimerRef = useRef<number | null>(null);
  const latestDataRef = useRef<AppData>(data);
  latestDataRef.current = data;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast('');
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // 載入與同步主視窗資料
  useEffect(() => {
    loadAppData().then((loaded) => {
      setData(loaded);
      if (loaded.habitatMaps.length > 0) {
        setSelectedMapId(loaded.habitatMaps[0].id);
      }
      const firstIncomplete = loaded.kibos.find((k) => k.capturedCount < k.targetCount);
      if (firstIncomplete) setPlaceKiboId(firstIncomplete.id);
    });

    const off = window.overlayAPI?.onDataSynced?.((incoming) => {
      const merged = mergeWithDefaults(incoming);
      setData(merged);
      setSelectedMapId((prev) =>
        merged.habitatMaps.some((m) => m.id === prev)
          ? prev
          : merged.habitatMaps[0]?.id || prev
      );
    });
    return () => off?.();
  }, []);

  // Esc 鍵快速關閉覆蓋層
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        window.overlayAPI?.toggleMapOverlay?.(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // 根據模式控制整層穿透（標記模式或素素地圖開啟時解除穿透；純圖釘檢視時預設穿透！）
  useEffect(() => {
    const shouldPassThrough = mode === 'pins' && !placeMode;
    window.overlayAPI?.setMapOverlayClickThrough?.(shouldPassThrough);
  }, [mode, placeMode]);

  const enterInteractive = () => {
    window.overlayAPI?.setMapOverlayIgnoreTemp?.(false);
  };
  const leaveInteractive = () => {
    if (mode === 'pins' && !placeMode) {
      window.overlayAPI?.setMapOverlayIgnoreTemp?.(true);
    }
  };

  const persistUpdate = useCallback((updater: (prev: AppData) => AppData) => {
    const next = updater(latestDataRef.current);
    latestDataRef.current = next;
    setData(next);
    saveAppData(next);
  }, []);

  const kiboById = useMemo(() => new Map(data.kibos.map((k) => [k.id, k])), [data.kibos]);

  // 篩選後的待捕奇波清單（未捕獲 0/5 / 未滿 5 隻 / 全部）
  const filteredKibos = useMemo(() => {
    const q = searchRef.trim().toLowerCase();
    return data.kibos.filter((k) => {
      if (filterKind === 'zero' && k.capturedCount > 0) return false;
      if (filterKind === 'incomplete' && k.capturedCount >= k.targetCount) return false;
      if (q) {
        const ref = lookupCommunityHabitat(k.dexNo, k.name);
        const hay = `${k.dexNo} ${k.name} ${k.region} ${ref?.region || ''} ${ref?.subArea || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.kibos, filterKind, searchRef]);

  // 公開社群分布參考（當玩家個人清單為空或搜尋時可直接查閱）
  const filteredCommunityRefs = useMemo(() => {
    const q = searchRef.trim().toLowerCase();
    if (!q) return COMMUNITY_KIBO_HABITATS.slice(0, 18);
    return COMMUNITY_KIBO_HABITATS.filter((h) =>
      `${h.dexNo || ''} ${h.name} ${h.simplified || ''} ${h.region} ${h.subArea}`
        .toLowerCase()
        .includes(q)
    );
  }, [searchRef]);

  const visiblePins = useMemo(() => {
    return data.habitatPins.filter((p) => {
      if (selectedMapId !== 'all' && p.mapId !== selectedMapId) return false;
      const k = kiboById.get(p.kiboId);
      if (!k) return false;
      if (filterKind === 'zero' && k.capturedCount > 0) return false;
      if (filterKind === 'incomplete' && k.capturedCount >= k.targetCount) return false;
      return true;
    });
  }, [data.habitatPins, selectedMapId, kiboById, filterKind]);

  const handlePlacePinOnGameMap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!placeMode || mode !== 'pins') return;
    if (!placeKiboId) {
      showToast('請先在上方選取要標記的奇波（或從右側清單點「📌 標記」）');
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    // 反向扣除對齊偏移與縮放，存成標準 0..1 座標
    const rawX = (e.clientX - rect.left) / rect.width;
    const rawY = (e.clientY - rect.top) / rect.height;
    const x = Math.max(0.01, Math.min(0.99, (rawX - 0.5 - alignX / 100) / alignScale + 0.5));
    const y = Math.max(0.01, Math.min(0.99, (rawY - 0.5 - alignY / 100) / alignScale + 0.5));

    const targetMapId = selectedMapId === 'all' ? 'ingame-default' : selectedMapId;
    const newPin: HabitatPin = {
      id: `pin-ov-${Date.now()}`,
      mapId: targetMapId,
      kiboId: placeKiboId,
      x,
      y,
      note: placeNote.trim() || undefined,
    };

    persistUpdate((prev) => {
      const hasMap = prev.habitatMaps.some((m) => m.id === targetMapId);
      const nextMaps = hasMap
        ? prev.habitatMaps
        : [...prev.habitatMaps, { id: targetMapId, name: '遊戲內大世界地圖' }];
      return {
        ...prev,
        habitatMaps: nextMaps,
        habitatPins: [...prev.habitatPins, newPin],
      };
    });

    const kb = kiboById.get(placeKiboId);
    showToast(`已在遊戲地圖標記「${kb?.name || '奇波'}」位置！`);
  };

  const handleCopyAndOpenOnline = (name: string, simplified?: string) => {
    const queryName = simplified || name;
    navigator.clipboard?.writeText(queryName).catch(() => {});
    setMode('online');
    showToast(`已複製「${queryName}」，可在左側素素互動地圖搜尋框 Ctrl+V 定位！`);
  };

  const incrementKibo = (id: string) => {
    persistUpdate((prev) => ({
      ...prev,
      kibos: prev.kibos.map((k) =>
        k.id === id ? { ...k, capturedCount: Math.min(99, k.capturedCount + 1) } : k
      ),
    }));
    showToast('已 +1 捕獲進度並同步主視窗！');
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: placeMode ? 'rgba(2, 6, 23, 0.14)' : 'transparent',
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      {/* 全螢幕點擊標記接收層（僅在「標記模式」開啟時攔截滑鼠） */}
      {mode === 'pins' && placeMode && (
        <div
          onClick={handlePlacePinOnGameMap}
          style={{
            position: 'fixed',
            inset: 0,
            cursor: 'crosshair',
            pointerEvents: 'auto',
            border: '3px dashed rgba(52, 211, 153, 0.85)',
            zIndex: 5,
          }}
        />
      )}

      {/* 模式 A：透明圖釘疊加層（直接漂浮在遊戲內地圖上！） */}
      {mode === 'pins' && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 15,
          }}
        >
          {visiblePins.map((pin) => {
            const k = kiboById.get(pin.kiboId);
            if (!k) return null;
            const remain = Math.max(0, k.targetCount - k.capturedCount);
            const isDone = remain === 0;
            const screenX = (pin.x - 0.5) * alignScale + 0.5 + alignX / 100;
            const screenY = (pin.y - 0.5) * alignScale + 0.5 + alignY / 100;
            const isSelected = selectedPinId === pin.id;

            return (
              <div
                key={pin.id}
                onMouseEnter={enterInteractive}
                onMouseLeave={leaveInteractive}
                style={{
                  position: 'absolute',
                  left: `${screenX * 100}%`,
                  top: `${screenY * 100}%`,
                  transform: 'translate(-50%, -50%)',
                  pointerEvents: 'auto',
                  zIndex: isSelected ? 40 : 20,
                }}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedPinId(isSelected ? null : pin.id);
                  }}
                  style={{
                    position: 'relative',
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    border: isDone
                      ? '3px solid #34d399'
                      : k.capturedCount === 0
                      ? '3px solid #f43f5e'
                      : '3px solid #fbbf24',
                    background: 'rgba(15, 23, 42, 0.92)',
                    boxShadow: isDone
                      ? '0 0 14px rgba(52, 211, 153, 0.7)'
                      : '0 0 18px rgba(244, 63, 94, 0.85)',
                    padding: 0,
                  }}
                >
                  {k.imageDataUrl ? (
                    <img
                      src={k.imageDataUrl}
                      alt={k.name}
                      style={{
                        width: '100%',
                        height: '100%',
                        borderRadius: '50%',
                        objectFit: 'cover',
                      }}
                    />
                  ) : (
                    <span style={{ fontSize: 11, fontWeight: 800, color: '#fff' }}>
                      {k.name.slice(0, 2)}
                    </span>
                  )}

                  <span
                    style={{
                      position: 'absolute',
                      right: -7,
                      top: -5,
                      fontSize: 10,
                      fontWeight: 900,
                      padding: '1px 5px',
                      borderRadius: 99,
                      background: isDone ? '#10b981' : '#e11d48',
                      color: '#fff',
                      border: '1.5px solid #020617',
                    }}
                  >
                    {isDone ? '✓' : `-${remain}`}
                  </span>

                  <span
                    style={{
                      position: 'absolute',
                      left: '50%',
                      top: '106%',
                      transform: 'translateX(-50%)',
                      whiteSpace: 'nowrap',
                      fontSize: 11,
                      fontWeight: 800,
                      padding: '2px 6px',
                      borderRadius: 5,
                      background: 'rgba(2, 6, 23, 0.9)',
                      color: '#f8fafc',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                    }}
                  >
                    {k.name}
                  </span>
                </button>

                {isSelected && (
                  <div
                    className="card col"
                    style={{
                      position: 'absolute',
                      left: '50%',
                      bottom: '122%',
                      transform: 'translateX(-50%)',
                      width: 215,
                      background: 'rgba(10, 16, 31, 0.96)',
                      borderColor: 'rgba(253, 224, 71, 0.7)',
                      zIndex: 50,
                      gap: 6,
                    }}
                  >
                    <div className="row-between">
                      <strong style={{ fontSize: 13 }}>
                        {k.dexNo} {k.name}
                      </strong>
                      <span className={`tag ${isDone ? 'tag-emerald' : 'tag-rose'}`}>
                        {k.capturedCount}/{k.targetCount}
                      </span>
                    </div>
                    {pin.note && (
                      <div className="muted" style={{ fontSize: 11 }}>
                        📍 {pin.note}
                      </div>
                    )}
                    <div className="row" style={{ gap: 5 }}>
                      <button
                        className="btn btn-success btn-sm"
                        style={{ flex: 1 }}
                        onClick={() => {
                          const willComplete = k.capturedCount + 1 >= k.targetCount;
                          incrementKibo(k.id);
                          // 若滿 5 隻後圖釘會立刻消失卸載，主動恢復穿透避免滑鼠永遠卡死在覆蓋層上！
                          if (willComplete && filterKind !== 'all') {
                            setSelectedPinId(null);
                            leaveInteractive();
                          }
                        }}
                      >
                        <Check size={12} /> 抓到 +1
                      </button>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => {
                          persistUpdate((prev) => ({
                            ...prev,
                            habitatPins: prev.habitatPins.filter((x) => x.id !== pin.id),
                          }));
                          setSelectedPinId(null);
                          leaveInteractive();
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 模式 B：素素全圖鑑線上互動地圖半透明覆蓋（https://lsxy.susudesu.com/） */}
      {mode === 'online' && (
        <div
          onMouseEnter={enterInteractive}
          style={{
            position: 'fixed',
            top: 58,
            left: 20,
            right: showSidebar ? 326 : 20,
            bottom: 20,
            borderRadius: 14,
            overflow: 'hidden',
            border: '2px solid rgba(56, 189, 248, 0.7)',
            background: '#0b132b',
            opacity: onlineOpacity,
            boxShadow: '0 16px 48px rgba(0, 0, 0, 0.65)',
            pointerEvents: 'auto',
            display: 'flex',
            flexDirection: 'column',
            zIndex: 25,
          }}
        >
          <div
            className="row-between wrap"
            style={{
              padding: '6px 10px',
              background: 'rgba(15, 23, 42, 0.96)',
              borderBottom: '1px solid rgba(56, 189, 248, 0.3)',
            }}
          >
            <div className="row wrap" style={{ gap: 6 }}>
              <Globe size={14} color="#38bdf8" />
              <select
                value={onlineUrl}
                onChange={(e) => setOnlineUrl(e.target.value)}
                style={{ fontSize: 12 }}
              >
                {ONLINE_MAP_PRESETS.map((p) => (
                  <option key={p.id} value={p.url}>
                    {p.label}
                  </option>
                ))}
              </select>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => window.overlayAPI?.openExternal?.(onlineUrl)}
              >
                <ExternalLink size={12} /> 瀏覽器開啟
              </button>
            </div>
            <div className="row" style={{ gap: 6, fontSize: 11.5 }}>
              <span className="muted">地圖透明度</span>
              <input
                type="range"
                min={0.35}
                max={1}
                step={0.02}
                value={onlineOpacity}
                onChange={(e) => setOnlineOpacity(Number(e.target.value))}
                style={{ width: 84, padding: 0 }}
              />
              <span>{Math.round(onlineOpacity * 100)}%</span>
            </div>
          </div>

          <webview
            src={onlineUrl}
            allowpopups={true}
            style={{ width: '100%', flex: 1, background: '#0f172a' }}
          />
        </div>
      )}

      {/* 頂部懸浮互動控制條（滑鼠移上自動解鎖點擊，移開自動恢復穿透遊戲地圖！） */}
      <div
        onMouseEnter={enterInteractive}
        onMouseLeave={leaveInteractive}
        style={{
          position: 'fixed',
          top: 10,
          left: '50%',
          transform: 'translateX(-50%)',
          pointerEvents: 'auto',
          zIndex: 60,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 6,
          maxWidth: '96vw',
        }}
      >
        <div
          className="row wrap"
          style={{
            padding: '6px 12px',
            borderRadius: 99,
            background: 'rgba(10, 16, 31, 0.94)',
            border: '1.5px solid rgba(56, 189, 248, 0.65)',
            boxShadow: '0 8px 28px rgba(0,0,0,0.65)',
            gap: 6,
          }}
        >
          <span style={{ fontWeight: 800, color: '#38bdf8', fontSize: 12.5 }}>
            🗺️ 藍原遊戲地圖覆蓋
          </span>

          <button
            className={`pill-tab ${mode === 'pins' ? 'active' : ''}`}
            onClick={() => setMode('pins')}
          >
            <MapPin size={12} style={{ verticalAlign: -2, marginRight: 3 }} />
            透明標記 ({visiblePins.length})
          </button>

          <button
            className={`pill-tab ${mode === 'online' ? 'active' : ''}`}
            onClick={() => {
              setPlaceMode(false);
              setMode('online');
            }}
          >
            <Globe size={12} style={{ verticalAlign: -2, marginRight: 3 }} />
            素素全圖奇波分布
          </button>

          <select
            value={filterKind}
            onChange={(e) => setFilterKind(e.target.value as FilterKind)}
            style={{ fontSize: 11.5, padding: '3px 7px' }}
          >
            <option value="zero">僅未捕獲 (0/5)</option>
            <option value="incomplete">未滿 5 隻 (&lt;5)</option>
            <option value="all">全部奇波</option>
          </select>

          {mode === 'pins' && (
            <>
              <button
                className={`btn btn-sm ${placeMode ? 'btn-danger' : 'btn-success'}`}
                onClick={() => setPlaceMode(!placeMode)}
                title="開啟後可直接點擊遊戲地圖放置未捕獲奇波圖釘；關閉後恢復滑鼠穿透遊戲地圖"
              >
                {placeMode ? (
                  <>
                    <Unlock size={12} /> 結束標記（恢復穿透）
                  </>
                ) : (
                  <>
                    <Crosshair size={12} /> 在遊戲地圖點放標記
                  </>
                )}
              </button>

              <button
                className={`icon-btn ${showAlign ? 'active' : ''}`}
                onClick={() => setShowAlign(!showAlign)}
                title="微調圖釘層位置與縮放以對齊遊戲地圖"
              >
                <Sliders size={12} /> 對齊
              </button>
            </>
          )}

          <button
            className={`icon-btn ${showSidebar ? 'active' : ''}`}
            onClick={() => setShowSidebar(!showSidebar)}
          >
            <List size={12} /> 待捕清單 ({filteredKibos.length})
          </button>

          {mode === 'pins' && !placeMode && (
            <span className="tag tag-emerald" style={{ fontSize: 10.5 }}>
              <Lock size={10} /> 地圖穿透中
            </span>
          )}

          <button
            className="icon-btn danger"
            onClick={() => window.overlayAPI?.toggleMapOverlay?.(false)}
            title="關閉地圖覆蓋層 (Alt+G / Esc)"
          >
            <X size={13} /> Alt+G
          </button>
        </div>

        {/* 標記選奇波條 */}
        {mode === 'pins' && placeMode && (
          <div
            className="row wrap"
            style={{
              padding: '6px 12px',
              borderRadius: 10,
              background: 'rgba(15, 23, 42, 0.96)',
              border: '1px solid rgba(52, 211, 153, 0.7)',
              gap: 6,
            }}
          >
            <span style={{ color: '#6ee7b7', fontWeight: 700, fontSize: 12 }}>
              點擊遊戲地圖任一位置即可放置圖釘：
            </span>
            <select
              value={placeKiboId}
              onChange={(e) => setPlaceKiboId(e.target.value)}
            >
              <option value="">-- 選擇未捕獲奇波 --</option>
              {data.kibos.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.dexNo} {k.name} ({k.capturedCount}/{k.targetCount})
                </option>
              ))}
            </select>
            <input
              value={placeNote}
              onChange={(e) => setPlaceNote(e.target.value)}
              placeholder="備註（例：傳送點北側河邊）"
              style={{ width: 170 }}
            />
          </div>
        )}

        {/* 對齊微調條（平移 X/Y + 縮放） */}
        {mode === 'pins' && showAlign && (
          <div
            className="row wrap"
            style={{
              padding: '6px 12px',
              borderRadius: 10,
              background: 'rgba(15, 23, 42, 0.96)',
              border: '1px solid rgba(56, 189, 248, 0.55)',
              gap: 10,
              fontSize: 11.5,
            }}
          >
            <label className="row" style={{ gap: 4 }}>
              <span>水平 {alignX > 0 ? `+${alignX}%` : `${alignX}%`}</span>
              <input
                type="range"
                min={-30}
                max={30}
                step={0.5}
                value={alignX}
                onChange={(e) => setAlignX(Number(e.target.value))}
                style={{ width: 86, padding: 0 }}
              />
            </label>
            <label className="row" style={{ gap: 4 }}>
              <span>垂直 {alignY > 0 ? `+${alignY}%` : `${alignY}%`}</span>
              <input
                type="range"
                min={-30}
                max={30}
                step={0.5}
                value={alignY}
                onChange={(e) => setAlignY(Number(e.target.value))}
                style={{ width: 86, padding: 0 }}
              />
            </label>
            <label className="row" style={{ gap: 4 }}>
              <span>縮放 {Math.round(alignScale * 100)}%</span>
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.05}
                value={alignScale}
                onChange={(e) => setAlignScale(Number(e.target.value))}
                style={{ width: 86, padding: 0 }}
              />
            </label>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setAlignX(0);
                setAlignY(0);
                setAlignScale(1);
              }}
            >
              <RotateCcw size={11} /> 重置
            </button>
          </div>
        )}
      </div>

      {/* 右側浮動：未捕獲 / 未滿 5 隻奇波分布速查側欄 */}
      {showSidebar && (
        <aside
          onMouseEnter={enterInteractive}
          onMouseLeave={leaveInteractive}
          style={{
            position: 'fixed',
            top: 58,
            right: 14,
            bottom: 20,
            width: 300,
            borderRadius: 12,
            background: 'rgba(10, 16, 31, 0.92)',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            boxShadow: '0 12px 32px rgba(0,0,0,0.6)',
            padding: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            pointerEvents: 'auto',
            zIndex: 55,
          }}
        >
          <div className="row-between">
            <strong style={{ fontSize: 13, color: '#e0f2fe' }}>
              {filterKind === 'zero'
                ? `尚未捕獲奇波 (${filteredKibos.length})`
                : filterKind === 'incomplete'
                ? `未滿 5 隻待捕 (${filteredKibos.length})`
                : `全部奇波 (${filteredKibos.length})`}
            </strong>
            <button
              className="icon-btn"
              style={{ padding: '2px 5px' }}
              onClick={() => {
                setShowSidebar(false);
                leaveInteractive();
              }}
            >
              <X size={12} />
            </button>
          </div>

          <input
            value={searchRef}
            onChange={(e) => setSearchRef(e.target.value)}
            placeholder="搜尋奇波名 / 地區（如 新芽山谷、弗利斯）..."
            style={{ width: '100%' }}
          />

          <div className="col" style={{ flex: 1, overflowY: 'auto', gap: 6 }}>
            {filteredKibos.length > 0 ? (
              filteredKibos.map((k) => {
                const remain = Math.max(0, k.targetCount - k.capturedCount);
                const ref = lookupCommunityHabitat(k.dexNo, k.name);
                const regionText = k.region || (ref ? `${ref.region}・${ref.subArea}` : '點右側查素素地圖');
                const pinCount = data.habitatPins.filter((p) => p.kiboId === k.id).length;

                return (
                  <div
                    key={k.id}
                    className="col"
                    style={{
                      padding: '7px 8px',
                      borderRadius: 8,
                      background: 'rgba(15, 23, 42, 0.8)',
                      border:
                        k.capturedCount === 0
                          ? '1px solid rgba(251, 113, 133, 0.45)'
                          : '1px solid rgba(56, 189, 248, 0.25)',
                      gap: 5,
                    }}
                  >
                    <div className="row-between">
                      <div className="row" style={{ gap: 6 }}>
                        {k.imageDataUrl && (
                          <img
                            src={k.imageDataUrl}
                            alt={k.name}
                            style={{
                              width: 30,
                              height: 30,
                              borderRadius: 6,
                              objectFit: 'cover',
                            }}
                          />
                        )}
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 12.5 }}>
                            <span className="muted" style={{ fontSize: 10.5, marginRight: 4 }}>
                              {k.dexNo}
                            </span>
                            {k.name}
                          </div>
                          <div style={{ fontSize: 10.5, color: '#7dd3fc' }}>📍 {regionText}</div>
                        </div>
                      </div>
                      <span className={`tag ${remain === 0 ? 'tag-emerald' : 'tag-rose'}`}>
                        {remain === 0 ? '5/5' : `-${remain}`}
                      </span>
                    </div>

                    <div className="row" style={{ gap: 4 }}>
                      <button
                        className="btn btn-secondary btn-sm"
                        style={{ flex: 1, fontSize: 10.5, padding: '3px 5px' }}
                        onClick={() => handleCopyAndOpenOnline(k.name, ref?.simplified)}
                        title="複製名稱並開啟素素全圖互動地圖查找精確點位"
                      >
                        <Copy size={10} /> 查素素地圖
                      </button>
                      <button
                        className="btn btn-primary btn-sm"
                        style={{ fontSize: 10.5, padding: '3px 6px' }}
                        onClick={() => {
                          setMode('pins');
                          setPlaceKiboId(k.id);
                          setPlaceMode(true);
                          showToast(`請直接點擊遊戲地圖上「${k.name}」的位置放圖釘！`);
                        }}
                        title="在遊戲地圖上標記此奇波位置"
                      >
                        <MapPin size={10} /> 釘{pinCount > 0 ? `(${pinCount})` : ''}
                      </button>
                      <button
                        className="btn btn-success btn-sm"
                        style={{ fontSize: 10.5, padding: '3px 6px' }}
                        onClick={() => incrementKibo(k.id)}
                        title="剛抓到 1 隻！"
                      >
                        <Plus size={10} /> 1
                      </button>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="col" style={{ gap: 6 }}>
                <div className="muted" style={{ fontSize: 11.5, textAlign: 'center', padding: 6 }}>
                  你的個人清單目前沒有符合的未捕奇波；以下提供公開社群奇波分布速查（點選可直接查素素全圖）：
                </div>
                {filteredCommunityRefs.map((h, i) => (
                  <div
                    key={i}
                    className="row-between"
                    style={{
                      padding: '6px 8px',
                      borderRadius: 7,
                      background: 'rgba(15, 23, 42, 0.7)',
                      border: '1px solid rgba(148, 163, 184, 0.18)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 12 }}>
                        {h.dexNo ? `${h.dexNo} ` : ''}
                        {h.name}
                      </div>
                      <div style={{ fontSize: 10.5, color: '#7dd3fc' }}>
                        📍 {h.region}・{h.subArea}
                      </div>
                    </div>
                    <button
                      className="btn btn-secondary btn-sm"
                      style={{ fontSize: 10.5, padding: '3px 6px' }}
                      onClick={() => handleCopyAndOpenOnline(h.name, h.simplified)}
                    >
                      查地圖
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};
