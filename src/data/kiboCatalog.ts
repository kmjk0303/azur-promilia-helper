import { ElementType } from '../types';

/**
 * 《藍色星原：旅謠》星臨圖志官方奇波固定圖鑑對照表（共 204 筆，來源：BWIKI 星臨圖志／奇波一覽）
 * 用途：掃描圖志時只需辨識 ID（NO.X）與剩餘未捕獲獎勵次數，名稱、元素與種族直接由固定表精準對應，
 * 徹底消除中文 OCR 錯字、加速掃描，未獲取黑影也能直接顯示正確名稱！
 */
export interface KiboCatalogEntry {
  dexNo: string;
  name: string;
  nameHans?: string;
  elements: ElementType[];
  family: string;
  stage: string;
}

export const KIBO_DEX_CATALOG: readonly KiboCatalogEntry[] = [
  { dexNo: 'NO.1', name: '小芽狐', elements: ['木'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.2', name: '蓬尾狐', elements: ['木'], family: '異生類·獸形族', stage: '成長期' },
  { dexNo: 'NO.3', name: '蘿冠靈狐', nameHans: '萝冠灵狐', elements: ['木'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.4', name: '焰哞哞', elements: ['火'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.5', name: '焰牛牛', elements: ['火'], family: '異生類·獸形族', stage: '成長期' },
  { dexNo: 'NO.6', name: '烈焰角牛', elements: ['火'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.7', name: '河狸仔', elements: ['水'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.8', name: '波河狸', elements: ['水'], family: '異生類·獸形族', stage: '成長期' },
  { dexNo: 'NO.9', name: '河狸大師', nameHans: '河狸大师', elements: ['水'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.10', name: '嘟嚕', nameHans: '嘟噜', elements: ['地'], family: '普生類', stage: '成熟期' },
  { dexNo: 'NO.11A', name: '糖啾啾', elements: ['火'], family: '異生類·羽形族', stage: '成熟期' },
  { dexNo: 'NO.12', name: '苗雞', nameHans: '苗鸡', elements: ['木'], family: '異生類·羽形族', stage: '幼年期' },
  { dexNo: 'NO.12A', name: '苗雞', nameHans: '苗鸡', elements: ['木'], family: '異生類·羽形族', stage: '幼年期' },
  { dexNo: 'NO.13', name: '菜雞', nameHans: '菜鸡', elements: ['木'], family: '異生類·羽形族', stage: '成熟期' },
  { dexNo: 'NO.13A', name: '菜雞', nameHans: '菜鸡', elements: ['木'], family: '異生類·羽形族', stage: '成熟期' },
  { dexNo: 'NO.14', name: '椒雞', nameHans: '椒鸡', elements: ['火'], family: '異生類·羽形族', stage: '幼年期' },
  { dexNo: 'NO.15', name: '辣雞', nameHans: '辣鸡', elements: ['火'], family: '異生類·羽形族', stage: '成熟期' },
  { dexNo: 'NO.18', name: '目絨兔', nameHans: '目绒兔', elements: ['光'], family: '普生類', stage: '幼年期' },
  { dexNo: 'NO.19', name: '菇嚕嚕', nameHans: '菇噜噜', elements: ['暗'], family: '幻生類·草木族', stage: '幼年期' },
  { dexNo: 'NO.20', name: '火靈仔', nameHans: '火灵仔', elements: ['火'], family: '幻生類·元素族', stage: '幼年期' },
  { dexNo: 'NO.21', name: '火靈偶', nameHans: '火灵偶', elements: ['火'], family: '幻生類·元素族', stage: '成長期' },
  { dexNo: 'NO.22', name: '焰靈偶', nameHans: '焰灵偶', elements: ['火'], family: '幻生類·元素族', stage: '成熟期' },
  { dexNo: 'NO.23', name: '風靈仔', nameHans: '风灵仔', elements: ['風'], family: '幻生類·元素族', stage: '幼年期' },
  { dexNo: 'NO.24', name: '風靈偶', nameHans: '风灵偶', elements: ['風'], family: '幻生類·元素族', stage: '成長期' },
  { dexNo: 'NO.25', name: '嵐靈偶', nameHans: '岚灵偶', elements: ['風'], family: '幻生類·元素族', stage: '成熟期' },
  { dexNo: 'NO.26', name: '木靈仔', nameHans: '木灵仔', elements: ['木'], family: '幻生類·元素族', stage: '幼年期' },
  { dexNo: 'NO.27', name: '木靈偶', nameHans: '木灵偶', elements: ['木'], family: '幻生類·元素族', stage: '成長期' },
  { dexNo: 'NO.28', name: '蔓靈偶', nameHans: '蔓灵偶', elements: ['木'], family: '幻生類·元素族', stage: '成熟期' },
  { dexNo: 'NO.29', name: '冰靈仔', nameHans: '冰灵仔', elements: ['冰'], family: '幻生類·元素族', stage: '幼年期' },
  { dexNo: 'NO.30', name: '冰靈偶', nameHans: '冰灵偶', elements: ['冰'], family: '幻生類·元素族', stage: '成長期' },
  { dexNo: 'NO.31', name: '霜靈偶', nameHans: '霜灵偶', elements: ['冰'], family: '幻生類·元素族', stage: '成熟期' },
  { dexNo: 'NO.32', name: '水靈仔', nameHans: '水灵仔', elements: ['水'], family: '幻生類·元素族', stage: '幼年期' },
  { dexNo: 'NO.33', name: '水靈偶', nameHans: '水灵偶', elements: ['水'], family: '幻生類·元素族', stage: '成長期' },
  { dexNo: 'NO.34', name: '汐靈偶', nameHans: '汐灵偶', elements: ['水'], family: '幻生類·元素族', stage: '成熟期' },
  { dexNo: 'NO.35', name: '雷靈仔', nameHans: '雷灵仔', elements: ['雷'], family: '幻生類·元素族', stage: '幼年期' },
  { dexNo: 'NO.36', name: '雷靈偶', nameHans: '雷灵偶', elements: ['雷'], family: '幻生類·元素族', stage: '成長期' },
  { dexNo: 'NO.37', name: '電靈偶', nameHans: '电灵偶', elements: ['雷'], family: '幻生類·元素族', stage: '成熟期' },
  { dexNo: 'NO.38', name: '哈加', elements: ['風'], family: '普生類', stage: '成熟期' },
  { dexNo: 'NO.39', name: '葉冠駝', nameHans: '叶冠驼', elements: ['木'], family: '普生類', stage: '成熟期' },
  { dexNo: 'NO.40', name: '風靈苞', nameHans: '风灵苞', elements: ['風'], family: '幻生類·精怪族', stage: '幼年期' },
  { dexNo: 'NO.41', name: '風靈朵', nameHans: '风灵朵', elements: ['風'], family: '幻生類·精怪族', stage: '成長期' },
  { dexNo: 'NO.42', name: '嵐音花', nameHans: '岚音花', elements: ['風'], family: '幻生類·精怪族', stage: '成熟期' },
  { dexNo: 'NO.43', name: '木靈苞', nameHans: '木灵苞', elements: ['木'], family: '幻生類·精怪族', stage: '幼年期' },
  { dexNo: 'NO.44', name: '木靈朵', nameHans: '木灵朵', elements: ['木'], family: '幻生類·精怪族', stage: '成長期' },
  { dexNo: 'NO.45', name: '蔓音花', elements: ['木'], family: '幻生類·精怪族', stage: '成熟期' },
  { dexNo: 'NO.46', name: '雷靈苞', nameHans: '雷灵苞', elements: ['雷'], family: '幻生類·精怪族', stage: '幼年期' },
  { dexNo: 'NO.47', name: '雷靈朵', nameHans: '雷灵朵', elements: ['雷'], family: '幻生類·精怪族', stage: '成長期' },
  { dexNo: 'NO.48', name: '電音花', nameHans: '电音花', elements: ['雷'], family: '幻生類·精怪族', stage: '成熟期' },
  { dexNo: 'NO.49', name: '火花雀', elements: ['火'], family: '異生類·羽形族', stage: '幼年期' },
  { dexNo: 'NO.50', name: '焰火雀', elements: ['火'], family: '異生類·羽形族', stage: '成長期' },
  { dexNo: 'NO.51', name: '火烈鷹', nameHans: '火烈鹰', elements: ['火'], family: '異生類·羽形族', stage: '成熟期' },
  { dexNo: 'NO.52', name: '柔風鷹', nameHans: '柔风鹰', elements: ['風'], family: '異生類·羽形族', stage: '幼年期' },
  { dexNo: 'NO.53', name: '旋風鷹', nameHans: '旋风鹰', elements: ['風'], family: '異生類·羽形族', stage: '成長期' },
  { dexNo: 'NO.54', name: '風剪鷹', nameHans: '风剪鹰', elements: ['風'], family: '異生類·羽形族', stage: '成熟期' },
  { dexNo: 'NO.54A', name: '帕莫拉', elements: ['雷', '風'], family: '異生類·羽形族', stage: '成熟期' },
  { dexNo: 'NO.55', name: '伶牙狼', elements: ['風'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.56', name: '迅狼', elements: ['風'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.57', name: '加多利', elements: ['地'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.58', name: '加杜', elements: ['地'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.59', name: '棕木鹿', elements: ['木'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.60', name: '松野鹿', elements: ['木'], family: '異生類·獸形族', stage: '成長期' },
  { dexNo: 'NO.61', name: '森境鹿', elements: ['木'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.61A', name: '拉緹亞', nameHans: '拉缇亚', elements: ['木'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.62', name: '馱馱龍', nameHans: '驮驮龙', elements: ['光'], family: '異生類·鱗形族', stage: '成熟期' },
  { dexNo: 'NO.63', name: '螢螢', nameHans: '萤萤', elements: ['光'], family: '幻生類·精怪族', stage: '幼年期' },
  { dexNo: 'NO.64', name: '閃閃螢', nameHans: '闪闪萤', elements: ['光'], family: '幻生類·精怪族', stage: '成長期' },
  { dexNo: 'NO.65', name: '晶晶螢', nameHans: '晶晶萤', elements: ['光'], family: '幻生類·精怪族', stage: '成熟期' },
  { dexNo: 'NO.66', name: '呼姆猴', elements: ['雷'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.67', name: '環尾猴', nameHans: '环尾猴', elements: ['雷'], family: '異生類·獸形族', stage: '成長期' },
  { dexNo: 'NO.68', name: '環影猴', nameHans: '环影猴', elements: ['雷'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.69', name: '霧粘蛙', nameHans: '雾粘蛙', elements: ['暗'], family: '異生類·蜕形族', stage: '幼年期' },
  { dexNo: 'NO.70', name: '霧球蛙', nameHans: '雾球蛙', elements: ['暗'], family: '異生類·蜕形族', stage: '成熟期' },
  { dexNo: 'NO.71', name: '小音浮', elements: ['風', '雷'], family: '異生類·蜕形族', stage: '幼年期' },
  { dexNo: 'NO.72', name: '樂樂蛙', nameHans: '乐乐蛙', elements: ['風', '雷'], family: '異生類·蜕形族', stage: '成長期' },
  { dexNo: 'NO.73', name: '音霸蛙', elements: ['風', '雷'], family: '異生類·蜕形族', stage: '成熟期' },
  { dexNo: 'NO.74', name: '噼啪丁', elements: ['雷'], family: '幻生類·精怪族', stage: '幼年期' },
  { dexNo: 'NO.75', name: '雷雷雲', nameHans: '雷雷云', elements: ['雷'], family: '幻生類·精怪族', stage: '成熟期' },
  { dexNo: 'NO.76', name: '啵啵丁', elements: ['風', '木'], family: '幻生類·精怪族', stage: '幼年期' },
  { dexNo: 'NO.77', name: '絨絨雲', nameHans: '绒绒云', elements: ['風', '木'], family: '幻生類·精怪族', stage: '成熟期' },
  { dexNo: 'NO.78', name: '焰羊羊', elements: ['火'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.79', name: '尾火羊', elements: ['火'], family: '異生類·獸形族', stage: '成長期' },
  { dexNo: 'NO.80', name: '炎灼角羊', elements: ['火'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.81', name: '小雪狼', elements: ['冰'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.82', name: '冰速狼', elements: ['冰'], family: '異生類·獸形族', stage: '成長期' },
  { dexNo: 'NO.83', name: '霜刃狼', elements: ['冰'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.83A', name: '烏爾', nameHans: '乌尔', elements: ['冰'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.84', name: '小岩蹄', elements: ['地'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.85', name: '重岩蹄', elements: ['地'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.86', name: '摩空球', elements: ['風'], family: '異生類·羽形族', stage: '成熟期' },
  { dexNo: 'NO.87', name: '焰翎龍', nameHans: '焰翎龙', elements: ['火'], family: '異生類·羽形族', stage: '成熟期' },
  { dexNo: 'NO.88', name: '長尾啾', nameHans: '长尾啾', elements: ['風'], family: '異生類·羽形族', stage: '幼年期' },
  { dexNo: 'NO.89', name: '飛信雀', nameHans: '飞信雀', elements: ['風'], family: '異生類·羽形族', stage: '成熟期' },
  { dexNo: 'NO.90', name: '跳跳稻草人', elements: ['地'], family: '幻生類·機偶族', stage: '幼年期' },
  { dexNo: 'NO.91', name: '秋日守望者', elements: ['地'], family: '幻生類·機偶族', stage: '成熟期' },
  { dexNo: 'NO.92', name: '幽幽稻草人', elements: ['暗', '地'], family: '幻生類·機偶族', stage: '幼年期' },
  { dexNo: 'NO.93', name: '暗夜守望者', elements: ['暗', '地'], family: '幻生類·機偶族', stage: '成熟期' },
  { dexNo: 'NO.94', name: '寶箱怪', nameHans: '宝箱怪', elements: ['暗'], family: '幻生類·元素族', stage: '成熟期' },
  { dexNo: 'NO.95', name: '茸茸鼠', elements: ['雷'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.96', name: '球飛鼠', nameHans: '球飞鼠', elements: ['雷'], family: '異生類·獸形族', stage: '成長期' },
  { dexNo: 'NO.97', name: '絨翼鼠', nameHans: '绒翼鼠', elements: ['雷'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.98', name: '普隆', elements: ['地'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.99', name: '磐甲獸', nameHans: '磐甲兽', elements: ['地'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.100', name: '滾地犰', nameHans: '滚地犰', elements: ['火', '地'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.101', name: '覆甲犰', elements: ['火', '地'], family: '異生類·獸形族', stage: '成長期' },
  { dexNo: 'NO.102', name: '熔岩犰', elements: ['火', '地'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.103', name: '岩甲蜥', elements: ['地'], family: '異生類·鱗形族', stage: '幼年期' },
  { dexNo: 'NO.104', name: '穿甲蜥', elements: ['地'], family: '異生類·鱗形族', stage: '成長期' },
  { dexNo: 'NO.105', name: '鑽山蜥', nameHans: '钻山蜥', elements: ['地'], family: '異生類·鱗形族', stage: '成熟期' },
  { dexNo: 'NO.106', name: '紅寶蟲', nameHans: '红宝虫', elements: ['火', '地'], family: '異生類·蜕形族', stage: '幼年期' },
  { dexNo: 'NO.107', name: '赤晶甲', elements: ['火', '地'], family: '異生類·蜕形族', stage: '成長期' },
  { dexNo: 'NO.108', name: '炎晶甲', elements: ['火', '地'], family: '異生類·蜕形族', stage: '成熟期' },
  { dexNo: 'NO.109', name: '藍寶刺', nameHans: '蓝宝刺', elements: ['冰', '地'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.110', name: '藍角刺', nameHans: '蓝角刺', elements: ['冰', '地'], family: '異生類·獸形族', stage: '成長期' },
  { dexNo: 'NO.111', name: '藍晶刺', nameHans: '蓝晶刺', elements: ['冰', '地'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.112', name: '兔耳鰩', nameHans: '兔耳鳐', elements: ['水'], family: '異生類·鱗形族', stage: '幼年期' },
  { dexNo: 'NO.113', name: '飛鰩', nameHans: '飞鳐', elements: ['水'], family: '異生類·鱗形族', stage: '成長期' },
  { dexNo: 'NO.114', name: '星鰩', nameHans: '星鳐', elements: ['水'], family: '異生類·鱗形族', stage: '成熟期' },
  { dexNo: 'NO.115', name: '小星喵', elements: ['光'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.116', name: '落星貓', nameHans: '落星猫', elements: ['光'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.116A', name: '流光燼滅星喵', nameHans: '流光烬灭星喵', elements: ['暗', '火'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.117', name: '小暮鴞', nameHans: '小暮鸮', elements: ['暗'], family: '異生類·羽形族', stage: '幼年期' },
  { dexNo: 'NO.118', name: '夜貓鴞', nameHans: '夜猫鸮', elements: ['暗'], family: '異生類·羽形族', stage: '成熟期' },
  { dexNo: 'NO.119', name: '豎耳蝠', nameHans: '竖耳蝠', elements: ['暗'], family: '幻生類·精怪族', stage: '幼年期' },
  { dexNo: 'NO.120', name: '嘻哈蝠', elements: ['暗'], family: '幻生類·精怪族', stage: '成長期' },
  { dexNo: 'NO.121', name: '笑面蝠', elements: ['暗'], family: '幻生類·精怪族', stage: '成熟期' },
  { dexNo: 'NO.122', name: '小黑小白', elements: ['暗'], family: '幻生類·精怪族', stage: '幼年期' },
  { dexNo: 'NO.122A', name: '大白大黑', elements: ['暗'], family: '幻生類·精怪族', stage: '幼年期' },
  { dexNo: 'NO.123', name: '黑白無安', nameHans: '黑白无安', elements: ['暗'], family: '幻生類·精怪族', stage: '成熟期' },
  { dexNo: 'NO.124', name: '燃喵', elements: ['火'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.125', name: '炎豹', elements: ['火'], family: '異生類·獸形族', stage: '成長期' },
  { dexNo: 'NO.126', name: '烈豹', elements: ['火'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.127', name: '浮雲', nameHans: '浮云', elements: ['水'], family: '普生類', stage: '成熟期' },
  { dexNo: 'NO.127A', name: '蓋婭', nameHans: '盖娅', elements: ['水'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.128', name: '咩嗷仔', elements: ['地'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.129', name: '咩嗚狼', nameHans: '咩呜狼', elements: ['地'], family: '異生類·獸形族', stage: '成長期' },
  { dexNo: 'NO.130', name: '羊面悍狼', elements: ['地'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.131', name: '火岩靈', nameHans: '火岩灵', elements: ['火'], family: '幻生類·元素族', stage: '幼年期' },
  { dexNo: 'NO.132', name: '火岩衛', nameHans: '火岩卫', elements: ['火'], family: '幻生類·元素族', stage: '成熟期' },
  { dexNo: 'NO.133', name: '水岩靈', nameHans: '水岩灵', elements: ['水'], family: '幻生類·元素族', stage: '幼年期' },
  { dexNo: 'NO.134', name: '水岩衛', nameHans: '水岩卫', elements: ['水'], family: '幻生類·元素族', stage: '成熟期' },
  { dexNo: 'NO.137', name: '布魯達', nameHans: '布鲁达', elements: ['水'], family: '異生類·羽形族', stage: '幼年期' },
  { dexNo: 'NO.138', name: '藍羽西格尼', nameHans: '蓝羽西格尼', elements: ['水'], family: '異生類·羽形族', stage: '成熟期' },
  { dexNo: 'NO.139', name: '粒粒蜥', elements: ['木', '地'], family: '異生類·鱗形族', stage: '幼年期' },
  { dexNo: 'NO.140', name: '粒扎德', elements: ['木', '地'], family: '異生類·鱗形族', stage: '成長期' },
  { dexNo: 'NO.141', name: '粒粒大王', elements: ['木', '地'], family: '異生類·鱗形族', stage: '成熟期' },
  { dexNo: 'NO.142', name: '稚牙虎', elements: ['冰'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.143', name: '尖牙虎', elements: ['冰'], family: '異生類·獸形族', stage: '成長期' },
  { dexNo: 'NO.144', name: '利牙虎', elements: ['冰'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.145', name: '豬古力', nameHans: '猪古力', elements: ['雷', '地'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.145A', name: '拱拱', elements: ['雷', '地'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.146', name: '拉加野豬', nameHans: '拉加野猪', elements: ['雷', '地'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.147', name: '鐵鬃霸主', nameHans: '铁鬃霸主', elements: ['雷', '地'], family: '異生類·獸形族', stage: '完全體' },
  { dexNo: 'NO.148', name: '豬勇力', nameHans: '猪勇力', elements: ['火', '地'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.149', name: '灼加野豬', nameHans: '灼加野猪', elements: ['火', '地'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.150', name: '炎鬃霸主', elements: ['火', '地'], family: '異生類·獸形族', stage: '完全體' },
  { dexNo: 'NO.151', name: '木兜兜', elements: ['木'], family: '幻生類·精怪族', stage: '幼年期' },
  { dexNo: 'NO.152', name: '林蓬蓬', elements: ['木'], family: '幻生類·精怪族', stage: '成長期' },
  { dexNo: 'NO.153', name: '森浮浮', elements: ['木'], family: '幻生類·精怪族', stage: '成熟期' },
  { dexNo: 'NO.154', name: '爆爆鯊', nameHans: '爆爆鲨', elements: ['水', '火'], family: '異生類·鱗形族', stage: '幼年期' },
  { dexNo: 'NO.155', name: '烈猛鯊', nameHans: '烈猛鲨', elements: ['水', '火'], family: '異生類·鱗形族', stage: '成長期' },
  { dexNo: 'NO.156', name: '獵燃狂鯊', nameHans: '猎燃狂鲨', elements: ['水', '火'], family: '異生類·鱗形族', stage: '成熟期' },
  { dexNo: 'NO.160', name: '鐵球蜥', nameHans: '铁球蜥', elements: ['地'], family: '異生類·鱗形族', stage: '幼年期' },
  { dexNo: 'NO.161', name: '三角蜥', elements: ['地'], family: '異生類·鱗形族', stage: '成熟期' },
  { dexNo: 'NO.162', name: '角鬥蜥', nameHans: '角斗蜥', elements: ['地'], family: '異生類·鱗形族', stage: '完全體' },
  { dexNo: 'NO.163', name: '雷咚咚', elements: ['雷', '地'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.164', name: '雷冠牦', elements: ['雷', '地'], family: '異生類·獸形族', stage: '完全體' },
  { dexNo: 'NO.165A', name: '洛伊萊', nameHans: '洛伊莱', elements: ['光'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.166', name: '幼雷爪翼', elements: ['雷'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.166A', name: '阿茲萊霆', nameHans: '阿兹莱霆', elements: ['雷'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.167', name: '霆羽獸', nameHans: '霆羽兽', elements: ['雷'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.168', name: '小浮蝶', elements: ['風', '光'], family: '幻生類·精怪族', stage: '幼年期' },
  { dexNo: 'NO.169', name: '浮蝶', elements: ['風', '光'], family: '幻生類·精怪族', stage: '成長期' },
  { dexNo: 'NO.170', name: '幻蝶', elements: ['風', '光'], family: '幻生類·精怪族', stage: '成熟期' },
  { dexNo: 'NO.171', name: '森彩靈蝶', nameHans: '森彩灵蝶', elements: ['風', '光'], family: '幻生類·精怪族', stage: '完全體' },
  { dexNo: 'NO.172', name: '小夜蝠', elements: ['暗', '風'], family: '幻生類·精怪族', stage: '幼年期' },
  { dexNo: 'NO.173', name: '夜蝠', elements: ['暗', '風'], family: '幻生類·精怪族', stage: '成長期' },
  { dexNo: 'NO.174', name: '影蝠', elements: ['暗', '風'], family: '幻生類·精怪族', stage: '成熟期' },
  { dexNo: 'NO.175', name: '怯影之翼', elements: ['暗', '風'], family: '幻生類·精怪族', stage: '完全體' },
  { dexNo: 'NO.176', name: '導電螳', nameHans: '导电螳', elements: ['雷', '光'], family: '異生類·蜕形族', stage: '幼年期' },
  { dexNo: 'NO.177', name: '電鋸螳', nameHans: '电锯螳', elements: ['雷', '光'], family: '異生類·蜕形族', stage: '成熟期' },
  { dexNo: 'NO.178', name: '雪球', elements: ['冰'], family: '幻生類·精怪族', stage: '幼年期' },
  { dexNo: 'NO.179', name: '絨耳', nameHans: '绒耳', elements: ['冰'], family: '幻生類·精怪族', stage: '成長期' },
  { dexNo: 'NO.180', name: '碎冰兔', elements: ['冰'], family: '幻生類·精怪族', stage: '成熟期' },
  { dexNo: 'NO.181', name: '青華幼狐', nameHans: '青华幼狐', elements: ['火', '風'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.182', name: '綺華靈狐', nameHans: '绮华灵狐', elements: ['火', '風'], family: '異生類·獸形族', stage: '成長期' },
  { dexNo: 'NO.183', name: '夢華九尾', nameHans: '梦华九尾', elements: ['火', '風'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.184', name: '鷹嘴獸', nameHans: '鹰嘴兽', elements: ['風', '光'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.184A', name: '雪絨花', nameHans: '雪绒花', elements: ['風', '光'], family: '異生類·獸形族', stage: '幼年期' },
  { dexNo: 'NO.185', name: '小獅鷲', nameHans: '小狮鹫', elements: ['風', '光'], family: '異生類·獸形族', stage: '成長期' },
  { dexNo: 'NO.186', name: '風翼獅鷲', nameHans: '风翼狮鹫', elements: ['風', '光'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.187', name: '庫庫', nameHans: '库库', elements: ['風', '水'], family: '異生類·羽形族', stage: '幼年期' },
  { dexNo: 'NO.188', name: '庫庫爾', nameHans: '库库尔', elements: ['風', '水'], family: '異生類·羽形族', stage: '成長期' },
  { dexNo: 'NO.189', name: '庫庫爾克', nameHans: '库库尔克', elements: ['風', '水'], family: '異生類·羽形族', stage: '成熟期' },
  { dexNo: 'NO.190', name: '寶藍雛龍', nameHans: '宝蓝雏龙', elements: ['水', '木'], family: '特殊類', stage: '幼年期' },
  { dexNo: 'NO.191', name: '碧空幼龍', nameHans: '碧空幼龙', elements: ['水', '木'], family: '特殊類', stage: '成長期' },
  { dexNo: 'NO.192', name: '碧羽靈龍', nameHans: '碧羽灵龙', elements: ['水', '木'], family: '特殊類', stage: '成熟期' },
  { dexNo: 'NO.193', name: '熾龍仔', nameHans: '炽龙仔', elements: ['火'], family: '異生類·鱗形族', stage: '幼年期' },
  { dexNo: 'NO.194', name: '熾煌龍', nameHans: '炽煌龙', elements: ['火'], family: '異生類·鱗形族', stage: '成長期' },
  { dexNo: 'NO.195', name: '燎焰熾龍', nameHans: '燎焰炽龙', elements: ['火'], family: '異生類·鱗形族', stage: '成熟期' },
  { dexNo: 'NO.196', name: '柯瑞夏', elements: ['木', '光'], family: '幻生類·精怪族', stage: '完全體' },
  { dexNo: 'NO.197', name: '阿瑪爾蒂亞', nameHans: '阿玛尔蒂亚', elements: ['水', '光'], family: '異生類·獸形族', stage: '完全體' },
  { dexNo: 'NO.199', name: '星雲伊歐', nameHans: '星云伊欧', elements: ['暗', '雷'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.200', name: '絨心布里尼', nameHans: '绒心布里尼', elements: ['光', '火'], family: '異生類·獸形族', stage: '成熟期' },
  { dexNo: 'NO.200A', name: '絲絨', nameHans: '丝绒', elements: ['光', '火'], family: '異生類·獸形族', stage: '成熟期' },
] as const;

/** 標準化圖鑑編號（例：no.001 / 1 / NO.011a -> NO.1 / NO.11A） */
export function normalizeCatalogDexNo(raw: string): string {
  const s = (raw || '').trim().toUpperCase();
  const m = s.match(/^(?:NO\.?\s*)?0*(\d{1,3})([A-Z]?)$/);
  if (!m) return s || 'NO.---';
  const n = parseInt(m[1], 10);
  if (!Number.isFinite(n) || n <= 0) return 'NO.---';
  return `NO.${n}${m[2] || ''}`;
}

const CATALOG_BY_NO = new Map<string, KiboCatalogEntry>();
const CATALOG_BY_NAME = new Map<string, KiboCatalogEntry>();
const CATALOG_ORDER = new Map<string, number>();

KIBO_DEX_CATALOG.forEach((entry, idx) => {
  const norm = normalizeCatalogDexNo(entry.dexNo);
  CATALOG_BY_NO.set(norm, entry);
  CATALOG_ORDER.set(norm, idx);
  if (!CATALOG_BY_NAME.has(entry.name)) CATALOG_BY_NAME.set(entry.name, entry);
  if (entry.nameHans && !CATALOG_BY_NAME.has(entry.nameHans)) {
    CATALOG_BY_NAME.set(entry.nameHans, entry);
  }
});

/** 依圖鑑 ID（NO.1 / NO.11A 等）查固定奇波名稱與屬性 */
export function lookupKiboCatalog(dexNo?: string | null): KiboCatalogEntry | null {
  if (!dexNo) return null;
  const norm = normalizeCatalogDexNo(dexNo);
  if (norm === 'NO.---') return null;
  const exact = CATALOG_BY_NO.get(norm);
  if (exact) return exact;
  // 若遊戲顯示 NO.11 但表中只有 NO.11A（或反之），做安全回退
  const base = norm.replace(/[A-Z]+$/, '');
  return CATALOG_BY_NO.get(base) || CATALOG_BY_NO.get(`${base}A`) || null;
}

/** 依奇波名稱反查圖鑑（繁簡皆可） */
export function lookupKiboCatalogByName(name?: string | null): KiboCatalogEntry | null {
  if (!name) return null;
  const clean = name.replace(/\s+/g, '').trim();
  if (!clean) return null;
  return CATALOG_BY_NAME.get(clean) || null;
}

/**
 * 嚴格對照官方 204 隻固定圖鑑：
 * 1. 先查 ID（NO.1 ~ NO.200A）
 * 2. 再查繁／簡名稱完全匹配
 * 3. 若名稱長度 >= 3 且非佔位文字，允許唯一 1 字偏旁誤讀自動修復（例：小茅狐 -> NO.1 小芽狐）
 * 若皆不屬於 204 隻固定圖鑑，一律回傳 null（杜絕 OCR 雜訊產生假奇波！）
 */
export function resolveCatalogEntry(
  dexNo?: string | null,
  name?: string | null
): KiboCatalogEntry | null {
  const byNo = lookupKiboCatalog(dexNo);
  if (byNo) return byNo;

  const byName = lookupKiboCatalogByName(name);
  if (byName) return byName;

  const clean = (name || '').replace(/\s+/g, '').trim();
  if (
    clean.length >= 2 &&
    clean.length <= 10 &&
    !/^(?:未獲取奇波|未解鎖奇波|未收錄奇波|未知奇波)/.test(clean)
  ) {
    // 3a. 長度 >= 3：允許唯一 1 字偏旁誤讀自動修復（例：小芽孤 -> 小芽狐 / 波河理 -> 波河狸）
    if (clean.length >= 3) {
      let best: KiboCatalogEntry | null = null;
      let matches = 0;
      for (const entry of KIBO_DEX_CATALOG) {
        for (const target of entry.nameHans ? [entry.name, entry.nameHans] : [entry.name]) {
          if (target.length !== clean.length) continue;
          let diff = 0;
          for (let i = 0; i < target.length; i++) {
            if (target[i] !== clean[i]) diff++;
            if (diff > 1) break;
          }
          if (diff === 1) {
            if (best !== entry) {
              best = entry;
              matches++;
            }
            break;
          }
        }
        if (matches > 1) break;
      }
      if (matches === 1 && best) return best;
    }

    // 3b. 唯一連續子字串修復（處理開頭或結尾漏 1 字，如「心布里尼」->「絨心布里尼」、「波河」->「波河狸」）
    const subHits = new Set<KiboCatalogEntry>();
    for (const entry of KIBO_DEX_CATALOG) {
      const targets = entry.nameHans ? [entry.name, entry.nameHans] : [entry.name];
      if (targets.some((t) => t.length >= clean.length && t.length <= clean.length + 2 && t.includes(clean))) {
        subHits.add(entry);
      }
      if (subHits.size > 1) break;
    }
    if (subHits.size === 1) {
      return Array.from(subHits)[0];
    }
  }

  return null;
}

/** 依官方圖鑑順序排序（NO.1 -> NO.200A） */
export function compareCatalogDexNo(a: string, b: string): number {
  const oa = CATALOG_ORDER.get(normalizeCatalogDexNo(a));
  const ob = CATALOG_ORDER.get(normalizeCatalogDexNo(b));
  if (oa !== undefined && ob !== undefined) return oa - ob;
  if (oa !== undefined) return -1;
  if (ob !== undefined) return 1;
  return a.localeCompare(b, undefined, { numeric: true });
}

/** 取得固定圖鑑名稱：若 ID 在表中一律回傳官方固定名稱，否則退回 fallback */
export function getCatalogKiboName(dexNo: string, fallbackName?: string): string {
  const hit = lookupKiboCatalog(dexNo);
  if (hit) return hit.name;
  if (fallbackName && fallbackName.trim()) return fallbackName.trim();
  const norm = normalizeCatalogDexNo(dexNo);
  return norm !== 'NO.---' ? `未收錄奇波 ${norm.replace('NO.', '')}` : '未知奇波';
}

export type RareKiboCategory = 'hatch_rare' | 'special_variant' | 'boss_ultimate' | 'custom';

export interface RareKiboSpec {
  dexNo: string;
  name: string;
  category: RareKiboCategory;
  reason: string;
}

/**
 * 《藍色星原：旅謠》官方稀有種清單（共 41 種，來源：BWIKI 奇波一覽「特殊／特殊類／完全體」＋ 恆光之蛋自選孵蛋稀有池）：
 * 1. hatch_rare（22 種）：恆光之蛋／高階孵蛋稀有 10 條完整進化鏈（含火龍、碧羽靈龍、青華狐、星雲伊歐、絨心布里尼、阿瑪爾蒂亞、柯瑞夏等；系統孵出常不會自動上鎖！）
 * 2. special_variant（12 種獨立命名）：BWIKI 標記「特殊=是」的 A 編號變體（不含與普通種同名的 12A 苗雞 / 13A 菜雞，防誤鎖一般個體）
 * 3. boss_ultimate（7 種）：大世界完全體霸主／稀遇種（鐵鬃霸主、炎鬃霸主、角鬥蜥、雷冠犛、森彩靈蝶、怯影之翼、寶箱怪）
 */
export const RARE_KIBO_SPECIES: readonly RareKiboSpec[] = [
  // 一、恆光之蛋／孵蛋稀有種（10 條完整進化鏈，共 22 種）
  { dexNo: 'NO.176', name: '導電螳', category: 'hatch_rare', reason: '孵蛋稀有種（恆光之蛋池）' },
  { dexNo: 'NO.177', name: '電鋸螳', category: 'hatch_rare', reason: '孵蛋稀有種（導電螳進化）' },
  { dexNo: 'NO.178', name: '雪球', category: 'hatch_rare', reason: '孵蛋稀有種（恆光之蛋池）' },
  { dexNo: 'NO.179', name: '絨耳', category: 'hatch_rare', reason: '孵蛋稀有種（雪球進化）' },
  { dexNo: 'NO.180', name: '碎冰兔', category: 'hatch_rare', reason: '孵蛋稀有種（雪球最終進化）' },
  { dexNo: 'NO.181', name: '青華幼狐', category: 'hatch_rare', reason: '孵蛋稀有種（恆光之蛋池）' },
  { dexNo: 'NO.182', name: '綺華靈狐', category: 'hatch_rare', reason: '孵蛋稀有種（青華幼狐進化）' },
  { dexNo: 'NO.183', name: '夢華九尾', category: 'hatch_rare', reason: '孵蛋稀有種（青華幼狐最終進化）' },
  { dexNo: 'NO.184', name: '鷹嘴獸', category: 'hatch_rare', reason: '孵蛋稀有種（恆光之蛋池）' },
  { dexNo: 'NO.185', name: '小獅鷲', category: 'hatch_rare', reason: '孵蛋稀有種（鷹嘴獸進化）' },
  { dexNo: 'NO.186', name: '風翼獅鷲', category: 'hatch_rare', reason: '孵蛋稀有種（鷹嘴獸最終進化）' },
  { dexNo: 'NO.190', name: '寶藍雛龍', category: 'hatch_rare', reason: '孵蛋稀有種・特殊類龍族' },
  { dexNo: 'NO.191', name: '碧空幼龍', category: 'hatch_rare', reason: '孵蛋稀有種・特殊類龍族' },
  { dexNo: 'NO.192', name: '碧羽靈龍', category: 'hatch_rare', reason: '孵蛋稀有種・特殊類 T0 龍族' },
  { dexNo: 'NO.193', name: '熾龍仔', category: 'hatch_rare', reason: '孵蛋稀有種（恆光之蛋火龍）' },
  { dexNo: 'NO.194', name: '熾煌龍', category: 'hatch_rare', reason: '孵蛋稀有種（火龍進化）' },
  { dexNo: 'NO.195', name: '燎焰熾龍', category: 'hatch_rare', reason: '孵蛋稀有種（火龍最終進化）' },
  { dexNo: 'NO.196', name: '柯瑞夏', category: 'hatch_rare', reason: '孵蛋稀有種・完全體頭目' },
  { dexNo: 'NO.197', name: '阿瑪爾蒂亞', category: 'hatch_rare', reason: '孵蛋稀有種・唯一超大型完全體' },
  { dexNo: 'NO.199', name: '星雲伊歐', category: 'hatch_rare', reason: '孵蛋稀有種（恆光之蛋池）' },
  { dexNo: 'NO.200', name: '絨心布里尼', category: 'hatch_rare', reason: '孵蛋稀有種（恆光之蛋池）' },

  // 二、官方標記「特殊種」（編號尾碼 A，12 種獨立命名）
  { dexNo: 'NO.11A', name: '糖啾啾', category: 'special_variant', reason: '官方特殊種 (A 變體)' },
  { dexNo: 'NO.54A', name: '帕莫拉', category: 'special_variant', reason: '官方特殊種 (A 變體)' },
  { dexNo: 'NO.61A', name: '拉緹亞', category: 'special_variant', reason: '官方特殊種 (A 變體)' },
  { dexNo: 'NO.83A', name: '烏爾', category: 'special_variant', reason: '官方特殊種 (A 變體)' },
  { dexNo: 'NO.116A', name: '流光燼滅星喵', category: 'special_variant', reason: '官方特殊種 (A 變體)' },
  { dexNo: 'NO.122A', name: '大白大黑', category: 'special_variant', reason: '官方特殊種 (A 變體)' },
  { dexNo: 'NO.127A', name: '蓋婭', category: 'special_variant', reason: '官方特殊種 (A 變體)' },
  { dexNo: 'NO.145A', name: '拱拱', category: 'special_variant', reason: '官方特殊種 (A 變體)' },
  { dexNo: 'NO.165A', name: '洛伊萊', category: 'special_variant', reason: '官方特殊種 (A 變體)' },
  { dexNo: 'NO.166A', name: '阿茲萊霆', category: 'special_variant', reason: '官方特殊種 (A 變體)' },
  { dexNo: 'NO.184A', name: '雪絨花', category: 'special_variant', reason: '官方特殊種 (A 變體)' },
  { dexNo: 'NO.200A', name: '絲絨', category: 'special_variant', reason: '官方特殊種 (A 變體)' },

  // 三、大世界完全體霸主／稀遇種（7 種）
  { dexNo: 'NO.94', name: '寶箱怪', category: 'boss_ultimate', reason: '稀遇種（寶箱怪）' },
  { dexNo: 'NO.147', name: '鐵鬃霸主', category: 'boss_ultimate', reason: '完全體霸主種' },
  { dexNo: 'NO.150', name: '炎鬃霸主', category: 'boss_ultimate', reason: '完全體霸主種' },
  { dexNo: 'NO.162', name: '角鬥蜥', category: 'boss_ultimate', reason: '完全體霸主種' },
  { dexNo: 'NO.164', name: '雷冠牦', category: 'boss_ultimate', reason: '完全體霸主種' },
  { dexNo: 'NO.171', name: '森彩靈蝶', category: 'boss_ultimate', reason: '完全體稀有種' },
  { dexNo: 'NO.175', name: '怯影之翼', category: 'boss_ultimate', reason: '完全體稀有種' },
] as const;

const RARE_BY_NO = new Map<string, RareKiboSpec>();
const RARE_BY_NAME = new Map<string, RareKiboSpec>();

for (const item of RARE_KIBO_SPECIES) {
  RARE_BY_NO.set(normalizeCatalogDexNo(item.dexNo), item);
  RARE_BY_NAME.set(item.name, item);
  const cat = lookupKiboCatalog(item.dexNo);
  if (cat?.nameHans) RARE_BY_NAME.set(cat.nameHans, item);
}

/**
 * 判斷指定奇波是否屬於「稀有種」（含孵蛋稀有種、官方 A 特殊種、完全體霸主、以及使用者自訂加鎖名單）
 */
export function getRareKiboInfo(
  dexNo?: string | null,
  speciesName?: string | null,
  extraCustomNames?: string[]
): RareKiboSpec | null {
  const cleanName = (speciesName || '').replace(/\s+/g, '').trim();

  // 1. 使用者自訂加鎖名單（例：小星喵、落星貓、幼雷爪翼）
  if (cleanName && extraCustomNames && extraCustomNames.length > 0) {
    for (const raw of extraCustomNames) {
      const kw = raw.replace(/\s+/g, '').trim();
      if (kw.length >= 2 && (cleanName === kw || cleanName.includes(kw))) {
        return {
          dexNo: dexNo ? normalizeCatalogDexNo(dexNo) : 'NO.---',
          name: cleanName,
          category: 'custom',
          reason: `自訂稀有保護 (${kw})`,
        };
      }
    }
  }

  // 2. 明確讀取到 12A / 13A 時也視為特殊種
  const normNo = dexNo ? normalizeCatalogDexNo(dexNo) : 'NO.---';
  if (normNo === 'NO.12A' || normNo === 'NO.13A') {
    return {
      dexNo: normNo,
      name: normNo === 'NO.12A' ? '苗雞' : '菜雞',
      category: 'special_variant',
      reason: '官方特殊種 (A 變體)',
    };
  }

  // 3. 直接依 ID 或名稱比對 40 種官方稀有清單（並支援 1 字 OCR 修復後再比對）
  if (normNo !== 'NO.---' && RARE_BY_NO.has(normNo)) {
    return RARE_BY_NO.get(normNo)!;
  }
  if (cleanName && RARE_BY_NAME.has(cleanName)) {
    return RARE_BY_NAME.get(cleanName)!;
  }
  const resolved = resolveCatalogEntry(normNo !== 'NO.---' ? normNo : null, cleanName || null);
  if (resolved && RARE_BY_NO.has(normalizeCatalogDexNo(resolved.dexNo))) {
    return RARE_BY_NO.get(normalizeCatalogDexNo(resolved.dexNo))!;
  }
  return null;
}
