import { ChannelType as T, PermissionFlagsBits as P } from 'discord.js';

const running = new Set();
const key = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, '');
function stop(recoveryHint) {
  throw Object.assign(new Error(recoveryHint), { recoveryHint });
}

export async function restoreUberChannels(guild, config) {
  if (running.has(guild.id)) stop('Recovery is already running.');
  running.add(guild.id);
  try {
    const roles = await guild.roles.fetch();
    const channels = await guild.channels.fetch();
    const staff =
      roles.get(config.ticketStaffRoleId) ||
      roles.find((r) => key(r.name) === 'staff');
    const opener = roles.get('1576393151680225290');
    if (
      !staff ||
      staff.id === guild.id ||
      staff.managed ||
      !opener ||
      staff.id === opener.id
    )
      stop('Check the Staff and ticket opener roles before retrying.');
    const read = [P.ViewChannel, P.ReadMessageHistory];
    const bot = {
      id: guild.client.user.id,
      allow: [
        ...read,
        P.SendMessages,
        P.EmbedLinks,
        P.AttachFiles,
        P.ManageChannels,
      ],
    };
    const hidden = { id: guild.id, deny: [P.ViewChannel] };
    const customer = [
      hidden,
      bot,
      { id: opener.id, allow: read, deny: [P.SendMessages] },
      { id: staff.id, allow: read },
    ];
    const privateRules = [
      hidden,
      bot,
      {
        id: staff.id,
        allow: read,
        deny: [
          P.SendMessages,
          P.SendMessagesInThreads,
          P.CreatePublicThreads,
          P.CreatePrivateThreads,
        ],
      },
    ];
    const higher = roles.filter(
      (r) =>
        !r.managed &&
        r.position > staff.position &&
        r.id !== opener.id &&
        key(r.name) !== 'custy',
    );
    const groups = [
      ...privateRules,
      ...higher.map((r) => ({ id: r.id, allow: [...read, P.SendMessages] })),
    ];
    function find(name, type, id) {
      const saved = channels.get(id);
      if (saved && saved.type !== type)
        stop('Configured channel type mismatch for ' + name);
      if (saved) return saved;
      const matches = channels.filter(
        (c) => c?.type === type && key(c.name).replace(/^ubereats/, 'directeats') === key(name),
      );
      if (matches.size > 1)
        stop('Multiple channels match ' + name + '. Check duplicates first.');
      return matches.first();
    }
    const category =
      find('🍔 DIRECT EATS', T.GuildCategory) ||
      (await guild.channels.create({
        name: '🍔 DIRECT EATS',
        type: T.GuildCategory,
        permissionOverwrites: customer,
      }));
    const updates = {
      ticketCategoryId: category.id,
      ticketStaffRoleId: staff.id,
    };
    async function ensure(field, name, rules, restricted = false) {
      let channel = find(name, T.GuildText, config[field]);
      if (
        channel &&
        restricted &&
        channel.id !== config[field] &&
        (channel.permissionsFor(guild.roles.everyone).has(P.ViewChannel) ||
          channel.permissionOverwrites.cache.some(
            (o) =>
              o.allow.has(P.ViewChannel) &&
              !rules.some((r) => r.id === o.id && r.allow),
          ))
      )
        stop(
          'An unconfigured ' +
            name +
            ' exists. Verify its permissions and connect it before retrying.',
        );
      if (!channel)
        channel = await guild.channels.create({
          name,
          type: T.GuildText,
          parent: category.id,
          permissionOverwrites: rules,
          reason: 'Restore missing Uber Eats setup channel',
        });
      updates[field] = channel.id;
    }
    await ensure('uberEatsInfoChannelId', 'ℹ️・direct-eats-info', customer);
    await ensure('ticketPanelChannelId', '🎫・direct-eats-ticket', customer);
    await ensure('ticketLogsChannelId', 'direct-eats-logs', privateRules, true);
    await ensure(
      'uberEatsGroupLinkLogChannelId',
      'direct-eats-group-links',
      groups,
      true,
    );
    if (
      config.ticketTranscriptChannelId &&
      !channels.has(config.ticketTranscriptChannelId)
    )
      await ensure(
        'ticketTranscriptChannelId',
        'direct-eats-transcripts',
        privateRules,
        true,
      );
    if (config.ticketPanelChannelId !== updates.ticketPanelChannelId)
      updates.ticketPanelMessageId = null;
    return updates;
  } finally {
    running.delete(guild.id);
  }
}

export async function renameRestoredChannels(guild, config) {
  if (guild.id !== '1281775484102774879') return;
  const channels = await guild.channels.fetch();
  const categories = channels.filter(c => c?.type === T.GuildCategory &&
    ['ubereats','directeats'].includes(key(c.name)));
  const category = categories.get(config.ticketCategoryId) ||
    (categories.size === 1 ? categories.first() : null);
  const fields = {
    info: 'uberEatsInfoChannelId',
    ticket: 'ticketPanelChannelId',
    logs: 'ticketLogsChannelId',
    grouplinks: 'uberEatsGroupLinkLogChannelId',
    transcripts: 'ticketTranscriptChannelId',
  };
  const targets = [];
  if (category && key(category.name)==='ubereats') targets.push([category,'🍔 DIRECT EATS']);
  for (const c of channels.values()) {
    if (c?.type !== T.GuildText) continue;
    const match = /^ubereats(info|ticket|logs|grouplinks|transcripts)$/.exec(key(c.name));
    if (!match) continue;
    const suffix = match[1];
    if (!(category && c.parentId === category.id) && config[fields[suffix]] !== c.id) continue;
    const prefix = c.name.match(/^[^a-z0-9]*/i)[0];
    targets.push([c, prefix+'direct-eats-'+(suffix==='grouplinks'?'group-links':suffix)]);
  }
  for (const [channel,name] of targets) {
    await channel.setName(name,'Rename restored GleeMart setup channels to Direct Eats');
  }
  return targets.length;
}
