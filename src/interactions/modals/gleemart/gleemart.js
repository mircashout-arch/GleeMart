import { MessageFlags } from 'discord.js';
import { getState, updateState } from '../../../services/gleemart/state.js';
import { isStaff, gmLog } from '../../../services/gleemart/common.js';
import { isBooster } from '../../../services/gleemart/boosters.js';
import { isActiveVip } from '../../../services/gleemart/vip.js';
import { quote } from '../../../services/gleemart/pricing.js';
import { PAYMENT_METHODS } from '../../../services/gleemart/config.js';
import * as lyft from '../../../services/gleemart/lyft.js';
import { submitVouch, proofButtons } from '../../../services/gleemart/vouches.js';

const lyftAddr = { name: 'lyft_addr', async execute(i, client) {
  const state = await getState(client, i.guildId);
  const t = state.lyftTickets[i.channelId];
  if (!t || t.userId !== i.user.id) return i.reply({ content: 'Not your ticket.', flags: MessageFlags.Ephemeral });
  const pickup = i.fields.getTextInputValue('pickup').trim();
  const dropoff = i.fields.getTextInputValue('dropoff').trim();
  await updateState(client, i.guildId, (s) => { Object.assign(s.lyftTickets[i.channelId], { pickup, dropoff, status: 'type' }); });
  await i.reply({ content: '**Step 3:** choose your ride type.', components: [lyft.typeButtons()] });
} };

const lyftTotalModal = { name: 'lyft_total_modal', async execute(i, client) {
  if (!isStaff(i.member)) return i.reply({ content: 'Only staff can do this.', flags: MessageFlags.Ephemeral });
  const state = await getState(client, i.guildId);
  const t = state.lyftTickets[i.channelId];
  if (!t) return i.reply({ content: 'This is not a Lyft ticket.', flags: MessageFlags.Ephemeral });
  const amount = Number(i.fields.getTextInputValue('amount').replace(/[$,\s]/g, ''));
  const member = await i.guild.members.fetch(t.userId).catch(() => null);
  const isVip = await isActiveVip(client, i.guildId, t.userId);
  const q = quote({ service: 'lyft', amount, isVip, isBooster: isBooster(member) });
  if (!q.ok) return i.reply({ content: q.message, flags: MessageFlags.Ephemeral });
  await updateState(client, i.guildId, (s) => { Object.assign(s.lyftTickets[i.channelId], { quote: q, status: 'awaiting_payment' }); });
  await i.reply({ content: `<@${t.userId}> **Lyft total**\nRide price: $${q.amount.toFixed(2)}\n${q.tier} discount (${q.discountPercent}% OFF): -$${q.discount.toFixed(2)}\n**You pay: $${q.total.toFixed(2)}**\nPayment: ${PAYMENT_METHODS.join(' • ')}` });
  await gmLog(client, i.guild, 'lyftLogs', { content: `Total sent in <#${i.channelId}> by <@${i.user.id}>: $${q.total.toFixed(2)} (${q.tier}, ${q.discountPercent}% OFF)`, allowedMentions: { parse: [] } });
} };


const vouchSubmit = { name: 'vouch_submit', async execute(i, client) {
  await i.deferReply({flags:MessageFlags.Ephemeral});
  const error = await submitVouch(client, i);
  if (error) return i.editReply(error);
  await i.editReply({ content: '⭐ Vouch submitted for staff review. We’ll DM you the decision. Optional ride proof sent separately in this ticket posts automatically in 📸・proof.', components: [proofButtons()] });
} };

export default [lyftAddr, lyftTotalModal, vouchSubmit];

