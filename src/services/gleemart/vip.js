import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { PRICING, PAYMENT_METHODS } from './config.js';
export const VIP_ROLE_ID = '1576785008872657028';
import { getState, updateState } from './state.js';
import { gmLog, getGmChannel } from './common.js';
import { logger } from '../../utils/logger.js';

/** Exactly one calendar month later (Jan 31 -> Feb 28/29). */
export function addOneMonth(date) {
  const d = new Date(date.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

const requestButtons = (id, disabled = false) => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`vip_confirm:${id}`).setLabel('Confirm Payment').setStyle(ButtonStyle.Success).setDisabled(disabled),
  new ButtonBuilder().setCustomId(`vip_decline:${id}`).setLabel('Decline').setStyle(ButtonStyle.Danger).setDisabled(disabled),
);

/** Post a payment request in vip-payments. Never confirms anything itself. */
export async function createVipRequest(client, guild, userId, { requestedBy } = {}) {
  const ch = await getGmChannel(client, guild, 'vipPayments');
  if (!ch?.isTextBased()) throw new Error('The vip-payments channel is not set up. Run /gleemart setup first.');
  const id = `${userId}-${Date.now().toString(36)}`;
  const embed = new EmbedBuilder()
    .setTitle('VIP Payment Request')
    .setColor('#F1C40F')
    .setDescription(`<@${userId}> requested **VIP** — $${PRICING.vipPriceUsd}/month, ${PRICING.vipDiscountPercent}% OFF Uber Eats and Lyft.\n\n**Separate reward:** Up to ${PRICING.vipRewardMaxUsd} after each eligible completed paid transaction, subject to merchant-funded authorization.\n\n**Payment:** ${PAYMENT_METHODS.join(' • ')}\nStaff: verify the payment manually, then press **Confirm Payment**.`)
    .setFooter({ text: requestedBy ? `Requested by staff ${requestedBy}` : 'Requested by customer' });
  const msg = await ch.send({ embeds: [embed], components: [requestButtons(id)] });
  await updateState(client, guild.id, (s) => {
    s.vipRequests[id] = { userId, status: 'pending', messageId: msg.id, createdAt: new Date().toISOString() };
  });
  return id;
}

/** Idempotent: a request can only be confirmed once, so repeat clicks never extend the expiry. */
export async function confirmVipPayment(client, guild, requestId, staffMember) {
  const outcome = await updateState(client, guild.id, (s) => {
    const req = s.vipRequests[requestId];
    if (!req) return { kind: 'missing' };
    if (req.status !== 'pending') return { kind: 'already', req };
    const now = new Date();
    req.status = 'confirmed';
    req.confirmedBy = staffMember.id;
    req.confirmedAt = now.toISOString();
    const expiresAt = addOneMonth(now).toISOString();
    req.expiresAt = expiresAt;
    s.vip[req.userId] = { expiresAt, confirmedAt: req.confirmedAt, confirmedBy: staffMember.id, requestId };
    return { kind: 'confirmed', req, expiresAt };
  });
  if (outcome.kind !== 'confirmed') return outcome;

  const role = await guild.roles.fetch(VIP_ROLE_ID).catch(() => null);
  if (!role) throw new Error('Configured VIP role 1576785008872657028 was not found.');
  const member = await guild.members.fetch(outcome.req.userId).catch(() => null);
  if (member && !member.roles.cache.has(role.id)) await member.roles.add(role, `VIP payment confirmed by ${staffMember.user.tag}`);
  return { ...outcome, memberFound: Boolean(member) };
}

export async function declineVipRequest(client, guild, requestId, staffMember) {
  return updateState(client, guild.id, (s) => {
    const req = s.vipRequests[requestId];
    if (!req) return { kind: 'missing' };
    if (req.status !== 'pending') return { kind: 'already', req };
    req.status = 'declined';
    req.declinedBy = staffMember.id;
    return { kind: 'declined', req };
  });
}

export { requestButtons };

export async function isActiveVip(client, guildId, userId) {
  const s = await getState(client, guildId);
  const rec = s.vip[userId];
  return Boolean(rec && new Date(rec.expiresAt) > new Date());
}

/** Remove VIP from everyone whose month has passed. Renewal requires a new ticket + request. */
export async function sweepVipExpirations(client) {
  for (const guild of client.guilds.cache.values()) {
    try {
      const state = await getState(client, guild.id);
      const due = Object.entries(state.vip).filter(([, r]) => new Date(r.expiresAt) <= new Date());
      if (!due.length) continue;
      const role = await guild.roles.fetch(VIP_ROLE_ID).catch(() => null);
      for (const [userId] of due) {
        const member = await guild.members.fetch(userId).catch(() => null);
        if (member && role && member.roles.cache.has(role.id)) {
          await member.roles.remove(role, 'VIP expired').catch((e) => { throw e; });
        }
        await updateState(client, guild.id, (s) => { delete s.vip[userId]; });
        await gmLog(client, guild, 'vipPayments', {
          content: `VIP expired for <@${userId}>. Renewal requires opening a ticket.`,
          allowedMentions: { parse: [] },
        });
      }
    } catch (e) {
      logger.warn(`VIP sweep failed for ${guild.id}: ${e.message}`);
    }
  }
}
