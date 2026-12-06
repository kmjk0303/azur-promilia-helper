import React, { useMemo, useState } from 'react';
import { Flame, Plus, Shield, Swords, Trash2 } from 'lucide-react';
import { CharacterEntry, DamageBuild, ElementType, KiboEntry, SavedTeam } from '../types';
import { ELEMENT_META } from '../data/seedData';
import { calculateDamage } from '../utils/calculations';
import { ElementBadge } from './ElementBadge';

interface TeamCombatTabProps {
  characters: CharacterEntry[];
  kibos: KiboEntry[];
  teams: SavedTeam[];
  damageBuilds: [DamageBuild, DamageBuild];
  onChangeTeams: (next: SavedTeam[]) => void;
  onChangeDamageBuilds: (next: [DamageBuild, DamageBuild]) => void;
  onToast: (msg: string) => void;
}

export const TeamCombatTab: React.FC<TeamCombatTabProps> = ({
  characters,
  kibos,
  teams,
  damageBuilds,
  onChangeTeams,
  onChangeDamageBuilds,
  onToast,
}) => {
  const [sub, setSub] = useState<'team' | 'damage' | 'elements'>('team');
  const [selectedTeamId, setSelectedTeamId] = useState(teams[0]?.id || '');

  const currentTeam = useMemo(
    () => teams.find((t) => t.id === selectedTeamId) || teams[0],
    [teams, selectedTeamId]
  );

  const updateCurrentTeam = (patch: Partial<SavedTeam>) => {
    if (!currentTeam) return;
    onChangeTeams(teams.map((t) => (t.id === currentTeam.id ? { ...t, ...patch } : t)));
  };

  const addNewTeam = () => {
    const t: SavedTeam = {
      id: `team-${Date.now()}`,
      name: `自訂隊伍 #${teams.length + 1}`,
      characterIds: [
        characters[0]?.id || '',
        characters[1]?.id || '',
        characters[2]?.id || '',
      ],
      kiboIds: [kibos[0]?.id || '', kibos[1]?.id || '', kibos[2]?.id || ''],
      notes: '',
    };
    onChangeTeams([...teams, t]);
    setSelectedTeamId(t.id);
    onToast('已建立新配隊方案');
  };

  const teamAnalysis = useMemo(() => {
    if (!currentTeam) return { elements: [] as ElementType[], roles: [] as string[] };
    const chars = currentTeam.characterIds
      .map((id) => characters.find((c) => c.id === id))
      .filter(Boolean) as CharacterEntry[];
    const kbs = currentTeam.kiboIds
      .map((id) => kibos.find((k) => k.id === id))
      .filter(Boolean) as KiboEntry[];

    const elSet = new Set<ElementType>();
    chars.forEach((c) => c.elements.forEach((e) => elSet.add(e)));
    kbs.forEach((k) => k.elements.forEach((e) => elSet.add(e)));

    return {
      elements: Array.from(elSet),
      roles: chars.map((c) => c.role),
      chars,
      kbs,
    };
  }, [currentTeam, characters, kibos]);

  const calcA = useMemo(() => calculateDamage(damageBuilds[0]), [damageBuilds]);
  const calcB = useMemo(() => calculateDamage(damageBuilds[1]), [damageBuilds]);
  const diffPct = calcA.overlimitExpected
    ? (((calcB.overlimitExpected - calcA.overlimitExpected) / calcA.overlimitExpected) * 100).toFixed(1)
    : '0.0';

  const updateBuild = (slot: 0 | 1, patch: Partial<DamageBuild>) => {
    const next: [DamageBuild, DamageBuild] = [
      slot === 0 ? { ...damageBuilds[0], ...patch } : damageBuilds[0],
      slot === 1 ? { ...damageBuilds[1], ...patch } : damageBuilds[1],
    ];
    onChangeDamageBuilds(next);
  };

  return (
    <div className="col">
      <div className="card row-between wrap">
        <div className="pill-tabs">
          <button
            className={`pill-tab ${sub === 'team' ? 'active' : ''}`}
            onClick={() => setSub('team')}
          >
            <Swords size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
            3星臨者 + 3奇波 配隊模擬
          </button>
          <button
            className={`pill-tab ${sub === 'damage' ? 'active' : ''}`}
            onClick={() => setSub('damage')}
          >
            <Flame size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
            A/B 期望傷害與超限對比
          </button>
          <button
            className={`pill-tab ${sub === 'elements' ? 'active' : ''}`}
            onClick={() => setSub('elements')}
          >
            <Shield size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
            屬性破韌與印記速查表
          </button>
        </div>
        {sub === 'team' && (
          <button className="btn btn-primary btn-sm" onClick={addNewTeam}>
            <Plus size={12} /> 新增配隊
          </button>
        )}
      </div>

      {/* 子頁 1：3角色 + 3奇波 配隊 */}
      {sub === 'team' && !currentTeam && (
        <div className="card col" style={{ alignItems: 'center', textAlign: 'center', padding: 28 }}>
          <div style={{ fontWeight: 700 }}>尚無任何配隊方案</div>
          <div className="muted" style={{ fontSize: 12 }}>
            建議先新增角色與奇波，再建立 3 星臨者 + 3 奇波編隊。
          </div>
          <button className="btn btn-primary" onClick={addNewTeam}>
            <Plus size={14} /> 建立第一個配隊
          </button>
        </div>
      )}

      {sub === 'team' && currentTeam && (
        <div className="col">
          <div className="row wrap" style={{ gap: 6 }}>
            {teams.map((t) => (
              <button
                key={t.id}
                className={`pill-tab ${currentTeam.id === t.id ? 'active' : ''}`}
                onClick={() => setSelectedTeamId(t.id)}
              >
                {t.name}
              </button>
            ))}
          </div>

          <div className="card col">
            <div className="row-between">
              <input
                value={currentTeam.name}
                onChange={(e) => updateCurrentTeam({ name: e.target.value })}
                style={{ fontWeight: 700, fontSize: 14, width: 240 }}
              />
              <button
                className="btn btn-danger btn-sm"
                onClick={() => {
                  const next = teams.filter((t) => t.id !== currentTeam.id);
                  onChangeTeams(next);
                  setSelectedTeamId(next[0]?.id || '');
                }}
              >
                <Trash2 size={12} /> 刪除隊伍
              </button>
            </div>

            <div className="grid-3">
              {[0, 1, 2].map((slot) => {
                const ch = characters.find((c) => c.id === currentTeam.characterIds[slot]);
                const kb = kibos.find((k) => k.id === currentTeam.kiboIds[slot]);
                return (
                  <div
                    key={slot}
                    className="col"
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      background: 'rgba(15, 23, 42, 0.68)',
                      border: '1px solid rgba(56, 189, 248, 0.25)',
                    }}
                  >
                    <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>
                      編隊位置 #{slot + 1}
                    </div>
                    <div>
                      <label className="field-label">星臨者角色</label>
                      <select
                        value={currentTeam.characterIds[slot]}
                        onChange={(e) => {
                          const ids = [...currentTeam.characterIds] as [string, string, string];
                          ids[slot] = e.target.value;
                          updateCurrentTeam({ characterIds: ids });
                        }}
                        style={{ width: '100%' }}
                      >
                        <option value="">（未選擇角色）</option>
                        {characters.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.rarity}★ {c.name} ({c.elements.join('/')}/{c.role})
                          </option>
                        ))}
                      </select>
                    </div>
                    {ch && (
                      <div className="row wrap" style={{ gap: 4 }}>
                        <span className="tag">{ch.role}</span>
                        {ch.elements.map((el) => (
                          <ElementBadge key={el} element={el} />
                        ))}
                      </div>
                    )}

                    <div style={{ marginTop: 4 }}>
                      <label className="field-label">搭檔奇波</label>
                      <select
                        value={currentTeam.kiboIds[slot]}
                        onChange={(e) => {
                          const ids = [...currentTeam.kiboIds] as [string, string, string];
                          ids[slot] = e.target.value;
                          updateCurrentTeam({ kiboIds: ids });
                        }}
                        style={{ width: '100%' }}
                      >
                        <option value="">（未選擇奇波）</option>
                        {kibos.map((k) => (
                          <option key={k.id} value={k.id}>
                            [{k.tier}] {k.name} ({k.elements.join('/')})
                          </option>
                        ))}
                      </select>
                    </div>
                    {kb && (
                      <div className="muted" style={{ fontSize: 11 }}>
                        {kb.combatRole}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* 隊伍覆蓋分析 */}
            <div
              className="row-between wrap"
              style={{
                padding: '9px 12px',
                borderRadius: 8,
                background: 'rgba(56, 189, 248, 0.12)',
                border: '1px solid rgba(56, 189, 248, 0.3)',
              }}
            >
              <div className="row wrap" style={{ gap: 6 }}>
                <span style={{ fontWeight: 700 }}>隊伍元素覆蓋：</span>
                {teamAnalysis.elements.map((el) => (
                  <ElementBadge key={el} element={el} />
                ))}
              </div>
              <div className="row wrap" style={{ gap: 6, fontSize: 12 }}>
                <span className="muted">職能構成：</span>
                <strong>{teamAnalysis.roles.join(' + ')}</strong>
              </div>
            </div>

            <div>
              <label className="field-label">輸出循環 / 手法備忘錄</label>
              <textarea
                rows={2}
                value={currentTeam.notes || ''}
                onChange={(e) => updateCurrentTeam({ notes: e.target.value })}
                placeholder="記錄起手印記順序、切人連攜與破韌爆發手法..."
                style={{ width: '100%' }}
              />
            </div>
          </div>
        </div>
      )}

      {/* 子頁 2：A/B 傷害對比計算 */}
      {sub === 'damage' && (
        <div className="col">
          <div className="grid-2">
            {([0, 1] as const).map((slot) => {
              const b = damageBuilds[slot];
              const res = slot === 0 ? calcA : calcB;
              return (
                <div key={slot} className="card col">
                  <input
                    value={b.label}
                    onChange={(e) => updateBuild(slot, { label: e.target.value })}
                    style={{ fontWeight: 700, fontSize: 13.5 }}
                  />
                  <div className="grid-2">
                    <div>
                      <label className="field-label">攻擊力 (ATK)</label>
                      <input
                        type="number"
                        value={b.atk}
                        onChange={(e) => updateBuild(slot, { atk: Number(e.target.value) })}
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <label className="field-label">技能倍率 (%)</label>
                      <input
                        type="number"
                        value={b.skillMultiplier}
                        onChange={(e) =>
                          updateBuild(slot, { skillMultiplier: Number(e.target.value) })
                        }
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <label className="field-label">暴擊率 (%)</label>
                      <input
                        type="number"
                        value={b.critRate}
                        onChange={(e) => updateBuild(slot, { critRate: Number(e.target.value) })}
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <label className="field-label">暴擊傷害 (%)</label>
                      <input
                        type="number"
                        value={b.critDmg}
                        onChange={(e) => updateBuild(slot, { critDmg: Number(e.target.value) })}
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <label className="field-label">屬性 / 通用增傷 (%)</label>
                      <input
                        type="number"
                        value={b.dmgBonus}
                        onChange={(e) => updateBuild(slot, { dmgBonus: Number(e.target.value) })}
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <label className="field-label">超限傷害加成 (%)</label>
                      <input
                        type="number"
                        value={b.overlimitBonus}
                        onChange={(e) =>
                          updateBuild(slot, { overlimitBonus: Number(e.target.value) })
                        }
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <label className="field-label">敵人防禦係數 (0.1~1)</label>
                      <input
                        type="number"
                        step={0.02}
                        value={b.enemyDefMult}
                        onChange={(e) =>
                          updateBuild(slot, { enemyDefMult: Number(e.target.value) })
                        }
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <label className="field-label">敵人抗性 (%)</label>
                      <input
                        type="number"
                        value={b.enemyResPercent}
                        onChange={(e) =>
                          updateBuild(slot, { enemyResPercent: Number(e.target.value) })
                        }
                        style={{ width: '100%' }}
                      />
                    </div>
                  </div>

                  <div
                    className="grid-3"
                    style={{
                      padding: 9,
                      borderRadius: 8,
                      background: 'rgba(15, 23, 42, 0.72)',
                    }}
                  >
                    <div style={{ textAlign: 'center' }}>
                      <div className="muted" style={{ fontSize: 10.5 }}>
                        暴擊單跳
                      </div>
                      <div style={{ fontWeight: 700, color: '#38bdf8' }}>
                        {res.crit.toLocaleString()}
                      </div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div className="muted" style={{ fontSize: 10.5 }}>
                        平均期望
                      </div>
                      <div style={{ fontWeight: 800, color: '#fde047' }}>
                        {res.expected.toLocaleString()}
                      </div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div className="muted" style={{ fontSize: 10.5 }}>
                        超限期望
                      </div>
                      <div style={{ fontWeight: 800, color: '#34d399' }}>
                        {res.overlimitExpected.toLocaleString()}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div
            className="card row-between"
            style={{
              background: 'rgba(16, 185, 129, 0.14)',
              borderColor: 'rgba(52, 211, 153, 0.4)',
            }}
          >
            <span style={{ fontWeight: 700 }}>
              對比結論（配置 B 相對於 配置 A 超限期望傷害變化）：
            </span>
            <strong
              style={{
                fontSize: 18,
                color: Number(diffPct) >= 0 ? '#34d399' : '#fb7185',
              }}
            >
              {Number(diffPct) >= 0 ? `+${diffPct}%` : `${diffPct}%`}
            </strong>
          </div>
        </div>
      )}

      {/* 子頁 3：元素破韌與印記速查表 */}
      {sub === 'elements' && (
        <div className="card">
          <div className="card-title">
            <Shield size={15} color="#38bdf8" />
            《藍色星原：旅謠》屬性克制 / 印記與超限戰鬥速查
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>元素屬性</th>
                <th>優勢破韌對象</th>
                <th>印記與戰鬥特點</th>
              </tr>
            </thead>
            <tbody>
              {(Object.keys(ELEMENT_META) as ElementType[]).map((el) => (
                <tr key={el}>
                  <td>
                    <ElementBadge element={el} />
                  </td>
                  <td style={{ fontWeight: 600 }}>{ELEMENT_META[el].strongAgainst}</td>
                  <td style={{ color: '#cbd5e1' }}>{ELEMENT_META[el].sigilNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
