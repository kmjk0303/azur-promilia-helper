import { AppData, KiboEntry, KiboSpecimen } from '../types';
import { createEmptyData } from '../data/seedData';
import { compareCatalogDexNo, resolveCatalogEntry } from '../data/kiboCatalog';
import {
  isPlaceholderKiboName,
  normalizeDexNo,
} from './fastDexScanner';

const LOCAL_STORAGE_KEY = 'azur_promilia_overlay_data_v2';

/**
 * 自動合併重複奇波紀錄並以 204 隻官方固定圖鑑自動修復／淨化歷史 OCR 雜訊：
 * - 命中官方 204 隻固定圖鑑者：自動校正為官方 ID、名稱、元素、種族，並嚴格依 ID 合併（不混併同名變體）
 * - 舊版連掃／OCR 產生的非圖鑑異常雜訊（如 NO.---、未獲取奇波 510、誤讀文字）：自動清除
 * - 依官方圖鑑編號（NO.1 ~ NO.200A）排序
 */
export function dedupeKiboList(list: KiboEntry[]): KiboEntry[] {
  const result: KiboEntry[] = [];
  for (const raw of list) {
    if (!raw) continue;
    const normNo = normalizeDexNo(raw.dexNo);
    const cat = resolveCatalogEntry(normNo, raw.name);
    if (!cat) {
      const isAutoJunk =
        /^(?:kibo-live-|kibo-ocr-|kibo-cat-)/.test(raw.id || '') ||
        normNo === 'NO.---' ||
        isPlaceholderKiboName(raw.name || '') ||
        /(?:連掃|辨識|總覽|黑影)/.test(raw.notes || '');
      // 清除舊版掃描造成的非圖鑑雜訊；僅保留使用者手動新增的自訂奇波
      if (isAutoJunk) continue;
    }

    const finalNo = cat ? cat.dexNo : normNo;
    const hasGenericElement =
      !raw.elements || raw.elements.length === 0 || (raw.elements.length === 1 && raw.elements[0] === '通用');
    const item: KiboEntry = {
      ...raw,
      dexNo: finalNo,
      name: cat ? cat.name : raw.name,
      elements: cat && hasGenericElement ? [...cat.elements] : raw.elements,
      family: raw.family || cat?.family || '',
    };
    const idx = result.findIndex((ex) =>
      finalNo !== 'NO.---'
        ? normalizeDexNo(ex.dexNo) === finalNo
        : ex.name === item.name
    );
    if (idx === -1) {
      result.push(item);
    } else {
      const ex = result[idx];
      result[idx] = {
        ...ex,
        dexNo: finalNo !== 'NO.---' ? finalNo : ex.dexNo,
        name: cat ? cat.name : !isPlaceholderKiboName(item.name) ? item.name : ex.name,
        capturedCount: Math.max(ex.capturedCount, item.capturedCount),
        imageDataUrl: ex.imageDataUrl || item.imageDataUrl,
        region: ex.region || item.region,
        habitatDetails: ex.habitatDetails || item.habitatDetails,
        habitatImageDataUrl: ex.habitatImageDataUrl || item.habitatImageDataUrl,
        traits: Array.from(new Set([...(ex.traits || []), ...(item.traits || [])])),
      };
    }
  }
  result.sort((a, b) => compareCatalogDexNo(a.dexNo, b.dexNo));
  return result;
}

/** 自動合併重複的奇波小屋個體（同箱同格位或同箱同種同等級同潛能合併為同一筆） */
export function dedupeCabinSpecimens(list: KiboSpecimen[]): KiboSpecimen[] {
  const result: KiboSpecimen[] = [];
  for (const item of list) {
    if (!item) continue;
    const potSig = Object.values(item.potentials || {}).join(',');
    const idx = result.findIndex((ex) => {
      if (ex.boxPage === item.boxPage && ex.slotLabel && ex.slotLabel === item.slotLabel) {
        return true;
      }
      const exPotSig = Object.values(ex.potentials || {}).join(',');
      return (
        ex.boxPage === item.boxPage &&
        ex.speciesName === item.speciesName &&
        ex.level === item.level &&
        exPotSig === potSig
      );
    });
    if (idx === -1) {
      result.push(item);
    } else {
      const ex = result[idx];
      result[idx] = {
        ...ex,
        ...item,
        id: ex.id,
        imageDataUrl: item.imageDataUrl || ex.imageDataUrl,
        traits: item.traits?.length ? item.traits : ex.traits,
        scannedAt: Math.max(ex.scannedAt || 0, item.scannedAt || 0),
      };
    }
  }
  return result;
}

export function mergeWithDefaults(partial: Partial<AppData> | null | undefined): AppData {
  const empty = createEmptyData();
  if (!partial || typeof partial !== 'object') return empty;
  return {
    ...empty,
    ...partial,
    kibos: Array.isArray(partial.kibos) ? dedupeKiboList(partial.kibos) : [],
    cabinSpecimens: Array.isArray(partial.cabinSpecimens)
      ? dedupeCabinSpecimens(partial.cabinSpecimens)
      : [],
    habitatMaps: Array.isArray(partial.habitatMaps) ? partial.habitatMaps : [],
    habitatPins: Array.isArray(partial.habitatPins) ? partial.habitatPins : [],
    hatchTasks: Array.isArray(partial.hatchTasks) ? partial.hatchTasks : [],
    characters: Array.isArray(partial.characters) ? partial.characters : [],
    materials: { ...empty.materials, ...(partial.materials || {}) },
    stamina: { ...empty.stamina, ...(partial.stamina || {}) },
    todos: Array.isArray(partial.todos) ? partial.todos : [],
    gacha: {
      ...empty.gacha,
      ...(partial.gacha || {}),
      pity: {
        ...empty.gacha.pity,
        ...(partial.gacha?.pity || {}),
      },
      records: Array.isArray(partial.gacha?.records) ? partial.gacha.records : [],
    },
    teams: Array.isArray(partial.teams) ? partial.teams : [],
    damageBuilds:
      Array.isArray(partial.damageBuilds) && partial.damageBuilds.length === 2
        ? [
            { ...empty.damageBuilds[0], ...partial.damageBuilds[0] },
            { ...empty.damageBuilds[1], ...partial.damageBuilds[1] },
          ]
        : empty.damageBuilds,
  };
}

export async function loadAppData(): Promise<AppData> {
  try {
    if (window.overlayAPI?.loadData) {
      const res = await window.overlayAPI.loadData();
      if (res.ok) {
        // Electron 桌面版若尚未建立存檔檔，直接以 100% 空白資料啟動，絕不回退讀取殘留 localStorage
        return res.data ? mergeWithDefaults(res.data) : createEmptyData();
      }
    }
  } catch (e) {
    console.warn('Electron loadData fallback to localStorage:', e);
  }

  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      return mergeWithDefaults(JSON.parse(raw));
    }
  } catch (e) {
    console.warn('localStorage load failed:', e);
  }
  return createEmptyData();
}

export async function saveAppData(data: AppData): Promise<void> {
  const stamped: AppData = { ...data, updatedAt: Date.now() };
  // Electron 環境優先使用原生非同步 JSON 寫檔，不再同步複製大量圖片到 localStorage（消除連掃卡頓與 5MB 上限錯誤）
  if (window.overlayAPI?.saveData) {
    try {
      await window.overlayAPI.saveData(stamped);
      return;
    } catch (e) {
      console.warn('Electron saveData failed, fallback to localStorage:', e);
    }
  }
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(stamped));
  } catch (e) {
    console.warn('localStorage save failed:', e);
  }
}

export async function exportDataToJson(data: AppData, fileName?: string): Promise<boolean> {
  const content = JSON.stringify(data, null, 2);
  const defaultName =
    fileName || `藍原小助手備份_${new Date().toISOString().slice(0, 10)}.json`;

  if (window.overlayAPI?.exportJson) {
    const res = await window.overlayAPI.exportJson({ defaultName, content });
    return Boolean(res.ok);
  }

  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = defaultName;
  a.click();
  URL.revokeObjectURL(url);
  return true;
}

export function mergeImportedJson(
  current: AppData,
  imported: unknown,
  mode: 'merge' | 'replace'
): { ok: boolean; data?: AppData; summary?: string; error?: string } {
  try {
    if (!imported || typeof imported !== 'object') {
      return { ok: false, error: 'JSON 格式無效，必須為物件或陣列' };
    }

    const kiboKeyOf = (k: Partial<KiboEntry>) => {
      const n = normalizeDexNo(k.dexNo);
      return n !== 'NO.---' ? `no:${n}` : `name:${String(k.name || '').trim()}`;
    };
    const sanitizeKibo = (raw: Partial<KiboEntry>, fallbackId?: string): KiboEntry => ({
      id: raw.id || fallbackId || `kibo-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dexNo: raw.dexNo ? normalizeDexNo(raw.dexNo) : 'NO.---',
      name: String(raw.name || '未命名奇波'),
      aliases: Array.isArray(raw.aliases) ? raw.aliases : [],
      family: raw.family || '',
      elements: Array.isArray(raw.elements) && raw.elements.length ? raw.elements : ['通用'],
      region: raw.region || '',
      tier: raw.tier || 'T1',
      combatRole: raw.combatRole || '',
      mountType: raw.mountType || '無',
      homesteadJobs: Array.isArray(raw.homesteadJobs) ? raw.homesteadJobs : [],
      traits: Array.isArray(raw.traits) ? raw.traits : [],
      capturedCount: Math.max(0, Number(raw.capturedCount) || 0),
      targetCount: Math.max(1, Number(raw.targetCount) || 5),
      imageDataUrl: raw.imageDataUrl,
      habitatDetails: raw.habitatDetails,
      habitatImageDataUrl: raw.habitatImageDataUrl,
      notes: raw.notes || '',
    });

    // 允許只匯入奇波陣列（嚴格依圖鑑編號 ID 歸併，避免同名變體如 NO.12 / NO.12A 互相覆蓋）
    if (Array.isArray(imported)) {
      const incomingKibos = imported.filter((x) => x && typeof x === 'object' && 'name' in x);
      if (!incomingKibos.length) {
        return { ok: false, error: '陣列內找不到含 name 欄位的奇波資料' };
      }
      const map = new Map(current.kibos.map((k) => [kiboKeyOf(k), k]));
      let added = 0;
      let updated = 0;
      for (const raw of incomingKibos) {
        const key = kiboKeyOf(raw);
        const existing = map.get(key);
        if (existing) {
          map.set(key, sanitizeKibo({ ...existing, ...raw, id: existing.id }, existing.id));
          updated++;
        } else {
          map.set(key, sanitizeKibo(raw));
          added++;
        }
      }
      return {
        ok: true,
        data: { ...current, kibos: dedupeKiboList(Array.from(map.values())), updatedAt: Date.now() },
        summary: `已匯入奇波清單：新增 ${added} 隻、更新 ${updated} 隻`,
      };
    }

    const obj = imported as Partial<AppData>;
    if (mode === 'replace') {
      const next = mergeWithDefaults(obj);
      return {
        ok: true,
        data: next,
        summary: `已完整覆蓋資料（奇波 ${next.kibos.length} 隻、角色 ${next.characters.length} 位）`,
      };
    }

    // merge mode（以 dexNo 作為奇波主鍵並補齊陣列欄位預設值）
    const kiboMap = new Map(current.kibos.map((k) => [kiboKeyOf(k), k]));
    let kAdded = 0;
    let kUpdated = 0;
    if (Array.isArray(obj.kibos)) {
      for (const k of obj.kibos) {
        if (!k?.name) continue;
        const key = kiboKeyOf(k);
        if (kiboMap.has(key)) {
          const prev = kiboMap.get(key)!;
          kiboMap.set(
            key,
            sanitizeKibo(
              {
                ...prev,
                ...k,
                id: prev.id,
                capturedCount: Math.max(prev.capturedCount, Number(k.capturedCount) || 0),
              },
              prev.id
            )
          );
          kUpdated++;
        } else {
          kiboMap.set(key, sanitizeKibo(k));
          kAdded++;
        }
      }
    }

    const charMap = new Map(current.characters.map((c) => [c.name, c]));
    let cAdded = 0;
    let cUpdated = 0;
    if (Array.isArray(obj.characters)) {
      for (const c of obj.characters) {
        if (!c?.name) continue;
        if (charMap.has(c.name)) {
          const prev = charMap.get(c.name)!;
          charMap.set(c.name, { ...prev, ...c, id: prev.id });
          cUpdated++;
        } else {
          charMap.set(c.name, {
            id: c.id || `char-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: String(c.name),
            aliases: Array.isArray(c.aliases) ? c.aliases : [],
            rarity: c.rarity === 4 ? 4 : 5,
            elements: Array.isArray(c.elements) && c.elements.length ? c.elements : ['通用'],
            role: c.role || '主C',
            weapon: c.weapon || '',
            tier: c.tier || 'T1',
            sigilType: c.sigilType || '',
            owned: typeof c.owned === 'boolean' ? c.owned : true,
            currentLevel: Number(c.currentLevel) || 1,
            targetLevel: Number(c.targetLevel) || 70,
            skillLevel: Number(c.skillLevel) || 1,
            targetSkillLevel: Number(c.targetSkillLevel) || 6,
            ascension: Number(c.ascension) || 0,
            targetAscension: Number(c.targetAscension) || 4,
            notes: c.notes || '',
          });
          cAdded++;
        }
      }
    }

    const mergeById = <T extends { id: string }>(base: T[], inc?: T[]) =>
      Array.isArray(inc)
        ? [...base, ...inc.filter((item) => item && item.id && !base.some((ex) => ex.id === item.id))]
        : base;

    const merged: AppData = {
      ...current,
      kibos: dedupeKiboList(Array.from(kiboMap.values())),
      cabinSpecimens: Array.isArray(obj.cabinSpecimens)
        ? dedupeCabinSpecimens([...current.cabinSpecimens, ...obj.cabinSpecimens])
        : current.cabinSpecimens,
      habitatMaps: mergeById(current.habitatMaps, obj.habitatMaps),
      habitatPins: mergeById(current.habitatPins, obj.habitatPins),
      hatchTasks: mergeById(current.hatchTasks, obj.hatchTasks),
      characters: Array.from(charMap.values()),
      materials: obj.materials ? { ...current.materials, ...obj.materials } : current.materials,
      stamina: obj.stamina ? { ...current.stamina, ...obj.stamina } : current.stamina,
      gacha: obj.gacha
        ? {
            ...current.gacha,
            ...obj.gacha,
            pity: { ...current.gacha.pity, ...(obj.gacha.pity || {}) },
            records: mergeById(current.gacha.records, obj.gacha.records),
          }
        : current.gacha,
      todos: mergeById(current.todos, obj.todos),
      teams: mergeById(current.teams, obj.teams),
      damageBuilds:
        Array.isArray(obj.damageBuilds) && obj.damageBuilds.length === 2
          ? [
              { ...current.damageBuilds[0], ...obj.damageBuilds[0] },
              { ...current.damageBuilds[1], ...obj.damageBuilds[1] },
            ]
          : current.damageBuilds,
      updatedAt: Date.now(),
    };

    return {
      ok: true,
      data: merged,
      summary: `合併完成：奇波 +${kAdded}/更新${kUpdated}、角色 +${cAdded}/更新${cUpdated}`,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
