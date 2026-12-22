import test from 'node:test';
import assert from 'node:assert/strict';
import { freshHoney, recordJoin, recordDeparture, qualify, balance, requestRedemption, settleRedemption,
  firstOrderBonus, restoreRedemption, leaderboard, HOLD_MS, MIN_ACCOUNT_AGE_MS, centsFromAmount, inferInvite } from '../src/services/gleemart/honeyLedger.js';

const NOW = 2_000_000_000_000;
const state = () => ({ ...freshHoney(), config: { verifiedRoleId: 'verified', firstOrderBonus: true } });
function join(s, memberId = 'member', inviterId = 'inviter', options = {}) {
  return recordJoin(s, { memberId, inviterId, code: 'invite', joinedAt: NOW, createdAt: NOW - MIN_ACCOUNT_AGE_MS, now: NOW, bot: false, ...options });
}
function earn(s, id) {
  assert.equal(join(s, id), true);
  assert.equal(qualify(s, id, { joinedAt: NOW, verified: true, bot: false }, NOW + HOLD_MS), true);
}
function funded() {
  const s = state();
  for (let i = 0; i < 25; i++) earn(s, 'member' + i);
  return s;
}
test('a verified invite earns five cents only after 72 hours, once', () => {
  const s = state();
  assert.equal(join(s), true);
  assert.equal(balance(s, 'inviter').pending, 5);
  assert.equal(qualify(s, 'member', { joinedAt: NOW, verified: true }, NOW + HOLD_MS - 1), false);
  assert.equal(qualify(s, 'member', { joinedAt: NOW, verified: false }, NOW + HOLD_MS), false);
  assert.equal(qualify(s, 'member', { joinedAt: NOW, verified: true }, NOW + HOLD_MS), true);
  assert.equal(qualify(s, 'member', { joinedAt: NOW, verified: true }, NOW + HOLD_MS), false);
  assert.equal(balance(s, 'inviter').available, 5);
  assert.equal(join(s), false);
  assert.equal(leaderboard(s)[0].successful, 1);
});
test('bots, self-referrals, unknown attribution and new accounts are excluded', () => {
  const s = state();
  assert.equal(join(s, 'bot', 'inviter', { bot: true }), false);
  assert.equal(join(s, 'self', 'self'), false);
  assert.equal(join(s, 'unknown', null), false);
  assert.equal(join(s, 'new', 'inviter', { createdAt: NOW - 1000 }), false);
  assert.equal(balance(s, 'inviter').pending, 0);
});
test('departure and offline rejoin invalidate pending referral', () => {
  const s = state();
  join(s, 'left'); recordDeparture(s, 'left');
  assert.equal(join(s, 'left'), false);
  assert.equal(qualify(s, 'left', { joinedAt: NOW, verified: true }, NOW + HOLD_MS), false);
  join(s, 'rejoined');
  assert.equal(qualify(s, 'rejoined', { joinedAt: NOW + 100, verified: true }, NOW + HOLD_MS), false);
  assert.equal(s.referrals.rejoined.status, 'void');
});
test('optional first order bonus requires unique manually confirmed reference', () => {
  const s = state(); earn(s, 'one'); earn(s, 'two');
  assert.equal(firstOrderBonus(s, 'one', 'order-1', 'owner', NOW).ok, true);
  assert.equal(firstOrderBonus(s, 'one', 'order-2', 'owner', NOW).ok, false);
  assert.equal(firstOrderBonus(s, 'two', 'ORDER-1', 'owner', NOW).ok, false);
  assert.equal(balance(s, 'inviter').available, 60);
  s.config.firstOrderBonus = false;
  assert.equal(firstOrderBonus(s, 'two', 'order-2', 'owner', NOW).ok, false);
});
test('redemptions are integer-cent, reserved immediately and cannot overspend', () => {
  const s = funded();
  const request = { ticketId: 'a', userId: 'inviter', cents: 100, quotedCents: 2000, now: NOW };
  assert.equal(requestRedemption(s, { ...request, cents: 99 }).ok, false);
  assert.equal(requestRedemption(s, { ...request, cents: 126 }).ok, false);
  assert.equal(requestRedemption(s, { ...request, quotedCents: 100 }).ok, false);
  assert.equal(requestRedemption(s, request).ok, true);
  assert.equal(balance(s, 'inviter').available, 25);
  assert.equal(requestRedemption(s, request).ok, false);
  assert.equal(requestRedemption(s, { ...request, ticketId: 'b' }).ok, false);
  assert.equal(settleRedemption(s, 'a', { userId: 'different', actorId: 'staff', approve: true, quotedCents: 2000 }).ok, false);
  assert.equal(settleRedemption(s, 'a', { userId: 'inviter', actorId: 'staff', approve: true, quotedCents: 1999 }).ok, false);
  assert.equal(settleRedemption(s, 'a', { userId: 'inviter', actorId: 'staff', approve: true, quotedCents: 2000 }).ok, true);
  assert.equal(settleRedemption(s, 'a', { userId: 'inviter', actorId: 'staff', approve: true, quotedCents: 2000 }).ok, false);
  assert.equal(balance(s, 'inviter').spent, 100);
  assert.equal(restoreRedemption(s, 'a', 'owner', 'Cancelled order', NOW).ok, true);
  assert.equal(restoreRedemption(s, 'a', 'owner', 'Cancelled order', NOW).ok, false);
  assert.equal(balance(s, 'inviter').available, 125);
});
test('cancellation releases reserved amount without awarding extra credit', () => {
  const s = funded();
  assert.equal(requestRedemption(s, { ticketId: 'a', userId: 'inviter', cents: 100, quotedCents: 2000, now: NOW }).ok, true);
  assert.equal(settleRedemption(s, 'a', { userId: 'inviter', actorId: 'inviter', approve: false }).ok, true);
  assert.equal(balance(s, 'inviter').available, 125);
  assert.equal(balance(s, 'inviter').spent, 0);
  assert.equal(centsFromAmount('1.05'), 105);
  for (const value of ['NaN','1.001','-1','1e3']) assert.equal(centsFromAmount(value), null);
});

test('invite attribution does not guess when snapshots are unavailable or ambiguous', () => {
  const before = new Map([['a', { uses: 1, inviterId: 'one' }], ['b', { uses: 5, inviterId: 'two' }]]);
  const after = (a, b) => new Map([['a', { uses: a, inviterId: 'one' }], ['b', { uses: b, inviterId: 'two' }]]);
  assert.deepEqual(inferInvite(before, after(2, 5)), { code: 'a', inviterId: 'one' });
  assert.equal(inferInvite(before, after(2, 6)), null);
  assert.equal(inferInvite(before, after(3, 5)), null);
  assert.equal(inferInvite(null, after(2, 5)), null);
  assert.equal(inferInvite(before, new Map([['a', { uses: 2, inviterId: 'one' }]])), null);
});
