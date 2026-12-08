import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Crosshair,
  ExternalLink,
  Globe,
  Layers,
  Map as MapIcon,
  MapPin,
  Plus,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { HabitatMapLayer, HabitatPin, KiboEntry } from '../types';
import { resizeImageFileToDataUrl } from '../utils/fastDexScanner';
import { lookupCommunityHabitat, ONLINE_MAP_PRESETS } from '../data/kiboHabitatRef';

interface HabitatMapViewProps {
  kibos: KiboEntry[];
  maps: HabitatMapLayer[];
  pins: HabitatPin[];
  focusKiboId?: string | null;
  onChangeMaps: (next: HabitatMapLayer[]) => void;
  onChangePins: (next: HabitatPin[]) => void;
  onIncrementKibo: (id: string, delta: number) => void;
  onToast: (msg: string) => void;
}

export const HabitatMapView: React.FC<HabitatMapViewProps> = ({
  kibos,
  maps,
  pins,
  focusKiboId,
  onChangeMaps,
  onChangePins,
  onIncrementKibo,
  onToast,
}) => {
  const [selectedMapId, setSelectedMapId] = useState<string>(maps[0]?.id || '');
  const [onlyIncomplete, setOnlyIncomplete] = useState<boolean>(true);
  const [filterKiboId, setFilterKiboId] = useState<string>(focusKiboId || 'all');

  // 標記模式：選一隻奇波後點地圖即可放圖釘
  const [placeMode, setPlaceMode] = useState<boolean>(false);
  const [placeKiboId, setPlaceKiboId] = useState<string>(focusKiboId || kibos[0]?.id || '');
  const [placeNote, setPlaceNote] = useState<string>('');

  // 選中圖釘彈窗
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [newMapName, setNewMapName] = useState<string>('');
  const [showAddMap, setShowAddMap] = useState<boolean>(false);
  const [showOnlineSusu, setShowOnlineSusu] = useState<boolean>(false);
  const [onlineUrl, setOnlineUrl] = useState<string>(ONLINE_MAP_PRESETS[0].url);
  const [previewHabitatImg, setPreviewHabitatImg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mapStageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (focusKiboId) {
      setFilterKiboId(focusKiboId);
      setPlaceKiboId(focusKiboId);
      setOnlyIncomplete(false);
    }
  }, [focusKiboId]);

  useEffect(() => {
    if (!selectedMapId && maps.length > 0) {
      setSelectedMapId(maps[0].id);
    }
  }, [maps, selectedMapId]);

  useEffect(() => {
    if (kibos.length > 0 && (!placeKiboId || !kibos.some((k) => k.id === placeKiboId))) {
      setPlaceKiboId(kibos[0].id);
    } else if (kibos.length === 0 && placeKiboId) {
      setPlaceKiboId('');
    }
  }, [kibos, placeKiboId]);

  const currentMap = useMemo(
    () => maps.find((m) => m.id === selectedMapId) || maps[0] || null,
    [maps, selectedMapId]
  );

  const kiboById = useMemo(() => new Map(kibos.map((k) => [k.id, k])), [kibos]);

  // 目前地圖上要顯示的圖釘
  const visiblePins = useMemo(() => {
    if (!currentMap) return [];
    return pins.filter((p) => {
      if (p.mapId !== currentMap.id) return false;
      const k = kiboById.get(p.kiboId);
      if (!k) return false;
      if (filterKiboId !== 'all' && p.kiboId !== filterKiboId) return false;
      if (onlyIncomplete && k.capturedCount >= k.targetCount) return false;
      return true;
    });
  }, [currentMap, pins, kiboById, filterKiboId, onlyIncomplete]);

  const selectedPin = useMemo(
    () => pins.find((p) => p.id === selectedPinId) || null,
    [pins, selectedPinId]
  );

  // 若聚焦某隻奇波且該奇波有直接截下的「遊戲內棲息地分頁圖」，同步提示
  const focusedKibo = filterKiboId !== 'all' ? kiboById.get(filterKiboId) || null : null;

  const createNewMap = (imageDataUrl?: string, fallbackName?: string) => {
    const name = newMapName.trim() || fallbackName || `區域地圖 #${maps.length + 1}`;
    const created: HabitatMapLayer = {
      id: `map-${Date.now()}`,
      name,
      imageDataUrl,
    };
    onChangeMaps([...maps, created]);
    setSelectedMapId(created.id);
    setNewMapName('');
    setShowAddMap(false);
    onToast(`已建立地圖「${name}」`);
  };

  const handleCaptureGameMap = async () => {
    if (!window.overlayAPI?.grabSource) {
      onToast('請點「上傳地圖截圖」或在桌面覆蓋版使用一鍵擷取遊戲地圖');
      return;
    }
    const res = await window.overlayAPI.grabSource({ hideOverlay: true });
    if (res.ok && res.dataUrl) {
      if (currentMap && !showAddMap) {
        onChangeMaps(
          maps.map((m) => (m.id === currentMap.id ? { ...m, imageDataUrl: res.dataUrl } : m))
        );
        onToast(`已更新「${currentMap.name}」的遊戲地圖底圖！`);
      } else {
        createNewMap(res.dataUrl, `遊戲地圖 ${maps.length + 1}`);
      }
    } else {
      onToast(`擷取失敗：${res.error || '未知錯誤'}`);
    }
  };

  const handleUploadMapImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, 1440, 960, 0.86);
      if (currentMap && !showAddMap) {
        onChangeMaps(
          maps.map((m) => (m.id === currentMap.id ? { ...m, imageDataUrl: dataUrl } : m))
        );
        onToast(`已更新「${currentMap.name}」底圖！`);
      } else {
        createNewMap(dataUrl, file.name.replace(/\.[^.]+$/, ''));
      }
    } catch {
      onToast('圖片讀取失敗');
    }
    e.target.value = '';
  };

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!placeMode || !currentMap) return;
    if (!placeKiboId) {
      onToast('請先選擇要標記在哪隻奇波的棲息地');
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height));

    const pin: HabitatPin = {
      id: `pin-${Date.now()}`,
      mapId: currentMap.id,
      kiboId: placeKiboId,
      x,
      y,
      note: placeNote.trim() || undefined,
    };
    onChangePins([...pins, pin]);
    setSelectedPinId(pin.id);
    const kb = kiboById.get(placeKiboId);
    onToast(`已在地圖上標記「${kb?.name || '奇波'}」棲息點！`);
  };

  return (
    <div className="col">
      {/* 遊戲內地圖透明覆蓋 ＋ 素素全圖奇波分布快捷橫幅 */}
      <div
        className="card row-between wrap"
        style={{
          background:
            'linear-gradient(90deg, rgba(14, 165, 233, 0.2), rgba(16, 185, 129, 0.16))',
          borderColor: 'rgba(56, 189, 248, 0.55)',
        }}
      >
        <div>
          <div style={{ fontWeight: 800, fontSize: 13.5 }}>
            🗺️ 遊戲內打開地圖時直接標記未捕獲奇波（快捷鍵 <span className="kbd">Alt+G</span>）
          </div>
          <div className="muted" style={{ fontSize: 11.5 }}>
            在遊戲內按 M 打開大世界地圖後按 <span className="kbd">Alt+G</span>，即可彈出全螢幕透明標記層（支援穿透點擊遊戲傳送點，並內建素素全圖奇波分布互動地圖）。
          </div>
        </div>
        <div className="row wrap" style={{ gap: 6 }}>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => {
              if (window.overlayAPI?.toggleMapOverlay) {
                window.overlayAPI.toggleMapOverlay(true);
              } else {
                onToast('全螢幕遊戲地圖覆蓋層請由桌面版啟動後按 Alt+G 使用');
              }
            }}
          >
            <Layers size={13} /> 開啟遊戲內地圖覆蓋 (Alt+G)
          </button>
          <button
            className={`btn btn-sm ${showOnlineSusu ? 'btn-success' : 'btn-secondary'}`}
            onClick={() => setShowOnlineSusu(!showOnlineSusu)}
          >
            <Globe size={13} /> {showOnlineSusu ? '收合素素互動地圖' : '🌐 展開素素全圖奇波分布'}
          </button>
        </div>
      </div>

      {/* 內嵌素素線上互動地圖（lsxy.susudesu.com） */}
      {showOnlineSusu && (
        <div className="card col" style={{ padding: 8, gap: 6 }}>
          <div className="row-between wrap">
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
                onClick={() => {
                  if (window.overlayAPI?.openExternal) window.overlayAPI.openExternal(onlineUrl);
                  else window.open(onlineUrl, '_blank');
                }}
              >
                <ExternalLink size={12} /> 外部瀏覽器開啟
              </button>
            </div>
            <span className="muted" style={{ fontSize: 11 }}>
              在左側勾選「奇波」即可查看普羅米利亞全圖刷新點位
            </span>
          </div>
          {window.overlayAPI?.isElectron ? (
            <webview
              src={onlineUrl}
              allowpopups={true}
              style={{
                width: '100%',
                height: 440,
                borderRadius: 8,
                overflow: 'hidden',
                background: '#0f172a',
              }}
            />
          ) : (
            <iframe
              src={onlineUrl}
              title="素素互動地圖"
              style={{ width: '100%', height: 440, border: 'none', borderRadius: 8 }}
            />
          )}
        </div>
      )}

      {/* 頂部地圖圖層與篩選控制列 */}
      <div className="card col" style={{ gap: 8 }}>
        <div className="row-between wrap">
          <div className="row wrap" style={{ gap: 6 }}>
            <MapIcon size={15} color="#38bdf8" />
            <strong style={{ fontSize: 13.5 }}>奇波棲息地互動地圖</strong>
            <select
              value={currentMap?.id || ''}
              onChange={(e) => {
                setSelectedMapId(e.target.value);
                setSelectedPinId(null);
              }}
            >
              {maps.length === 0 && <option value="">（尚未建立地圖圖層）</option>}
              {maps.map((m) => (
                <option key={m.id} value={m.id}>
                  🗺️ {m.name}
                </option>
              ))}
            </select>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => setShowAddMap(!showAddMap)}
            >
              <Plus size={12} /> 新增地圖
            </button>
            <button
              className="btn btn-primary btn-sm"
              onClick={handleCaptureGameMap}
              title="打開遊戲大世界地圖後點此，直接擷取作為互動底圖"
            >
              <Camera size={12} /> 一鍵擷取遊戲地圖
            </button>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={12} /> 上傳地圖圖檔
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleUploadMapImage}
            />
            {currentMap && (
              <button
                className="icon-btn danger"
                style={{ padding: '4px 6px' }}
                title="刪除此地圖圖層"
                onClick={() => {
                  const nextMaps = maps.filter((m) => m.id !== currentMap.id);
                  onChangeMaps(nextMaps);
                  onChangePins(pins.filter((p) => p.mapId !== currentMap.id));
                  setSelectedMapId(nextMaps[0]?.id || '');
                }}
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>

          <div className="row" style={{ gap: 4 }}>
            <button
              className="icon-btn"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
              title="縮小"
            >
              <ZoomOut size={13} />
            </button>
            <span className="muted" style={{ fontSize: 11, minWidth: 38, textAlign: 'center' }}>
              {Math.round(zoom * 100)}%
            </span>
            <button
              className="icon-btn"
              onClick={() => setZoom((z) => Math.min(2.75, Number((z + 0.25).toFixed(2))))}
              title="放大"
            >
              <ZoomIn size={13} />
            </button>
          </div>
        </div>

        {showAddMap && (
          <div
            className="row wrap"
            style={{
              padding: 8,
              borderRadius: 8,
              background: 'rgba(15, 23, 42, 0.72)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
            }}
          >
            <input
              value={newMapName}
              onChange={(e) => setNewMapName(e.target.value)}
              placeholder="輸入地圖名稱（例：弗利斯城邦 / 青華鄉 / 普羅米利亞全圖）"
              style={{ flex: 1, minWidth: 200 }}
            />
            <button className="btn btn-primary btn-sm" onClick={() => createNewMap()}>
              建立空白座標地圖
            </button>
            <button className="btn btn-success btn-sm" onClick={handleCaptureGameMap}>
              建立並擷取遊戲地圖
            </button>
          </div>
        )}

        {/* 篩選與放置圖釘工具列 */}
        <div className="row-between wrap" style={{ gap: 8 }}>
          <div className="row wrap" style={{ gap: 8 }}>
            <label className="row" style={{ gap: 4, fontSize: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={onlyIncomplete}
                onChange={(e) => setOnlyIncomplete(e.target.checked)}
              />
              僅顯示未滿 5 隻奇波
            </label>

            <select
              value={filterKiboId}
              onChange={(e) => setFilterKiboId(e.target.value)}
            >
              <option value="all">顯示全部奇波圖釘 ({visiblePins.length})</option>
              {kibos.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.dexNo} {k.name} ({k.capturedCount}/{k.targetCount})
                </option>
              ))}
            </select>
          </div>

          <div className="row wrap" style={{ gap: 6 }}>
            <button
              className={`btn btn-sm ${placeMode ? 'btn-danger' : 'btn-success'}`}
              disabled={!currentMap || kibos.length === 0}
              onClick={() => setPlaceMode(!placeMode)}
            >
              <Crosshair size={13} /> {placeMode ? '結束標記模式' : '+ 在地圖上標記奇波出沒點'}
            </button>
            {placeMode && (
              <>
                <select
                  value={placeKiboId}
                  onChange={(e) => setPlaceKiboId(e.target.value)}
                >
                  {kibos.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.dexNo} {k.name}
                    </option>
                  ))}
                </select>
                <input
                  value={placeNote}
                  onChange={(e) => setPlaceNote(e.target.value)}
                  placeholder="點位備註（例：傳送點北側河岸）"
                  style={{ width: 170 }}
                />
              </>
            )}
          </div>
        </div>
      </div>

      {/* 若正在篩選單一奇波且有遊戲內「棲息地」分頁截圖，直接並列顯示！ */}
      {focusedKibo && (focusedKibo.habitatImageDataUrl || focusedKibo.region || focusedKibo.habitatDetails) && (
        <div
          className="card row-between wrap"
          style={{
            borderColor: 'rgba(56, 189, 248, 0.45)',
            background: 'rgba(14, 165, 233, 0.1)',
          }}
        >
          <div className="row" style={{ gap: 10 }}>
            {focusedKibo.imageDataUrl && (
              <img
                src={focusedKibo.imageDataUrl}
                alt={focusedKibo.name}
                style={{
                  width: 52,
                  height: 52,
                  objectFit: 'cover',
                  borderRadius: 10,
                  border: '1px solid rgba(56, 189, 248, 0.5)',
                }}
              />
            )}
            <div>
              <div style={{ fontWeight: 800, fontSize: 13.5 }}>
                {focusedKibo.dexNo} {focusedKibo.name} — 遊戲內棲息地紀錄
              </div>
              <div style={{ fontSize: 12, color: '#bae6fd' }}>
                📍 地區：{focusedKibo.region || '尚未填寫'}
              </div>
              {focusedKibo.habitatDetails && (
                <div className="muted" style={{ fontSize: 11.5 }}>
                  {focusedKibo.habitatDetails}
                </div>
              )}
            </div>
          </div>
          {focusedKibo.habitatImageDataUrl && (
            <img
              src={focusedKibo.habitatImageDataUrl}
              alt="棲息地截圖"
              onClick={() => setPreviewHabitatImg(focusedKibo.habitatImageDataUrl || null)}
              style={{
                height: 76,
                borderRadius: 8,
                cursor: 'pointer',
                border: '1px solid rgba(253, 224, 71, 0.55)',
              }}
              title="點擊放大遊戲內棲息地分頁截圖"
            />
          )}
        </div>
      )}

      {/* 主互動地圖畫布 */}
      {!currentMap ? (
        <div className="card col" style={{ alignItems: 'center', textAlign: 'center', padding: 34 }}>
          <MapIcon size={34} color="#38bdf8" />
          <div style={{ fontWeight: 800, fontSize: 14.5 }}>尚未建立大世界／區域地圖底圖</div>
          <div className="muted" style={{ fontSize: 12, maxWidth: 460 }}>
            打開遊戲內大世界地圖按「<strong>一鍵擷取遊戲地圖</strong>」，或上傳地圖截圖，就能直接在地圖上用奇波縮圖標記出沒點，並篩選「僅顯示未滿 5 隻奇波」！
          </div>
          <div className="row" style={{ gap: 8, marginTop: 4 }}>
            <button className="btn btn-primary" onClick={handleCaptureGameMap}>
              <Camera size={14} /> 一鍵擷取遊戲地圖
            </button>
            <button className="btn btn-secondary" onClick={() => fileInputRef.current?.click()}>
              <Upload size={14} /> 上傳地圖截圖
            </button>
            <button className="btn btn-secondary" onClick={() => createNewMap(undefined, '普羅米利亞地圖')}>
              先建空白星圖畫布
            </button>
          </div>
        </div>
      ) : (
        <div
          className="card"
          style={{
            padding: 8,
            overflow: 'auto',
            maxHeight: 450,
            background: '#060c1b',
            position: 'relative',
          }}
        >
          <div
            ref={mapStageRef}
            onClick={handleMapClick}
            style={{
              position: 'relative',
              width: `${zoom * 100}%`,
              aspectRatio: '16 / 9',
              margin: '0 auto',
              borderRadius: 8,
              overflow: 'hidden',
              cursor: placeMode ? 'crosshair' : 'default',
              background: currentMap.imageDataUrl
                ? '#020617'
                : 'radial-gradient(circle at 50% 50%, rgba(56, 189, 248, 0.16), transparent 60%), linear-gradient(rgba(56,189,248,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(56,189,248,0.08) 1px, transparent 1px), #071226',
              backgroundSize: currentMap.imageDataUrl ? undefined : '100% 100%, 40px 40px, 40px 40px, 100% 100%',
              border: placeMode
                ? '2px dashed #34d399'
                : '1px solid rgba(56, 189, 248, 0.35)',
            }}
          >
            {currentMap.imageDataUrl && (
              <img
                src={currentMap.imageDataUrl}
                alt={currentMap.name}
                draggable={false}
                style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
              />
            )}

            {/* 地圖上的奇波棲息地縮圖圖釘 */}
            {visiblePins.map((pin) => {
              const k = kiboById.get(pin.kiboId);
              if (!k) return null;
              const remain = Math.max(0, k.targetCount - k.capturedCount);
              const isDone = remain === 0;
              const isSelected = selectedPinId === pin.id;

              return (
                <button
                  key={pin.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedPinId(isSelected ? null : pin.id);
                  }}
                  style={{
                    position: 'absolute',
                    left: `${pin.x * 100}%`,
                    top: `${pin.y * 100}%`,
                    transform: `translate(-50%, -50%) scale(${isSelected ? 1.18 : 1})`,
                    width: 40,
                    height: 40,
                    borderRadius: '50%',
                    border: isDone
                      ? '2.5px solid #34d399'
                      : isSelected
                      ? '2.5px solid #fde047'
                      : '2.5px solid #fb7185',
                    background: '#0f172a',
                    boxShadow: '0 4px 14px rgba(0,0,0,0.65)',
                    padding: 0,
                    overflow: 'visible',
                    zIndex: isSelected ? 25 : 10,
                    transition: 'transform 0.14s ease',
                  }}
                  title={`${k.dexNo} ${k.name} (${k.capturedCount}/${k.targetCount})${
                    pin.note ? ` - ${pin.note}` : ''
                  }`}
                >
                  {k.imageDataUrl ? (
                    <img
                      src={k.imageDataUrl}
                      alt={k.name}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        borderRadius: '50%',
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: '100%',
                        height: '100%',
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 11,
                        fontWeight: 800,
                        color: '#e0f2fe',
                      }}
                    >
                      {k.name.slice(0, 2)}
                    </div>
                  )}

                  {/* 右下角剩餘隻數小徽章 */}
                  <span
                    style={{
                      position: 'absolute',
                      right: -6,
                      bottom: -5,
                      fontSize: 10,
                      fontWeight: 800,
                      padding: '1px 5px',
                      borderRadius: 99,
                      background: isDone ? '#10b981' : '#e11d48',
                      color: '#fff',
                      border: '1.5px solid #0f172a',
                      lineHeight: 1.2,
                    }}
                  >
                    {isDone ? '✓' : `-${remain}`}
                  </span>

                  {/* 底部奇波名稱小標籤 */}
                  <span
                    style={{
                      position: 'absolute',
                      left: '50%',
                      top: '104%',
                      transform: 'translateX(-50%)',
                      whiteSpace: 'nowrap',
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '1px 5px',
                      borderRadius: 4,
                      background: 'rgba(2, 6, 23, 0.85)',
                      color: '#f8fafc',
                      pointerEvents: 'none',
                    }}
                  >
                    {k.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 點擊圖釘後的詳情操作卡 */}
      {selectedPin && (() => {
        const k = kiboById.get(selectedPin.kiboId);
        if (!k) return null;
        const remain = Math.max(0, k.targetCount - k.capturedCount);
        return (
          <div
            className="card row-between wrap"
            style={{ borderColor: 'rgba(253, 224, 71, 0.55)' }}
          >
            <div className="row" style={{ gap: 10 }}>
              {k.imageDataUrl && (
                <img
                  src={k.imageDataUrl}
                  alt={k.name}
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 10,
                    objectFit: 'cover',
                    border: '1px solid rgba(56, 189, 248, 0.5)',
                  }}
                />
              )}
              <div>
                <div className="row" style={{ gap: 6 }}>
                  <MapPin size={14} color="#fb7185" />
                  <strong style={{ fontSize: 14 }}>
                    {k.dexNo} {k.name}
                  </strong>
                  <span className={`tag ${remain === 0 ? 'tag-emerald' : 'tag-rose'}`}>
                    {remain === 0
                      ? `已滿 ${k.targetCount} 隻`
                      : `${k.capturedCount}/${k.targetCount}（還差 ${remain} 隻）`}
                  </span>
                </div>
                <div className="muted" style={{ fontSize: 11.5 }}>
                  棲息地：
                  {k.region ||
                    (() => {
                      const ref = lookupCommunityHabitat(k.dexNo, k.name);
                      return ref ? `${ref.region}・${ref.subArea}（公開參考）` : '未填寫';
                    })()}
                  {selectedPin.note ? `・點位備註：${selectedPin.note}` : ''}
                </div>
              </div>
            </div>
            <div className="row" style={{ gap: 6 }}>
              {k.habitatImageDataUrl && (
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => setPreviewHabitatImg(k.habitatImageDataUrl || null)}
                >
                  🗺️ 遊戲棲息地原圖
                </button>
              )}
              <button
                className="btn btn-success btn-sm"
                onClick={() => onIncrementKibo(k.id, 1)}
              >
                <Check size={13} /> 剛抓到 +1
              </button>
              <button
                className="btn btn-danger btn-sm"
                onClick={() => {
                  onChangePins(pins.filter((p) => p.id !== selectedPin.id));
                  setSelectedPinId(null);
                  onToast('已移除此地圖標記點');
                }}
              >
                <Trash2 size={12} /> 刪除此點
              </button>
            </div>
          </div>
        );
      })()}

      {/* 放大檢視遊戲內棲息地原圖 Lightbox */}
      {previewHabitatImg && (
        <div className="modal-backdrop" onClick={() => setPreviewHabitatImg(null)}>
          <div
            className="modal-box col"
            style={{ maxWidth: 820 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="row-between">
              <strong>遊戲內「棲息地」分頁截圖</strong>
              <button className="btn btn-secondary btn-sm" onClick={() => setPreviewHabitatImg(null)}>
                關閉
              </button>
            </div>
            <img
              src={previewHabitatImg}
              alt="棲息地原圖"
              style={{ width: '100%', borderRadius: 8 }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
