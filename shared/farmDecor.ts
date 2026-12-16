export const positions = { path: '小徑', roof: '屋頂', garden: '庭院', fence: '籬笆' };
export const decorCatalog = {
  tabby: { name: '招福橘貓', slot: 'path', price: 20 },
  mint: { name: '薄荷綠瓦', slot: 'roof', price: 40 },
  lamp: { name: '暖光街燈', slot: 'fence', price: 60 },
  shiba: { name: '微笑柴犬', slot: 'path', price: 80 },
  blossom: { name: '春日櫻樹', slot: 'garden', price: 120 },
  blue: { name: '藍莓屋瓦', slot: 'roof', price: 150 },
  cart: { name: '花園推車', slot: 'fence', price: 180 },
  mill: { name: '田園風車', slot: 'garden', price: 240 },
  crownCat: { name: '皇冠橘貓', slot: 'path', price: 0 },
  chalet: { name: '焦糖金瓦', slot: 'roof', price: 0 },
  royalMill: { name: '星光風車', slot: 'garden', price: 0 },
  royalCart: { name: '金盞花車', slot: 'fence', price: 0 },
} as const;

export type DecorId = keyof typeof decorCatalog;
export type DecorAction = 'buy' | 'place' | 'remove';
export const allDecorIds = Object.keys(decorCatalog) as DecorId[];
export const decorIds = allDecorIds.filter(id => decorCatalog[id].price > 0);
export const hostGifts = [
  { goal: 3, id: 'crownCat' }, { goal: 10, id: 'chalet' },
  { goal: 20, id: 'royalMill' }, { goal: 50, id: 'royalCart' },
] as const;
export type Layout = Partial<Record<keyof typeof positions, DecorId>>;
export interface FarmDecor {
  owned: DecorId[];
  placed: Layout;
}
