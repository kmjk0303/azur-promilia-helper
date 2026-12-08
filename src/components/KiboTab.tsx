import React, { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  Egg,
  Filter,
  Home,
  Image as ImageIcon,
  Map as MapIcon,
  MapPin,
  Minus,
  Plus,
  Search,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  ElementType,
  HabitatMapLayer,
  HabitatPin,
  HatchTask,
  HomesteadJob,
  KiboEntry,
  KiboSpecimen,
} from '../types';
import { COMMON_TRAITS, ELEMENT_META, REGIONS } from '../data/seedData';
import {
  compareCatalogDexNo,
  KIBO_DEX_CATALOG,
  normalizeCatalogDexNo,
  resolveCatalogEntry,
} from '../data/kiboCatalog';
import { formatDurationMinutes } from '../utils/calculations';
import { isUnprotectedGem, resizeImageFileToDataUrl } from '../utils/fastDexScanner';
import { lookupCommunityHabitat } from '../data/kiboHabitatRef';
import { ElementBadge } from './ElementBadge';
import { KiboAvatar } from './KiboAvatar';
import { CabinWarehouseView } from './CabinWarehouseView';
import { HabitatMapView } from './HabitatMapView';

interface KiboTabProps {
  kibos: KiboEntry[];
  cabinSpecimens: KiboSpecimen[];
  habitatMaps: HabitatMapLayer[];
  habitatPins: HabitatPin[];
  hatchTasks: HatchTask[];
  nowMs: number;
  onChangeKibos: (next: KiboEntry[]) => void;
  onChangeCabinSpecimens: (next: KiboSpecimen[]) => void;
  onChangeHabitatMaps: (next: HabitatMapLayer[]) => void;
  onChangeHabitatPins: (next: HabitatPin[]) => void;
  onChangeHatchTasks: (next: HatchTask[]) => void;
  onStartLiveScan?: (mode: 'dex' | 'cabin') => void;
  onToast: (msg: string) => void;
}

const ALL_ELEMENTS: ElementType[] = ['風', '火', '水', '雷', '冰', '木', '地', '光', '暗', '通用'];
const ALL_JOBS: HomesteadJob[] = ['澆水', '耕作', '手工', '鍛造', '採集', '元素石爐', '牧場', '搬運'];

type SubView = 'tracker' | 'map' | 'cabin' | 'homestead' | 'hatch';
type CaptureFilter = 'incomplete' | 'all' | 'zero' | 'done';

const emptyDraft = (): Omit<KiboEntry, 'id'> => ({
  dexNo: '',
  name: '',
  aliases: [],
  family: '',
  elements: ['通用'],
  region: '',
  tier: 'T1',
  combatRole: '',
  mountType: '無',
  homesteadJobs: [],
  traits: [],
  capturedCount: 0,
  targetCount: 5,
  notes: '',
});

export const KiboTab: React.FC<KiboTabProps> = ({
  kibos,
  cabinSpecimens,
  habitatMaps,
  habitatPins,
  hatchTasks,
  nowMs,
  onChangeKibos,
  onChangeCabinSpecimens,
  onChangeHabitatMaps,
  onChangeHabitatPins,
  onChangeHatchTasks,
  onStartLiveScan,
  onToast,
}) => {
  const [subView, setSubView] = useState<SubView>('tracker');
  const [mapFocusKiboId, setMapFocusKiboId] = useState<string | null>(null);
  const [captureFilter, setCaptureFilter] = useState<CaptureFilter>('incomplete');
  const [search, setSearch] = useState('');
  const [elementFilter, setElementFilter] = useState<ElementType | '全部'>('全部');
  const [regionFilter, setRegionFilter] = useState<string>('全部');
  const [traitFilter, setTraitFilter] = useState<string>('全部');
  const [jobFilter, setJobFilter] = useState<HomesteadJob | '全部'>('全部');
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  // 新增/編輯奇波 Modal
  const [editingId, setEditingId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState<Omit<KiboEntry, 'id'>>(emptyDraft());
  const [aliasInput, setAliasInput] = useState('');
  const [traitInput, setTraitInput] = useState('');

  // 新增孵化排程
  const [eggName, setEggName] = useState('');
  const [eggEl, setEggEl] = useState<ElementType>('風');
  const [eggMinutes, setEggMinutes] = useState(60);

  const stats = useMemo(() => {
    const total = kibos.length;
    const incomplete = kibos.filter((k) => k.capturedCount < k.targetCount).length;
    const zero = kibos.filter((k) => k.capturedCount === 0).length;
    const done = total - incomplete;
    const missingUnits = kibos.reduce(
      (sum, k) => sum + Math.max(0, k.targetCount - k.capturedCount),
      0
    );
    return { total, incomplete, zero, done, missingUnits };
  }, [kibos]);

  const allRegions = useMemo(() => {
    const set = new Set([...REGIONS, ...kibos.map((k) => k.region)].filter(Boolean));
    return Array.from(set);
  }, [kibos]);

  const allTraits = useMemo(() => {
    const set = new Set([...COMMON_TRAITS, ...kibos.flatMap((k) => k.traits)]);
    return Array.from(set);
  }, [kibos]);

  const filteredKibos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return kibos.filter((k) => {
      if (captureFilter === 'incomplete' && k.capturedCount >= k.targetCount) return false;
      if (captureFilter === 'zero' && k.capturedCount !== 0) return false;
      if (captureFilter === 'done' && k.capturedCount < k.targetCount) return false;
      if (elementFilter !== '全部' && !k.elements.includes(elementFilter)) return false;
      if (regionFilter !== '全部' && k.region !== regionFilter) return false;
      if (traitFilter !== '全部' && !k.traits.includes(traitFilter)) return false;
      if (jobFilter !== '全部' && !k.homesteadJobs.some((j) => j.job === jobFilter)) return false;
      if (q) {
        const hay = `${k.dexNo} ${k.name} ${(k.aliases || []).join(' ')} ${k.region} ${k.combatRole} ${k.traits.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [kibos, captureFilter, elementFilter, regionFilter, traitFilter, jobFilter, search]);

  const updateCount = (id: string, nextVal: number) => {
    const clamped = Math.max(0, Math.min(99, nextVal));
    onChangeKibos(
      kibos.map((k) => (k.id === id ? { ...k, capturedCount: clamped } : k))
    );
  };

  const openCreateModal = () => {
    setEditingId(null);
    setDraft(emptyDraft());
    setAliasInput('');
    setTraitInput('');
    setModalOpen(true);
  };

  const openEditModal = (k: KiboEntry) => {
    setEditingId(k.id);
    const { id: _id, ...rest } = k;
    setDraft({
      ...rest,
      elements: [...rest.elements],
      homesteadJobs: rest.homesteadJobs.map((j) => ({ ...j })),
      traits: [...rest.traits],
    });
    setAliasInput((k.aliases || []).join(', '));
    setTraitInput(k.traits.join(', '));
    setModalOpen(true);
  };

  const saveModal = () => {
    if (!draft.name.trim()) {
      onToast('請輸入奇波名稱');
      return;
    }
    const cleaned: Omit<KiboEntry, 'id'> = {
      ...draft,
      name: draft.name.trim(),
      capturedCount: Math.max(0, Math.min(99, Number(draft.capturedCount) || 0)),
      targetCount: Math.max(1, Math.min(99, Number(draft.targetCount) || 5)),
      aliases: aliasInput
        .split(/[,，\s]+/)
        .map((s) => s.trim())
        .filter(Boolean),
      traits: traitInput
        .split(/[,，]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    };
    if (editingId) {
      onChangeKibos(kibos.map((k) => (k.id === editingId ? { ...cleaned, id: editingId } : k)));
      onToast(`已更新奇波「${cleaned.name}」`);
    } else {
      const newEntry: KiboEntry = {
        ...cleaned,
        id: `kibo-${Date.now()}`,
      };
      onChangeKibos([newEntry, ...kibos]);
      onToast(`已新增奇波「${cleaned.name}」到圖鑑`);
    }
    setModalOpen(false);
  };

  const deleteKibo = (id: string, name: string) => {
    onChangeKibos(kibos.filter((k) => k.id !== id));
    onToast(`已移除奇波「${name}」`);
  };

  const toggleDraftElement = (el: ElementType) => {
    setDraft((prev) => {
      const exists = prev.elements.includes(el);
      const next = exists ? prev.elements.filter((e) => e !== el) : [...prev.elements, el];
      return { ...prev, elements: next.length ? next : ['通用'] };
    });
  };

  const addHatchTask = () => {
    if (!eggName.trim()) {
      onToast('請輸入奇波蛋名稱');
      return;
    }
    const next: HatchTask = {
      id: `hatch-${Date.now()}`,
      eggName: eggName.trim(),
      element: eggEl,
      startedAt: Date.now(),
      durationMinutes: Math.max(1, Number(eggMinutes) || 60),
    };
    onChangeHatchTasks([next, ...hatchTasks]);
    setEggName('');
    onToast('已加入孵化排程倒數！');
  };

  return (
    <div className="col">
      {/* 頂部子分頁與未滿 5 隻進度條 */}
      <div className="card">
        <div className="row-between wrap" style={{ marginBottom: 10 }}>
          <div className="pill-tabs">
            <button
              className={`pill-tab ${subView === 'tracker' ? 'active' : ''}`}
              onClick={() => setSubView('tracker')}
            >
              <Target size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
              圖志未滿 5 隻 ({stats.incomplete})
            </button>
            <button
              className={`pill-tab ${subView === 'map' ? 'active' : ''}`}
              onClick={() => {
                setMapFocusKiboId(null);
                setSubView('map');
              }}
            >
              <MapIcon size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
              🗺️ 棲息地地圖 ({habitatPins.length})
            </button>
            <button
              className={`pill-tab ${subView === 'cabin' ? 'active' : ''}`}
              onClick={() => setSubView('cabin')}
            >
              🏠 奇波小屋・潛能 S~SSS ({cabinSpecimens.length}
              {cabinSpecimens.some((s) => isUnprotectedGem(s, 'S')) ? ' 🚨' : ''})
            </button>
            <button
              className={`pill-tab ${subView === 'homestead' ? 'active' : ''}`}
              onClick={() => setSubView('homestead')}
            >
              <Home size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
              家園工種
            </button>
            <button
              className={`pill-tab ${subView === 'hatch' ? 'active' : ''}`}
              onClick={() => setSubView('hatch')}
            >
              <Egg size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
              孵化計時 ({hatchTasks.length})
            </button>
          </div>
          <div className="row" style={{ gap: 6 }}>
            {subView === 'tracker' && (
              <>
                <button
                  className="btn btn-secondary btn-sm"
                  title="補齊所有未建檔的官方 204 隻固定圖鑑 ID 與名稱（並自動清除非圖鑑雜訊，保留已掃進度）"
                  onClick={() => {
                    const mergedByNo = new Map<string, KiboEntry>();
                    const customKept: KiboEntry[] = [];
                    let dropped = 0;
                    for (const k of kibos) {
                      const cat = resolveCatalogEntry(k.dexNo, k.name);
                      if (!cat) {
                        const isAutoJunk =
                          /^(?:kibo-live-|kibo-ocr-|kibo-cat-)/.test(k.id || '') ||
                          /(?:連掃|辨識|總覽|黑影)/.test(k.notes || '');
                        if (isAutoJunk) {
                          dropped++;
                        } else {
                          customKept.push(k);
                        }
                        continue;
                      }
                      const prev = mergedByNo.get(cat.dexNo);
                      if (!prev) {
                        mergedByNo.set(cat.dexNo, {
                          ...k,
                          dexNo: cat.dexNo,
                          name: cat.name,
                          elements: [...cat.elements],
                          family: k.family || cat.family,
                        });
                      } else {
                        mergedByNo.set(cat.dexNo, {
                          ...prev,
                          capturedCount: Math.max(prev.capturedCount, k.capturedCount),
                          imageDataUrl: prev.imageDataUrl || k.imageDataUrl,
                          region: prev.region || k.region,
                          habitatDetails: prev.habitatDetails || k.habitatDetails,
                          habitatImageDataUrl: prev.habitatImageDataUrl || k.habitatImageDataUrl,
                          traits: Array.from(new Set([...(prev.traits || []), ...(k.traits || [])])),
                          homesteadJobs: prev.homesteadJobs?.length ? prev.homesteadJobs : k.homesteadJobs,
                          notes: prev.notes || k.notes,
                        });
                      }
                    }
                    let added = 0;
                    for (const c of KIBO_DEX_CATALOG) {
                      const norm = normalizeCatalogDexNo(c.dexNo);
                      if (mergedByNo.has(norm)) continue;
                      added++;
                      mergedByNo.set(norm, {
                        id: `kibo-cat-${norm.replace(/[^0-9A-Za-z]/g, '')}`,
                        dexNo: c.dexNo,
                        name: c.name,
                        aliases: c.nameHans && c.nameHans !== c.name ? [c.nameHans] : [],
                        family: c.family,
                        elements: [...c.elements],
                        region: '',
                        tier: 'T1',
                        combatRole: '',
                        mountType: '無',
                        homesteadJobs: [],
                        traits: [],
                        capturedCount: 0,
                        targetCount: 5,
                        notes: `固定圖鑑名單（${c.stage || '星臨圖志'}）`,
                      });
                    }
                    const next = [...Array.from(mergedByNo.values()), ...customKept].sort((a, b) =>
                      compareCatalogDexNo(a.dexNo, b.dexNo)
                    );
                    onChangeKibos(next);
                    onToast(
                      `✅ 已對齊官方 ${KIBO_DEX_CATALOG.length} 隻固定圖鑑（補齊 ${added} 隻${
                        dropped > 0 ? `、清除異常雜訊 ${dropped} 筆` : ''
                      }${customKept.length > 0 ? `、保留自訂 ${customKept.length} 隻` : ''}）`
                    );
                  }}
                >
                  📥 對齊 204 隻圖鑑
                </button>
              </>
            )}
            {onStartLiveScan && subView === 'tracker' && (
              <button
                className="btn btn-success btn-sm"
                onClick={() => onStartLiveScan('dex')}
              >
                ⚡ 連掃星臨圖志
              </button>
            )}
            <button className="btn btn-primary btn-sm" onClick={openCreateModal}>
              <Plus size={13} /> 新增奇波
            </button>
          </div>
        </div>

        {/* 整體滿 5 隻進度 */}
        <div className="row-between wrap" style={{ gap: 10, fontSize: 12 }}>
          <div className="row wrap" style={{ gap: 10 }}>
            <span>
              已達標 (≥5 隻)：<strong style={{ color: '#34d399' }}>{stats.done}</strong> / {stats.total} 種
            </span>
            <span>
              尚缺未滿 5 隻：<strong style={{ color: '#fda4af' }}>{stats.incomplete}</strong> 種（共還差{' '}
              <strong style={{ color: '#fde047' }}>{stats.missingUnits}</strong> 隻）
            </span>
            <span>
              完全未捕獲 (0/5)：<strong style={{ color: '#fb7185' }}>{stats.zero}</strong> 種
            </span>
          </div>
          <span style={{ fontWeight: 700, color: '#38bdf8' }}>
            {stats.total ? Math.round((stats.done / stats.total) * 100) : 0}% 滿捕率
          </span>
        </div>
        <div className="progress-track" style={{ marginTop: 6 }}>
          <div
            className="progress-fill done"
            style={{ width: `${stats.total ? (stats.done / stats.total) * 100 : 0}%` }}
          />
        </div>
      </div>

      {/* 子分頁 1：奇波頭像資料庫與未滿 5 隻追蹤 */}
      {subView === 'tracker' && (
        <>
          <div className="card col" style={{ gap: 8, padding: '10px 12px' }}>
            <div className="row-between wrap" style={{ gap: 8 }}>
              <div className="pill-tabs">
                <button
                  className={`pill-tab ${captureFilter === 'incomplete' ? 'active' : ''}`}
                  onClick={() => setCaptureFilter('incomplete')}
                >
                  未滿 5 隻 ({stats.incomplete})
                </button>
                <button
                  className={`pill-tab ${captureFilter === 'zero' ? 'active' : ''}`}
                  onClick={() => setCaptureFilter('zero')}
                >
                  未捕獲 ({stats.zero})
                </button>
                <button
                  className={`pill-tab ${captureFilter === 'done' ? 'active' : ''}`}
                  onClick={() => setCaptureFilter('done')}
                >
                  已滿 ({stats.done})
                </button>
                <button
                  className={`pill-tab ${captureFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setCaptureFilter('all')}
                >
                  全部 ({stats.total})
                </button>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <div className="row" style={{ position: 'relative' }}>
                  <Search
                    size={13}
                    style={{ position: 'absolute', left: 9, color: '#94a3b8', pointerEvents: 'none' }}
                  />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="搜尋名稱 / 編號 / 地區..."
                    style={{ paddingLeft: 27, width: 190 }}
                  />
                </div>
                <button
                  className={`btn btn-secondary btn-sm ${showMoreFilters ? 'active' : ''}`}
                  onClick={() => setShowMoreFilters((v) => !v)}
                >
                  <Filter size={12} /> 篩選
                  {[regionFilter, elementFilter, jobFilter, traitFilter].filter((x) => x !== '全部')
                    .length > 0 &&
                    ` (${
                      [regionFilter, elementFilter, jobFilter, traitFilter].filter(
                        (x) => x !== '全部'
                      ).length
                    })`}
                </button>
              </div>
            </div>

            {showMoreFilters && (
              <div className="adv-drawer">
                <div className="row wrap" style={{ gap: 7 }}>
                  <select
                    value={regionFilter}
                    onChange={(e) => setRegionFilter(e.target.value)}
                    title="依棲息地區篩選"
                  >
                    <option value="全部">全部地區</option>
                    {allRegions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <select
                    value={elementFilter}
                    onChange={(e) => setElementFilter(e.target.value as ElementType | '全部')}
                    title="依屬性篩選"
                  >
                    <option value="全部">全部屬性</option>
                    {ALL_ELEMENTS.map((el) => (
                      <option key={el} value={el}>
                        {el}屬性
                      </option>
                    ))}
                  </select>
                  <select
                    value={jobFilter}
                    onChange={(e) => setJobFilter(e.target.value as HomesteadJob | '全部')}
                    title="依家園工種篩選"
                  >
                    <option value="全部">全部家園工種</option>
                    {ALL_JOBS.map((j) => (
                      <option key={j} value={j}>
                        {j}
                      </option>
                    ))}
                  </select>
                  <select
                    value={traitFilter}
                    onChange={(e) => setTraitFilter(e.target.value)}
                    title="依詞條篩選"
                  >
                    <option value="全部">全部詞條/天賦</option>
                    {allTraits.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  {(regionFilter !== '全部' ||
                    elementFilter !== '全部' ||
                    jobFilter !== '全部' ||
                    traitFilter !== '全部' ||
                    search) && (
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setRegionFilter('全部');
                        setElementFilter('全部');
                        setJobFilter('全部');
                        setTraitFilter('全部');
                        setSearch('');
                      }}
                    >
                      重設
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {filteredKibos.length === 0 ? (
            <div className="card col" style={{ alignItems: 'center', textAlign: 'center', padding: 28 }}>
              <div style={{ fontWeight: 700 }}>
                {kibos.length === 0 ? '目前尚無任何奇波資料' : '沒有符合篩選條件的奇波'}
              </div>
              <div className="muted" style={{ fontSize: 12 }}>
                {kibos.length === 0
                  ? '可點擊下方按鈕手動新增奇波、至「抓圖辨識計算」截圖自動建立，或至「資料匯入」匯入 JSON。'
                  : '你可以切換上方「全部奇波」檢視，或清除篩選條件。'}
              </div>
              {kibos.length === 0 && (
                <button className="btn btn-primary" onClick={openCreateModal}>
                  <Plus size={14} /> 新增第一隻奇波
                </button>
              )}
            </div>
          ) : (
            <div className="grid-2">
              {filteredKibos.map((k) => {
                const remain = Math.max(0, k.targetCount - k.capturedCount);
                const isDone = remain === 0;
                const pct = Math.min(100, (k.capturedCount / Math.max(1, k.targetCount)) * 100);
                return (
                  <div
                    key={k.id}
                    className="card col"
                    style={{
                      gap: 7,
                      borderColor: isDone
                        ? 'rgba(52, 211, 153, 0.35)'
                        : remain >= 4
                        ? 'rgba(251, 113, 133, 0.45)'
                        : 'rgba(56, 189, 248, 0.28)',
                    }}
                  >
                    <div className="row-between" style={{ alignItems: 'flex-start' }}>
                      <div className="row" style={{ gap: 10 }}>
                        <KiboAvatar
                          name={k.name}
                          dexNo={k.dexNo}
                          imageDataUrl={k.imageDataUrl}
                          element={k.elements[0]}
                          size={56}
                          isSilhouette={k.capturedCount === 0}
                          onUpload={(url) => {
                            onChangeKibos(
                              kibos.map((item) =>
                                item.id === k.id ? { ...item, imageDataUrl: url } : item
                              )
                            );
                            onToast(`已更新「${k.name}」的奇波頭像`);
                          }}
                        />
                        <div className="col" style={{ gap: 4 }}>
                          <div className="row wrap" style={{ gap: 5 }}>
                            <span
                              className="muted"
                              style={{ fontSize: 11, fontFamily: 'Consolas, monospace' }}
                            >
                              {k.dexNo}
                            </span>
                            <span style={{ fontWeight: 800, fontSize: 14.5 }}>{k.name}</span>
                            {k.elements.map((el) => (
                              <ElementBadge key={el} element={el} />
                            ))}
                          </div>
                          <div className="row wrap" style={{ gap: 5, fontSize: 11.5 }}>
                            <MapPin size={11} color="#38bdf8" />
                            <span style={{ color: '#bae6fd' }}>
                              {k.region ||
                                (() => {
                                  const ref = lookupCommunityHabitat(k.dexNo, k.name);
                                  return ref ? `${ref.region}・${ref.subArea}` : '未標記棲息地';
                                })()}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="row" style={{ gap: 3 }}>
                        <button
                          className="icon-btn"
                          style={{ padding: '3px 6px' }}
                          onClick={() => {
                            setMapFocusKiboId(k.id);
                            setSubView('map');
                          }}
                          title="在地圖顯示棲息地"
                        >
                          <MapIcon size={12} />
                        </button>
                        <button
                          className="icon-btn"
                          style={{ padding: '3px 6px' }}
                          onClick={() => openEditModal(k)}
                          title="編輯奇波"
                        >
                          <Edit3 size={12} />
                        </button>
                        <button
                          className="icon-btn danger"
                          style={{ padding: '3px 6px' }}
                          onClick={() => deleteKibo(k.id, k.name)}
                          title="刪除"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    {(k.homesteadJobs.length > 0 || k.traits.length > 0 || k.habitatDetails) && (
                      <div className="row wrap" style={{ gap: 4 }}>
                        {k.homesteadJobs.map((j, idx) => (
                          <span key={idx} className="tag" style={{ fontSize: 10.5, color: '#bae6fd' }}>
                            {j.job} Lv.{j.level}
                          </span>
                        ))}
                        {k.traits.map((t) => (
                          <span key={t} className="tag tag-gold" style={{ fontSize: 10.5 }}>
                            ✦ {t}
                          </span>
                        ))}
                        {k.habitatDetails && (
                          <span className="muted" style={{ fontSize: 10.5 }}>
                            {k.habitatDetails}
                          </span>
                        )}
                      </div>
                    )}

                    {/* 核心：5 隻捕獲進度控制列 */}
                    <div
                      style={{
                        marginTop: 2,
                        padding: '7px 9px',
                        borderRadius: 8,
                        background: 'rgba(9, 15, 29, 0.72)',
                        border: '1px solid rgba(148, 163, 184, 0.16)',
                      }}
                    >
                      <div className="row-between" style={{ marginBottom: 5 }}>
                        <div className="row" style={{ gap: 6 }}>
                          <span style={{ fontWeight: 700, fontSize: 12.5 }}>
                            捕獲進度：{k.capturedCount} / {k.targetCount}
                          </span>
                          {isDone ? (
                            <span className="tag tag-emerald">
                              <Check size={11} /> 已滿 {k.targetCount} 隻
                            </span>
                          ) : (
                            <span className="tag tag-rose">還差 {remain} 隻</span>
                          )}
                        </div>
                        <div className="row" style={{ gap: 4 }}>
                          <button
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '2px 7px' }}
                            onClick={() => updateCount(k.id, k.capturedCount - 1)}
                          >
                            <Minus size={11} />
                          </button>
                          <button
                            className="btn btn-success btn-sm"
                            style={{ padding: '2px 8px' }}
                            onClick={() => updateCount(k.id, k.capturedCount + 1)}
                          >
                            <Plus size={11} /> +1
                          </button>
                          {!isDone && (
                            <button
                              className="btn btn-primary btn-sm"
                              style={{ padding: '2px 7px', fontSize: 11 }}
                              onClick={() => updateCount(k.id, k.targetCount)}
                              title="直接標記為已捕滿 5 隻"
                            >
                              滿5
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="progress-track" style={{ height: 6 }}>
                        <div
                          className={`progress-fill ${isDone ? 'done' : ''}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    {k.notes && (
                      <div className="muted" style={{ fontSize: 11 }}>
                        備註：{k.notes}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* 子分頁 1.2：奇波棲息地互動地圖 */}
      {subView === 'map' && (
        <HabitatMapView
          kibos={kibos}
          maps={habitatMaps}
          pins={habitatPins}
          focusKiboId={mapFocusKiboId}
          onChangeMaps={onChangeHabitatMaps}
          onChangePins={onChangeHabitatPins}
          onIncrementKibo={(id, delta) => {
            const target = kibos.find((k) => k.id === id);
            if (target) updateCount(id, target.capturedCount + delta);
          }}
          onToast={onToast}
        />
      )}

      {/* 子分頁 1.5：奇波小屋・潛能 S~SSS 胚子庫 */}
      {subView === 'cabin' && (
        <CabinWarehouseView
          specimens={cabinSpecimens}
          kibos={kibos}
          onChangeSpecimens={onChangeCabinSpecimens}
          onStartCabinScan={onStartLiveScan ? () => onStartLiveScan('cabin') : undefined}
          onToast={onToast}
        />
      )}

      {/* 子分頁 2：家園分工看板 */}
      {subView === 'homestead' && (
        <div className="grid-2">
          {ALL_JOBS.map((job) => {
            const workers = kibos
              .map((k) => ({
                kibo: k,
                lvl: k.homesteadJobs.find((j) => j.job === job)?.level || 0,
              }))
              .filter((x) => x.lvl > 0)
              .sort((a, b) => b.lvl - a.lvl);

            return (
              <div key={job} className="card">
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <div className="card-title" style={{ marginBottom: 0 }}>
                    <Home size={14} color="#38bdf8" />
                    {job} 推薦奇波
                  </div>
                  <span className="muted" style={{ fontSize: 11 }}>
                    共 {workers.length} 種可派工
                  </span>
                </div>
                {workers.length === 0 ? (
                  <div className="muted" style={{ fontSize: 12 }}>
                    尚無對應工種的奇波資料
                  </div>
                ) : (
                  <div className="col" style={{ gap: 6 }}>
                    {workers.slice(0, 5).map(({ kibo, lvl }) => (
                      <div
                        key={kibo.id}
                        className="row-between"
                        style={{
                          padding: '6px 8px',
                          borderRadius: 7,
                          background: 'rgba(15, 23, 42, 0.55)',
                        }}
                      >
                        <div className="row wrap" style={{ gap: 7 }}>
                          <KiboAvatar
                            name={kibo.name}
                            dexNo={kibo.dexNo}
                            imageDataUrl={kibo.imageDataUrl}
                            element={kibo.elements[0]}
                            size={30}
                            isSilhouette={kibo.capturedCount === 0}
                          />
                          <span style={{ fontWeight: 700 }}>{kibo.name}</span>
                          <span className="tag tag-gold">Lv.{lvl}</span>
                          {kibo.traits.slice(0, 2).map((t) => (
                            <span key={t} className="muted" style={{ fontSize: 11 }}>
                              ✦{t}
                            </span>
                          ))}
                        </div>
                        <span
                          className={`tag ${
                            kibo.capturedCount >= kibo.targetCount ? 'tag-emerald' : 'tag-rose'
                          }`}
                          style={{ fontSize: 10.5 }}
                        >
                          已抓 {kibo.capturedCount}/{kibo.targetCount}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 子分頁 3：孵化排程計時 */}
      {subView === 'hatch' && (
        <div className="col">
          <div className="card">
            <div className="card-title">
              <Egg size={15} color="#fde047" />
              新增奇波蛋孵化計時
            </div>
            <div className="row wrap" style={{ gap: 8 }}>
              <input
                value={eggName}
                onChange={(e) => setEggName(e.target.value)}
                placeholder="例如：風光大型奇波蛋（森彩靈蝶）"
                style={{ flex: 1, minWidth: 200 }}
              />
              <select value={eggEl} onChange={(e) => setEggEl(e.target.value as ElementType)}>
                {ALL_ELEMENTS.map((el) => (
                  <option key={el} value={el}>
                    {el}屬性
                  </option>
                ))}
              </select>
              <div className="row" style={{ gap: 4 }}>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={eggMinutes}
                  onChange={(e) => setEggMinutes(Number(e.target.value))}
                  style={{ width: 76 }}
                />
                <span className="muted">分鐘</span>
              </div>
              <button className="btn btn-primary" onClick={addHatchTask}>
                <Plus size={13} /> 開始計時
              </button>
            </div>
          </div>

          <div className="grid-2">
            {hatchTasks.map((h) => {
              const endAt = h.startedAt + h.durationMinutes * 60000;
              const remMin = Math.max(0, Math.ceil((endAt - nowMs) / 60000));
              const pct = Math.min(
                100,
                Math.max(0, ((nowMs - h.startedAt) / (h.durationMinutes * 60000)) * 100)
              );
              return (
                <div key={h.id} className="card col" style={{ gap: 6 }}>
                  <div className="row-between">
                    <div className="row" style={{ gap: 6 }}>
                      <ElementBadge element={h.element} />
                      <span style={{ fontWeight: 700 }}>{h.eggName}</span>
                    </div>
                    <button
                      className="icon-btn danger"
                      style={{ padding: '3px 6px' }}
                      onClick={() => onChangeHatchTasks(hatchTasks.filter((x) => x.id !== h.id))}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  <div className="row-between" style={{ fontSize: 12 }}>
                    <span className="muted">總計 {h.durationMinutes} 分鐘</span>
                    <span style={{ color: remMin === 0 ? '#34d399' : '#fde047', fontWeight: 700 }}>
                      {remMin === 0 ? '孵化完成，可領取！' : `剩餘 ${formatDurationMinutes(remMin)}`}
                    </span>
                  </div>
                  <div className="progress-track">
                    <div
                      className={`progress-fill ${remMin === 0 ? 'done' : ''}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 新增 / 編輯奇波 Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-box col" onClick={(e) => e.stopPropagation()}>
            <div className="row-between">
              <div style={{ fontWeight: 800, fontSize: 15 }}>
                {editingId ? '編輯奇波資料' : '新增奇波至圖鑑'}
              </div>
              <button className="icon-btn" onClick={() => setModalOpen(false)}>
                <X size={14} />
              </button>
            </div>

            <div className="grid-2">
              <div>
                <label className="field-label">奇波名稱 *</label>
                <input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  style={{ width: '100%' }}
                  placeholder="例：森彩靈蝶"
                />
              </div>
              <div>
                <label className="field-label">圖鑑編號</label>
                <input
                  value={draft.dexNo}
                  onChange={(e) => setDraft({ ...draft, dexNo: e.target.value })}
                  style={{ width: '100%' }}
                  placeholder="NO.200"
                />
              </div>
              <div>
                <label className="field-label">棲息地 / 地區</label>
                <input
                  value={draft.region}
                  onChange={(e) => setDraft({ ...draft, region: e.target.value })}
                  list="region-suggestions"
                  style={{ width: '100%' }}
                />
                <datalist id="region-suggestions">
                  {REGIONS.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="field-label">種族 / 強度分級</label>
                <div className="row">
                  <input
                    value={draft.family}
                    onChange={(e) => setDraft({ ...draft, family: e.target.value })}
                    style={{ flex: 1 }}
                  />
                  <select
                    value={draft.tier}
                    onChange={(e) => setDraft({ ...draft, tier: e.target.value as KiboEntry['tier'] })}
                  >
                    <option value="T0">T0</option>
                    <option value="T0.5">T0.5</option>
                    <option value="T1">T1</option>
                    <option value="T2">T2</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="field-label">目前已捕獲隻數</label>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={draft.capturedCount}
                  onChange={(e) => setDraft({ ...draft, capturedCount: Number(e.target.value) })}
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <label className="field-label">目標捕獲數（預設 5）</label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={draft.targetCount}
                  onChange={(e) => setDraft({ ...draft, targetCount: Number(e.target.value) })}
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            <div>
              <label className="field-label">元素屬性（可複選）</label>
              <div className="row wrap" style={{ gap: 5 }}>
                {ALL_ELEMENTS.map((el) => {
                  const active = draft.elements.includes(el);
                  const meta = ELEMENT_META[el];
                  return (
                    <button
                      key={el}
                      type="button"
                      className="tag"
                      onClick={() => toggleDraftElement(el)}
                      style={{
                        cursor: 'pointer',
                        color: active ? meta.color : '#64748b',
                        background: active ? meta.bg : 'rgba(15,23,42,0.5)',
                        borderColor: active ? meta.border : 'rgba(148,163,184,0.2)',
                      }}
                    >
                      {el}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid-2">
              <div>
                <label className="field-label">戰鬥定位 / 技能特點</label>
                <input
                  value={draft.combatRole}
                  onChange={(e) => setDraft({ ...draft, combatRole: e.target.value })}
                  style={{ width: '100%' }}
                  placeholder="例：擊破 / 輔助 / 輸出"
                />
              </div>
              <div>
                <label className="field-label">坐騎類型</label>
                <select
                  value={draft.mountType || '無'}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      mountType: e.target.value as KiboEntry['mountType'],
                    })
                  }
                  style={{ width: '100%' }}
                >
                  <option value="無">無</option>
                  <option value="陸行">陸行</option>
                  <option value="水上">水上</option>
                  <option value="飛行">飛行</option>
                </select>
              </div>
            </div>

            <div>
              <label className="field-label">家園工種（點擊開關，點後可調等級 1~4）</label>
              <div className="row wrap" style={{ gap: 5 }}>
                {ALL_JOBS.map((job) => {
                  const found = draft.homesteadJobs.find((j) => j.job === job);
                  return (
                    <div key={job} className="row" style={{ gap: 2 }}>
                      <button
                        type="button"
                        className={`tag ${found ? 'tag-emerald' : ''}`}
                        style={{ cursor: 'pointer' }}
                        onClick={() => {
                          if (found) {
                            setDraft({
                              ...draft,
                              homesteadJobs: draft.homesteadJobs.filter((j) => j.job !== job),
                            });
                          } else {
                            setDraft({
                              ...draft,
                              homesteadJobs: [...draft.homesteadJobs, { job, level: 1 }],
                            });
                          }
                        }}
                      >
                        {job}
                        {found ? ` Lv.${found.level}` : ''}
                      </button>
                      {found && (
                        <button
                          type="button"
                          className="tag"
                          style={{ cursor: 'pointer', padding: '2px 5px' }}
                          title="切換等級 1→4"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              homesteadJobs: draft.homesteadJobs.map((j) =>
                                j.job === job ? { ...j, level: (j.level % 4) + 1 } : j
                              ),
                            })
                          }
                        >
                          +
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid-2">
              <div>
                <label className="field-label">別稱 / 簡體名（逗號分隔，強化截圖 OCR 辨識）</label>
                <input
                  value={aliasInput}
                  onChange={(e) => setAliasInput(e.target.value)}
                  style={{ width: '100%' }}
                  placeholder="例：森彩灵蝶, 靈蝶"
                />
              </div>
              <div>
                <label className="field-label">詞條 / 天賦（逗號分隔）</label>
                <input
                  value={traitInput}
                  onChange={(e) => setTraitInput(e.target.value)}
                  style={{ width: '100%' }}
                  placeholder="例：澆水先鋒, 小胃口的好幫手"
                />
              </div>
            </div>

            <div>
              <label className="field-label">棲息地出沒細節（傳送點 / 白天或夜晚等）</label>
              <input
                value={draft.habitatDetails || ''}
                onChange={(e) => setDraft({ ...draft, habitatDetails: e.target.value })}
                style={{ width: '100%' }}
                placeholder="例：新芽林地北側河邊・白天出沒"
              />
            </div>

            <div className="grid-2">
              <div className="col" style={{ gap: 5 }}>
                <label className="field-label">奇波圖片 / 立繪縮圖</label>
                <div className="row" style={{ gap: 8 }}>
                  {draft.imageDataUrl && (
                    <img
                      src={draft.imageDataUrl}
                      alt="縮圖"
                      style={{ width: 46, height: 46, borderRadius: 8, objectFit: 'cover' }}
                    />
                  )}
                  <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                    <ImageIcon size={12} /> 上傳奇波圖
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
                </div>
              </div>
              <div className="col" style={{ gap: 5 }}>
                <label className="field-label">棲息地地圖截圖（選填）</label>
                <div className="row" style={{ gap: 8 }}>
                  {draft.habitatImageDataUrl && (
                    <img
                      src={draft.habitatImageDataUrl}
                      alt="棲息地圖"
                      style={{ width: 64, height: 40, borderRadius: 6, objectFit: 'cover' }}
                    />
                  )}
                  <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                    <MapIcon size={12} /> 上傳棲息地圖
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const dataUrl = await resizeImageFileToDataUrl(f, 520, 320, 0.85);
                        setDraft({ ...draft, habitatImageDataUrl: dataUrl });
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>

            <div>
              <label className="field-label">備註</label>
              <textarea
                rows={2}
                value={draft.notes || ''}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                style={{ width: '100%', resize: 'vertical' }}
              />
            </div>

            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
              <button className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                取消
              </button>
              <button className="btn btn-primary" onClick={saveModal}>
                儲存奇波
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
