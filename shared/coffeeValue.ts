const quantity = '[0-9]+|[一二兩两三四五六七八九十]';
const unit = '[杯件份瓶個个]';
const quantityChars = '0-9零〇一二兩两三四五六七八九十百千萬';
const giftPattern = new RegExp(
  `(?<![${quantityChars}])(?:買\\s*)?(?<paid>${quantity})\\s*${unit}?[\\s,、]*送\\s*(?<free>${quantity})(?![${quantityChars}折.%])`,
  'u',
);

function readQuantity(value: string): number {
  const digits = '零一二三四五六七八九十';
  if (value === '兩' || value === '两') return 2;
  return digits.includes(value) ? digits.indexOf(value) : Number(value);
}

function discountedFraction(raw: string) {
  const n = readQuantity(raw);
  return n > 0 && n < 100 ? n / (n >= 10 ? 100 : 10) : 1;
}

// Compare the entire purchase, not the reduction on just the last cup.
export function coffeeValue(title: string, value: unknown) {
  const name = title.normalize('NFKC').replace(/\s+/gu, '');
  const deal = (typeof value === 'string' ? value : '').normalize('NFKC').replace(/\s+/gu, '');
  const text = name + ' ' + deal;
  if (/滿[\d,]+元|送(?:濾掛|點數|積木|提袋)|加價購|自備飲料杯|單杯特價|訂閱制/.test(text)) return null;
  const price = Number(deal.match(/(\d+(?:\.\d+)?)元\/杯/u)?.[1]) || Infinity;
  for (const field of [deal, name]) {
    const gift = field.match(giftPattern)?.groups;
    if (!gift) continue;
    const paid = readQuantity(gift.paid);
    const free = readQuantity(gift.free);
    if (paid > 0 && free > 0 && Number.isSafeInteger(paid + free)) {
      return { savings: free / (paid + free), paid, price, kind: 'gift-' + paid + '-' + free };
    }
  }
  const bundle = deal.match(/^(\d+)杯(\d+)元\(原價(\d+)元\)$/);
  if (bundle) {
    const [, cups, total, original] = bundle.map(Number);
    if (cups < 2 || total <= 0 || total >= original || ![cups, total, original].every(Number.isSafeInteger)) return null;
    return { savings: (original - total) / original, paid: cups, price: total / cups, kind: 'bundle-' + cups + '-' + total };
  }
  const second = text.match(/第[二2]杯(?:只要|優惠價)?(半價|[\d.]+[折元])/);
  const total = Number(text.match(/(?:^|[^\d第])(?:2|兩)杯(?:合計|只要|優惠價)?(\d+)元/)?.[1]
    || text.match(/(\d+)元(?:2|兩)杯/)?.[1]);
  if (second) {
    const cost = parseFloat(second[1]);
    const base = Number(text.match(/(?:單杯原價|原價每杯)(\d+)元/)?.[1])
      || (total > cost ? total - cost : Number.isFinite(price) ? 2 * price - cost : 0);
    const ratio = second[1] === '半價' ? 0.5 : second[1].endsWith('折')
      ? discountedFraction(String(cost)) : base > cost ? cost / base : 1;
    return { savings: (1 - ratio) / 2, paid: 2, price: total / 2 || price, kind: 'second-' + second[1] };
  }
  const pair = text.match(/(?:^|[^\d])(?:2|兩)杯([\d.]+)折/);
  if (pair || total > 0) {
    const fraction = pair?.[1] || text.match(/([\d.]+)折(?:起)?/)?.[1];
    const original = Number(text.match(/單杯原價(\d+)元/)?.[1]);
    const savings = original && total ? 1 - total / (2 * original) : fraction ? 1 - discountedFraction(fraction) : 0;
    return { savings: Math.max(0, savings), paid: 2, price: total / 2 || price, kind: 'pair-' + (total || pair?.[1] + '折') };
  }
  return null;
}
