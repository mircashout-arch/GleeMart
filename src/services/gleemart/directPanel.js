import { PermissionFlagsBits } from 'discord.js';
export const panelKey = (id) => 'gleemart:' + id + ':direct-panel';
export const canEdit = (i) =>
  i.inGuild() && i.memberPermissions?.has(PermissionFlagsBits.Administrator);
export async function readPanel(client, guild, channelId, messageId) {
  if (!channelId || !messageId) return null;
  try {
    const channel = await guild.channels.fetch(channelId);
    if (!channel?.isTextBased()) return null;
    const message = await channel.messages.fetch({
      message: messageId,
      force: true,
    });
    if (
      message.author.id !== client.user.id ||
      !message.embeds[0] ||
      !message.components.some((row) =>
        row.components.some((button) => button.customId === 'create_ticket'),
      )
    )
      return null;
    return message;
  } catch (error) {
    if ([10003, 10008, 50001, 50013].includes(error.code)) return null;
    throw error;
  }
}
