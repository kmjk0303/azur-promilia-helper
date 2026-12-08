import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Crown,
  Edit3,
  Filter,
  Image as ImageIcon,
  Lock,
  Plus,
  Search,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { KiboEntry, KiboPotentials, KiboSpecimen, PotentialGrade } from '../types';
import { KiboAvatar } from './KiboAvatar';
import {
  emptyPotentials,
  getHighestPotential,
  getHighPotentialBadges,
  GRADE_LIST,
  GRADE_RANK,
  isUnprotectedGem,
  POTENTIAL_KEYS,
  POTENTIAL_LABELS,
  resizeImageFileToDataUrl,
} from '../utils/fastDexScanner';

interface CabinWarehouseViewProps {
  specimens: KiboSpecimen[];
  kibos?: KiboEntry[];
  onChangeSpecimens: (next: KiboSpecimen[]) => void;
  onStartCabinScan?: () => void;
  onToast: (msg: string) => void;
}

const emptySpecimenDraft = (): Omit<KiboSpecimen, 'id' | 'scannedAt'> => ({
  speciesName: '',
  dexNo: '',
  boxPage: 1,
  slotLabel: '',
  level: 1,
  potentials: emptyPotentials(),
  hasCrown: false,
  isLocked: false,
  traits: [],
  notes: '',
});

function gradeColor(g: PotentialGrade): { color: string; bg: string; border: string } {
  if (g === 'SSS')
    return { color: '#fef08a', bg: 'rgba(239, 68, 68, 0.32)', border: 'rgba(253, 224, 71, 0.85)' };
  if (g === 'SS')
    return { color: '#fde047', bg: 'rgba(245, 158, 11, 0.24)', border: 'rgba(253, 224, 71, 0.6)' };
  if (g === 'S')
    return { color: '#7dd3fc', bg: 'rgba(14, 165, 233, 0.24)', border: 'rgba(56, 189, 248, 0.6)' };
  if (g === 'A')
    return { color: '#c084fc', bg: 'rgba(168, 85, 247, 0.18)', border: 'rgba(192, 132, 252, 0.45)' };
  return { color: '#94a3b8', bg: 'rgba(30, 41, 59, 0.7)', border: 'rgba(148, 163, 184, 0.22)' };
}

export const CabinWarehouseView: React.FC<CabinWarehouseViewProps> = ({
  specimens,
  kibos = [],
  onChangeSpecimens,
  onStartCabinScan,
  onToast,
}) => {
  const kiboByName = useMemo(() => {
    const map = new Map<string, KiboEntry>();
    for (const k of kibos) {
      if (k.name) map.set(k.name, k);
    }
    return map;
  }, [kibos]);
  const [speciesFilter, setSpeciesFilter] = useState<string>('全部');
  const [statFilter, setStatFilter] = useState<'any' | keyof KiboPotentials>('any');
  const [minGrade, setMinGrade] = useState<'all' | 'S' | 'SS' | 'SSS'>('all');
  const [protectFilter, setProtectFilter] = useState<
    'all' | 'danger' | 'unlocked' | 'locked' | 'noCrown'
  >('all');
  const [sortBy, setSortBy] = useState<'bestPot' | 'selectedStat' | 'page' | 'newest'>('bestPot');
  const [search, setSearch] = useState('');

  // Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState(emptySpecimenDraft());
  const [traitInput, setTraitInput] = useState('');

  const speciesCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of specimens) {
      map.set(s.speciesName, (map.get(s.speciesName) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [specimens]);

  const dangerCount = useMemo(
    () => specimens.filter((s) => isUnprotectedGem(s, 'S')).length,
    [specimens]
  );

  const sssCount = useMemo(
    () => specimens.filter((s) => getHighPotentialBadges(s.potentials, 'SSS').length > 0).length,
    [specimens]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minRank = minGrade === 'all' ? 0 : GRADE_RANK[minGrade];

    const list = specimens.filter((s) => {
      if (speciesFilter !== '全部' && s.speciesName !== speciesFilter) return false;

      if (protectFilter === 'danger' && !isUnprotectedGem(s, 'S')) return false;
      if (protectFilter === 'unlocked' && s.isLocked) return false;
      if (protectFilter === 'locked' && !s.isLocked) return false;
      if (protectFilter === 'noCrown' && s.hasCrown) return false;

      if (minRank > 0) {
        if (statFilter === 'any') {
          if (getHighestPotential(s.potentials).rank < minRank) return false;
        } else {
          if ((GRADE_RANK[s.potentials[statFilter]] || 0) < minRank) return false;
        }
      }

      if (q) {
        const hay = `${s.speciesName} ${s.dexNo || ''} ${s.slotLabel} ${s.traits.join(' ')} ${s.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'selectedStat' && statFilter !== 'any') {
        const diff = (GRADE_RANK[b.potentials[statFilter]] || 0) - (GRADE_RANK[a.potentials[statFilter]] || 0);
        if (diff !== 0) return diff;
      }
      if (sortBy === 'bestPot' || sortBy === 'selectedStat') {
        const diff = getHighestPotential(b.potentials).rank - getHighestPotential(a.potentials).rank;
        if (diff !== 0) return diff;
      }
      if (sortBy === 'page') {
        if (a.boxPage !== b.boxPage) return a.boxPage - b.boxPage;
        return a.slotLabel.localeCompare(b.slotLabel);
      }
      return b.scannedAt - a.scannedAt;
    });
  }, [specimens, speciesFilter, statFilter, minGrade, protectFilter, sortBy, search]);

  const openCreate = () => {
    setEditingId(null);
    setDraft(emptySpecimenDraft());
    setTraitInput('');
    setModalOpen(true);
  };

  const openEdit = (s: KiboSpecimen) => {
    setEditingId(s.id);
    const { id: _id, scannedAt: _ts, ...rest } = s;
    setDraft({
      ...rest,
      potentials: { ...rest.potentials },
      traits: [...rest.traits],
    });
    setTraitInput(s.traits.join(', '));
    setModalOpen(true);
  };

  const saveModal = () => {
    if (!draft.speciesName.trim()) {
      onToast('請輸入奇波種類名稱');
      return;
    }
    const cleaned = {
      ...draft,
      speciesName: draft.speciesName.trim(),
      traits: traitInput
        .split(/[,，]+/)
        .map((t) => t.trim())
        .filter(Boolean),
    };
    if (editingId) {
      onChangeSpecimens(
        specimens.map((s) => (s.id === editingId ? { ...s, ...cleaned } : s))
      );
      onToast(`已更新小屋個體「${cleaned.speciesName}」`);
    } else {
      onChangeSpecimens([
        {
          ...cleaned,
          id: `spec-${Date.now()}`,
          scannedAt: Date.now(),
        },
        ...specimens,
      ]);
      onToast(`已新增「${cleaned.speciesName}」至奇波小屋資料庫`);
    }
    setModalOpen(false);
  };

  const toggleField = (id: string, field: 'isLocked' | 'hasCrown') => {
    onChangeSpecimens(
      specimens.map((s) => (s.id === id ? { ...s, [field]: !s[field] } : s))
    );
  };

  return (
    <div className="col">
      {/* 防誤放生救命警告列 */}
      <div
        className="card row-between wrap"
        style={{
          borderColor:
            dangerCount > 0 ? 'rgba(251, 113, 133, 0.78)' : 'rgba(52, 211, 153, 0.4)',
          background:
            dangerCount > 0
              ? 'linear-gradient(90deg, rgba(225, 29, 72, 0.22), rgba(30, 41, 59, 0.8))'
              : undefined,
        }}
      >
        <div className="row wrap" style={{ gap: 10 }}>
          <AlertTriangle size={18} color={dangerCount > 0 ? '#fb7185' : '#34d399'} />
          <div>
            <div style={{ fontWeight: 800, fontSize: 13.5 }}>
              {dangerCount > 0
                ? `🚨 偵測到 ${dangerCount} 隻「無皇冠＋S~SSS極品潛能＋未鎖定」胚子！快速放生前請務必先鎖住！`
                : `奇波小屋胚子庫（共 ${specimens.length} 隻・含 SSS 潛能 ${sssCount} 隻・目前無未鎖定高危極品）`}
            </div>
            <div className="muted" style={{ fontSize: 11.5 }}>
              補齊遊戲內無法「指定奇波種類」與「篩選單項潛能 S～SSS」的痛點，快速放生前先篩「未鎖定極品」核對頁碼！
            </div>
          </div>
        </div>
        <div className="row wrap" style={{ gap: 6 }}>
          {dangerCount > 0 && (
            <button
              className="btn btn-danger btn-sm"
              onClick={() => {
                setProtectFilter('danger');
                setMinGrade('all');
                setSpeciesFilter('全部');
                setSearch('');
                setStatFilter('any');
              }}
            >
              🚨 一鍵看這 {dangerCount} 隻危險極品
            </button>
          )}
          {onStartCabinScan && (
            <button className="btn btn-primary btn-sm" onClick={onStartCabinScan}>
              🏠 一鍵連掃小屋建庫
            </button>
          )}
          <button className="btn btn-secondary btn-sm" onClick={openCreate}>
            <Plus size={12} /> 手動新增個體
          </button>
        </div>
      </div>

      {/* 多維度篩選列（指定種類 + 單項/任意潛能 S~SSS + 鎖定/皇冠保護） */}
      <div className="card col" style={{ gap: 8 }}>
        <div className="row-between wrap">
          <div className="pill-tabs">
            <button
              className={`pill-tab ${protectFilter === 'all' ? 'active' : ''}`}
              onClick={() => setProtectFilter('all')}
            >
              全部個體 ({specimens.length})
            </button>
            <button
              className={`pill-tab ${protectFilter === 'danger' ? 'active' : ''}`}
              onClick={() => setProtectFilter('danger')}
              style={
                dangerCount > 0 && protectFilter !== 'danger'
                  ? { borderColor: 'rgba(251, 113, 133, 0.6)', color: '#fda4af' }
                  : undefined
              }
            >
              🚨 無皇冠極品未鎖 ({dangerCount})
            </button>
            <button
              className={`pill-tab ${protectFilter === 'noCrown' ? 'active' : ''}`}
              onClick={() => setProtectFilter('noCrown')}
            >
              無皇冠
            </button>
            <button
              className={`pill-tab ${protectFilter === 'unlocked' ? 'active' : ''}`}
              onClick={() => setProtectFilter('unlocked')}
            >
              未鎖定
            </button>
            <button
              className={`pill-tab ${protectFilter === 'locked' ? 'active' : ''}`}
              onClick={() => setProtectFilter('locked')}
            >
              已鎖定
            </button>
          </div>

          <div className="row" style={{ position: 'relative' }}>
            <Search
              size={13}
              style={{ position: 'absolute', left: 9, color: '#94a3b8', pointerEvents: 'none' }}
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜尋奇波種類 / 詞條 / 備註..."
              style={{ paddingLeft: 27, width: 200 }}
            />
          </div>
        </div>

        <div className="row wrap" style={{ gap: 7 }}>
          <Filter size={13} color="#94a3b8" />

          {/* 指定奇波種類 */}
          <select
            value={speciesFilter}
            onChange={(e) => setSpeciesFilter(e.target.value)}
            title="指定奇波種類（遊戲本體沒有的功能）"
          >
            <option value="全部">指定奇波種類：全部 ({speciesCounts.length} 種)</option>
            {speciesCounts.map(([name, cnt]) => (
              <option key={name} value={name}>
                {name}（{cnt} 隻）
              </option>
            ))}
          </select>

          {/* 指定潛能項目 */}
          <select
            value={statFilter}
            onChange={(e) => setStatFilter(e.target.value as typeof statFilter)}
            title="指定潛能項目"
          >
            <option value="any">潛能項目：任意一項</option>
            {POTENTIAL_KEYS.map((k) => (
              <option key={k} value={k}>
                單看：{POTENTIAL_LABELS[k]}
              </option>
            ))}
          </select>

          {/* 潛能 S / SS / SSS 門檻 */}
          <select
            value={minGrade}
            onChange={(e) => setMinGrade(e.target.value as typeof minGrade)}
            title="潛能最低門檻"
          >
            <option value="all">潛能評級：不限</option>
            <option value="S">≥ S（S / SS / SSS）</option>
            <option value="SS">≥ SS（SS / SSS）</option>
            <option value="SSS">僅看 SSS（3S 極品）</option>
          </select>

          {/* 排序 */}
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}>
            <option value="bestPot">排序：最高潛能 (SSS→E)</option>
            <option value="selectedStat">排序：依上方所選潛能</option>
            <option value="page">排序：依倉庫頁數/格位</option>
            <option value="newest">排序：最新掃描</option>
          </select>

          {(speciesFilter !== '全部' ||
            statFilter !== 'any' ||
            minGrade !== 'all' ||
            protectFilter !== 'all' ||
            search) && (
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setSpeciesFilter('全部');
                setStatFilter('any');
                setMinGrade('all');
                setProtectFilter('all');
                setSearch('');
              }}
            >
              清除篩選
            </button>
          )}
        </div>
      </div>

      {/* 個體胚子卡片列表 */}
      {filtered.length === 0 ? (
        <div className="card col" style={{ alignItems: 'center', textAlign: 'center', padding: 28 }}>
          <div style={{ fontWeight: 700 }}>
            {specimens.length === 0
              ? '奇波小屋胚子庫目前為空'
              : '沒有符合篩選條件的奇波個體'}
          </div>
          <div className="muted" style={{ fontSize: 12 }}>
            {specimens.length === 0
              ? '點擊「🏠 一鍵連掃小屋建庫」邊點邊掃，或手動新增極品胚子。'
              : '試著放寬潛能門檻或清除篩選條件。'}
          </div>
          {specimens.length === 0 && (
            <div className="row" style={{ gap: 8 }}>
              {onStartCabinScan && (
                <button className="btn btn-primary" onClick={onStartCabinScan}>
                  🏠 一鍵連掃奇波小屋
                </button>
              )}
              <button className="btn btn-secondary" onClick={openCreate}>
                <Plus size={14} /> 手動新增一隻
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid-2">
          {filtered.map((s) => {
            const danger = isUnprotectedGem(s, 'S');
            return (
              <div
                key={s.id}
                className="card col"
                style={{
                  gap: 7,
                  borderColor: danger
                    ? 'rgba(251, 113, 133, 0.85)'
                    : s.isLocked
                    ? 'rgba(52, 211, 153, 0.4)'
                    : 'rgba(148, 163, 184, 0.22)',
                  background: danger ? 'rgba(136, 19, 55, 0.22)' : undefined,
                }}
              >
                <div className="row-between">
                  <div className="row" style={{ gap: 9 }}>
                    {(() => {
                      const matchedKibo = kiboByName.get(s.speciesName);
                      return (
                        <KiboAvatar
                          name={s.speciesName}
                          dexNo={s.dexNo || matchedKibo?.dexNo}
                          imageDataUrl={s.imageDataUrl || matchedKibo?.imageDataUrl}
                          element={matchedKibo?.elements?.[0]}
                          size={50}
                          onUpload={(url) => {
                            onChangeSpecimens(
                              specimens.map((item) =>
                                item.id === s.id ? { ...item, imageDataUrl: url } : item
                              )
                            );
                            onToast(`已更新「${s.speciesName}」頭像`);
                          }}
                        />
                      );
                    })()}
                    <div className="col" style={{ gap: 3 }}>
                      <div className="row wrap" style={{ gap: 5 }}>
                        <span className="tag" style={{ color: '#bae6fd', fontFamily: 'Consolas, monospace' }}>
                          第 {s.boxPage} 箱 {s.slotLabel ? `· ${s.slotLabel}` : ''}
                        </span>
                        <strong style={{ fontSize: 14 }}>{s.speciesName}</strong>
                        <span className="muted" style={{ fontSize: 11 }}>
                          Lv.{s.level}
                        </span>
                      </div>
                      {danger && <span className="tag tag-rose" style={{ width: 'fit-content' }}>🚨 無皇冠極品未鎖</span>}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 4 }}>
                    <button
                      className={`icon-btn ${s.hasCrown ? 'warn' : ''}`}
                      style={{ padding: '3px 6px' }}
                      onClick={() => toggleField(s.id, 'hasCrown')}
                      title="標記遊戲內是否有皇冠"
                    >
                      <Crown size={12} />
                    </button>
                    <button
                      className={`icon-btn ${s.isLocked ? 'active' : 'danger'}`}
                      style={{ padding: '3px 7px' }}
                      onClick={() => toggleField(s.id, 'isLocked')}
                      title={s.isLocked ? '已在遊戲內鎖定' : '尚未鎖定！點此標記為已鎖定'}
                    >
                      {s.isLocked ? <Lock size={12} /> : <Unlock size={12} />}
                    </button>
                    <button
                      className="icon-btn"
                      style={{ padding: '3px 6px' }}
                      onClick={() => openEdit(s)}
                      title="編輯潛能與位置"
                    >
                      <Edit3 size={12} />
                    </button>
                    <button
                      className="icon-btn danger"
                      style={{ padding: '3px 6px' }}
                      onClick={() => onChangeSpecimens(specimens.filter((x) => x.id !== s.id))}
                      title="刪除"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {/* 六維潛能評級網格 */}
                <div className="grid-3" style={{ gap: 5 }}>
                  {POTENTIAL_KEYS.map((k) => {
                    const g = s.potentials[k];
                    const st = gradeColor(g);
                    return (
                      <div
                        key={k}
                        className="row-between"
                        style={{
                          padding: '4px 7px',
                          borderRadius: 6,
                          background: st.bg,
                          border: `1px solid ${st.border}`,
                          fontSize: 11.5,
                        }}
                      >
                        <span style={{ color: '#cbd5e1' }}>
                          {POTENTIAL_LABELS[k].split(' ')[0]}
                        </span>
                        <strong style={{ color: st.color }}>{g || '-'}</strong>
                      </div>
                    );
                  })}
                </div>

                {(s.traits.length > 0 || s.notes) && (
                  <div className="row wrap" style={{ gap: 5, fontSize: 11 }}>
                    {s.traits.map((t) => (
                      <span key={t} className="tag tag-gold" style={{ fontSize: 10 }}>
                        ✦ {t}
                      </span>
                    ))}
                    {s.notes && <span className="muted">{s.notes}</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 新增 / 編輯小屋個體 Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-box col" onClick={(e) => e.stopPropagation()}>
            <div className="row-between">
              <div style={{ fontWeight: 800, fontSize: 15 }}>
                {editingId ? '編輯奇波小屋個體' : '新增奇波個體至小屋胚子庫'}
              </div>
              <button className="icon-btn" onClick={() => setModalOpen(false)}>
                <X size={14} />
              </button>
            </div>

            <div className="grid-2">
              <div>
                <label className="field-label">奇波種類名稱 *</label>
                <input
                  value={draft.speciesName}
                  onChange={(e) => setDraft({ ...draft, speciesName: e.target.value })}
                  placeholder="例：波河狸 / 森彩靈蝶"
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <label className="field-label">等級</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={draft.level}
                  onChange={(e) => setDraft({ ...draft, level: Number(e.target.value) || 1 })}
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <label className="field-label">所在頁數 / 箱號</label>
                <input
                  type="number"
                  min={1}
                  value={draft.boxPage}
                  onChange={(e) => setDraft({ ...draft, boxPage: Number(e.target.value) || 1 })}
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <label className="field-label">格位備註</label>
                <input
                  value={draft.slotLabel}
                  onChange={(e) => setDraft({ ...draft, slotLabel: e.target.value })}
                  placeholder="例：第2排第4格 / #12"
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            <div>
              <label className="field-label">六維潛能評級（E ～ SSS）</label>
              <div className="grid-3">
                {POTENTIAL_KEYS.map((k) => (
                  <div key={k}>
                    <label className="field-label">{POTENTIAL_LABELS[k]}</label>
                    <select
                      value={draft.potentials[k]}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          potentials: {
                            ...draft.potentials,
                            [k]: e.target.value as PotentialGrade,
                          },
                        })
                      }
                      style={{ width: '100%' }}
                    >
                      <option value="">未填</option>
                      {GRADE_LIST.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>

            <div className="row wrap" style={{ gap: 16 }}>
              <label className="row" style={{ gap: 5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={draft.hasCrown}
                  onChange={(e) => setDraft({ ...draft, hasCrown: e.target.checked })}
                />
                遊戲內有皇冠標記
              </label>
              <label className="row" style={{ gap: 5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={draft.isLocked}
                  onChange={(e) => setDraft({ ...draft, isLocked: e.target.checked })}
                />
                已在遊戲內鎖定（不會被快速放生）
              </label>
            </div>

            <div>
              <label className="field-label">詞條 / 特性（逗號分隔）</label>
              <input
                value={traitInput}
                onChange={(e) => setTraitInput(e.target.value)}
                style={{ width: '100%' }}
                placeholder="例：馭水天賦, 小胃口"
              />
            </div>

            <div>
              <label className="field-label">備註</label>
              <input
                value={draft.notes || ''}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                style={{ width: '100%' }}
              />
            </div>

            <div className="row wrap" style={{ gap: 10 }}>
              {draft.imageDataUrl && (
                <img
                  src={draft.imageDataUrl}
                  alt="縮圖"
                  style={{ width: 52, height: 52, borderRadius: 8, objectFit: 'cover' }}
                />
              )}
              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                <ImageIcon size={12} /> 上傳奇波圖片
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const dataUrl = await resizeImageFileToDataUrl(f, 160, 160, 0.85);
                    setDraft({ ...draft, imageDataUrl: dataUrl });
                    e.target.value = '';
                  }}
                />
              </label>
              {draft.imageDataUrl && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => setDraft({ ...draft, imageDataUrl: undefined })}
                >
                  移除圖片
                </button>
              )}
            </div>

            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                取消
              </button>
              <button className="btn btn-primary" onClick={saveModal}>
                儲存個體
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
