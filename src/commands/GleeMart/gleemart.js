import { EmbedBuilder, MessageFlags, PermissionFlagsBits, SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { setupLayout, refreshUberEatsInfo } from '../../services/gleemart/setup.js';
import { setServiceStatus } from '../../services/gleemart/status.js';
import { postGleeMartAnnouncement } from '../../services/gleemart/announcement.js';
import { syncAllBoosters } from '../../services/gleemart/boosters.js';
import { createVipRequest } from '../../services/gleemart/vip.js';
import { quote } from '../../services/gleemart/pricing.js';
import { redeemVipReward } from '../../services/gleemart/rewards.js';
import { getGmChannel } from '../../services/gleemart/common.js';
import { PRICING, PAYMENT_METHODS, STATUS } from '../../services/gleemart/config.js';
import * as lyft from '../../services/gleemart/lyft.js';

const pay = PAYMENT_METHODS.join(' • ');

async function postPanels(client, guild) {
  const posts = [];
  const send = async (key, payload) => {
    const ch = await getGmChannel(client, guild, key);
    if (!ch?.isTextBased()) return;
    const title = payload.embeds?.[0]?.data?.title || payload.embeds?.[0]?.title;
    const recent = await ch.messages.fetch({ limit: 50 });
    const existing = title && recent.find((m) => m.author?.id === client.user.id && m.embeds?.[0]?.title === title);
    if (existing) { await existing.edit(payload); posts.push(key + ' (updated)'); }
    else { await ch.send(payload); posts.push(key + ' (posted)'); }
  };
  await send('lyftInfo', { embeds: [lyft.infoEmbed()] });
  await send('lyftTickets', lyft.panel());
  await send('pricing', { embeds: [new EmbedBuilder().setColor('#00D084').setTitle('💰 Pricing').setDescription([
    `🍔 **Uber Eats** — ${PRICING.ubereats.discountPercent}% OFF • minimum $${PRICING.ubereats.minimum} • no maximum`,
    `🚕 **Lyft** — ${PRICING.lyft.discountPercent}% OFF • minimum $${PRICING.lyft.minimum} • no maximum`,
    `💎 **VIP** — ${PRICING.vipDiscountPercent}% OFF both • ${PRICING.vipPriceUsd}/month • separate merchant-funded reward up to ${PRICING.vipRewardMaxUsd} after eligible completed paid transactions`,
    `🚀 **Boosters** — ${PRICING.boosterDiscountPercent}% OFF both (does not stack)`,
    '', `**Payments:** ${pay}`].join('\n'))] });
  const vipPayload = { embeds: [new EmbedBuilder().setColor('#F1C40F').setTitle('💎 VIP').setDescription([
    `${PRICING.vipPriceUsd}/month for **${PRICING.vipDiscountPercent}% OFF** Uber Eats and Lyft. Plus a **separate merchant-funded reward worth up to ${PRICING.vipRewardMaxUsd}** per eligible completed paid transaction, subject to merchant authorization.`,
    'Payment is verified manually by staff; VIP lasts one month from confirmation.',
    'To renew after it expires, open a ticket.', '', `**Payments:** ${pay}`].join('\n'))],
    components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('vip_request').setLabel('Request VIP').setStyle(ButtonStyle.Success))] };
  const vipChannel = await getGmChannel(client, guild, 'vip');
  if (vipChannel?.isTextBased()) {
    const recent = await vipChannel.messages.fetch({ limit: 50 });
    const existingVipPanel = recent.find((message) => message.author?.id === client.user.id && message.embeds?.[0]?.title === '💎 VIP');
    if (existingVipPanel) { await existingVipPanel.edit(vipPayload); posts.push('vip (updated existing panel)'); }
    else { await vipChannel.send(vipPayload); posts.push('vip'); }
  }
  await send('boosters', { embeds: [new EmbedBuilder().setColor('#F47FFF').setTitle('🚀 Boosters').setDescription(
    `Boost the server to get the **Boosters** role and **${PRICING.boosterDiscountPercent}% OFF** eligible Uber Eats and Lyft transactions instead of 50%. Discounts do not stack, and minimums still apply.`)] });
  return posts;
}

export default {
  data: new SlashCommandBuilder()
    .setName('gleemart')
    .setDescription('GleeMart server setup, Lyft, status and VIP tools.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false)
    .addSubcommand((s) => s.setName('setup').setDescription('Create the GleeMart channels/roles (never touches Uber Eats).')
      .addRoleOption((o) => o.setName('staff_role').setDescription('Role that can see staff channels and Lyft tickets')))
    .addSubcommand((s) => s.setName('panels').setDescription('Refresh Lyft, pricing, VIP and Booster panels without duplication.'))
    .addSubcommand((s) => s.setName('refresh-info').setDescription('Refresh the existing Uber Eats info text without resetting channels or tickets.'))
    .addSubcommand((s) => s.setName('announcement').setDescription('Post the full GleeMart introduction in announcements (one time).'))
    .addSubcommand((s) => s.setName('status').setDescription('Set the service status voice channel.')
      .addStringOption((o) => o.setName('state').setDescription('Status').setRequired(true)
        .addChoices(...Object.values(STATUS).map((v) => ({ name: v.name, value: v.key })))))
    .addSubcommand((s) => s.setName('vip-request').setDescription('Post a VIP payment request for a customer (renewals).')
      .addUserOption((o) => o.setName('user').setDescription('Customer').setRequired(true)))
    .addSubcommand((s) => s.setName('reward-redeem').setDescription('Record a merchant-authorized VIP reward redemption for a completed paid ticket.')
      .addStringOption((o) => o.setName('service').setDescription('Original service').setRequired(true).addChoices({ name: 'Uber Eats', value: 'ubereats' }, { name: 'Lyft', value: 'lyft' }))
      .addStringOption((o) => o.setName('ticket_id').setDescription('Original ticket channel ID').setRequired(true))
      .addNumberOption((o) => o.setName('amount').setDescription('Merchant-funded reward value, up to $40').setRequired(true))
      .addStringOption((o) => o.setName('merchant').setDescription('Merchant funding the reward').setRequired(true))
      .addStringOption((o) => o.setName('authorization').setDescription('Unique merchant-issued authorization reference').setRequired(true)))
    .addSubcommand((s) => s.setName('quote').setDescription('Preview pricing for an amount.')
      .addStringOption((o) => o.setName('service').setDescription('Service').setRequired(true).addChoices({ name: 'Uber Eats', value: 'ubereats' }, { name: 'Lyft', value: 'lyft' }))
      .addNumberOption((o) => o.setName('amount').setDescription('Pre-discount amount').setRequired(true))
      .addBooleanOption((o) => o.setName('vip').setDescription('VIP customer'))
      .addBooleanOption((o) => o.setName('booster').setDescription('Server booster'))),
  category: 'ticket',

  async execute(interaction, config, client) {
    if (!(await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral }))) return;
    const sub = interaction.options.getSubcommand();
    const reply = (content) => InteractionHelper.safeEditReply(interaction, { content });
    try {
      if (sub === 'setup') {
        const r = await setupLayout(client, interaction.guild, { staffRole: interaction.options.getRole('staff_role') });
        syncAllBoosters(client, interaction.guild).catch(() => null);
        return reply(`Created: ${r.created.join(', ') || 'nothing'}\nReused: ${r.reused.length}\nSkipped: ${r.skipped.join('; ') || 'none'}\nUber Eats channels were not touched.`);
      }
      if (sub === 'panels') return reply(`Refreshed: ${(await postPanels(client, interaction.guild)).join(', ') || 'nothing (run /gleemart setup first)'}`);
      if (sub === 'refresh-info') {
        const r = await refreshUberEatsInfo(client, interaction.guild);
        return reply(r.status === 'missing' ? 'The existing Uber Eats info channel was not found; no channels or permissions were changed.' : `Uber Eats info ${r.status} in <#${r.channelId}> without changing permissions or tickets.`);
      }
      if (sub === 'announcement') {
        const result = await postGleeMartAnnouncement(client, interaction.guild);
        return reply(result.alreadyPosted
          ? `The GleeMart announcement was already posted (${result.count} messages). No duplicate was sent.`
          : `Posted the full GleeMart announcement in #announcements (${result.count} messages).`);
      }
      if (sub === 'status') return reply(`Status set to ${(await setServiceStatus(client, interaction.guild, interaction.options.getString('state'))).name}`);
      if (sub === 'vip-request') { await createVipRequest(client, interaction.guild, interaction.options.getUser('user').id, { requestedBy: interaction.user.tag }); return reply('Request posted in vip-payments.'); }
      if (sub === 'reward-redeem') {
        const r = await redeemVipReward(client, interaction.guildId, {
          service: interaction.options.getString('service'),
          ticketId: interaction.options.getString('ticket_id'),
          amount: interaction.options.getNumber('amount'),
          merchant: interaction.options.getString('merchant'),
          authorization: interaction.options.getString('authorization'),
          staffId: interaction.user.id,
        });
        return reply(r.kind === 'redeemed'
          ? `Recorded merchant-funded reward ${r.record.amount.toFixed(2)} for <@${r.record.userId}> (ticket ${r.record.ticketId}).`
          : r.message);
      }
      if (sub === 'quote') {
        const q = quote({ service: interaction.options.getString('service'), amount: interaction.options.getNumber('amount'), isVip: interaction.options.getBoolean('vip') || false, isBooster: interaction.options.getBoolean('booster') || false });
        return reply(q.ok ? `${q.label}: $${q.amount} → ${q.discountPercent}% OFF (${q.tier}) = **$${q.total}**` : q.message);
      }
    } catch (e) {
      return reply(`Failed: ${e.message}`);
    }
  },
};
