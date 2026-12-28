import {
  ActionRowBuilder,
  ModalBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { canEdit, readPanel } from '../../services/gleemart/directPanel.js';
export default {
  data: new SlashCommandBuilder()
    .setName('editdirectticket')
    .setDescription('Edit the Direct Eats Create Ticket panel in place.')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false),
  async execute(i, config, client) {
    const reply = (content) =>
      i.reply({ content, flags: MessageFlags.Ephemeral });
    if (!canEdit(i)) return reply('Administrators only.');
    const { ticketPanelChannelId: channel, ticketPanelMessageId: id } = config;
    const message = await readPanel(client, i.guild, channel, id);
    if (!message)
      return reply(
        'Cannot read the configured Create Ticket panel. Check bot access and run /ubereatspanel to refresh it.',
      );
    const card = message.embeds[0];
    const modal = new ModalBuilder()
      .setTitle('Edit Direct Eats ticket panel')
      .setCustomId(['edit_direct_ticket', i.user.id, channel, id].join(':'));
    for (const [key, label, value, max] of [
      ['title', 'Title', card.title, 256],
      ['description', 'Message', card.description, 4000],
      ['footer', 'Footer', card.footer?.text, 1500],
    ]) {
      if (value?.length > max)
        return reply(label + ' is too long for the Discord editor.');
      const input = new TextInputBuilder()
        .setCustomId(key)
        .setLabel(label)
        .setStyle(
          key === 'description'
            ? TextInputStyle.Paragraph
            : TextInputStyle.Short,
        )
        .setMaxLength(max)
        .setRequired(true);
      if (value) input.setValue(value);
      modal.addComponents(new ActionRowBuilder().addComponents(input));
    }
    return i.showModal(modal);
  },
};
