import {
  ActionRowBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} from 'discord.js';
import { getUberInfo } from '../../services/gleemart/uberInfo.js';

export default {
  data: new SlashCommandBuilder()
    .setName('edituberinfo')
    .setDescription('Edit the Uber Eats info message in place.')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false),
  async execute(i, config, client) {
    if (
      !i.inGuild() ||
      !i.memberPermissions?.has(PermissionFlagsBits.Administrator)
    )
      return i.reply({
        content: 'Administrators only.',
        flags: MessageFlags.Ephemeral,
      });
    const text = new TextInputBuilder()
      .setCustomId('body')
      .setLabel('Uber Eats info • Discord Markdown supported')
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(true)
      .setMaxLength(4000)
      .setValue(await getUberInfo(client, i.guildId));
    return i.showModal(
      new ModalBuilder()
        .setTitle('Edit Uber Eats info')
        .setCustomId('edit_uber_info:' + i.user.id)
        .addComponents(new ActionRowBuilder().addComponents(text)),
    );
  },
};
