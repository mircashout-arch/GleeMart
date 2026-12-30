import { ChannelType as T, PermissionFlagsBits as P } from 'discord.js';

const pending = new Map();
function once(key, fn) {
  if (!pending.has(key))
    pending.set(
      key,
      fn().finally(() => pending.delete(key)),
    );
  return pending.get(key);
}
const compact = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, '');
export function ensureDirectSuccess(client, guild) {
  return once('channel:' + guild.id, async () => {
    const key = 'gleemart:' + guild.id + ':direct-success';
    const saved = await client.db.get(key);
    const cached = guild.channels.cache.get(saved);
    if (cached?.type === T.GuildText) return cached;
    const channels = await guild.channels.fetch();
    const existing = channels.filter(
      (c) => c?.type === T.GuildText && compact(c.name) === 'directeatssuccess',
    );
    if (existing.size > 1)
      throw new Error('Multiple Direct Eats success channels');
    let channel = channels.get(saved) || existing.first();
    if (!channel) {
      const panel = channels.find(
        (c) =>
          c?.type === T.GuildText &&
          ['directeatsticket', 'ubereatsticket'].includes(compact(c.name)),
      );
      const roles = await guild.roles.fetch();
      const customer =
        roles.get('1576393151680225290') ||
        roles.find((r) => r.name.toLowerCase() === 'custy');
      if (!customer || customer.id === guild.id)
        throw new Error('Missing customer role');
      const deny = [
        P.SendMessages,
        P.SendMessagesInThreads,
        P.CreatePublicThreads,
        P.CreatePrivateThreads,
      ];
      const read = [P.ViewChannel, P.ReadMessageHistory];
      channel = await guild.channels.create({
        name: '✅・direct-eats-success',
        type: T.GuildText,
        parent: panel?.parentId ?? undefined,
        topic: 'Direct Eats orders confirmed by staff',
        permissionOverwrites: [
          { id: guild.id, deny: [P.ViewChannel, ...deny] },
          { id: customer.id, allow: read, deny },
          ...roles
            .filter(
              (r) => r.name.toLowerCase() === 'staff' && r.id !== customer.id,
            )
            .map((r) => ({ id: r.id, allow: read, deny })),
          {
            id: client.user.id,
            allow: [...read, P.SendMessages, P.EmbedLinks],
          },
        ],
      });
    }
    if (channel.type !== T.GuildText)
      throw new Error('Invalid success channel');
    await client.db.set(key, channel.id);
    return channel;
  });
}

export function postDirectSuccess(client, guild, ticketId, flow) {
  const key = 'gleemart:' + guild.id + ':direct-success:' + ticketId;
  return once(key, async () => {
    if (
      flow.stage !== 'order_placed' ||
      !flow.orderPlacedAt ||
      (await client.db.get(key))
    )
      return;
    const channel = await ensureDirectSuccess(client, guild);
    const total = Math.round(Number(flow.finalTotal) * 100);
    const paid = Math.round(Number(flow.customerTotal) * 100);
    const fields = [];
    if (total > 0 && paid > 0 && paid <= total && Number.isSafeInteger(total)) {
      for (const [name, value] of [
        ['Original total', total],
        ['Paid', paid],
        ['Saved', total - paid],
      ])
        fields.push({
          name,
          value: '$' + (value / 100).toFixed(2),
          inline: true,
        });
    }
    const sent = await channel.send({
      nonce: 'de' + ticketId,
      enforceNonce: true,
      allowedMentions: { parse: [] },
      embeds: [
        {
          title: '✅ Direct Eats • Order placed',
          color: 0x00d084,
          description:
            flow.fulfillment === 'pickup'
              ? 'Pickup order confirmed.'
              : 'Delivery order confirmed.',
          fields,
          timestamp: flow.orderPlacedAt,
          footer: { text: 'GleeMart • Direct Eats' },
        },
      ],
    });
    await client.db.set(key, sent.id);
  });
}
