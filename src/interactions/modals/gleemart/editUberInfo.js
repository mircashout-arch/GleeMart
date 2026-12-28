import { ChannelType, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { publishUberInfo } from '../../../services/gleemart/uberInfo.js';

export default [
  {
    name: 'edit_uber_info',
    async execute(i, client, [owner]) {
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      if (
        !i.inGuild() ||
        i.user.id !== owner ||
        !i.memberPermissions?.has(PermissionFlagsBits.Administrator)
      )
        return i.editReply(
          'Only the administrator who opened this form can save it.',
        );
      const body = i.fields.getTextInputValue('body').trim();
      if (!body || body.length > 4000)
        return i.editReply('Enter 1–4000 characters.');
      const channels = await i.guild.channels.fetch();
      const matches = channels.filter(
        (c) =>
          c?.type === ChannelType.GuildText &&
          c.name.toLowerCase().replace(/[^a-z0-9]/g, '') === 'ubereatsinfo',
      );
      if (matches.size !== 1)
        return i.editReply(
          'Expected one Uber Eats info channel. Check for a missing or duplicate channel.',
        );
      const result = await publishUberInfo(client, matches.first(), body);
      return i.editReply(
        'Saved the Uber Eats info message in <#' + result.channelId + '>.',
      );
    },
  },
];
