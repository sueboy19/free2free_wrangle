const keywordsByStyle = {
  'keyword-size': [
    '小杯', '中杯', '大杯', '中大杯', '加大杯', '特大杯', '超大杯', '巨無霸杯',
    '迷你杯', '分享杯',
  ],
  'keyword-temperature': [
    '冰飲', '熱飲', '冷飲', '溫飲', '冰鎮', '冰涼', '常溫', '正常冰', '多冰', '少冰', '微冰', '去冰', '不加冰',
    'iced', 'hot', 'frozen',
  ],
  'keyword-feature': [
    '精品', '經典', '特選', '濃萃', '濃莘', '冷萃', '熱萃', '冰萃', '氮氣', '手沖', '虹吸',
    '濾掛', '現萃', '現磨', '義式', '日式', '西西里', '淺焙', '中焙', '深焙', '重焙', '炭焙', '炭燒',
    '單品', '低咖啡因', '無咖啡因', '低因', '脫因', '雙倍濃縮', '雙份濃縮', '雙倍', '雙份',
    'cold brew', 'nitro', 'decaf',
  ],
  'keyword-type': [
    '拿鐵', '美式', '歐蕾', '歐聚', '卡布奇諾', '馥列白', '馥芮白', '平白咖啡', '摩卡', '瑪奇朵',
    '康寶藍', '濃縮咖啡', '濃縮', '黑咖啡', '白咖啡', '咖啡', '鴛鴦', '氣泡飲', '冰沙', '星冰樂',
    '奶茶', '鮮奶茶', '紅茶', '綠茶', '青茶', '烏龍茶', '烏龍', '普洱', '伯爵茶', '果茶',
    'latte', 'americano', 'espresso', 'cappuccino', 'mocha', 'macchiato', 'flat white', 'frappe',
  ],
  'keyword-ingredient': [
    '珍珠', '粉圓', '波霸', '厚乳', '鮮乳', '鮮奶', '牛奶', '燕麥奶', '燕麥', '豆乳', '豆奶',
    '奶蓋', '奶霜', '奶泡', '鮮奶油', '煉乳', '椰奶', '椰乳', '生椰', '椰果', '杏仁奶', '布丁', '仙草',
    '焦糖', '海鹽', '玫瑰鹽', '黑糖', '冰糖', '蜂蜜', '楓糖', '香草', '榛果', '杏仁', '核桃', '栗子',
    '開心果', '黑芝麻', '芝麻', '抹茶', '焙茶', '可可', '巧克力', '薄荷', '肉桂', '南瓜', '芋頭', '紫薯',
    '檸檬', '柚子', '葡萄柚', '蜜桃', '水蜜桃', '白桃', '荔枝', '草莓', '藍莓', '覆盆子', '覆盆莓',
    '百香果', '芒果', '柳橙', '鳳梨', '蘋果', '葡萄', '橙皮', '冰淇淋', '歐利歐', '奧利奧',
    'oat milk', 'soy milk', 'vanilla', 'caramel', 'hazelnut', 'matcha',
  ],
  'keyword-sweetness': ['無糖', '零糖', '低糖', '少糖', '微糖', '半糖', '全糖', '減糖', '不加糖'],
} as const;

const keywordStyles = new Map<string, string>();
for (const [style, words] of Object.entries(keywordsByStyle)) {
  for (const word of words) keywordStyles.set(word, style);
}
const keywords = [...keywordStyles.keys()].sort((a, b) => b.length - a.length).map((word) =>
  /^[a-z]/u.test(word) ? `\\b${word}\\b` : word);
const volume = /[0-9０-９]+(?:[.．][0-9０-９]+)?\s*(?:毫升|公升|盎司|ml\b|oz\b)/iu;
const temperature = /冰(?!涼|塊|晶|鎮|蘋|釀)|熱(?!帶|量|銷|賣|門|情)|溫(?!和|柔|度)/u;
const keywordPattern = new RegExp(`(${[...keywords, volume.source, temperature.source].join('|')})`, 'iu');

export function splitActivityProductName(name: string) {
  return name.split(keywordPattern).map((text, index) => ({
    text,
    style: index % 2 === 0 ? undefined : keywordStyles.get(text.toLowerCase())
      ?? (volume.test(text) ? 'keyword-size' : 'keyword-temperature'),
  })).filter(({ text }) => text.length > 0);
}
