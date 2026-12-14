interface StockInfo {
  availability?: string | null;
  purchase_url?: string | null;
}

// Apply the same channel policy to the importer and previously fetched offers.
export function isHealthGoOffer(terms?: {
  purchase_channel?: string | null;
  eligibility?: string | null;
  source_url?: string | null;
} | null): boolean {
  return /health\s*go|健康幣/i.test(`${terms?.purchase_channel ?? ''} ${terms?.eligibility ?? ''}`)
    || /^https:\/\/healthtoken\.hpa\.gov\.tw\//i.test(terms?.source_url ?? '');
}

// Promotions without a linked product or inventory feed keep their normal date rules.
export function tracksStock(terms?: StockInfo | null): boolean {
  return Boolean(terms?.purchase_url) || terms?.availability != null;
}

export function isPurchasable(terms?: StockInfo | null): boolean {
  return !tracksStock(terms) || terms?.availability === 'available';
}
