import test from 'node:test';
import assert from 'node:assert/strict';
import { quote } from '../src/services/gleemart/pricing.js';
import { addOneMonth } from '../src/services/gleemart/vip.js';
import { LAYOUT } from '../src/services/gleemart/config.js';

test('minimums, no maximum', () => {
  assert.equal(quote({ service: 'lyft', amount: 14.99 }).ok, false);
  assert.equal(quote({ service: 'lyft', amount: 15 }).ok, true);
  assert.equal(quote({ service: 'ubereats', amount: 29 }).ok, false);
  assert.equal(quote({ service: 'ubereats', amount: 30 }).ok, true);
  assert.equal(quote({ service: 'lyft', amount: 1e6 }).ok, true);
});
test('discounts', () => {
  assert.equal(quote({ service: 'lyft', amount: 100 }).total, 50);
  assert.equal(quote({ service: 'lyft', amount: 100, isVip: true }).total, 30);
  assert.equal(quote({ service: 'ubereats', amount: 100, isVip: true }).total, 30);
  assert.equal(quote({ service: 'ubereats', amount: 100 }).total, 40);
});
test('booster allowance counts toward minimum, is not a discount', () => {
  const q = quote({ service: 'ubereats', amount: 0.01 + 0, isBooster: true });
  assert.equal(q.ok, true);
  assert.equal(q.discountPercent, 60);
  assert.equal(quote({ service: 'lyft', amount: 1e6, isBooster: true }).ok, true);
});
test('one month expiry', () => {
  assert.equal(addOneMonth(new Date('2026-01-31T10:00:00Z')).toISOString(), '2026-02-28T10:00:00.000Z');
  assert.equal(addOneMonth(new Date('2026-12-15T10:00:00Z')).toISOString(), '2027-01-15T10:00:00.000Z');
});
test('layout has no Uber Eats entries', () => {
  assert.ok(!JSON.stringify(LAYOUT).toLowerCase().includes('uber'));
});
