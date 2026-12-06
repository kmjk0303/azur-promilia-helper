import { normalizeDexNo } from '../utils/fastDexScanner';

/**
 * 唯讀社群公開奇波分布參考表（整理自公開 Wiki／素素互動地圖／玩家攻略）
 * ※ 僅供查詢「未捕獲／未滿 5 隻」奇波的已知大世界出沒區域，絕不會主動塞入玩家的個人資料庫！
 */
export interface CommunityHabitatRef {
  dexNo?: string;
  name: string;
  simplified?: string; // 方便在簡體線上互動地圖搜尋
  region: string;
  subArea: string;
  tips?: string;
}

export const ONLINE_MAP_PRESETS = [
  {
    id: 'susu',
    label: '素素互動地圖（全圖鑑奇波分布・推薦）',
    url: 'https://lsxy.susudesu.com/',
  },
  {
    id: 'bili-wiki',
    label: 'Bilibili 藍色星原 WIKI 奇波一覽',
    url: 'https://wiki.biligame.com/ap/',
  },
];

export const COMMUNITY_KIBO_HABITATS: CommunityHabitatRef[] = [
  { dexNo: 'NO.1', name: '小芽狐', simplified: '小芽狐', region: '新芽山谷', subArea: '山林與平原草地', tips: '幼年期木屬性，可進化蓬尾狐／蘿冠靈狐' },
  { dexNo: 'NO.2', name: '蓬尾狐', simplified: '蓬尾狐', region: '新芽山谷', subArea: '林地高處與深谷', tips: '小芽狐成長期' },
  { dexNo: 'NO.7', name: '河狸仔', simplified: '河狸仔', region: '新芽山谷', subArea: '河流與湖泊沿岸', tips: '幼年期水屬性，近水區域常見' },
  { dexNo: 'NO.8', name: '波河狸', simplified: '波河狸', region: '新芽山谷 / 鏡花洲', subArea: '水域湖畔與溪流旁', tips: '河狸仔成長期，馭水天賦' },
  { dexNo: 'NO.12', name: '苗雞', simplified: '苗鸡', region: '新芽山谷', subArea: '全境草地與夏露露村周邊', tips: '前期開荒常見' },
  { dexNo: 'NO.13', name: '菜雞', simplified: '菜鸡', region: '新芽山谷', subArea: '開闊平原、山坡與夏露露村周邊', tips: '牧場產鋒銳利喙／斑斕飛羽' },
  { dexNo: 'NO.14', name: '椒雞', simplified: '椒鸡', region: '新芽山谷 / 夏露露村', subArea: '溫暖山坡與丘陵地帶' },
  { dexNo: 'NO.19', name: '菇嚕嚕', simplified: '菇噜噜', region: '新芽山谷', subArea: '樹蔭與潮濕林地', tips: '牧場產空脈葉片／苔覆土壤' },
  { dexNo: 'NO.25', name: '青華幼狐', simplified: '青华幼狐', region: '青華鄉', subArea: '辰王朝・青華鄉山道與村郊' },
  { dexNo: 'NO.32', name: '水靈仔', simplified: '水灵仔', region: '新芽山谷', subArea: '溪流與湖畔淺水區' },
  { dexNo: 'NO.33', name: '水靈偶', simplified: '水灵偶', region: '新芽山谷', subArea: '湖泊周邊與濕地', tips: '牧場產本質之砂／元素凝質' },
  { dexNo: 'NO.34', name: '汐靈偶', simplified: '汐灵偶', region: '新芽山谷 / 弗利斯城邦', subArea: '大型水域與海岸' },
  { dexNo: 'NO.39', name: '葉冠駝', simplified: '叶冠驼', region: '新芽山谷', subArea: '平原與林間小路', tips: '牧場產順滑凝脂／星質原液' },
  { dexNo: 'NO.42', name: '音霸蛙', simplified: '音霸蛙', region: '弗利斯城邦', subArea: '水塘與草澤地帶', tips: '泛用全隊加攻＋回血輔助' },
  { dexNo: 'NO.46', name: '雷靈苞', simplified: '雷灵苞', region: '新芽山谷', subArea: '山坡高地與雷元素點位' },
  { dexNo: 'NO.47', name: '雷靈朵', simplified: '雷灵朵', region: '新芽山谷', subArea: '開闊原野與遺跡周邊' },
  { dexNo: 'NO.48', name: '電音花', simplified: '电音花', region: '新芽山谷 / 弗利斯城邦', subArea: '高地草原', tips: '牧場產凝形晶核／密文輪盤' },
  { dexNo: 'NO.57', name: '加多利', simplified: '加多利', region: '新芽山谷', subArea: '狼行野徑與平原' },
  { dexNo: 'NO.58', name: '加杜', simplified: '加杜', region: '新芽山谷', subArea: '山谷丘陵地帶', tips: '牧場產獸靈之角／細密軟絨' },
  { dexNo: 'NO.68', name: '夢華九尾', simplified: '梦华九尾', region: '青華鄉', subArea: '辰王朝高地／火元素活躍區' },
  { dexNo: 'NO.89', name: '電鋸螳', simplified: '电锯螳', region: '星原荒野', subArea: '高階野外區域與雷光領地' },
  { dexNo: 'NO.90', name: '跳跳稻草人', simplified: '跳跳稻草人', region: '新芽山谷 / 弗利斯城邦', subArea: '麥田農地與廢墟周邊', tips: '家園耕作／手工／鍛造多棲主力' },
  { dexNo: 'NO.91', name: '秋日守望者', simplified: '秋日守望者', region: '新芽山谷 / 弗利斯城邦', subArea: '麥田平原與聚落外圍' },
  { dexNo: 'NO.103', name: '岩甲蜥', simplified: '岩甲蜥', region: '新芽山谷', subArea: '岩壁與礦脈周邊' },
  { dexNo: 'NO.104', name: '穿甲蜥', simplified: '穿甲蜥', region: '新芽山谷', subArea: '山地碎石坡' },
  { dexNo: 'NO.105', name: '鑽山蜥', simplified: '钻山蜥', region: '新芽山谷 / 弗利斯城邦', subArea: '融冬湖山地與礦洞外圍' },
  { dexNo: 'NO.106', name: '紅寶蟲', simplified: '红宝虫', region: '新芽山谷', subArea: '岩縫與草叢' },
  { dexNo: 'NO.107', name: '赤晶甲', simplified: '赤晶甲', region: '新芽山谷', subArea: '礦區與山坡' },
  { dexNo: 'NO.108', name: '炎晶甲', simplified: '炎晶甲', region: '新芽山谷 / 弗利斯城邦', subArea: '高溫岩地與山地' },
  { dexNo: 'NO.119', name: '豎耳蝠', simplified: '竖耳蝠', region: '弗利斯城邦', subArea: '城郊夜間／洞穴與樹林', tips: '家園手工與鍛造頂級勞動力' },
  { dexNo: 'NO.120', name: '嘻哈蝠', simplified: '嘻哈蝠', region: '弗利斯城邦', subArea: '城邦周邊（夜間出沒率高）' },
  { dexNo: 'NO.133', name: '水岩靈', simplified: '水岩灵', region: '弗利斯城邦', subArea: '融冬湖岸與水域岩岸', tips: '家園耕作小屋澆水首選' },
  { dexNo: 'NO.134', name: '水岩衛', simplified: '水岩卫', region: '鏡花洲', subArea: '鏡花洲水域沿岸' },
  { dexNo: 'NO.148', name: '星光鰩', simplified: '星光鳐', region: '鏡花洲', subArea: '水域與高空滑翔區域' },
  { dexNo: 'NO.156', name: '羽絨鴨', simplified: '羽绒鸭', region: '鏡花洲 / 弗利斯城邦', subArea: '湖面與河灘' },
  { dexNo: 'NO.165', name: '夜梟戰士', simplified: '夜枭战士', region: '辰王朝', subArea: '辰王朝高地（夜間出沒）' },
  { dexNo: 'NO.178', name: '颶風靈', simplified: '飓风灵', region: '星原荒野', subArea: '高地風場與山谷' },
  { dexNo: 'NO.185', name: '嚇唬爪', simplified: '吓唬爪', region: '星原荒野', subArea: '礦點與荒野岩地' },
  { dexNo: 'NO.195', name: '燎焰熾龍', simplified: '燎焰炽龙', region: '世界首領 / 秘境', subArea: '火系高階首領領地' },
  { name: '森彩靈蝶', simplified: '森彩灵蝶', region: '新芽山谷 / 世界首領', subArea: '狼行野徑與秘境首領區', tips: '初期必抓飛行坐騎與風光頂級輔助' },
  { name: '迅狼', simplified: '迅狼', region: '新芽山谷', subArea: '狼嚎平原／狼行野徑' },
  { name: '目絨兔', simplified: '目绒兔', region: '新芽山谷', subArea: '草原開闊處' },
  { name: '焰羊羊', simplified: '焰羊羊', region: '新芽山谷', subArea: '山坡草地' },
  { name: '火花雀', simplified: '火花雀', region: '新芽山谷', subArea: '林地邊緣與矮丘' },
  { name: '絨心布里尼', simplified: '绒心布里尼', region: '新芽山谷 / 弗利斯城邦', subArea: '草地與村莊周邊' },
];

/** 依圖鑑編號或名稱查詢公開社群棲息地參考（不修改玩家資料庫） */
export function lookupCommunityHabitat(
  dexNo?: string,
  name?: string
): CommunityHabitatRef | null {
  const norm = normalizeDexNo(dexNo);
  if (norm !== 'NO.---') {
    const byNo = COMMUNITY_KIBO_HABITATS.find((h) => h.dexNo && normalizeDexNo(h.dexNo) === norm);
    if (byNo) return byNo;
  }
  const cleanName = (name || '').trim();
  if (cleanName) {
    const byName = COMMUNITY_KIBO_HABITATS.find(
      (h) => h.name === cleanName || h.simplified === cleanName
    );
    if (byName) return byName;
  }
  return null;
}
