// Honey Credits are GleeMart-funded promotional credits, never cash or merchant-account funds.
export const INVITE_CENTS = 5;
export const FIRST_ORDER_CENTS = 50;
export const MIN_REDEMPTION_CENTS = 100;
export const HOLD_MS = 72 * 60 * 60 * 1000;
export const MIN_ACCOUNT_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const freshHoney = () => ({ config: null, referrals: {}, redemptions: {} });
export const dollars = cents => '$' + (cents / 100).toFixed(2);

export function centsFromAmount(value) {
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(String(value))) return null;
  return Math.round(Number(value) * 100);
}

export function recordJoin(state, { memberId, inviterId, code, joinedAt, createdAt, bot, now }) {
  if (!state.config || state.referrals[memberId]) return false;
  const eligible = Boolean(inviterId && inviterId !== memberId && !bot &&
    Number.isFinite(joinedAt) && Number.isFinite(createdAt) &&
    now - createdAt >= MIN_ACCOUNT_AGE_MS);
  state.referrals[memberId] = {
    memberId, inviterId: eligible ? inviterId : null, code: eligible ? code : null,
    joinedAt, status: eligible ? 'pending' : 'ineligible',
  };
  return eligible;
}

export function recordDeparture(state, memberId) {
  const record = state.referrals[memberId];
  if (record?.status === 'pending') record.status = 'void';
  // Previously seen accounts cannot earn a second referral on rejoining.
  if (state.config && !record) state.referrals[memberId] = { memberId, status: 'ineligible' };
}

export function qualify(state, memberId, member, now) {
  const record = state.referrals[memberId];
  if (record?.status !== 'pending') return false;
  if (!member || member.joinedAt !== record.joinedAt || member.bot) {
    record.status = 'void';
    return false;
  }
  if (!member.verified || now - record.joinedAt < HOLD_MS) return false;
  record.status = 'earned';
  record.earnedAt = now;
  return true;
}

export function firstOrderBonus(state, memberId, reference, staffId, now) {
  const r = state.referrals[memberId];
  const ref = String(reference || '').trim().toLowerCase();
  if (!state.config?.firstOrderBonus) return { ok: false, message: 'First-order bonuses are disabled.' };
  if (r?.status !== 'earned' || r.bonus || !/^[a-z0-9_-]{5,80}$/.test(ref)) {
    return { ok: false, message: 'Requires an eligible earned referral and a unique completed paid order reference.' };
  }
  if (Object.values(state.referrals).some(x => x.bonus?.reference === ref)) {
    return { ok: false, message: 'That order reference was already used.' };
  }
  r.bonus = { reference: ref, staffId, at: now };
  return { ok: true, inviterId: r.inviterId };
}

export function balance(state, userId) {
  let earned = 0, pending = 0, successful = 0, reserved = 0, spent = 0;
  for (const r of Object.values(state.referrals)) {
    if (r.inviterId !== userId) continue;
    if (r.status === 'pending') pending += INVITE_CENTS;
    if (r.status === 'earned') {
      successful += 1;
      earned += INVITE_CENTS + (r.bonus ? FIRST_ORDER_CENTS : 0);
    }
  }
  for (const r of Object.values(state.redemptions)) {
    if (r.userId !== userId) continue;
    if (r.status === 'requested') reserved += r.cents;
    if (r.status === 'approved') spent += r.cents;
  }
  return { earned, pending, successful, reserved, spent, available: earned - reserved - spent };
}

export function leaderboard(state) {
  const users = new Set(Object.values(state.referrals).filter(r => r.status === 'earned').map(r => r.inviterId));
  return [...users].map(userId => ({ userId, ...balance(state, userId) }))
    .sort((a, b) => b.successful - a.successful || b.earned - a.earned || a.userId.localeCompare(b.userId));
}

export function requestRedemption(state, { ticketId, userId, cents, quotedCents, now }) {
  if (!state.config) return { ok: false, message: 'Honey Credits are not enabled.' };
  if (state.redemptions[ticketId]) return { ok: false, message: 'This ticket already has a Honey Credits request.' };
  if (!Number.isSafeInteger(cents) || cents < MIN_REDEMPTION_CENTS ||
      !Number.isSafeInteger(quotedCents) || cents >= quotedCents || cents > balance(state, userId).available) {
    return { ok: false, message: 'Credit must be at least $1.00, within your available balance, and leave at least $0.01 payable on the ticket.' };
  }
  const record = { ticketId, userId, cents, quotedCents, status: 'requested', createdAt: now };
  state.redemptions[ticketId] = record;
  return { ok: true, record };
}

export function settleRedemption(state, ticketId, { userId, actorId, approve, quotedCents, now }) {
  const record = state.redemptions[ticketId];
  if (!record || record.status !== 'requested' || record.userId !== userId) {
    return { ok: false, message: 'There is no pending credit request for this ticket.' };
  }
  if (approve && quotedCents !== record.quotedCents) {
    return { ok: false, message: 'The quote changed. Cancel the request; do not apply the old credit.' };
  }
  Object.assign(record, { status: approve ? 'approved' : 'cancelled', resolvedBy: actorId, resolvedAt: now });
  // Keep cancelled records for audit, but explicitly allow the customer to submit another
  // request via a different ticket. Never allow reapplication on an approved ticket.
  return { ok: true, record };
}

export function restoreRedemption(state, ticketId, actorId, reason, now) {
  const r = state.redemptions[ticketId];
  if (r?.status !== 'approved' || String(reason || '').trim().length < 5) {
    return { ok: false, message: 'An approved credit and an audited cancellation reason are required.' };
  }
  r.status = 'restored';
  r.restoredBy = actorId;
  r.restoredAt = now;
  r.restoreReason = reason.trim();
  return { ok: true, record: r };
}

// Discord has no authoritative join-to-code event. Only one known, non-bot
// invite increasing by exactly one is safely attributable.
export function inferInvite(before, after) {
  if (!before) return null;
  const changed = [...after].filter(([code, i]) => before.has(code) && i.uses > before.get(code).uses);
  if (changed.length !== 1 || changed[0][1].uses - before.get(changed[0][0]).uses !== 1) return null;
  // An invite may disappear because its last use was consumed; don't guess.
  if ([...before.keys()].some(code => !after.has(code))) return null;
  if ([...after].some(([code, i]) => !before.has(code) && i.uses > 0)) return null;
  const [code, i] = changed[0];
  return i.inviterId && !i.bot ? { code, inviterId: i.inviterId } : null;
}

