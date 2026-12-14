import { expect, it } from 'vitest';
import { coffeeValue } from '../../shared/coffeeValue';

it('compares multipacks at the full original price and keeps buy-ten-get-twelve above BOGO', () => {
  const pack = coffeeValue('精品美式', '14杯369元（原價630元）');
  expect(pack?.savings).toBeCloseTo(1 - 369 / 630);
  expect(pack?.price).toBeCloseTo(369 / 14);
  expect(coffeeValue('美式', '買10送12')?.savings).toBeGreaterThan(0.5);
  expect(coffeeValue('美式', '1杯20元（原價45元）')).toBeNull();
  expect(coffeeValue('美式', '14杯700元（原價630元）')).toBeNull();
});
