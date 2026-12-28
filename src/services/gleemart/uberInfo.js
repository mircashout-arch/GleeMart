import { ChannelType } from 'discord.js';
const defaultBody = [
  '**50% OFF Uber Eats — Delivery Only**',
  '',
  '💰 **Minimum Order:** $30',
  '🚚 **Delivery Only**',
  '♾️ **Maximum:** No maximum',
  '💎 **VIP:** 50% OFF + separate authorized merchant-funded reward up to $40 per eligible completed paid transaction',
  '🚀 **Boosters:** 60% OFF',
  '',
  '**Accepted Payments**',
  'Chime • Zelle • Crypto',
  '',
  'Open the Uber Eats ticket to place your order.',
].join('\n');
const key = (id) => 'gleemart:' + id + ':uber-info';
export async function getUberInfo(client, id) {
  return (await client.db.get(key(id)))?.body || defaultBody;
}

export async function publishUberInfo(client, channel, edit) {
  const id = key(channel.guild.id);
  const saved = await client.db.get(id);
  const body = edit || saved?.body || defaultBody;
  const title = '🍔 Uber Eats';
  const matches = (m) =>
    m?.author?.id === client.user.id && m.embeds?.[0]?.title === title;
  let message;
  if (saved?.channelId === channel.id && saved.messageId) {
    message = await channel.messages.fetch(saved.messageId).catch((e) => {
      if (e.code !== 10008) throw e;
    });
  }
  if (!matches(message))
    message = (await channel.messages.fetch({ limit: 50 })).find(matches);
  const payload = {
    embeds: [{ title, color: 0x00d084, description: body }],
    allowedMentions: { parse: [] },
  };
  const sent = message
    ? await message.edit(payload)
    : await channel.send(payload);
  await client.db.set(id, { body, channelId: channel.id, messageId: sent.id });
  return { status: message ? 'updated' : 'posted', channelId: channel.id };
}

export async function findUberInfo(client, guild, selected) {
  const channels = await guild.channels.fetch();
  const valid = (c) =>
    [ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(c?.type);
  if (selected)
    return valid(channels.get(selected)) ? channels.get(selected) : null;
  const saved = await client.db.get(key(guild.id));
  const previous = channels.get(saved?.channelId);
  if (valid(previous)) return previous;
  const matches = channels.filter(
    (c) =>
      valid(c) &&
      ['directeatsinfo', 'ubereatsinfo'].includes(c.name.toLowerCase().replace(/[^a-z0-9]/g, '')),
  );
  if (matches.size > 1) return 'ambiguous';
  return matches.first();
}
