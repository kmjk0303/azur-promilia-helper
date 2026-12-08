import React from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Sparkles,
  Target,
  Zap,
  ArrowRight,
  Plus,
} from 'lucide-react';
import { AppData, TabKey } from '../types';
import { computeLiveStamina, formatDurationMinutes } from '../utils/calculations';
import { ElementBadge } from './ElementBadge';
import { KiboAvatar } from './KiboAvatar';

interface DashboardTabProps {
  data: AppData;
  nowMs: number;
  onNavigate: (tab: TabKey) => void;
  onQuickCapture: () => void;
  onStartLiveScan: (mode: 'dex' | 'cabin') => void;
  onIncrementKibo: (id: string, delta: number) => void;
  onToggleTodo: (id: string) => void;
  onUpdateStamina: (current: number) => void;
  onAutoScanStamina?: () => Promise<void> | void;
}

export const DashboardTab: React.FC<DashboardTabProps> = ({
  data,
  nowMs,
  onNavigate,
  onQuickCapture,
  onStartLiveScan,
  onIncrementKibo,
  onToggleTodo,
  onUpdateStamina,
  onAutoScanStamina,
}) => {
  const staminaInfo = computeLiveStamina(data.stamina, nowMs);
  const incompleteKibos = data.kibos.filter((k) => k.capturedCount < k.targetCount);
  const completedKibos = data.kibos.length - incompleteKibos.length;
  const totalMissingCaptures = incompleteKibos.reduce(
    (sum, k) => sum + Math.max(0, k.targetCount - k.capturedCount),
    0
  );

  // 優先顯示最接近滿 5 隻或 T0 的未完成奇波
  const priorityKibos = [...incompleteKibos]
    .sort((a, b) => {
      const remA = a.targetCount - a.capturedCount;
      const remB = b.targetCount - b.capturedCount;
      if (remA !== remB) return remA - remB;
      return a.dexNo.localeCompare(b.dexNo);
    })
    .slice(0, 6);

  const doneTodos = data.todos.filter((t) => t.completed).length;
  const limitedPullsAvailable =
    Math.floor(data.gacha.starStones / 160) + data.gacha.limitedTickets;
  const limitedToPity = Math.max(0, 90 - data.gacha.pity.limited);

  return (
    <div className="col">
      {/* 頂部核心狀態摘要 */}
      <div className="grid-4">
        <div className="card">
          <div className="row-between">
            <span className="muted" style={{ fontSize: 11.5 }}>
              星原體力（即時）
            </span>
            <Zap size={15} color="#38bdf8" />
          </div>
          <div className="row" style={{ alignItems: 'baseline', marginTop: 4 }}>
            <span className="stat-value" style={{ color: staminaInfo.isFull ? '#fb7185' : '#38bdf8' }}>
              {staminaInfo.liveCurrent}
            </span>
            <span className="muted">/ {staminaInfo.max}</span>
          </div>
          <div className="progress-track" style={{ margin: '7px 0' }}>
            <div
              className={`progress-fill ${staminaInfo.isFull ? 'warn' : ''}`}
              style={{ width: `${Math.min(100, (staminaInfo.liveCurrent / staminaInfo.max) * 100)}%` }}
            />
          </div>
          <div className="row-between" style={{ fontSize: 11 }}>
            <span className="muted">回滿：{staminaInfo.fullAtText}</span>
            <div className="row" style={{ gap: 4 }}>
              {onAutoScanStamina && (
                <button
                  className="btn btn-primary btn-sm"
                  style={{ padding: '2px 6px', fontSize: 10.5 }}
                  title="從遊戲視窗背景自動辨識右上角體力（支援 WGC / DWM）"
                  onClick={() => onAutoScanStamina()}
                >
                  ⚡ 辨識
                </button>
              )}
              <button
                className="btn btn-secondary btn-sm"
                style={{ padding: '2px 6px', fontSize: 10.5 }}
                onClick={() => onUpdateStamina(Math.max(0, staminaInfo.liveCurrent - 40))}
              >
                -40 體
              </button>
            </div>
          </div>
        </div>

        <div
          className="card"
          style={{ cursor: 'pointer', borderColor: 'rgba(251, 113, 133, 0.4)' }}
          onClick={() => onNavigate('kibo')}
        >
          <div className="row-between">
            <span className="muted" style={{ fontSize: 11.5 }}>
              奇波未滿 5 隻
            </span>
            <Target size={15} color="#fb7185" />
          </div>
          <div className="row" style={{ alignItems: 'baseline', marginTop: 4 }}>
            <span className="stat-value" style={{ color: '#fda4af' }}>
              {incompleteKibos.length}
            </span>
            <span className="muted">種待補（共缺 {totalMissingCaptures} 隻）</span>
          </div>
          <div className="progress-track" style={{ margin: '7px 0' }}>
            <div
              className="progress-fill done"
              style={{
                width: `${data.kibos.length ? (completedKibos / data.kibos.length) * 100 : 0}%`,
              }}
            />
          </div>
          <div className="row-between" style={{ fontSize: 11 }}>
            <span className="muted">
              已滿5隻：{completedKibos} / {data.kibos.length}
            </span>
            <span style={{ color: '#38bdf8' }}>前往追蹤 →</span>
          </div>
        </div>

        <div className="card" style={{ cursor: 'pointer' }} onClick={() => onNavigate('gacha')}>
          <div className="row-between">
            <span className="muted" style={{ fontSize: 11.5 }}>
              限定池保底水位
            </span>
            <Sparkles size={15} color="#fde047" />
          </div>
          <div className="row" style={{ alignItems: 'baseline', marginTop: 4 }}>
            <span className="stat-value" style={{ color: '#fde047' }}>
              {data.gacha.pity.limited}
            </span>
            <span className="muted">/ 90 抽</span>
          </div>
          <div className="progress-track" style={{ margin: '7px 0' }}>
            <div
              className="progress-fill"
              style={{ width: `${Math.min(100, (data.gacha.pity.limited / 90) * 100)}%` }}
            />
          </div>
          <div className="row-between" style={{ fontSize: 11 }}>
            <span className="muted">
              {data.gacha.pity.limitedGuaranteed ? '大保底必UP' : '小保底'}・距保底 {limitedToPity} 抽
            </span>
            <span style={{ color: '#fde047' }}>可抽 {limitedPullsAvailable}</span>
          </div>
        </div>

        <div className="card" style={{ cursor: 'pointer' }} onClick={() => onNavigate('planner')}>
          <div className="row-between">
            <span className="muted" style={{ fontSize: 11.5 }}>
              日常 / 家園待辦
            </span>
            <CheckCircle2 size={15} color="#34d399" />
          </div>
          <div className="row" style={{ alignItems: 'baseline', marginTop: 4 }}>
            <span className="stat-value" style={{ color: '#34d399' }}>
              {doneTodos}
            </span>
            <span className="muted">/ {data.todos.length} 項</span>
          </div>
          <div className="progress-track" style={{ margin: '7px 0' }}>
            <div
              className="progress-fill done"
              style={{
                width: `${data.todos.length ? (doneTodos / data.todos.length) * 100 : 0}%`,
              }}
            />
          </div>
          <div className="row-between" style={{ fontSize: 11 }}>
            <span className="muted">
              回滿耗時：{formatDurationMinutes(staminaInfo.totalMinutesToFull)}
            </span>
            <span style={{ color: '#34d399' }}>管理規劃 →</span>
          </div>
        </div>
      </div>

      {/* 精簡單行快捷掃描列 */}
      <div
        className="card row-between wrap"
        style={{
          padding: '10px 14px',
          background: 'linear-gradient(90deg, rgba(14, 165, 233, 0.1), rgba(99, 102, 241, 0.08))',
          borderColor: 'rgba(56, 189, 248, 0.24)',
        }}
      >
        <div className="row" style={{ gap: 8 }}>
          <Camera size={15} color="#38bdf8" />
          <span style={{ fontWeight: 700, fontSize: 12.5 }}>快速掃描</span>
          <span className="muted" style={{ fontSize: 11.5 }}>
            一鍵自動同步圖志與奇波小屋
          </span>
        </div>
        <div className="row wrap" style={{ gap: 6 }}>
          <button className="btn btn-primary btn-sm" onClick={() => onStartLiveScan('dex')}>
            連掃圖志
          </button>
          <button className="btn btn-success btn-sm" onClick={() => onStartLiveScan('cabin')}>
            連掃小屋
          </button>
          <button className="btn btn-secondary btn-sm" onClick={onQuickCapture}>
            <Camera size={12} /> 單張抓圖
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('ocr')}>
            完整面板 <ArrowRight size={12} />
          </button>
        </div>
      </div>

      {/* 下半部雙欄：優先補抓奇波 + 快速待辦與孵化倒數 */}
      <div className="grid-2">
        <div className="card">
          <div className="row-between" style={{ marginBottom: 10 }}>
            <div className="card-title" style={{ marginBottom: 0 }}>
              <Target size={15} color="#fb7185" />
              奇波「未滿 5 隻」優先補抓清單
            </div>
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('kibo')}>
              查看全部未滿 ({incompleteKibos.length})
            </button>
          </div>
          {data.kibos.length === 0 ? (
            <div className="muted" style={{ padding: '20px 0', textAlign: 'center' }}>
              尚未建立奇波資料。可點右上角前往新增、匯入 JSON，或用「抓圖辨識」自動擷取建立！
            </div>
          ) : priorityKibos.length === 0 ? (
            <div className="muted" style={{ padding: '20px 0', textAlign: 'center' }}>
              太強了！目前圖鑑內所有奇波都已捕獲滿 5 隻！
            </div>
          ) : (
            <div className="col" style={{ gap: 7 }}>
              {priorityKibos.map((k) => {
                const remain = Math.max(0, k.targetCount - k.capturedCount);
                return (
                  <div
                    key={k.id}
                    className="row-between"
                    style={{
                      padding: '7px 9px',
                      background: 'rgba(15, 23, 42, 0.6)',
                      borderRadius: 8,
                      border: '1px solid rgba(148, 163, 184, 0.16)',
                    }}
                  >
                    <div className="row" style={{ gap: 9 }}>
                      <KiboAvatar
                        name={k.name}
                        dexNo={k.dexNo}
                        imageDataUrl={k.imageDataUrl}
                        element={k.elements[0]}
                        size={40}
                        isSilhouette={k.capturedCount === 0}
                      />
                      <div className="col" style={{ gap: 3 }}>
                        <div className="row" style={{ gap: 6 }}>
                          <span style={{ fontWeight: 700 }}>{k.name}</span>
                          {k.elements.map((el) => (
                            <ElementBadge key={el} element={el} />
                          ))}
                          <span className="muted" style={{ fontSize: 11 }}>
                            {k.region ? `📍${k.region}` : ''}
                          </span>
                        </div>
                        <div className="row" style={{ gap: 8 }}>
                          <div className="progress-track" style={{ width: 110, height: 5 }}>
                            <div
                              className="progress-fill"
                              style={{ width: `${Math.min(100, (k.capturedCount / Math.max(1, k.targetCount)) * 100)}%` }}
                            />
                          </div>
                          <span className="tag tag-rose" style={{ fontSize: 10.5 }}>
                            {k.capturedCount}/{k.targetCount}（還差 {remain} 隻）
                          </span>
                        </div>
                      </div>
                    </div>
                    <button
                      className="btn btn-success btn-sm"
                      onClick={() => onIncrementKibo(k.id, 1)}
                      title="剛抓到 1 隻！"
                    >
                      <Plus size={12} /> 抓 +1
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="col">
          <div className="card">
            <div className="row-between" style={{ marginBottom: 8 }}>
              <div className="card-title" style={{ marginBottom: 0 }}>
                <CheckCircle2 size={15} color="#34d399" />
                今日待辦快勾
              </div>
              <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('planner')}>
                管理清單
              </button>
            </div>
            <div className="col" style={{ gap: 6 }}>
              {data.todos.length === 0 ? (
                <div className="muted" style={{ fontSize: 12 }}>
                  尚未新增待辦項目（可於「養成與體力日常」新增）
                </div>
              ) : (
                data.todos.slice(0, 5).map((t) => (
                  <label
                    key={t.id}
                    className="row"
                    style={{
                      cursor: 'pointer',
                      padding: '5px 8px',
                      borderRadius: 7,
                      background: t.completed ? 'rgba(16, 185, 129, 0.1)' : 'rgba(15, 23, 42, 0.5)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={t.completed}
                      onChange={() => onToggleTodo(t.id)}
                    />
                    <span className="tag" style={{ fontSize: 10 }}>
                      {t.category}
                    </span>
                    <span
                      style={{
                        textDecoration: t.completed ? 'line-through' : 'none',
                        color: t.completed ? '#64748b' : '#f1f5f9',
                        fontSize: 12,
                      }}
                    >
                      {t.title}
                    </span>
                  </label>
                ))
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-title" style={{ marginBottom: 8 }}>
              <Clock size={15} color="#fde047" />
              奇波蛋孵化監控
            </div>
            {data.hatchTasks.length === 0 ? (
              <div className="muted" style={{ fontSize: 12 }}>
                目前沒有進行中的孵化排程（可於「奇波追蹤」新增）
              </div>
            ) : (
              <div className="col" style={{ gap: 6 }}>
                {data.hatchTasks.map((h) => {
                  const endAt = h.startedAt + h.durationMinutes * 60000;
                  const remMin = Math.max(0, Math.ceil((endAt - nowMs) / 60000));
                  const pct = Math.min(
                    100,
                    Math.max(0, ((nowMs - h.startedAt) / (h.durationMinutes * 60000)) * 100)
                  );
                  return (
                    <div key={h.id} style={{ fontSize: 12 }}>
                      <div className="row-between" style={{ marginBottom: 3 }}>
                        <div className="row" style={{ gap: 6 }}>
                          <ElementBadge element={h.element} />
                          <span style={{ fontWeight: 600 }}>{h.eggName}</span>
                        </div>
                        <span style={{ color: remMin === 0 ? '#34d399' : '#fde047', fontWeight: 600 }}>
                          {remMin === 0 ? '可領取！' : `剩 ${formatDurationMinutes(remMin)}`}
                        </span>
                      </div>
                      <div className="progress-track" style={{ height: 5 }}>
                        <div
                          className={`progress-fill ${remMin === 0 ? 'done' : ''}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
