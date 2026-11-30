import { EmbedBuilder, MessageFlags, PermissionFlagsBits, SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { setupLayout } from '../../services/gleemart/setup.js';
import { setServiceStatus } from '../../services/gleemart/status.js';
import { postGleeMartAnnouncement } from '../../services/gleemart/announcement.js';
import { syncAllBoosters } from '../../services/gleemart/boosters.js';
import { createVipRequest } from '../../services/gleemart/vip.js';
import { quote } from '../../services/gleemart/pricing.js';
import { getGmChannel } from '../../services/gleemart/common.js';
import { PRICING, PAYMENT_METHODS, STATUS } from '../../services/gleemart/config.js';
import * as lyft from '../../services/gleemart/lyft.js';

const pay = PAYMENT_METHODS.join(' • ');

async function postPanels(client, guild) {
  const posts = [];
  const send = async (key, payload) => {
    const ch = await getGmChannel(client, guild, key);
    if (ch?.isTextBased()) { await ch.send(payload); posts.push(key); }
  };
  await send('lyftInfo', { embeds: [lyft.infoEmbed()] });
  await send('lyftTickets', lyft.panel());
  await send('pricing', { embeds: [new EmbedBuilder().setColor('#00D084').setTitle('💰 Pricing').setDescription([
    `🍔 **Uber Eats** — ${PRICING.ubereats.discountPercent}% OFF • minimum $${PRICING.ubereats.minimum} • no maximum`,
    `🚕 **Lyft** — ${PRICING.lyft.discountPercent}% OFF • minimum $${PRICING.lyft.minimum} • no maximum`,
    `💎 **VIP** — ${PRICING.vipDiscountPercent}% OFF both • $${PRICING.vipPriceUsd}/month`,
    `🚀 **Boosters** — +$${PRICING.boosterAllowance} allowance`,
    '', `**Payments:** ${pay}`].join('\n'))] });
  const vipPayload = { embeds: [new EmbedBuilder().setColor('#F1C40F').setTitle('💎 VIP').setDescription([
    `$${PRICING.vipPriceUsd}/month for **${PRICING.vipDiscountPercent}% OFF** Uber Eats and Lyft.`,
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
    `Boost the server to get the **Boosters** role and a **+$${PRICING.boosterAllowance} allowance** on top of the normal service eligibility. It is not a discount and there is no order maximum.`)] });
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
    .addSubcommand((s) => s.setName('panels').setDescription('Post the Lyft, pricing, VIP and Boosters panels.'))
    .addSubcommand((s) => s.setName('announcement').setDescription('Post the full GleeMart introduction in announcements (one time).'))
    .addSubcommand((s) => s.setName('status').setDescription('Set the service status voice channel.')
      .addStringOption((o) => o.setName('state').setDescription('Status').setRequired(true)
        .addChoices(...Object.values(STATUS).map((v) => ({ name: v.name, value: v.key })))))
    .addSubcommand((s) => s.setName('vip-request').setDescription('Post a VIP payment request for a customer (renewals).')
      .addUserOption((o) => o.setName('user').setDescription('Customer').setRequired(true)))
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
      if (sub === 'panels') return reply(`Posted: ${(await postPanels(client, interaction.guild)).join(', ') || 'nothing (run /gleemart setup first)'}`);
      if (sub === 'announcement') {
        const result = await postGleeMartAnnouncement(client, interaction.guild);
        return reply(result.alreadyPosted
          ? `The GleeMart announcement was already posted (${result.count} messages). No duplicate was sent.`
          : `Posted the full GleeMart announcement in #announcements (${result.count} messages).`);
      }
      if (sub === 'status') return reply(`Status set to ${(await setServiceStatus(client, interaction.guild, interaction.options.getString('state'))).name}`);
      if (sub === 'vip-request') { await createVipRequest(client, interaction.guild, interaction.options.getUser('user').id, { requestedBy: interaction.user.tag }); return reply('Request posted in vip-payments.'); }
      if (sub === 'quote') {
        const q = quote({ service: interaction.options.getString('service'), amount: interaction.options.getNumber('amount'), isVip: interaction.options.getBoolean('vip') || false, isBooster: interaction.options.getBoolean('booster') || false });
        return reply(q.ok ? `${q.label}: $${q.amount} → ${q.discountPercent}% OFF (${q.tier}) = **$${q.total}**${q.allowance ? ` (+$${q.allowance} booster allowance)` : ''}` : q.message);
      }
    } catch (e) {
      return reply(`Failed: ${e.message}`);
    }
  },
};
