import React, { useMemo, useState } from 'react';
import {
  Backpack,
  CheckCircle2,
  Plus,
  RotateCcw,
  Trash2,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import {
  CharacterEntry,
  CharacterRole,
  ElementType,
  MaterialInventory,
  StaminaState,
  TodoItem,
} from '../types';
import {
  calculateCharacterNeeds,
  calculateDeficit,
  computeLiveStamina,
  formatDurationMinutes,
} from '../utils/calculations';
import { ElementBadge } from './ElementBadge';

interface PlannerTabProps {
  characters: CharacterEntry[];
  materials: MaterialInventory;
  stamina: StaminaState;
  todos: TodoItem[];
  nowMs: number;
  onChangeCharacters: (next: CharacterEntry[]) => void;
  onChangeMaterials: (next: MaterialInventory) => void;
  onChangeStamina: (next: StaminaState) => void;
  onAutoScanStamina?: () => Promise<void> | void;
  onChangeTodos: (next: TodoItem[]) => void;
  onToast: (msg: string) => void;
}

export const PlannerTab: React.FC<PlannerTabProps> = ({
  characters,
  materials,
  stamina,
  todos,
  nowMs,
  onChangeCharacters,
  onChangeMaterials,
  onChangeStamina,
  onAutoScanStamina,
  onChangeTodos,
  onToast,
}) => {
  const [selectedCharId, setSelectedCharId] = useState<string>(characters[0]?.id || '');
  const [newTodoTitle, setNewTodoTitle] = useState('');
  const [newTodoCat, setNewTodoCat] = useState<TodoItem['category']>('每日');

  // 快速新增角色表單
  const [showAddChar, setShowAddChar] = useState(false);
  const [newCharName, setNewCharName] = useState('');
  const [newCharEl, setNewCharEl] = useState<ElementType>('風');
  const [newCharRole, setNewCharRole] = useState<CharacterRole>('猛攻');
  const [newCharRarity, setNewCharRarity] = useState<4 | 5>(5);

  const selectedChar = useMemo(
    () => characters.find((c) => c.id === selectedCharId) || characters[0],
    [characters, selectedCharId]
  );

  const charNeed = useMemo(
    () => (selectedChar ? calculateCharacterNeeds(selectedChar) : null),
    [selectedChar]
  );
  const deficit = useMemo(
    () => (charNeed ? calculateDeficit(charNeed, materials) : null),
    [charNeed, materials]
  );

  const staminaInfo = computeLiveStamina(stamina, nowMs);

  const updateSelectedChar = (patch: Partial<CharacterEntry>) => {
    if (!selectedChar) return;
    onChangeCharacters(
      characters.map((c) => (c.id === selectedChar.id ? { ...c, ...patch } : c))
    );
  };

  const setStaminaNow = (nextCurrent: number) => {
    onChangeStamina({
      ...stamina,
      current: Math.max(0, Math.min(2000, nextCurrent)),
      updatedAt: Date.now(),
    });
  };

  const addTodo = () => {
    if (!newTodoTitle.trim()) return;
    const item: TodoItem = {
      id: `todo-${Date.now()}`,
      title: newTodoTitle.trim(),
      category: newTodoCat,
      completed: false,
    };
    onChangeTodos([...todos, item]);
    setNewTodoTitle('');
  };

  const addCharacter = () => {
    if (!newCharName.trim()) {
      onToast('請輸入角色名稱');
      return;
    }
    const created: CharacterEntry = {
      id: `char-${Date.now()}`,
      name: newCharName.trim(),
      rarity: newCharRarity,
      elements: [newCharEl],
      role: newCharRole,
      weapon: '自訂',
      tier: 'T1',
      sigilType: '自訂角色',
      owned: true,
      currentLevel: 1,
      targetLevel: 70,
      skillLevel: 1,
      targetSkillLevel: 6,
      ascension: 0,
      targetAscension: 5,
    };
    onChangeCharacters([created, ...characters]);
    setSelectedCharId(created.id);
    setNewCharName('');
    setShowAddChar(false);
    onToast(`已新增角色「${created.name}」`);
  };

  return (
    <div className="col">
      {/* 上半部：體力控制 + 日常待辦 */}
      <div className="grid-2">
        <div className="card col">
          <div className="row-between">
            <div className="card-title" style={{ marginBottom: 0 }}>
              <Zap size={15} color="#38bdf8" />
              星原體力即時監控
            </div>
            <span className="tag" style={{ color: '#bae6fd' }}>
              每 {stamina.regenMinutesPerPoint} 分回 1 點
            </span>
          </div>

          <div className="row-between" style={{ alignItems: 'baseline' }}>
            <div className="row" style={{ alignItems: 'baseline' }}>
              <span className="stat-value" style={{ color: staminaInfo.isFull ? '#fb7185' : '#38bdf8' }}>
                {staminaInfo.liveCurrent}
              </span>
              <span className="muted">/ {stamina.max}</span>
            </div>
            <div style={{ textAlign: 'right', fontSize: 12 }}>
              <div>
                回滿時間：<strong style={{ color: '#fde047' }}>{staminaInfo.fullAtText}</strong>
              </div>
              <div className="muted">
                剩餘 {formatDurationMinutes(staminaInfo.totalMinutesToFull)}
              </div>
            </div>
          </div>

          <div className="progress-track">
            <div
              className={`progress-fill ${staminaInfo.isFull ? 'warn' : ''}`}
              style={{ width: `${Math.min(100, (staminaInfo.liveCurrent / stamina.max) * 100)}%` }}
            />
          </div>

          <div className="row wrap" style={{ gap: 6 }}>
            {onAutoScanStamina && (
              <button
                className="btn btn-primary btn-sm"
                title="從遊戲視窗背景直接辨識最新體力數值"
                onClick={() => onAutoScanStamina()}
              >
                <Zap size={12} /> 自動辨識體力
              </button>
            )}
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => setStaminaNow(staminaInfo.liveCurrent - 20)}
            >
              -20
            </button>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => setStaminaNow(staminaInfo.liveCurrent - 40)}
            >
              -40 (首領/本)
            </button>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => setStaminaNow(staminaInfo.liveCurrent + 60)}
            >
              +60 (藥水)
            </button>
            <div className="row" style={{ marginLeft: 'auto', gap: 5 }}>
              <span className="muted" style={{ fontSize: 11 }}>
                校準現值：
              </span>
              <input
                type="number"
                min={0}
                max={2000}
                value={staminaInfo.liveCurrent}
                onChange={(e) => setStaminaNow(Number(e.target.value))}
                style={{ width: 64, textAlign: 'center' }}
              />
            </div>
          </div>
        </div>

        <div className="card col">
          <div className="row-between">
            <div className="card-title" style={{ marginBottom: 0 }}>
              <CheckCircle2 size={15} color="#34d399" />
              每日 / 每週 / 家園待辦
            </div>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => {
                onChangeTodos(todos.map((t) => ({ ...t, completed: false })));
                onToast('已重置全部待辦勾選狀態');
              }}
            >
              <RotateCcw size={11} /> 每日重置
            </button>
          </div>

          <div className="col" style={{ gap: 5, maxHeight: 155, overflowY: 'auto' }}>
            {todos.length === 0 ? (
              <div className="muted" style={{ fontSize: 12, padding: '12px 0', textAlign: 'center' }}>
                尚無待辦事項，可在下方自行新增。
              </div>
            ) : (
              todos.map((t) => (
                <div
                  key={t.id}
                  className="row-between"
                  style={{
                    padding: '5px 8px',
                    borderRadius: 7,
                    background: t.completed ? 'rgba(16, 185, 129, 0.1)' : 'rgba(15, 23, 42, 0.55)',
                  }}
                >
                  <label className="row" style={{ gap: 7, cursor: 'pointer', flex: 1 }}>
                    <input
                      type="checkbox"
                      checked={t.completed}
                      onChange={() =>
                        onChangeTodos(
                          todos.map((x) => (x.id === t.id ? { ...x, completed: !x.completed } : x))
                        )
                      }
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
                  <button
                    className="icon-btn danger"
                    style={{ padding: '2px 5px' }}
                    onClick={() => onChangeTodos(todos.filter((x) => x.id !== t.id))}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="row" style={{ gap: 6 }}>
            <select
              value={newTodoCat}
              onChange={(e) => setNewTodoCat(e.target.value as TodoItem['category'])}
              style={{ width: 72 }}
            >
              <option value="每日">每日</option>
              <option value="每週">每週</option>
              <option value="家園">家園</option>
              <option value="捕獲">捕獲</option>
            </select>
            <input
              value={newTodoTitle}
              onChange={(e) => setNewTodoTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addTodo()}
              placeholder="新增自訂待辦..."
              style={{ flex: 1 }}
            />
            <button className="btn btn-primary btn-sm" onClick={addTodo}>
              <Plus size={12} />
            </button>
          </div>
        </div>
      </div>

      {/* 下半部：角色養成素材計算器 + 素材背包庫存 */}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card col">
          <div className="row-between">
            <div className="card-title" style={{ marginBottom: 0 }}>
              <Users size={15} color="#818cf8" />
              角色養成目標與素材計算
            </div>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => setShowAddChar(!showAddChar)}
            >
              <UserPlus size={12} /> 新增角色
            </button>
          </div>

          {showAddChar && (
            <div
              className="row wrap"
              style={{
                padding: 8,
                borderRadius: 8,
                background: 'rgba(15,23,42,0.75)',
                border: '1px solid rgba(56,189,248,0.3)',
              }}
            >
              <input
                value={newCharName}
                onChange={(e) => setNewCharName(e.target.value)}
                placeholder="角色名稱"
                style={{ width: 110 }}
              />
              <select
                value={newCharEl}
                onChange={(e) => setNewCharEl(e.target.value as ElementType)}
              >
                {(['風', '火', '水', '雷', '冰', '木', '地', '光', '暗'] as ElementType[]).map(
                  (el) => (
                    <option key={el} value={el}>
                      {el}
                    </option>
                  )
                )}
              </select>
              <select
                value={newCharRole}
                onChange={(e) => setNewCharRole(e.target.value as CharacterRole)}
              >
                {(['猛攻', '爆發', '增幅', '支援', '破壞'] as CharacterRole[]).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <select
                value={newCharRarity}
                onChange={(e) => setNewCharRarity(Number(e.target.value) as 4 | 5)}
              >
                <option value={5}>5★</option>
                <option value={4}>4★</option>
              </select>
              <button className="btn btn-primary btn-sm" onClick={addCharacter}>
                加入
              </button>
            </div>
          )}

          {/* 角色選擇條 */}
          {characters.length === 0 ? (
            <div className="col" style={{ alignItems: 'center', padding: '18px 0', textAlign: 'center' }}>
              <div className="muted" style={{ fontSize: 12 }}>
                尚未建立角色資料，請點右上角「新增角色」或由 JSON 匯入開始計算養成素材。
              </div>
            </div>
          ) : (
            <div className="row wrap" style={{ gap: 5 }}>
              {characters.map((c) => (
                <button
                  key={c.id}
                  className={`pill-tab ${selectedChar?.id === c.id ? 'active' : ''}`}
                  onClick={() => setSelectedCharId(c.id)}
                >
                  {c.rarity === 5 ? '★' : ''} {c.name}
                </button>
              ))}
            </div>
          )}

          {selectedChar && (
            <div className="col" style={{ gap: 8 }}>
              <div
                className="row-between wrap"
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(15, 23, 42, 0.65)',
                }}
              >
                <div className="row wrap" style={{ gap: 6 }}>
                  <strong style={{ fontSize: 14.5 }}>{selectedChar.name}</strong>
                  <span className="tag tag-gold">{selectedChar.rarity}★</span>
                  <span className="tag">{selectedChar.role}</span>
                  {selectedChar.elements.map((el) => (
                    <ElementBadge key={el} element={el} />
                  ))}
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <label className="row" style={{ gap: 5, fontSize: 12, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={selectedChar.owned}
                      onChange={(e) => updateSelectedChar({ owned: e.target.checked })}
                    />
                    已擁有
                  </label>
                  <button
                    className="icon-btn danger"
                    style={{ padding: '3px 6px' }}
                    title="刪除此角色"
                    onClick={() => {
                      const next = characters.filter((c) => c.id !== selectedChar.id);
                      onChangeCharacters(next);
                      setSelectedCharId(next[0]?.id || '');
                      onToast(`已刪除角色「${selectedChar.name}」`);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>

              <div className="muted" style={{ fontSize: 11.5 }}>
                印記 / 定位：{selectedChar.sigilType}
              </div>

              <div className="grid-3">
                <div>
                  <label className="field-label">目前 → 目標等級</label>
                  <div className="row" style={{ gap: 4 }}>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={selectedChar.currentLevel}
                      onChange={(e) =>
                        updateSelectedChar({ currentLevel: Number(e.target.value) })
                      }
                      style={{ width: 58 }}
                    />
                    <span>→</span>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={selectedChar.targetLevel}
                      onChange={(e) =>
                        updateSelectedChar({ targetLevel: Number(e.target.value) })
                      }
                      style={{ width: 58 }}
                    />
                  </div>
                </div>
                <div>
                  <label className="field-label">突破階段 (0~6)</label>
                  <div className="row" style={{ gap: 4 }}>
                    <input
                      type="number"
                      min={0}
                      max={6}
                      value={selectedChar.ascension}
                      onChange={(e) => updateSelectedChar({ ascension: Number(e.target.value) })}
                      style={{ width: 52 }}
                    />
                    <span>→</span>
                    <input
                      type="number"
                      min={0}
                      max={6}
                      value={selectedChar.targetAscension}
                      onChange={(e) =>
                        updateSelectedChar({ targetAscension: Number(e.target.value) })
                      }
                      style={{ width: 52 }}
                    />
                  </div>
                </div>
                <div>
                  <label className="field-label">技能等級 (1~10)</label>
                  <div className="row" style={{ gap: 4 }}>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={selectedChar.skillLevel}
                      onChange={(e) => updateSelectedChar({ skillLevel: Number(e.target.value) })}
                      style={{ width: 52 }}
                    />
                    <span>→</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={selectedChar.targetSkillLevel}
                      onChange={(e) =>
                        updateSelectedChar({ targetSkillLevel: Number(e.target.value) })
                      }
                      style={{ width: 52 }}
                    />
                  </div>
                </div>
              </div>

              {charNeed && deficit && (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>養成素材</th>
                      <th>總需求</th>
                      <th>目前庫存</th>
                      <th>尚缺</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { label: '星原歷練書', need: charNeed.expBook, have: materials.expBook, miss: deficit.expBook },
                      { label: '星幣', need: charNeed.starCoin, have: materials.starCoin, miss: deficit.starCoin },
                      { label: '元素結晶核心', need: charNeed.elementCore, have: materials.elementCore, miss: deficit.elementCore },
                      { label: '技能進階卷軸', need: charNeed.skillScroll, have: materials.skillScroll, miss: deficit.skillScroll },
                      { label: '世界首領回響', need: charNeed.bossDrop, have: materials.bossDrop, miss: deficit.bossDrop },
                    ].map((r) => (
                      <tr key={r.label}>
                        <td>{r.label}</td>
                        <td>{r.need.toLocaleString()}</td>
                        <td>{r.have.toLocaleString()}</td>
                        <td
                          style={{
                            fontWeight: 700,
                            color: r.miss === 0 ? '#34d399' : '#fda4af',
                          }}
                        >
                          {r.miss === 0 ? '足夠 ✓' : `-${r.miss.toLocaleString()}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {deficit && (
                <div
                  className="row-between"
                  style={{
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'rgba(56, 189, 248, 0.14)',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                  }}
                >
                  <span>補足缺口預估所需體力：</span>
                  <strong style={{ color: '#fde047' }}>
                    {deficit.estStamina.toLocaleString()} 體力（約 {deficit.estDays} 天自然回復）
                  </strong>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 右欄：背包素材庫存管理 */}
        <div className="card col">
          <div className="card-title" style={{ marginBottom: 4 }}>
            <Backpack size={15} color="#fde047" />
            目前素材庫存（可直接修改或由「抓圖辨識」自動帶入）
          </div>
          <div className="muted" style={{ fontSize: 11.5 }}>
            數值會即時連動左側所有角色的缺口與體力估算。
          </div>

          <div className="col" style={{ gap: 8 }}>
            {(
              [
                ['expBook', '星原歷練書（經驗書）'],
                ['starCoin', '星幣（通用貨幣）'],
                ['elementCore', '元素結晶核心（突破素材）'],
                ['skillScroll', '技能進階卷軸'],
                ['bossDrop', '世界首領回響'],
              ] as [keyof MaterialInventory, string][]
            ).map(([key, label]) => (
              <div key={key} className="row-between">
                <span style={{ fontWeight: 600 }}>{label}</span>
                <input
                  type="number"
                  min={0}
                  value={materials[key]}
                  onChange={(e) =>
                    onChangeMaterials({
                      ...materials,
                      [key]: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  style={{ width: 130, textAlign: 'right' }}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
