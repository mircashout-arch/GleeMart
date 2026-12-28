import { MessageFlags } from 'discord.js';
import {
  canEdit,
  panelKey,
  readPanel,
} from '../../../services/gleemart/directPanel.js';
export default [
  {
    name: 'edit_direct_ticket',
    async execute(i, client, [owner, channel, id]) {
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      if (!canEdit(i) || owner !== i.user.id)
        return i.editReply(
          'Only the administrator who opened this form can save it.',
        );
      const fields = {};
      for (const key of ['title', 'description', 'footer']) {
        fields[key] = i.fields.getTextInputValue(key).trim();
        if (!fields[key]) return i.editReply('Fill in all three fields.');
      }
      const message = await readPanel(client, i.guild, channel, id);
      if (!message)
        return i.editReply(
          'Panel unavailable. Check permissions and reopen /editdirectticket.',
        );
      const embeds = message.embeds.map((e) => e.toJSON());
      Object.assign(embeds[0], {
        title: fields.title,
        description: fields.description,
        footer: { ...embeds[0].footer, text: fields.footer },
      });
      await message.edit({ embeds, allowedMentions: { parse: [] } });
      const verified = await readPanel(client, i.guild, channel, id);
      const card = verified?.embeds[0];
      if (
        card?.title !== fields.title ||
        card.description !== fields.description ||
        card.footer?.text !== fields.footer
      )
        return i.editReply(
          'Could not verify the changes. Check ' + message.url,
        );
      await client.db.set(panelKey(i.guildId), fields);
      return i.editReply(
        'Saved and verified. [View the Direct Eats ticket panel](' +
          message.url +
          ')',
      );
    },
  },
];
