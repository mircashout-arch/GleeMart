import { pgDb } from '../../../utils/postgresDatabase.js';
import { markBooked, recordBookedLyft } from '../../../services/gleemart/lyftCommission.js';
import { MessageFlags, EmbedBuilder } from 'discord.js';
import { getState, updateState } from '../../../services/gleemart/state.js';
import { isStaff, gmLog, getGmChannel } from '../../../services/gleemart/common.js';
import { LYFT_RIDE_TYPES } from '../../../services/gleemart/config.js';
import * as lyft from '../../../services/gleemart/lyft.js';
import { completionMessage, vouchModal, skipProof } from '../../../services/gleemart/vouches.js';
import { createVipRequest, confirmVipPayment, declineVipRequest, requestButtons, isActiveVip } from '../../../services/gleemart/vip.js';
import { queueVipReward } from '../../../services/gleemart/rewards.js';

const E = MessageFlags.Ephemeral;
const deny = (i, content) => i.reply({ content, flags: E });

async function ticketCtx(i, client, { owner = false, staff = false } = {}) {
  const state = await getState(client, i.guildId);
  const t = state.lyftTickets[i.channelId];
  if (!t) { await deny(i, 'This is not a Lyft ticket.'); return null; }
  const staffOk = isStaff(i.member);
  if (owner && i.user.id !== t.userId) { await deny(i, 'Only the ticket owner can do this.'); return null; }
  if (staff && !staffOk) { await deny(i, 'Only staff can do this.'); return null; }
  return { t, state, staffOk };
}

const lyftOpen = { name: 'lyft_open', async execute(i, client) {
  await i.deferReply({ flags: E });
  const r = await lyft.openTicket(client, i);
  await i.editReply({ content: r.error || `Your Lyft ticket: ${r.channel}` });
} };

const lyftAgree = { name: 'lyft_agree', async execute(i, client) {
  const c = await ticketCtx(i, client, { owner: true }); if (!c) return;
  await updateState(client, i.guildId, (s) => { s.lyftTickets[i.channelId].status = 'details'; s.lyftTickets[i.channelId].agreedAt = new Date().toISOString(); });
  await i.showModal(lyft.addressModal());
} };

const lyftType = { name: 'lyft_type', async execute(i, client, [kind]) {
  const c = await ticketCtx(i, client, { owner: true }); if (!c) return;
  if (!LYFT_RIDE_TYPES[kind] || !c.t.pickup) return deny(i, 'Enter pickup and drop-off first.');
  const t = await updateState(client, i.guildId, (s) => { const x = s.lyftTickets[i.channelId]; x.rideType = kind; x.status = 'confirm'; return { ...x }; });
  await i.update({ embeds: [lyft.confirmEmbed(t)], components: [{ type: 1, components: [
    { type: 2, style: 3, label: 'Confirm Ride', custom_id: 'lyft_confirm' },
    { type: 2, style: 4, label: 'Close', custom_id: 'lyft_close' },
  ] }] });
} };

const lyftConfirm = { name: 'lyft_confirm', async execute(i, client) {
  const c = await ticketCtx(i, client, { owner: true }); if (!c) return;
  if (c.t.status !== 'confirm') return deny(i, 'Nothing to confirm yet.');
  await updateState(client, i.guildId, (s) => { s.lyftTickets[i.channelId].status = 'awaiting_total'; });
  await i.update({ components: [] });
  await i.channel.send({ content: 'Ride confirmed. Staff will send your total and payment details, then book the ride.', components: [lyft.staffButtons()] });
  await gmLog(client, i.guild, 'lyftLogs', { embeds: [lyft.confirmEmbed(c.t).setDescription(`Confirmed by <@${i.user.id}> in <#${i.channelId}>`)] });
} };

const lyftTotal = { name: 'lyft_total', async execute(i, client) {
  const c = await ticketCtx(i, client, { staff: true }); if (!c) return;
  await i.showModal(lyft.totalModal());
} };

const lyftPaid = { name: 'lyft_paid', async execute(i, client) {
  const c = await ticketCtx(i, client, { staff: true }); if (!c) return;
  if (!c.t.quote?.ok || c.t.status !== 'awaiting_payment') return deny(i, 'Set the ride price first, or payment has already been confirmed.');
  await updateState(client, i.guildId, (s) => {
    s.lyftTickets[i.channelId].paymentConfirmedAt = new Date().toISOString();
    s.lyftTickets[i.channelId].paymentConfirmedBy = i.user.id;
    s.lyftTickets[i.channelId].status = 'payment_confirmed';
  });
  await i.reply({ content: 'Staff payment confirmation recorded. You can mark the ride booked when completed.', flags: E });
} };

const lyftBooked = { name: 'lyft_booked', async execute(i, client) {
  const c = await ticketCtx(i, client, { staff: true }); if (!c) return;
  if (['awaiting_vouch', 'awaiting_proof', 'completed'].includes(c.t.status)) return deny(i, 'This Lyft order has already been marked booked.');
  await i.deferReply();
  const booked = await updateState(client, i.guildId, (s) => markBooked(s.lyftTickets[i.channelId], i.user.id));
  if (!booked) return i.editReply('Confirm payment first. Already booked rides cannot be booked again.');
  c.t = booked;
  const status = await recordBookedLyft(i, pgDb.pool, booked);
  await i.editReply({ content: `Ride booked by <@${i.user.id}>.`, allowedMentions: { parse: [] } });
  await i.followUp({ content: status, flags: E, allowedMentions: { parse: [] } }).catch(() => null);
  await i.channel.send({ content: `<@${c.t.userId}>`, allowedMentions: { users: [c.t.userId] }, ...completionMessage() });
  try {
    const proof = await getGmChannel(client, i.guild, 'proof');
    const q = c.t.quote;
    if (proof?.isTextBased() && q?.ok && [q.amount, q.total, q.discountPercent].every(Number.isFinite)) {
      const embed = new EmbedBuilder().setColor('#FF00BF')
        .setAuthor({ name: 'GleeMart · Order Confirmed' })
        .setTitle('🚕 Lyft Ride')
        .setDescription('**Ride booked.** Saved $' + (q.amount - q.total).toFixed(2) + ' on this ride.\nOpen a ticket to book your own ride.')
        .addFields(
          { name: 'Ride Total', value: '$' + q.amount.toFixed(2), inline: true },
          { name: 'Customer Price', value: '$' + q.total.toFixed(2), inline: true },
          { name: 'Total Saved', value: '$' + (q.amount - q.total).toFixed(2), inline: true },
          { name: 'Status', value: '✅ Booked', inline: true },
          { name: 'Discount', value: q.discountPercent + '% OFF', inline: true },
          { name: 'Ride Type', value: LYFT_RIDE_TYPES[c.t.rideType] || 'Lyft', inline: true },
          { name: 'Booked', value: '<t:' + Math.floor(Date.now() / 1000) + ':R>' }
        ).setFooter({ text: 'GleeMart · Lyft' });
      await proof.send({ embeds: [embed], allowedMentions: { parse: [] } });
    } else {
      await i.followUp({ content: 'Ride booked, but proof could not be posted: missing proof channel or ride quote.', flags: E });
    }
  } catch (error) {
    await i.followUp({ content: 'Ride booked, but the proof receipt could not be posted.', flags: E }).catch(() => null);
  }
  // Only paid, completed VIP rides qualify. A booked ride without staff payment
  // confirmation keeps its normal flow but cannot generate a reward.
  if (c.t.paymentConfirmedAt) {
    try {
      const reward = await queueVipReward(client, i.guildId, {
        service: 'lyft', ticketId: i.channelId, userId: c.t.userId,
        paymentConfirmedAt: c.t.paymentConfirmedAt, completedAt: new Date().toISOString(),
      });
      if (reward.kind === 'created') await i.channel.send({
        content: `💎 <@${c.t.userId}> This completed paid VIP ride qualifies for a **separate merchant-funded reward worth up to $40**, subject to merchant authorization. This is not a checkout discount or automatic cash payout.`,
        allowedMentions: { parse: [] },
      });
    } catch (rewardError) {
      await i.followUp({ content: 'Ride booked, but the VIP reward record could not be created. Staff should check the logs.', flags: E }).catch(() => null);
    }
  }
  await gmLog(client, i.guild, 'lyftLogs', { content: `Lyft ride booked in <#${i.channelId}> by <@${i.user.id}>`, allowedMentions: { parse: [] } });
} };

const lyftClose = { name: 'lyft_close', async execute(i, client) {
  const c = await ticketCtx(i, client); if (!c) return;
  if (!c.staffOk && i.user.id !== c.t.userId) return deny(i, 'Only staff or the ticket owner can close this.');
  await updateState(client, i.guildId, (s) => { s.lyftTickets[i.channelId].status = 'closed'; });
  await i.reply('Closing this ticket in 5 seconds.');
  const channelName = i.channel?.name || `ticket-${i.channelId}`;
  await gmLog(client, i.guild, 'lyftLogs', { content: `Lyft ticket ${channelName} closed by <@${i.user.id}> (status: ${c.t.status})`, allowedMentions: { parse: [] } });
  const channelToDelete = i.channel;
  setTimeout(() => channelToDelete?.delete('Lyft ticket closed').catch(() => null), 5000);
} };


const vouchRequest = { name: 'vouch_request', async execute(i, client) {
  const c = await ticketCtx(i, client, { owner: true }); if (!c) return;
  if (c.t.status !== 'awaiting_vouch') return deny(i, 'Your vouch has already been submitted or this order is not ready for a vouch.');
  await i.showModal(vouchModal());
} };

const vouchSkipProof = { name: 'vouch_skip_proof', async execute(i, client) {
  const c = await ticketCtx(i, client, { owner: true }); if (!c) return;
  const r = await skipProof(client, i.guild, i.channelId, i.user.id);
  if (r.kind !== 'completed') return deny(i, 'Proof is not pending for this order.');
  await i.update({ content: '✅ Order complete. Thank you for your vouch!', embeds: [], components: [] });
} };

const vipRequest = { name: 'vip_request', async execute(i, client) {
  await i.deferReply({ flags: E });
  if (await isActiveVip(client, i.guildId, i.user.id)) return i.editReply('You already have an active VIP. When it expires, open a ticket to renew.');
  const state = await getState(client, i.guildId);
  if (Object.values(state.vipRequests).some((r) => r.userId === i.user.id && r.status === 'pending')) {
    return i.editReply('You already have a pending VIP payment request.');
  }
  await createVipRequest(client, i.guild, i.user.id);
  await i.editReply('Request sent. Staff will verify your payment manually and assign VIP once confirmed.');
} };

const vipConfirm = { name: 'vip_confirm', async execute(i, client, [id]) {
  if (!isStaff(i.member)) return deny(i, 'Only staff can confirm payments.');
  await i.deferReply({ flags: E });
  const r = await confirmVipPayment(client, i.guild, id, i.member);
  if (r.kind === 'missing') return i.editReply('Request not found.');
  if (r.kind === 'already') return i.editReply(`Already ${r.req.status}; nothing changed.`);
  await i.message.edit({ components: [requestButtons(id, true)] }).catch(() => null);
  const until = Math.floor(new Date(r.expiresAt).getTime() / 1000);
  await i.channel.send({ content: `VIP confirmed for <@${r.req.userId}> by <@${i.user.id}>. Expires <t:${until}:F>.${r.memberFound ? '' : ' (Member not in server; role not assigned.)'}`, allowedMentions: { parse: [] } });
  await i.editReply('Confirmed.');
} };

const vipDecline = { name: 'vip_decline', async execute(i, client, [id]) {
  if (!isStaff(i.member)) return deny(i, 'Only staff can decline payments.');
  const r = await declineVipRequest(client, i.guild, id, i.member);
  if (r.kind !== 'declined') return deny(i, r.kind === 'missing' ? 'Request not found.' : `Already ${r.req.status}.`);
  await i.update({ components: [requestButtons(id, true)] });
} };

export default [lyftOpen, lyftAgree, lyftType, lyftConfirm, lyftTotal, lyftPaid, lyftBooked, lyftClose, vouchRequest, vouchSkipProof, vipRequest, vipConfirm, vipDecline];
