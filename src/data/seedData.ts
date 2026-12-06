import { AppData, ElementType } from '../types';

export const ELEMENT_META: Record<
  ElementType,
  { color: string; bg: string; border: string; strongAgainst: string; sigilNote: string }
> = {
  風: {
    color: '#34d399',
    bg: 'rgba(52, 211, 153, 0.16)',
    border: 'rgba(52, 211, 153, 0.45)',
    strongAgainst: '木 / 地 弱點破韌',
    sigilNote: '風印記：擴散增傷、強化派生重擊與機動輸出',
  },
  火: {
    color: '#fb7185',
    bg: 'rgba(251, 113, 133, 0.16)',
    border: 'rgba(251, 113, 133, 0.45)',
    strongAgainst: '冰 / 木 弱點破韌',
    sigilNote: '火印記：引爆焰火與長軸火傷疊層，適合爆發收割',
  },
  水: {
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.16)',
    border: 'rgba(56, 189, 248, 0.45)',
    strongAgainst: '火 / 地 弱點破韌',
    sigilNote: '水印記：範圍聚怪與持續附著，搭配光/冰觸發超限',
  },
  雷: {
    color: '#c084fc',
    bg: 'rgba(192, 132, 252, 0.16)',
    border: 'rgba(192, 132, 252, 0.45)',
    strongAgainst: '水 / 暗 弱點破韌',
    sigilNote: '雷印記：高頻連擊與麻痹感電，對單體首領壓制力高',
  },
  冰: {
    color: '#67e8f9',
    bg: 'rgba(103, 232, 249, 0.16)',
    border: 'rgba(103, 232, 249, 0.45)',
    strongAgainst: '風 / 雷 弱點破韌',
    sigilNote: '冰印記：控場減速與高倍碎冰超限傷害',
  },
  木: {
    color: '#4ade80',
    bg: 'rgba(74, 222, 128, 0.16)',
    border: 'rgba(74, 222, 128, 0.45)',
    strongAgainst: '水 / 地 弱點破韌',
    sigilNote: '木印記：治療回復、充能循環與全隊屬性增益',
  },
  地: {
    color: '#fbbf24',
    bg: 'rgba(251, 191, 36, 0.16)',
    border: 'rgba(251, 191, 36, 0.45)',
    strongAgainst: '雷 / 火 弱點破韌',
    sigilNote: '地印記：高額護盾、抗打斷與防禦轉化破韌',
  },
  光: {
    color: '#fde047',
    bg: 'rgba(253, 224, 71, 0.16)',
    border: 'rgba(253, 224, 71, 0.45)',
    strongAgainst: '暗 屬性克制',
    sigilNote: '光印記：全隊攻擊增幅，與風/水主C高度契合',
  },
  暗: {
    color: '#a78bfa',
    bg: 'rgba(167, 139, 250, 0.16)',
    border: 'rgba(167, 139, 250, 0.45)',
    strongAgainst: '光 屬性克制',
    sigilNote: '暗印記：減防破甲與異常狀態易傷增幅',
  },
  通用: {
    color: '#cbd5e1',
    bg: 'rgba(203, 213, 225, 0.14)',
    border: 'rgba(203, 213, 225, 0.4)',
    strongAgainst: '全屬性泛用',
    sigilNote: '不綁定屬性，提供全隊攻擊、回血或泛用增傷',
  },
};

export const REGIONS: string[] = [];

export const COMMON_TRAITS: string[] = [];

export function createEmptyData(): AppData {
  const now = Date.now();
  return {
    version: 2,
    updatedAt: now,
    kibos: [],
    cabinSpecimens: [],
    habitatMaps: [],
    habitatPins: [],
    hatchTasks: [],
    characters: [],
    materials: {
      expBook: 0,
      starCoin: 0,
      elementCore: 0,
      skillScroll: 0,
      bossDrop: 0,
    },
    stamina: {
      current: 0,
      max: 300,
      regenMinutesPerPoint: 6,
      updatedAt: now,
    },
    todos: [],
    gacha: {
      starStones: 0,
      limitedTickets: 0,
      standardTickets: 0,
      dailyIncome: 0,
      daysPlanned: 0,
      pity: {
        limited: 0,
        limitedGuaranteed: false,
        standard: 0,
        standardTotal: 0,
        novice: 0,
        noviceTotal: 0,
      },
      records: [],
    },
    teams: [],
    damageBuilds: [
      {
        label: '配置 A',
        atk: 0,
        skillMultiplier: 100,
        critRate: 0,
        critDmg: 50,
        dmgBonus: 0,
        overlimitBonus: 0,
        enemyDefMult: 0.5,
        enemyResPercent: 0,
      },
      {
        label: '配置 B',
        atk: 0,
        skillMultiplier: 100,
        critRate: 0,
        critDmg: 50,
        dmgBonus: 0,
        overlimitBonus: 0,
        enemyDefMult: 0.5,
        enemyResPercent: 0,
      },
    ],
  };
}
