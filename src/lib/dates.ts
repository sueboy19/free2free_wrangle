// Dates in the coffee feed and in the match filter follow Taiwan calendar days.
export function taipeiDayStart(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const utc = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(utc.getTime()) || utc.toISOString().slice(0, 10) !== date) return null;
  return new Date(date + 'T00:00:00+08:00').toISOString();
}

export function nextDay(start: string): string {
  return new Date(Date.parse(start) + 86400000).toISOString();
}
