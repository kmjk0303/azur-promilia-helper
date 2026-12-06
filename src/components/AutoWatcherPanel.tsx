import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  Clock,
  Eye,
  Home,
  Moon,
  Play,
  Radio,
  Square,
  X,
} from 'lucide-react';
import { AutoWatcherConfig, AutoWatcherState } from '../hooks/useAutoGameWatcher';
import { BgInputMode } from '../utils/homesteadAuto';
import { LiveScanMode } from './LiveDexScannerPanel';

interface AutoWatcherPanelProps {
  open: boolean;
  onClose: () => void;
  config: AutoWatcherConfig;
  state: AutoWatcherState;
  onUpdateConfig: (patch: Partial<AutoWatcherConfig>) => void;
  onToggleWatcher: () => void;
  onClearAlert: () => void;
  onTestBgCapture: () => void;
  onTriggerHomestead: () => void;
  onStopHomestead: () => void;
  onStartLiveScan: (mode: LiveScanMode) => void;
}

export const AutoWatcherPanel: React.FC<AutoWatcherPanelProps> = ({
  open,
  onClose,
  config,
  state,
  onUpdateConfig,
  onToggleWatcher,
  onClearAlert,
  onTestBgCapture,
  onTriggerHomestead,
  onStopHomestead,
  onStartLiveScan,
}) => {
  const [panelTab, setPanelTab] = useState<'watch' | 'homestead' | 'logs'>('watch');

  if (!open) return null;

  const nextMinLeft =
    state.homesteadNextRunAt != null
      ? Math.max(1, Math.ceil((state.homesteadNextRunAt - Date.now()) / 60_000))
      : null;

  return (
    <div
      className="no-drag"
      style={{
        position: 'fixed',
        top: 44,
        right: 14,
        width: 396,
        maxWidth: 'calc(100vw - 28px)',
        maxHeight: 'calc(100vh - 64px)',
        overflowY: 'auto',
        zIndex: 90,
        background: 'rgba(11, 17, 31, 0.97)',
        border: state.running
          ? '1px solid rgba(52, 211, 153, 0.55)'
          : '1px solid rgba(148, 163, 184, 0.28)',
        borderRadius: 12,
        padding: 13,
        boxShadow: '0 18px 42px rgba(0, 0, 0, 0.65)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div className="row-between">
        <div className="row" style={{ gap: 7, fontWeight: 700, fontSize: 13.5, color: '#e0f2fe' }}>
          <Radio size={15} color={state.running ? '#34d399' : '#94a3b8'} />
          背景自動監看中心
        </div>
        <button className="icon-btn" onClick={onClose} title="收起面板">
          <X size={13} />
        </button>
      </div>

      {/* 目前監看狀態與開關 */}
      <div
        className="sub-card col"
        style={{
          gap: 6,
          background: state.running
            ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.14), rgba(14, 165, 233, 0.1))'
            : undefined,
          borderColor: state.running ? 'rgba(52, 211, 153, 0.42)' : undefined,
        }}
      >
        <div className="row-between">
          <div className="col" style={{ gap: 2 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: state.running ? '#6ee7b7' : '#cbd5e1' }}>
              {state.starting
                ? '⏳ 正在啟動背景擷取...'
                : state.running
                ? `🟢 監看中 · ${state.currentPageLabel}`
                : '⚪ 背景監看已暫停'}
            </div>
            <div className="muted" style={{ fontSize: 11 }}>
              {state.running
                ? `${
                    state.captureChannel === 'bg_wgc'
                      ? '⚡ WGC GPU 擷取'
                      : state.captureChannel === 'bg_printwindow'
                      ? '🌙 DWM 視窗擷取'
                      : `🖥️ ${state.sourceLabel || 'DXGI'}`
                  } · 已同步 ${state.autoSyncedCount} 筆`
                : '遊戲在前景或背景（勿最小化）皆可自動同步'}
            </div>
          </div>
          <button
            className={`btn btn-sm ${state.running ? 'btn-danger' : 'btn-success'}`}
            disabled={state.starting}
            onClick={onToggleWatcher}
          >
            {state.running ? (
              <>
                <Square size={12} /> 停止
              </>
            ) : (
              <>
                <Play size={12} /> 開啟
              </>
            )}
          </button>
        </div>

        {state.error && (
          <div style={{ fontSize: 11, color: '#fda4af' }}>⚠️ {state.error}</div>
        )}
      </div>

      {state.alertBanner && (
        <div
          className="sub-card row-between"
          style={{
            padding: '8px 10px',
            background: 'rgba(225, 29, 72, 0.24)',
            borderColor: 'rgba(251, 113, 133, 0.78)',
            fontSize: 12,
            fontWeight: 700,
            color: '#ffe4e6',
          }}
        >
          <span className="row" style={{ gap: 6 }}>
            <AlertTriangle size={14} color="#fde047" /> {state.alertBanner}
          </span>
          <button className="btn btn-secondary btn-sm" onClick={onClearAlert}>
            已鎖定
          </button>
        </div>
      )}

      {/* 三分頁切換，清爽免捲動 */}
      <div className="seg-tabs" style={{ width: '100%', justifyContent: 'space-between' }}>
        <button
          className={`seg-tab seg-tab-sm ${panelTab === 'watch' ? 'active' : ''}`}
          style={{ flex: 1, justifyContent: 'center' }}
          onClick={() => setPanelTab('watch')}
        >
          <Eye size={12} /> 監看設定
        </button>
        <button
          className={`seg-tab seg-tab-sm ${panelTab === 'homestead' ? 'active' : ''}`}
          style={{ flex: 1, justifyContent: 'center' }}
          onClick={() => setPanelTab('homestead')}
        >
          <Home size={12} /> 家園收菜
        </button>
        <button
          className={`seg-tab seg-tab-sm ${panelTab === 'logs' ? 'active' : ''}`}
          style={{ flex: 1, justifyContent: 'center' }}
          onClick={() => setPanelTab('logs')}
        >
          <Activity size={12} /> 紀錄 ({state.logs.length})
        </button>
      </div>

      {/* Tab 1：監看開關 */}
      {panelTab === 'watch' && (
        <div className="col" style={{ gap: 8, fontSize: 12 }}>
          <div className="sub-card col" style={{ gap: 6 }}>
            <span className="section-label">自動同步項目</span>
            <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.syncDex}
                onChange={(e) => onUpdateConfig({ syncDex: e.target.checked })}
              />
              星臨圖志：自動收錄捕獲數與立繪
            </label>
            <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.syncCabin}
                onChange={(e) => onUpdateConfig({ syncCabin: e.target.checked })}
              />
              奇波小屋：自動記六維潛能與紅字警報
            </label>
            <div className="row-between wrap" style={{ gap: 8, paddingLeft: 18, fontSize: 11.5 }}>
              <div className="row wrap" style={{ gap: 10 }}>
                <label className="row" style={{ gap: 5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={config.autoLockGem}
                    onChange={(e) => onUpdateConfig({ autoLockGem: e.target.checked })}
                  />
                  🔒 {config.alertMinGrade === 'SSS' ? '僅 SSS' : `${config.alertMinGrade}+`} 自動鎖
                </label>
                <label className="row" style={{ gap: 5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={config.autoLockRare}
                    onChange={(e) => onUpdateConfig({ autoLockRare: e.target.checked })}
                  />
                  ✨ 稀有種自動鎖
                </label>
              </div>
              <div className="seg-tabs" style={{ padding: 2 }} title="選擇自動上鎖與警報的潛能等級">
                {(['S', 'SS', 'SSS'] as const).map((g) => (
                  <button
                    key={g}
                    className={`seg-tab ${config.alertMinGrade === g ? 'active' : ''}`}
                    style={{
                      padding: '1px 7px',
                      fontSize: 10.5,
                      color:
                        config.alertMinGrade === g
                          ? g === 'SSS'
                            ? '#fda4af'
                            : g === 'SS'
                            ? '#d8b4fe'
                            : '#fde047'
                          : undefined,
                    }}
                    onClick={() => onUpdateConfig({ alertMinGrade: g })}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>
            <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.syncStamina}
                onChange={(e) => onUpdateConfig({ syncStamina: e.target.checked })}
              />
              ⚡ 自動辨識右上角星原體力
            </label>
            <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.autoMapOverlay}
                onChange={(e) => onUpdateConfig({ autoMapOverlay: e.target.checked })}
              />
              🗺️ 開大地圖自動彈出未捕獲標記層
            </label>
          </div>

          <div className="sub-card col" style={{ gap: 6 }}>
            <span className="section-label">擷取與啟動</span>
            <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.autoStartOnLaunch}
                onChange={(e) => onUpdateConfig({ autoStartOnLaunch: e.target.checked })}
              />
              啟動小助手時自動開啟監看
            </label>
            <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.bgWindowCapture}
                onChange={(e) => onUpdateConfig({ bgWindowCapture: e.target.checked })}
              />
              <Moon size={12} color="#fde047" />
              遊戲在背景時持續擷取 (WGC / DWM)
            </label>
            <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.excludeSelfFromCapture}
                onChange={(e) => onUpdateConfig({ excludeSelfFromCapture: e.target.checked })}
              />
              截圖時隱藏小助手視窗（不遮擋遊戲）
            </label>
            <div className="row-between" style={{ paddingTop: 4, fontSize: 11.5 }}>
              <label className="row" style={{ gap: 5 }}>
                <span className="muted">監看頻率</span>
                <select
                  value={config.pollIntervalMs}
                  onChange={(e) => onUpdateConfig({ pollIntervalMs: Number(e.target.value) || 900 })}
                  style={{ fontSize: 11, padding: '2px 6px' }}
                >
                  <option value={600}>0.6 秒</option>
                  <option value={900}>0.9 秒（推薦）</option>
                  <option value={1500}>1.5 秒（省電）</option>
                </select>
              </label>
              <span className="muted" style={{ fontSize: 11 }}>
                鎖定／警報：{config.alertMinGrade === 'SSS' ? '僅 SSS' : `≥ ${config.alertMinGrade}`}
              </span>
            </div>
          </div>

          <div className="row" style={{ gap: 6 }}>
            <button
              className="btn btn-primary btn-sm"
              style={{ flex: 1 }}
              onClick={() => {
                onClose();
                onStartLiveScan('dex');
              }}
            >
              <Bot size={12} /> 自動連掃圖志
            </button>
            <button
              className="btn btn-success btn-sm"
              style={{ flex: 1 }}
              onClick={() => {
                onClose();
                onStartLiveScan('cabin');
              }}
            >
              <Bot size={12} /> 自動連掃小屋
            </button>
          </div>
        </div>
      )}

      {/* Tab 2：家園自動收菜 */}
      {panelTab === 'homestead' && (
        <div className="sub-card col" style={{ gap: 8, fontSize: 12 }}>
          <div className="row-between">
            <span className="row" style={{ gap: 5, fontWeight: 700, color: '#6ee7b7' }}>
              <Home size={13} /> 中樞一鍵領取／派遣
            </span>
            <div className="row" style={{ gap: 5 }}>
              <button
                className="btn btn-secondary btn-sm"
                onClick={onTestBgCapture}
                title="測試背景視窗擷取畫面"
              >
                測擷取
              </button>
              {!state.homesteadRunning ? (
                <button className="btn btn-success btn-sm" onClick={onTriggerHomestead}>
                  立即收菜
                </button>
              ) : (
                <button className="btn btn-danger btn-sm" onClick={onStopHomestead}>
                  停止
                </button>
              )}
            </div>
          </div>

          <div className="row-between wrap" style={{ gap: 6 }}>
            <label className="row" style={{ gap: 5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.homesteadScheduleEnabled}
                onChange={(e) => onUpdateConfig({ homesteadScheduleEnabled: e.target.checked })}
              />
              <Clock size={12} color="#34d399" /> 定時自動收菜
            </label>
            <div className="row" style={{ gap: 5 }}>
              <select
                value={config.homesteadIntervalMin}
                onChange={(e) =>
                  onUpdateConfig({ homesteadIntervalMin: Number(e.target.value) || 30 })
                }
                style={{ fontSize: 11, padding: '2px 6px' }}
              >
                <option value={5}>每 5 分鐘</option>
                <option value={15}>每 15 分鐘</option>
                <option value={30}>每 30 分鐘</option>
                <option value={60}>每 60 分鐘</option>
              </select>
              {nextMinLeft !== null && (
                <span className="tag tag-emerald" style={{ fontSize: 10 }}>
                  約 {nextMinLeft} 分後
                </span>
              )}
            </div>
          </div>

          <div className="col" style={{ gap: 6 }}>
            <select
              value={config.homesteadInputMode}
              onChange={(e) =>
                onUpdateConfig({ homesteadInputMode: e.target.value as BgInputMode })
              }
              style={{ fontSize: 11.5, padding: '4px 7px', width: '100%' }}
            >
              <option value="seize">Seize 快切收菜＋完畢切回原視窗（最穩）</option>
              <option value="postmsg_cursor">背景點擊（不切視窗・游標瞬歸）</option>
            </select>
            {config.homesteadInputMode === 'seize' && (
              <label className="row" style={{ gap: 5, cursor: 'pointer', fontSize: 11.5 }}>
                <input
                  type="checkbox"
                  checked={config.homesteadRestoreFocus}
                  onChange={(e) => onUpdateConfig({ homesteadRestoreFocus: e.target.checked })}
                />
                收菜完畢自動切回原本視窗
              </label>
            )}
            <input
              type="text"
              value={config.homesteadCustomKeywords}
              onChange={(e) => onUpdateConfig({ homesteadCustomKeywords: e.target.value })}
              placeholder="自訂額外按鈕文字（選填，逗號分隔）"
              style={{ fontSize: 11.5, padding: '4px 8px' }}
            />
          </div>

          {state.bgPreviewUrl && (
            <img
              src={state.bgPreviewUrl}
              alt="背景視窗擷取預覽"
              style={{
                width: '100%',
                maxHeight: 120,
                objectFit: 'contain',
                borderRadius: 6,
                border: '1px solid rgba(52, 211, 153, 0.35)',
                background: '#020617',
              }}
            />
          )}
        </div>
      )}

      {/* Tab 3：即時自動化紀錄 */}
      {panelTab === 'logs' && (
        <div className="col" style={{ gap: 6 }}>
          {state.logs.length === 0 ? (
            <div className="sub-card muted" style={{ fontSize: 11.5, textAlign: 'center', padding: '20px 10px' }}>
              尚無事件紀錄 — 開啟監看後在遊戲切換圖志、小屋或大地圖即自動顯示。
            </div>
          ) : (
            <div
              className="sub-card col"
              style={{
                gap: 5,
                maxHeight: 280,
                overflowY: 'auto',
              }}
            >
              {state.logs.map((log) => (
                <div
                  key={log.id}
                  style={{
                    fontSize: 11.5,
                    color:
                      log.kind === 'alert'
                        ? '#fda4af'
                        : log.kind === 'dex' || log.kind === 'habitat'
                        ? '#7dd3fc'
                        : log.kind === 'cabin'
                        ? '#d8b4fe'
                        : log.kind === 'map'
                        ? '#6ee7b7'
                        : '#cbd5e1',
                    lineHeight: 1.4,
                  }}
                >
                  <span className="muted" style={{ marginRight: 5 }}>
                    [{log.time}]
                  </span>
                  {log.text}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
