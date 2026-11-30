import { PRICING } from './config.js';

const cents = (n) => Math.round(n * 100) / 100;

/**
 * Quote a ride/order amount (the pre-discount total).
 * - Minimum is enforced per service; there is NO maximum.
 * - VIP: 70% OFF on both services (replaces the regular discount, does not stack).
 * - Boosters: +$40 allowance counted toward the minimum-amount eligibility check.
 *   It is not a discount and never creates or implies a maximum.
 */
export function quote({ service, amount, isVip = false, isBooster = false }) {
  const rules = PRICING[service];
  if (!rules || typeof rules !== 'object') throw new Error(`Unknown service: ${service}`);
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    return { ok: false, reason: 'invalid', message: 'Enter a valid amount greater than $0.' };
  }
  const allowance = isBooster ? PRICING.boosterAllowance : 0;
  const eligible = amt + allowance >= rules.minimum;
  const discountPercent = isVip ? PRICING.vipDiscountPercent : rules.discountPercent;
  const discount = cents((amt * discountPercent) / 100);
  const result = {
    ok: eligible,
    service,
    label: rules.label,
    amount: cents(amt),
    minimum: rules.minimum,
    allowance,
    discountPercent,
    discount,
    total: cents(amt - discount),
    tier: isVip ? 'VIP' : 'Regular',
  };
  if (!eligible) {
    result.reason = 'below_minimum';
    result.message = `${rules.label} minimum is $${rules.minimum}${allowance ? ` (Boosters +$${allowance} allowance already applied)` : ''}.`;
  }
  return result;
}
