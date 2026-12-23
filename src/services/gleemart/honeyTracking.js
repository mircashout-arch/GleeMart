import { Mutex } from '../../utils/mutex.js';
import { logger } from '../../utils/logger.js';
import { changeHoney, readHoney } from './honeyStore.js';
import { balance, dollars, HOLD_MS, INVITE_CENTS, qualify, recordJoin, recordDeparture, inferInvite } from './honeyLedger.js';

const snapshots = new Map();
const lock = guild => 'honey:invites:' + guild.id;

export function snapshotInvites(invites) {
  return new Map([...invites.values()].map(i => [i.code, { uses: i.uses || 0, inviterId: i.inviter?.id, bot: i.inviter?.bot }]));
}

export async function configureHoney(guild, roleId, firstOrderBonus) {
  return Mutex.runExclusive(lock(guild), async () => {
    const before = snapshotInvites(await guild.invites.fetch()); // requires Manage Server
    await changeHoney(guild.client, guild.id, s => {
      if (s.config && s.config.verifiedRoleId !== roleId) throw new Error('The verified role is already configured; changing it would affect pending referrals.');
      s.config = { verifiedRoleId: roleId, firstOrderBonus };
    });
    snapshots.set(guild.id, before);
  });
}

export async function refreshInvites(guild) {
  return Mutex.runExclusive(lock(guild), async () => {
    if (!(await readHoney(guild.client, guild.id)).config) return;
    try { snapshots.set(guild.id, snapshotInvites(await guild.invites.fetch())); }
    catch (error) { snapshots.delete(guild.id); throw error; }
  });
}

export async function rememberInvite(invite, deleted = false) {
  if (!invite.guild) return;
  return Mutex.runExclusive(lock(invite.guild), async () => {
    const current = snapshots.get(invite.guild.id);
    if (!current) return;
    // Deleting an invite invalidates the baseline until the next join/refresh.
    if (deleted) { snapshots.delete(invite.guild.id); return; }
    current.set(invite.code, { uses: invite.uses || 0, inviterId: invite.inviter?.id, bot: invite.inviter?.bot });
  });
}

export async function honeyJoin(member) {
  const guild = member.guild;
  return Mutex.runExclusive(lock(guild), async () => {
    const state = await readHoney(guild.client, guild.id);
    if (!state.config) return;
    let attribution = null;
    try {
      const after = snapshotInvites(await guild.invites.fetch());
      attribution = inferInvite(snapshots.get(guild.id), after);
      snapshots.set(guild.id, after);
    } catch (error) {
      snapshots.delete(guild.id);
      logger.warn('Honey invite attribution unavailable: ' + error.message);
    }
    await changeHoney(guild.client, guild.id, s => recordJoin(s, {
      memberId: member.id, inviterId: attribution?.inviterId, code: attribution?.code,
      joinedAt: member.joinedTimestamp, createdAt: member.user.createdTimestamp,
      bot: member.user.bot, now: Date.now(),
    }));
  });
}

export async function honeyLeave(member) {
  return Mutex.runExclusive(lock(member.guild), async () => {
    if (!(await readHoney(member.client, member.guild.id)).config) return;
    await changeHoney(member.client, member.guild.id, s => recordDeparture(s, member.id));
  });
}

export async function notifyHoney(guild, userId, cents) {
  const state = await readHoney(guild.client, guild.id);
  const b = balance(state, userId);
  const user = await guild.client.users.fetch(userId);
  await user.send('🍯 Honey Credits: You earned ' + dollars(cents) + '! Available GleeMart credit: ' + dollars(b.available) + '. Use /honey balance.').catch(() => null);
}

export async function sweepHoneyGuild(guild) {
  const state = await readHoney(guild.client, guild.id);
  if (!state.config) return;
  for (const record of Object.values(state.referrals)) {
    if (record.status !== 'pending' || Date.now() - record.joinedAt < HOLD_MS) continue;
    let member;
    try { member = await guild.members.fetch({ user: record.memberId, force: true }); }
    catch (error) {
      // Only an authoritative Unknown Member response proves departure.
      if (Number(error.code) !== 10007) continue;
      member = null;
    }
    const earned = await changeHoney(guild.client, guild.id, s => qualify(s, record.memberId,
      member && { joinedAt: member.joinedTimestamp, bot: member.user.bot,
        verified: member.roles.cache.has(s.config?.verifiedRoleId) && !member.pending }, Date.now()));
    if (earned) await notifyHoney(guild, record.inviterId, INVITE_CENTS).catch(() => null);
  }
}

export function startHoney(client) {
  let running = false;
  const sweep = async () => {
    if (running) return;
    running = true;
    try {
      for (const guild of client.guilds.cache.values()) {
        await sweepHoneyGuild(guild).catch(e => logger.warn('Honey sweep: ' + e.message));
      }
    } finally { running = false; }
  };
  // Never reuse a stale invite count across downtime.
  for (const guild of client.guilds.cache.values()) {
    refreshInvites(guild).catch(e => logger.warn('Honey invite baseline: ' + e.message));
  }
  void sweep();
  setInterval(sweep, 15 * 60 * 1000).unref();
}
