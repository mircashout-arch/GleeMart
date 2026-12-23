import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { getTicketPermissionContext } from '../../utils/ticket/ticketPermissions.js';
import { Mutex } from '../../utils/mutex.js';
import { changeHoney, readHoney } from './honeyStore.js';
import { balance, dollars, requestRedemption, settleRedemption } from './honeyLedger.js';

export function verifiedQuote(ticket) {
  if (ticket?.status !== 'open' || ticket.uberEatsFlow?.stage !== 'verified' ||
      ticket.uberEatsFlow.paymentConfirmedAt || !ticket.uberEatsFlow.cartVerifiedAt) return null;
  const amount = Number(ticket.uberEatsFlow.customerTotal);
  const cents = Math.round(amount * 100);
  return Number.isFinite(amount) && Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

export function honeyRequestButton() {
  return new ActionRowBuilder().addComponents(new ButtonBuilder()
    .setCustomId('honey_request').setLabel('Redeem Honey Credits').setEmoji('🍯').setStyle(ButtonStyle.Secondary));
}

function decisionButtons() {
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('honey_approve').setLabel('Staff: Confirm Credit Applied').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('honey_cancel').setLabel('Cancel Credit Request').setStyle(ButtonStyle.Secondary),
  )];
}

export const withHoneyTicket = (interaction, action) => Mutex.runExclusive('honey:ticket:' + interaction.channelId, action);

export async function honeyEnabled(client, guildId) {
  return Boolean((await readHoney(client, guildId)).config);
}

// Reconcile only GleeMart's own promotional discount. No merchant balance or
// payment authorization is changed by this function.
export async function paymentQuoteWithHoney(client, guildId, ticketId, ticket) {
  const state = await readHoney(client, guildId);
  const r = state.redemptions[ticketId];
  if (!r || r.status === 'cancelled' || r.status === 'restored') return { ok: true, flow: ticket.uberEatsFlow };
  if (r.status === 'requested') return { ok: false, message: 'Resolve the pending Honey Credits request before confirming payment.' };
  const quote = verifiedQuote(ticket);
  if (r.userId !== ticket.userId || quote !== r.quotedCents) return { ok: false, message: 'Approved Honey Credits do not match this quote. Ask the server owner to reconcile the credit before confirming payment.' };
  return { ok: true, flow: { ...ticket.uberEatsFlow, preHoneyCustomerTotal: quote / 100,
    honeyCreditCents: r.cents, customerTotal: (quote - r.cents) / 100 } };
}

export async function requestTicketCredit(interaction, client, requestedCents = null) {
  return withHoneyTicket(interaction, () => requestTicketCreditLocked(interaction, client, requestedCents));
}

async function requestTicketCreditLocked(interaction, client, requestedCents) {
  const context = await getTicketPermissionContext({ interaction, client });
  const quotedCents = verifiedQuote(context.ticketData);
  if (!context.isTicketCreator || quotedCents === null) return 'Only the customer can request credit in their open, verified, unpaid Uber Eats ticket.';
  const result = await changeHoney(client, interaction.guildId, state => {
    const cents = requestedCents ?? Math.min(quotedCents - 1, balance(state, interaction.user.id).available);
    return requestRedemption(state, { ticketId: interaction.channelId, userId: interaction.user.id, cents, quotedCents, now: Date.now() });
  });
  if (!result.ok) return result.message;
  const { cents } = result.record;
  const content = [
    '🍯 **Honey Credits redemption request**',
    'Customer: <@' + interaction.user.id + '>',
    'Current GleeMart quote: **' + dollars(quotedCents) + '**',
    'Requested promotional credit: **' + dollars(cents) + '**',
    'Adjusted GleeMart price if approved: **' + dollars(quotedCents - cents) + '**',
    'Staff: confirm only after you honor the promotional adjustment on the customer’s GleeMart invoice. This does not change any Uber Eats account or payment. Do not collect the old quote.',
    'Pending — do not pay until staff confirms the updated amount.',
  ].join('\n');
  try {
    await interaction.channel.send({ content, components: decisionButtons(), allowedMentions: { users: [interaction.user.id] } });
  } catch (error) {
    await changeHoney(client, interaction.guildId, state => settleRedemption(state, interaction.channelId,
      { userId: interaction.user.id, actorId: interaction.user.id, approve: false, now: Date.now() }));
    throw error;
  }
  return 'Requested ' + dollars(cents) + ' in GleeMart Honey Credits; staff must confirm the promotional adjustment.';
}

export async function resolveTicketCredit(interaction, client, approve) {
  return withHoneyTicket(interaction, () => resolveTicketCreditLocked(interaction, client, approve));
}

async function resolveTicketCreditLocked(interaction, client, approve) {
  const context = await getTicketPermissionContext({ interaction, client });
  if (!context.ticketData || (approve ? !context.canManageTicket || context.isTicketCreator : !context.canManageTicket && !context.isTicketCreator)) {
    return 'Only ticket staff can confirm; ticket staff or the customer can cancel.';
  }
  const quotedCents = verifiedQuote(context.ticketData);
  if (approve && quotedCents === null) return 'Cannot approve after the quote changed, the ticket was closed, or payment was confirmed.';
  const result = await changeHoney(client, interaction.guildId, state => settleRedemption(state, interaction.channelId, {
    userId: context.ticketData.userId, actorId: interaction.user.id, approve, quotedCents, now: Date.now(),
  }));
  if (!result.ok) return result.message;
  const record = result.record;
  const message = approve
    ? '🍯 Staff confirmed ' + dollars(record.cents) + ' in GleeMart promotional credits. Adjusted customer price: **' + dollars(record.quotedCents - record.cents) + '**. This is the new amount due. Confirm payment only once the adjusted amount is received.'
    : 'Honey Credits request cancelled; ' + dollars(record.cents) + ' returned to the available balance.';
  await interaction.channel.send({ content: message, allowedMentions: { parse: [] } }).catch(() => null);
  return message;
}
