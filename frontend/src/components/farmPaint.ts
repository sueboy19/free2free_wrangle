import type { Layout } from '../../../shared/farmDecor';

export function roofPaint(id: Layout['roof']) {
  if (id === 'chalet') return { base: '#c97617', edge: '#ffbf33', light: '#ffea80' };
  if (id === 'mint') return { base: '#218576', edge: '#52bf9b', light: '#7bdbb6' };
  if (id === 'blue') return { base: '#414c91', edge: '#7889dc', light: '#95b7ff' };
  return { base: '#e36231', edge: '#ff7941', light: '#ff9250' };
}
