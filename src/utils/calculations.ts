import { CharacterEntry, DamageBuild, MaterialInventory, StaminaState } from '../types';

export function computeLiveStamina(stamina: StaminaState, nowMs = Date.now()) {
  const elapsedMin = Math.max(0, (nowMs - stamina.updatedAt) / 60000);
  // 回復速度填 0 或空白時避免除以 0 產生 NaN / Infinity
  const regen = stamina.regenMinutesPerPoint > 0 ? stamina.regenMinutesPerPoint : 6;
  const gained = Math.floor(elapsedMin / regen);
  // 用道具溢出上限的體力不會自然回復，也不該被截回上限
  const liveCurrent =
    stamina.current >= stamina.max
      ? stamina.current
      : Math.min(stamina.max, stamina.current + gained);
  const missing = Math.max(0, stamina.max - liveCurrent);

  const remainderMin =
    liveCurrent >= stamina.max
      ? 0
      : regen - (elapsedMin % regen);
  const totalMinutesToFull = missing === 0 ? 0 : (missing - 1) * regen + remainderMin;

  const fullAt = new Date(nowMs + totalMinutesToFull * 60000);
  return {
    liveCurrent,
    max: stamina.max,
    missing,
    isFull: liveCurrent >= stamina.max,
    nextPointSec: Math.ceil(remainderMin * 60),
    totalMinutesToFull: Math.ceil(totalMinutesToFull),
    fullAtText:
      missing === 0
        ? '已回滿！'
        : `${String(fullAt.getHours()).padStart(2, '0')}:${String(fullAt.getMinutes()).padStart(2, '0')}`,
  };
}

export function formatDurationMinutes(totalMin: number): string {
  if (totalMin <= 0) return '已完成';
  // 先整體進位再拆時分，避免出現「1 小時 60 分」
  const total = Math.ceil(totalMin);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} 分鐘`;
  return `${h} 小時 ${m} 分`;
}

export interface CharacterMaterialNeed {
  expBook: number;
  starCoin: number;
  elementCore: number;
  skillScroll: number;
  bossDrop: number;
  estimatedStamina: number;
}

export function calculateCharacterNeeds(char: CharacterEntry): CharacterMaterialNeed {
  const lvlDiff = Math.max(0, char.targetLevel - char.currentLevel);
  const ascDiff = Math.max(0, char.targetAscension - char.ascension);
  const skillDiff = Math.max(0, char.targetSkillLevel - char.skillLevel);
  const rarityMult = char.rarity === 5 ? 1.15 : 1.0;

  const expBook = Math.round(lvlDiff * (2.6 + char.targetLevel * 0.04) * rarityMult);
  const elementCore = Math.round(ascDiff * 14 * rarityMult);
  const bossDrop = Math.round(ascDiff * 6 * rarityMult);
  const skillScroll = Math.round(skillDiff * (9 + char.targetSkillLevel * 1.8) * rarityMult);
  const starCoin = Math.round(
    (expBook * 1600 + ascDiff * 48000 + skillDiff * 36000) * rarityMult
  );

  // 估算換算成體力（假設每 40 體力產出約 12 歷練書 / 5 核心 / 6 卷軸 / 2.5 首領掉落）
  const staminaExp = Math.ceil(expBook / 12) * 40;
  const staminaCore = Math.ceil(elementCore / 5) * 40;
  const staminaSkill = Math.ceil(skillScroll / 6) * 40;
  const staminaBoss = Math.ceil(bossDrop / 2.5) * 40;

  return {
    expBook,
    starCoin,
    elementCore,
    skillScroll,
    bossDrop,
    estimatedStamina: staminaExp + staminaCore + staminaSkill + staminaBoss,
  };
}

export function calculateDeficit(need: CharacterMaterialNeed, inv: MaterialInventory) {
  const expBook = Math.max(0, need.expBook - inv.expBook);
  const starCoin = Math.max(0, need.starCoin - inv.starCoin);
  const elementCore = Math.max(0, need.elementCore - inv.elementCore);
  const skillScroll = Math.max(0, need.skillScroll - inv.skillScroll);
  const bossDrop = Math.max(0, need.bossDrop - inv.bossDrop);

  const estStamina =
    Math.ceil(expBook / 12) * 40 +
    Math.ceil(elementCore / 5) * 40 +
    Math.ceil(skillScroll / 6) * 40 +
    Math.ceil(bossDrop / 2.5) * 40 +
    Math.ceil(starCoin / 120000) * 40;

  return {
    expBook,
    starCoin,
    elementCore,
    skillScroll,
    bossDrop,
    estStamina,
    estDays: Number((estStamina / 240).toFixed(1)),
  };
}

export function calculateDamage(build: DamageBuild) {
  const cr = Math.max(0, Math.min(100, build.critRate)) / 100;
  const cd = Math.max(0, build.critDmg) / 100;
  const dmgMult = 1 + build.dmgBonus / 100;
  const overlimitMult = 1 + build.overlimitBonus / 100;
  const resVal = build.enemyResPercent / 100;
  const resMult = resVal < 0 ? 1 - resVal / 2 : resVal >= 0.75 ? 1 / (4 * resVal + 1) : 1 - resVal;

  const base =
    build.atk * (build.skillMultiplier / 100) * dmgMult * build.enemyDefMult * resMult;
  const nonCrit = Math.round(base);
  const crit = Math.round(base * (1 + cd));
  const expected = Math.round(base * (1 + cr * cd));
  const overlimitExpected = Math.round(expected * overlimitMult);

  return { nonCrit, crit, expected, overlimitExpected };
}
