import { ChannelType } from 'discord.js';

export function directTicketPanel(interaction, config) {
  const channels = interaction.guild.channels.cache;
  const configured = channels.get(config.ticketPanelChannelId);
  const named = channels.filter(channel =>
    channel.type === ChannelType.GuildText &&
    channel.name.toLowerCase().replace(/[^a-z0-9]/g, '') === 'directeatsticket'
  );
  return named.get(interaction.channelId) || named.get(config.ticketPanelChannelId)
    || (named.size === 1 ? named.first() : null) || configured || interaction.channel;
}

export async function positionDirectTicket(ticket, panel) {
  if (ticket.parentId !== panel.parentId) {
    ticket = await ticket.setParent(panel.parentId, { lockPermissions: false });
  }
  // Moving from above the panel also shifts the panel up one slot.
  const target = panel.position + (ticket.position < panel.position ? 0 : 1);
  if (ticket.position !== target) {
    await ticket.setPosition(target, { reason: 'Place new Direct Eats ticket below its panel' });
  }
}
