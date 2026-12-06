import React, { useState } from 'react';
import { Calculator, Plus, Sparkles, Trash2 } from 'lucide-react';
import { BannerType, GachaRecord, GachaState } from '../types';

interface GachaTabProps {
  gacha: GachaState;
  onChangeGacha: (next: GachaState) => void;
  onToast: (msg: string) => void;
}

const BANNER_LABELS: Record<BannerType, string> = {
  limited: '限定角色池 (90保底)',
  standard: '恆常觀測 / 常駐池 (90保底 + 50抽自選)',
  novice: '始源觀測 / 新手池 (30抽必出5★・8折)',
};

export const GachaTab: React.FC<GachaTabProps> = ({ gacha, onChangeGacha, onToast }) => {
  const [banner, setBanner] = useState<BannerType>('limited');
  const [itemName, setItemName] = useState('');
  const [rarity, setRarity] = useState<4 | 5>(5);
  const [isUp, setIsUp] = useState(true);

  const futureStones = gacha.starStones + gacha.dailyIncome * gacha.daysPlanned;
  const currentLimitedPulls = Math.floor(gacha.starStones / 160) + gacha.limitedTickets;
  const plannedLimitedPulls = Math.floor(futureStones / 160) + gacha.limitedTickets;

  const limitedRemainToSoft = Math.max(0, 90 - gacha.pity.limited);
  const limitedRemainToHardUp = gacha.pity.limitedGuaranteed
    ? limitedRemainToSoft
    : limitedRemainToSoft + 90;

  const standardRemain = Math.max(0, 90 - gacha.pity.standard);
  const standardSelectorRemain = Math.max(0, 50 - gacha.pity.standardTotal);
  const noviceRemain = Math.max(0, 30 - gacha.pity.noviceTotal);

  const addPullCount = (targetBanner: BannerType, count: number) => {
    const next = { ...gacha, pity: { ...gacha.pity } };
    if (targetBanner === 'limited') {
      next.pity.limited = Math.min(90, next.pity.limited + count);
    } else if (targetBanner === 'standard') {
      next.pity.standard = Math.min(90, next.pity.standard + count);
      next.pity.standardTotal += count;
    } else {
      next.pity.novice = Math.min(30, next.pity.novice + count);
      next.pity.noviceTotal = Math.min(30, next.pity.noviceTotal + count);
    }
    onChangeGacha(next);
    onToast(`已在「${BANNER_LABELS[targetBanner].split(' ')[0]}」計入 +${count} 抽`);
  };

  const addRecord = () => {
    if (!itemName.trim()) {
      onToast('請輸入抽到的角色 / 物品名稱');
      return;
    }
    const pityAtPull =
      banner === 'limited'
        ? gacha.pity.limited || 1
        : banner === 'standard'
        ? gacha.pity.standard || 1
        : gacha.pity.novice || 1;

    const rec: GachaRecord = {
      id: `g-${Date.now()}`,
      banner,
      itemName: itemName.trim(),
      rarity,
      isUp: banner === 'limited' && rarity === 5 ? isUp : undefined,
      pityAtPull,
      date: new Date().toISOString().slice(0, 10),
    };

    const nextPity = { ...gacha.pity };
    if (rarity === 5) {
      if (banner === 'limited') {
        nextPity.limited = 0;
        nextPity.limitedGuaranteed = !isUp; // 歪了下次必大保底
      } else if (banner === 'standard') {
        nextPity.standard = 0;
      } else {
        nextPity.novice = 0;
      }
    }

    onChangeGacha({
      ...gacha,
      pity: nextPity,
      records: [rec, ...gacha.records],
    });
    setItemName('');
    onToast(
      rarity === 5
        ? `已紀錄 5★「${rec.itemName}」（${pityAtPull} 抽），並自動歸零該池保底！`
        : `已紀錄 4★「${rec.itemName}」`
    );
  };

  const fiveStarRecords = gacha.records.filter((r) => r.rarity === 5);
  const avgPity = fiveStarRecords.length
    ? (
        fiveStarRecords.reduce((s, r) => s + r.pityAtPull, 0) / fiveStarRecords.length
      ).toFixed(1)
    : '-';

  return (
    <div className="col">
      {/* 三大卡池保底監控 */}
      <div className="grid-3">
        <div className="card col" style={{ borderColor: 'rgba(253, 224, 71, 0.45)' }}>
          <div className="row-between">
            <span style={{ fontWeight: 700, color: '#fde047' }}>限定角色池</span>
            <label className="row" style={{ fontSize: 11, gap: 4, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={gacha.pity.limitedGuaranteed}
                onChange={(e) =>
                  onChangeGacha({
                    ...gacha,
                    pity: { ...gacha.pity, limitedGuaranteed: e.target.checked },
                  })
                }
              />
              大保底狀態
            </label>
          </div>
          <div className="row-between" style={{ alignItems: 'baseline' }}>
            <span className="stat-value" style={{ color: '#fde047' }}>
              {gacha.pity.limited}{' '}
              <span className="muted" style={{ fontSize: 13 }}>
                / 90
              </span>
            </span>
            <span className="tag tag-gold">距保底 {limitedRemainToSoft} 抽</span>
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${Math.min(100, (gacha.pity.limited / 90) * 100)}%` }}
            />
          </div>
          <div className="row" style={{ gap: 5 }}>
            <button
              className="btn btn-secondary btn-sm"
              style={{ flex: 1 }}
              onClick={() => addPullCount('limited', 1)}
            >
              +1 抽
            </button>
            <button
              className="btn btn-primary btn-sm"
              style={{ flex: 1 }}
              onClick={() => addPullCount('limited', 10)}
            >
              +10 連
            </button>
          </div>
        </div>

        <div className="card col">
          <div className="row-between">
            <span style={{ fontWeight: 700, color: '#38bdf8' }}>恆常觀測（常駐）</span>
            <span className="tag" style={{ fontSize: 10.5 }}>
              50抽自選：{Math.min(50, gacha.pity.standardTotal)}/50
            </span>
          </div>
          <div className="row-between" style={{ alignItems: 'baseline' }}>
            <span className="stat-value" style={{ color: '#38bdf8' }}>
              {gacha.pity.standard}{' '}
              <span className="muted" style={{ fontSize: 13 }}>
                / 90
              </span>
            </span>
            <span className="muted" style={{ fontSize: 11.5 }}>
              {standardSelectorRemain === 0
                ? '已解鎖自選 5★！'
                : `自選還差 ${standardSelectorRemain} 抽`}
            </span>
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${Math.min(100, (gacha.pity.standard / 90) * 100)}%` }}
            />
          </div>
          <div className="row" style={{ gap: 5 }}>
            <button
              className="btn btn-secondary btn-sm"
              style={{ flex: 1 }}
              onClick={() => addPullCount('standard', 1)}
            >
              +1 抽
            </button>
            <button
              className="btn btn-secondary btn-sm"
              style={{ flex: 1 }}
              onClick={() => addPullCount('standard', 10)}
            >
              +10 連
            </button>
          </div>
          <div className="muted" style={{ fontSize: 10.5 }}>
            距下個常駐五星最多 {standardRemain} 抽
          </div>
        </div>

        <div className="card col">
          <div className="row-between">
            <span style={{ fontWeight: 700, color: '#34d399' }}>始源觀測（新手）</span>
            <span className="tag tag-emerald" style={{ fontSize: 10.5 }}>
              十連 8 折
            </span>
          </div>
          <div className="row-between" style={{ alignItems: 'baseline' }}>
            <span className="stat-value" style={{ color: '#34d399' }}>
              {gacha.pity.noviceTotal}{' '}
              <span className="muted" style={{ fontSize: 13 }}>
                / 30
              </span>
            </span>
            <span className="muted" style={{ fontSize: 11.5 }}>
              {noviceRemain === 0 ? '新手池已畢業 ✓' : `還差 ${noviceRemain} 抽`}
            </span>
          </div>
          <div className="progress-track">
            <div
              className="progress-fill done"
              style={{ width: `${Math.min(100, (gacha.pity.noviceTotal / 30) * 100)}%` }}
            />
          </div>
          <div className="row" style={{ gap: 5 }}>
            <button
              className="btn btn-secondary btn-sm"
              style={{ flex: 1 }}
              disabled={noviceRemain === 0}
              onClick={() => addPullCount('novice', 10)}
            >
              +10 連（僅耗 8 券）
            </button>
          </div>
        </div>
      </div>

      {/* 下半部：星石資源試算 + 抽卡紀錄 */}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card col">
          <div className="card-title" style={{ marginBottom: 4 }}>
            <Calculator size={15} color="#fde047" />
            星石與未來抽數試算器
          </div>
          <div className="grid-2">
            <div>
              <label className="field-label">現有星石（160 / 抽）</label>
              <input
                type="number"
                min={0}
                value={gacha.starStones}
                onChange={(e) =>
                  onChangeGacha({ ...gacha, starStones: Number(e.target.value) || 0 })
                }
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <label className="field-label">限定抽卡券</label>
              <input
                type="number"
                min={0}
                value={gacha.limitedTickets}
                onChange={(e) =>
                  onChangeGacha({ ...gacha, limitedTickets: Number(e.target.value) || 0 })
                }
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <label className="field-label">純粹憶痕（常駐券）</label>
              <input
                type="number"
                min={0}
                value={gacha.standardTickets}
                onChange={(e) =>
                  onChangeGacha({ ...gacha, standardTickets: Number(e.target.value) || 0 })
                }
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <label className="field-label">每日預估收入 / 存幾天</label>
              <div className="row" style={{ gap: 5 }}>
                <input
                  type="number"
                  min={0}
                  value={gacha.dailyIncome}
                  onChange={(e) =>
                    onChangeGacha({ ...gacha, dailyIncome: Number(e.target.value) || 0 })
                  }
                  style={{ width: '50%' }}
                  title="每日星石收入"
                />
                <input
                  type="number"
                  min={0}
                  value={gacha.daysPlanned}
                  onChange={(e) =>
                    onChangeGacha({ ...gacha, daysPlanned: Number(e.target.value) || 0 })
                  }
                  style={{ width: '50%' }}
                  title="預計存幾天"
                />
              </div>
            </div>
          </div>

          <div
            className="col"
            style={{
              padding: 10,
              borderRadius: 8,
              background: 'rgba(15, 23, 42, 0.7)',
              border: '1px solid rgba(253, 224, 71, 0.3)',
              gap: 5,
            }}
          >
            <div className="row-between">
              <span>目前立即可抽（限定池）：</span>
              <strong style={{ color: '#fde047', fontSize: 15 }}>{currentLimitedPulls} 抽</strong>
            </div>
            <div className="row-between">
              <span>{gacha.daysPlanned} 天後預估總可抽：</span>
              <strong style={{ color: '#38bdf8', fontSize: 15 }}>{plannedLimitedPulls} 抽</strong>
            </div>
            <div className="row-between" style={{ fontSize: 12 }}>
              <span className="muted">距離小保底還需：</span>
              <strong
                style={{
                  color: plannedLimitedPulls >= limitedRemainToSoft ? '#34d399' : '#fda4af',
                }}
              >
                {plannedLimitedPulls >= limitedRemainToSoft
                  ? '資源足夠 ✓'
                  : `缺 ${limitedRemainToSoft - plannedLimitedPulls} 抽`}
              </strong>
            </div>
            <div className="row-between" style={{ fontSize: 12 }}>
              <span className="muted">確保必中 UP（含大保底）需：</span>
              <strong
                style={{
                  color: plannedLimitedPulls >= limitedRemainToHardUp ? '#34d399' : '#fda4af',
                }}
              >
                {limitedRemainToHardUp} 抽（
                {plannedLimitedPulls >= limitedRemainToHardUp
                  ? '穩拿 ✓'
                  : `還差 ${limitedRemainToHardUp - plannedLimitedPulls} 抽`}
                ）
              </strong>
            </div>
          </div>
        </div>

        {/* 右欄：出金紀錄與統計 */}
        <div className="card col">
          <div className="row-between">
            <div className="card-title" style={{ marginBottom: 0 }}>
              <Sparkles size={15} color="#fde047" />
              抽卡出金紀錄（平均出金：{avgPity} 抽）
            </div>
            <span className="muted" style={{ fontSize: 11 }}>
              共 {gacha.records.length} 筆
            </span>
          </div>

          <div className="row wrap" style={{ gap: 6 }}>
            <select
              value={banner}
              onChange={(e) => setBanner(e.target.value as BannerType)}
              style={{ width: 110 }}
            >
              <option value="limited">限定池</option>
              <option value="standard">常駐池</option>
              <option value="novice">新手池</option>
            </select>
            <input
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="角色名（例：塗山小玉）"
              style={{ flex: 1, minWidth: 110 }}
            />
            <select
              value={rarity}
              onChange={(e) => setRarity(Number(e.target.value) as 4 | 5)}
              style={{ width: 62 }}
            >
              <option value={5}>5★</option>
              <option value={4}>4★</option>
            </select>
            {banner === 'limited' && rarity === 5 && (
              <label className="row" style={{ gap: 4, fontSize: 11.5 }}>
                <input
                  type="checkbox"
                  checked={isUp}
                  onChange={(e) => setIsUp(e.target.checked)}
                />
                當期UP
              </label>
            )}
            <button className="btn btn-primary btn-sm" onClick={addRecord}>
              <Plus size={12} /> 紀錄
            </button>
          </div>

          <div className="col" style={{ gap: 5, maxHeight: 220, overflowY: 'auto' }}>
            {gacha.records.length === 0 ? (
              <div className="muted" style={{ fontSize: 12, padding: '18px 0', textAlign: 'center' }}>
                尚無抽卡紀錄，可於上方手動新增或由「抓圖辨識」匯入。
              </div>
            ) : (
              gacha.records.map((r) => (
                <div
                  key={r.id}
                  className="row-between"
                  style={{
                    padding: '6px 9px',
                    borderRadius: 7,
                    background:
                      r.rarity === 5 ? 'rgba(253, 224, 71, 0.1)' : 'rgba(15, 23, 42, 0.55)',
                    border:
                      r.rarity === 5
                        ? '1px solid rgba(253, 224, 71, 0.35)'
                        : '1px solid rgba(148, 163, 184, 0.14)',
                  }}
                >
                  <div className="row wrap" style={{ gap: 6 }}>
                    <span className={`tag ${r.rarity === 5 ? 'tag-gold' : ''}`}>
                      {r.rarity}★
                    </span>
                    <strong>{r.itemName}</strong>
                    <span className="muted" style={{ fontSize: 11 }}>
                      {r.banner === 'limited' ? '限定' : r.banner === 'standard' ? '常駐' : '新手'}・
                      {r.pityAtPull} 抽
                    </span>
                    {r.banner === 'limited' && r.rarity === 5 && (
                      <span className={`tag ${r.isUp ? 'tag-emerald' : 'tag-rose'}`}>
                        {r.isUp ? '中UP' : '歪常駐'}
                      </span>
                    )}
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <span className="muted" style={{ fontSize: 10.5 }}>
                      {r.date}
                    </span>
                    <button
                      className="icon-btn danger"
                      style={{ padding: '2px 5px' }}
                      onClick={() =>
                        onChangeGacha({
                          ...gacha,
                          records: gacha.records.filter((x) => x.id !== r.id),
                        })
                      }
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
