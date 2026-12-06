import { CharacterEntry, DamageBuild, KiboEntry, MaterialInventory } from '../types';

export type OcrMode = 'kibo' | 'material' | 'gacha' | 'damage' | 'general';

export interface ParsedKiboMatch {
  kiboId: string;
  kiboName: string;
  isNew?: boolean;
  currentCount: number;
  targetCount: number;
  detectedCount: number; // 辨識出的隻數
  action: 'set' | 'increment';
  confidenceText: string;
  selected: boolean;
}

export interface ParsedMaterialMatch {
  key: keyof MaterialInventory;
  label: string;
  currentValue: number;
  detectedValue: number;
  selected: boolean;
}

export interface ParsedGachaMatch {
  starStones?: number;
  limitedTickets?: number;
  standardTickets?: number;
  detectedPulls: { name: string; rarity: 4 | 5 }[];
}

export interface ParsedDamageMatch {
  atk?: number;
  critRate?: number;
  critDmg?: number;
  dmgBonus?: number;
  overlimitBonus?: number;
}

export interface ParsedGeneralNumber {
  raw: string;
  value: number;
}

function normalizeOcrText(text: string): string {
  return text
    .replace(/[：]/g, ':')
    .replace(/[／]/g, '/')
    .replace(/[，,]/g, '')
    .replace(/[％]/g, '%')
    .replace(/\r\n/g, '\n');
}

/** 簡單字元重疊相似度（處理 OCR 掉字或簡繁差異） */
function fuzzyFindNameIndex(line: string, candidates: string[]): { matched: string; index: number } | null {
  const cleanLine = line.replace(/\s+/g, '');
  for (const cand of candidates) {
    if (!cand) continue;
    const idx = cleanLine.indexOf(cand);
    if (idx !== -1) return { matched: cand, index: idx };
  }
  // 對於 3 字以上奇波名，允許至少 2 個連續或順序字元匹配（容忍 OCR 單字誤認）
  for (const cand of candidates) {
    if (cand.length < 3) continue;
    let hits = 0;
    let firstIdx = -1;
    for (const ch of cand) {
      const pos = cleanLine.indexOf(ch);
      if (pos !== -1) {
        if (firstIdx === -1) firstIdx = pos;
        hits++;
      }
    }
    if (hits >= Math.ceil(cand.length * 0.67)) {
      return { matched: cand, index: firstIdx };
    }
  }
  return null;
}

export function parseKiboOcr(rawText: string, kibos: KiboEntry[]): ParsedKiboMatch[] {
  const text = normalizeOcrText(rawText);
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const foundMap = new Map<string, ParsedKiboMatch>();
  const matchedLineIndices = new Set<number>();

  // 1. 先比對使用者已建立的奇波清單
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const context = `${line} ${lines[i + 1] || ''}`;

    for (const kibo of kibos) {
      const names = [kibo.name, ...(kibo.aliases || [])];
      const match = fuzzyFindNameIndex(line, names);
      if (!match) continue;

      matchedLineIndices.add(i);
      const ratioMatch = context.match(/(\d+)\s*\/\s*(\d+)/);
      const ownedMatch = context.match(/(?:已捕獲|捕獲|持有|數量|擁有|x|×)\s*[:：]?\s*(\d+)/i);
      const uncapturedMatch = /(?:未捕獲|未獲得|未解鎖|0\/5)/.test(context);

      let detectedCount = Math.min(kibo.targetCount, kibo.capturedCount + 1);
      let action: 'set' | 'increment' = 'increment';
      let confidenceText = `辨識到名稱「${match.matched}」（預設 +1 隻）`;

      if (ratioMatch) {
        detectedCount = Math.min(99, parseInt(ratioMatch[1], 10));
        action = 'set';
        confidenceText = `辨識到進度 ${ratioMatch[1]}/${ratioMatch[2]}`;
      } else if (uncapturedMatch) {
        detectedCount = 0;
        action = 'set';
        confidenceText = '辨識到「未捕獲」標記 (0/5)';
      } else if (ownedMatch) {
        detectedCount = Math.min(99, parseInt(ownedMatch[1], 10));
        action = 'set';
        confidenceText = `辨識到捕獲數 ${detectedCount}`;
      } else {
        const afterName = line.slice(Math.max(0, match.index));
        const numMatch = afterName.match(/\b([0-5])\b/);
        if (numMatch) {
          detectedCount = parseInt(numMatch[1], 10);
          action = 'set';
          confidenceText = `辨識到同列數字 ${detectedCount}`;
        }
      }

      if (!foundMap.has(kibo.id)) {
        foundMap.set(kibo.id, {
          kiboId: kibo.id,
          kiboName: kibo.name,
          isNew: false,
          currentCount: kibo.capturedCount,
          targetCount: kibo.targetCount,
          detectedCount,
          action,
          confidenceText,
          selected: true,
        });
      }
    }
  }

  // 2. 若圖鑑尚未建立該奇波，自動從「名稱 + X/5 或 未捕獲 / 捕獲數」偵測並提供一鍵新增
  for (let i = 0; i < lines.length; i++) {
    if (matchedLineIndices.has(i)) continue;
    const line = lines[i];

    // 例如：「森彩靈蝶 3/5」或「NO.001 森彩靈蝶 4/5」
    const ratioLine = line.match(/^(?:NO\.?\d+\s*)?([\u4e00-\u9fa5A-Za-z][\u4e00-\u9fa5A-Za-z0-9·\-]{1,14})\s+.*?(\d+)\s*\/\s*(\d+)/i);
    if (ratioLine) {
      const name = ratioLine[1].trim();
      const count = Math.min(99, parseInt(ratioLine[2], 10));
      const target = Math.max(1, Math.min(99, parseInt(ratioLine[3], 10)));
      const key = `new:${name}`;
      if (!foundMap.has(key) && !kibos.some((k) => k.name === name)) {
        foundMap.set(key, {
          kiboId: key,
          kiboName: name,
          isNew: true,
          currentCount: 0,
          targetCount: target,
          detectedCount: count,
          action: 'set',
          confidenceText: `偵測到新奇波（進度 ${count}/${target}，套用時將自動新增）`,
          selected: true,
        });
      }
      continue;
    }

    // 例如：「電鋸螳 未捕獲」
    const uncapLine = line.match(/^(?:NO\.?\d+\s*)?([\u4e00-\u9fa5A-Za-z][\u4e00-\u9fa5A-Za-z0-9·\-]{1,14})\s+(?:未捕獲|未獲得|未解鎖)/i);
    if (uncapLine) {
      const name = uncapLine[1].trim();
      const key = `new:${name}`;
      if (!foundMap.has(key) && !kibos.some((k) => k.name === name)) {
        foundMap.set(key, {
          kiboId: key,
          kiboName: name,
          isNew: true,
          currentCount: 0,
          targetCount: 5,
          detectedCount: 0,
          action: 'set',
          confidenceText: '偵測到新奇波「未捕獲」(0/5，套用時將自動新增)',
          selected: true,
        });
      }
    }
  }

  return Array.from(foundMap.values());
}

export function parseMaterialOcr(
  rawText: string,
  inventory: MaterialInventory
): ParsedMaterialMatch[] {
  const text = normalizeOcrText(rawText);
  const rules: { key: keyof MaterialInventory; label: string; patterns: RegExp[] }[] = [
    {
      key: 'expBook',
      label: '星原歷練書 / 經驗書',
      patterns: [/(?:歷練書|历练书|經驗書|经验书|經驗|EXP)[^\d]{0,8}(\d+)/i],
    },
    {
      key: 'starCoin',
      label: '星幣 / 金幣',
      patterns: [/(?:星幣|星币|金幣|金币|貨幣)[^\d]{0,8}(\d+)/i],
    },
    {
      key: 'elementCore',
      label: '元素結晶核心',
      patterns: [/(?:元素結晶|元素结晶|結晶核心|核心|突破素材)[^\d]{0,8}(\d+)/i],
    },
    {
      key: 'skillScroll',
      label: '技能進階卷軸',
      patterns: [/(?:技能卷軸|技能卷轴|卷軸|卷轴|技能書)[^\d]{0,8}(\d+)/i],
    },
    {
      key: 'bossDrop',
      label: '世界首領回響',
      patterns: [/(?:首領回響|首领回响|回響|回响|BOSS素材)[^\d]{0,8}(\d+)/i],
    },
  ];

  const results: ParsedMaterialMatch[] = [];
  for (const rule of rules) {
    for (const pat of rule.patterns) {
      const m = text.match(pat);
      if (m && m[1]) {
        results.push({
          key: rule.key,
          label: rule.label,
          currentValue: inventory[rule.key],
          detectedValue: parseInt(m[1], 10),
          selected: true,
        });
        break;
      }
    }
  }
  return results;
}

export function parseGachaOcr(rawText: string, characters: CharacterEntry[]): ParsedGachaMatch {
  const text = normalizeOcrText(rawText);
  const result: ParsedGachaMatch = { detectedPulls: [] };

  const stoneMatch = text.match(/(?:星石|星晶|星瓊)[^\d]{0,8}(\d+)/i);
  if (stoneMatch) result.starStones = parseInt(stoneMatch[1], 10);

  const limitedMatch = text.match(/(?:限定券|限定觀測|星結券|觀測券|抽卡券)[^\d]{0,8}(\d+)/i);
  if (limitedMatch) result.limitedTickets = parseInt(limitedMatch[1], 10);

  const stdMatch = text.match(/(?:純粹憶痕|纯粹忆痕|憶痕|常駐券)[^\d]{0,8}(\d+)/i);
  if (stdMatch) result.standardTickets = parseInt(stdMatch[1], 10);

  // 從截圖文字裡偵測出現的角色名稱（用於抽卡十連 / 歷史紀錄截圖）
  const lines = text.split('\n').filter(Boolean);
  for (const line of lines) {
    for (const ch of characters) {
      const names = [ch.name, ...(ch.aliases || [])];
      if (fuzzyFindNameIndex(line, names)) {
        result.detectedPulls.push({ name: ch.name, rarity: ch.rarity });
      }
    }
  }

  return result;
}

export function parseDamageOcr(rawText: string): ParsedDamageMatch {
  const text = normalizeOcrText(rawText);
  const res: ParsedDamageMatch = {};

  const atk = text.match(/(?:攻擊力|攻击力|攻擊|ATK)[^\d]{0,8}(\d+(?:\.\d+)?)/i);
  if (atk) res.atk = Math.round(parseFloat(atk[1]));

  const cr = text.match(/(?:暴擊率|暴击率|爆擊率|CRIT\s*RATE)[^\d]{0,8}(\d+(?:\.\d+)?)/i);
  if (cr) res.critRate = parseFloat(cr[1]);

  const cd = text.match(/(?:暴擊傷害|暴击伤害|爆擊傷害|暴傷|CRIT\s*DMG)[^\d]{0,8}(\d+(?:\.\d+)?)/i);
  if (cd) res.critDmg = parseFloat(cd[1]);

  const dmg = text.match(/(?:屬性傷害|属性伤害|傷害加成|增傷|DMG\s*BONUS)[^\d]{0,8}(\d+(?:\.\d+)?)/i);
  if (dmg) res.dmgBonus = parseFloat(dmg[1]);

  const ol = text.match(/(?:超限強度|超限傷害|超限增傷|超限)[^\d]{0,8}(\d+(?:\.\d+)?)/i);
  if (ol) res.overlimitBonus = parseFloat(ol[1]);

  return res;
}

export function extractGeneralNumbers(rawText: string): ParsedGeneralNumber[] {
  const text = normalizeOcrText(rawText);
  const matches = text.match(/\d+(?:\.\d+)?/g) || [];
  return matches.map((raw) => ({ raw, value: parseFloat(raw) })).filter((x) => !Number.isNaN(x.value));
}

export function applyParsedDamageToBuild(
  build: DamageBuild,
  parsed: ParsedDamageMatch
): DamageBuild {
  return {
    ...build,
    atk: parsed.atk ?? build.atk,
    critRate: parsed.critRate ?? build.critRate,
    critDmg: parsed.critDmg ?? build.critDmg,
    dmgBonus: parsed.dmgBonus ?? build.dmgBonus,
    overlimitBonus: parsed.overlimitBonus ?? build.overlimitBonus,
  };
}
