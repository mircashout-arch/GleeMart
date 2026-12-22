import { SlashCommandBuilder, EmbedBuilder, MessageFlags } from 'discord.js';
import { readHoney, changeHoney } from '../../services/gleemart/honeyStore.js';
import { balance, centsFromAmount, dollars, FIRST_ORDER_CENTS, firstOrderBonus, leaderboard, restoreRedemption, settleRedemption } from '../../services/gleemart/honeyLedger.js';
import { configureHoney, notifyHoney } from '../../services/gleemart/honeyTracking.js';
import { requestTicketCredit } from '../../services/gleemart/honeyTickets.js';

export default {
  slashOnly: true,
  cooldown: 5,
  data: new SlashCommandBuilder()
    .setName('honey').setDescription('GleeMart Honey Credits and invite rewards').setDMPermission(false)
    .addSubcommand(s => s.setName('setup').setDescription('Server owner: enable the referral program')
      .addRoleOption(o => o.setName('verified_role').setDescription('Role granted after verification').setRequired(true))
      .addBooleanOption(o => o.setName('first_order_bonus').setDescription('Enable optional $0.50 manually verified first-order bonuses')))
    .addSubcommand(s => s.setName('balance').setDescription('View your earned, pending, and available promotional credit'))
    .addSubcommand(s => s.setName('referrals').setDescription('View your eligible referral counts'))
    .addSubcommand(s => s.setName('leaderboard').setDescription('Top verified referrers'))
    .addSubcommand(s => s.setName('redeem').setDescription('Request Honey Credits in your verified, unpaid Uber Eats ticket')
      .addStringOption(o => o.setName('amount').setDescription('USD credit to request, e.g. 1.00').setRequired(true).setMaxLength(12)))
    .addSubcommand(s => s.setName('cancel').setDescription('Cancel your own pending request (including a closed ticket)')
      .addStringOption(o => o.setName('ticket_id').setDescription('Ticket channel ID').setRequired(true).setMaxLength(22)))
    .addSubcommand(s => s.setName('restore').setDescription('Server owner: restore promotional credit for a cancelled order')
      .addStringOption(o => o.setName('ticket_id').setDescription('Cancelled ticket channel ID').setRequired(true).setMaxLength(22))
      .addStringOption(o => o.setName('reason').setDescription('Audit reason confirming the promotion was not used').setRequired(true).setMinLength(5).setMaxLength(200)))
    .addSubcommand(s => s.setName('bonus').setDescription('Server owner: confirm a referred customer’s first authorized completed paid order')
      .addUserOption(o => o.setName('customer').setDescription('Referred customer').setRequired(true))
      .addStringOption(o => o.setName('reference').setDescription('Unique completed order reference; attest it was paid and completed').setRequired(true).setMaxLength(80))),
  async execute(interaction, config, client) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const reply = content => interaction.editReply({ content, allowedMentions: { parse: [] } });
    try {
      const sub = interaction.options.getSubcommand();
      if (['setup', 'bonus', 'restore'].includes(sub) && interaction.user.id !== interaction.guild.ownerId) return reply('Only the server owner can do this.');
      if (sub === 'setup') {
        const role = interaction.options.getRole('verified_role', true);
        if (role.id === interaction.guild.id || role.managed) return reply('Select the actual verification role, not @everyone or a managed role.');
        await configureHoney(interaction.guild, role.id, interaction.options.getBoolean('first_order_bonus') ?? false);
        return reply('🍯 Honey Credits enabled: $0.05 per attributable verified invite after 72 hours. No historical invites are credited. Accounts must be at least 7 days old when joining. Minimum redemption is $1.00.');
      }
      const state = await readHoney(client, interaction.guildId);
      if (!state.config) return reply('Honey Credits have not been configured by the server owner.');
      if (sub === 'balance' || sub === 'referrals') {
        const b = balance(state, interaction.user.id);
        return interaction.editReply({ embeds: [new EmbedBuilder().setTitle('🍯 Your Honey Credits').setColor(0xFFC247)
          .setDescription('GleeMart promotional credit only. Not cash or Uber Eats account funds.')
          .addFields(
            { name: 'Available', value: dollars(b.available), inline: true },
            { name: 'Pending', value: dollars(b.pending), inline: true },
            { name: 'Successful invites', value: String(b.successful), inline: true },
            { name: 'Earned', value: dollars(b.earned), inline: true },
            { name: 'Reserved', value: dollars(b.reserved), inline: true },
            { name: 'Redeemed', value: dollars(b.spent), inline: true },
          ).setFooter({ text: 'Verified invites qualify after 72 hours • $1 minimum redemption' })] });
      }
      if (sub === 'leaderboard') {
        const rows = leaderboard(state).slice(0, 10);
        return reply('🍯 **Honey Credits invite leaderboard**\n' + (rows.length ? rows.map((r, index) =>
          (index + 1) + '. <@' + r.userId + '> — ' + r.successful + ' verified invites · ' + dollars(r.earned) + ' earned').join('\n') : 'No qualifying invites yet.'));
      }
      if (sub === 'redeem') {
        const amount = centsFromAmount(interaction.options.getString('amount', true));
        if (amount === null) return reply('Enter an amount in dollars, such as 1.00.');
        return reply(await requestTicketCredit(interaction, client, amount));
      }
      if (sub === 'cancel') {
        const ticketId = interaction.options.getString('ticket_id', true);
        if (!/^\d{17,22}$/.test(ticketId)) return reply('Enter a valid ticket channel ID.');
        const result = await changeHoney(client, interaction.guildId, s => settleRedemption(s, ticketId, {
          userId: interaction.user.id, actorId: interaction.user.id, approve: false, now: Date.now(),
        }));
        return reply(result.ok ? 'Pending request cancelled; ' + dollars(result.record.cents) + ' released.' : result.message);
      }
      if (sub === 'restore') {
        const result = await changeHoney(client, interaction.guildId, s => restoreRedemption(s,
          interaction.options.getString('ticket_id', true), interaction.user.id,
          interaction.options.getString('reason', true), Date.now()));
        return reply(result.ok ? 'Restored ' + dollars(result.record.cents) + ' in unused promotional credit.' : result.message);
      }
      if (sub === 'bonus') {
        const customer = interaction.options.getUser('customer', true);
        const result = await changeHoney(client, interaction.guildId, s => firstOrderBonus(s, customer.id,
          interaction.options.getString('reference', true), interaction.user.id, Date.now()));
        if (!result.ok) return reply(result.message);
        await notifyHoney(interaction.guild, result.inviterId, FIRST_ORDER_CENTS).catch(() => null);
        return reply('Recorded the $0.50 first-order promotional bonus.');
      }
    } catch (e) { return reply('Honey Credits unavailable: ' + e.message); }
  },
};
