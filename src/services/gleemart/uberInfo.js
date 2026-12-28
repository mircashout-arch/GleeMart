import { ChannelType } from 'discord.js';
const defaultBody = [
  '**50% OFF Direct Eats — Delivery Only**',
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
  'Open the Direct Eats ticket to place your order.',
].join('\n');
const key = (id) => 'gleemart:' + id + ':uber-info';
export async function getUberInfo(client, id) {
  return directText((await client.db.get(key(id)))?.body || defaultBody);
}

export async function publishUberInfo(client, channel, edit) {
  const id = key(channel.guild.id);
  const saved = await client.db.get(id);
  const body = edit || directText(saved?.body || defaultBody);
  const title = '🍔 Direct Eats';
  const matches = (m) =>
    m?.author?.id === client.user.id &&
    [title, '🍔 Uber Eats'].includes(m.embeds?.[0]?.title);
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
      c.name.toLowerCase().replace(/[^a-z0-9]/g, '') === 'ubereatsinfo',
  );
  if (matches.size > 1) return 'ambiguous';
  return matches.first();
}

function directText(value) {
  return value.replace(/\buber[ \t]+eats\b/gi, 'Direct Eats');
}

// Only rewrite visible text on our own setup cards. Leave links and artwork intact.
export async function refreshDirectEatsPosts(client, guild, config) {
  if (guild.id !== '1281775484102774879') return;
  const marker = key(guild.id) + ':direct-text-v1';
  if (await client.db.get(marker)) return;
  const saved = await client.db.get(key(guild.id));
  const channels = await guild.channels.fetch();
  const jobs = [];
  for (const channel of channels.values()) {
    if (
      ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(
        channel?.type,
      )
    )
      continue;
    const name = channel.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (
      ![
        saved?.channelId,
        config.ticketPanelChannelId,
        config.uberEatsInfoChannelId,
      ].includes(channel.id) &&
      !/^(uber|direct)eats(info|ticket)$/.test(name)
    )
      continue;
    jobs.push(
      (async () => {
        const messages = await channel.messages.fetch({ limit: 100 });
        for (const [channelId, messageId] of [
          [saved?.channelId, saved?.messageId],
          [config.ticketPanelChannelId, config.ticketPanelMessageId],
        ]) {
          if (channel.id !== channelId || !messageId || messages.has(messageId))
            continue;
          const old = await channel.messages.fetch(messageId).catch((error) => {
            if (error.code !== 10008) throw error;
          });
          if (old) messages.set(old.id, old);
        }
        for (const message of messages.values()) {
          if (message.author.id !== client.user.id) continue;
          const card = message.embeds[0]?.toJSON();
          if (
            !['🍔 Uber Eats', '🍔 Direct Eats'].includes(card?.title) &&
            ![
              'GleeMart — Powered by Uber Eats',
              'GleeMart — Powered by Direct Eats',
            ].includes(card?.author?.name)
          )
            continue;
          const embeds = message.embeds.map((e) => e.toJSON());
          const components = message.components.map((row) => row.toJSON());
          const before = JSON.stringify({ embeds, components });
          const change = (obj, field) => {
            if (typeof obj?.[field] === 'string')
              obj[field] = directText(obj[field]);
          };
          for (const embed of embeds) {
            change(embed, 'title');
            change(embed, 'description');
            change(embed.author, 'name');
            change(embed.footer, 'text');
            for (const field of embed.fields || []) {
              change(field, 'name');
              change(field, 'value');
            }
          }
          for (const row of components)
            for (const button of row.components || []) change(button, 'label');
          if (before !== JSON.stringify({ embeds, components }))
            await message.edit({
              embeds,
              components,
              allowedMentions: { parse: [] },
            });
        }
      })(),
    );
  }
  await Promise.all(jobs);
  if (jobs.length) await client.db.set(marker, true);
}
