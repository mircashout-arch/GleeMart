import { MessageFlags, PermissionFlagsBits } from 'discord.js';
import {
  publishUberInfo,
  findUberInfo,
} from '../../../services/gleemart/uberInfo.js';

export default [
  {
    name: 'edit_uber_info',
    async execute(i, client, [owner, selected]) {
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
      const channel = await findUberInfo(client, i.guild, selected);
      if (!channel || channel === 'ambiguous')
        return i.editReply(
          'Run /edituberinfo and choose the destination using the channel option.',
        );
      const result = await publishUberInfo(client, channel, body);
      return i.editReply(
        'Saved the Uber Eats info message in <#' + result.channelId + '>.',
      );
    },
  },
];
