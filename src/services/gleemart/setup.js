import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { LAYOUT, STATUS } from './config.js';
import { getRole, protectedIds } from './common.js';
import { updateState } from './state.js';
import { getGuildConfig } from '../config/guildConfig.js';

const norm = (s) => s.toLowerCase();

async function applyCustyPermissions(channel, custyRole, canSend = false) {
  const base = {
    ViewChannel: true,
    ReadMessageHistory: true,
    SendMessages: canSend,
    SendMessagesInThreads: canSend,
    CreatePublicThreads: false,
    CreatePrivateThreads: false,
  };

  if (channel.type === ChannelType.GuildVoice) {
    base.SendMessages = false;
    base.SendMessagesInThreads = false;
    base.Connect = false;
    base.Speak = false;
    base.Stream = false;
    base.UseVAD = false;
  }

  await channel.permissionOverwrites.edit(custyRole, base);
}


function findUberChannel(guild, config, kind) {
  const entries = Object.entries(config || {}).filter(([key, value]) =>
    /channelId$/i.test(key) && typeof value === 'string' && value && /uber/i.test(key)
  );
  const wanted = kind === 'ticket'
    ? entries.find(([key]) => /ticket|panel/i.test(key))
    : entries.find(([key]) => /group.*link|link.*group/i.test(key));
  if (wanted) return guild.channels.cache.get(wanted[1]) || null;

  if (kind === 'ticket') {
    return guild.channels.cache.find((ch) => {
      const name = norm(ch.name);
      return ch.type === ChannelType.GuildText && name.includes('uber') && name.includes('eats') && !name.includes('group') && !name.includes('log');
    }) || null;
  }

  return guild.channels.cache.find((ch) => {
    const name = norm(ch.name);
    return ch.type === ChannelType.GuildText && name.includes('uber') && name.includes('group') && name.includes('link');
  }) || null;
}

async function setupUberCategory(client, guild, report) {
  const categoryName = '🍔 UBER EATS';
  let category = guild.channels.cache.find((ch) =>
    ch.type === ChannelType.GuildCategory && norm(ch.name) === norm(categoryName)
  );

  if (!category) {
    category = await guild.channels.create({
      name: categoryName,
      type: ChannelType.GuildCategory,
      permissionOverwrites: [{
        id: (await getRole(guild, 'Custy', { create: false })).id,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
        deny: [PermissionFlagsBits.SendMessages],
      }],
      reason: 'GleeMart Uber Eats layout',
    });
    report.created.push(categoryName);
  } else {
    report.reused.push(categoryName);
  }

  const config = await getGuildConfig(client, guild.id);
  const ticket = findUberChannel(guild, config, 'ticket');
  const groupLink = findUberChannel(guild, config, 'group');

  if (ticket) {
    if (norm(ticket.name) !== norm('🎫・uber eats ticket')) {
      await ticket.setName('🎫・uber eats ticket', 'GleeMart Uber Eats layout');
    }
    if (ticket.parentId !== category.id) {
      await ticket.setParent(category.id, {
        lockPermissions: false,
        reason: 'GleeMart Uber Eats layout',
      });
    }
    report.reused.push('🎫・uber eats ticket');
  } else {
    report.skipped.push('🎫・uber eats ticket (existing Uber Eats ticket channel was not found)');
  }

  if (groupLink) {
    if (groupLink.parentId !== category.id) {
      await groupLink.setParent(category.id, {
        lockPermissions: false,
        reason: 'GleeMart Uber Eats layout',
      });
    }
    report.reused.push(groupLink.name);
  } else {
    report.skipped.push('Uber Eats group link channel (existing channel was not found)');
  }
}

async function applyStaffPermissions(channel, staffRole, client, everyone) {
  const staffAllow = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.ReadMessageHistory,
  ];

  await channel.permissionOverwrites.edit(everyone, {
    ViewChannel: false,
  });

  await channel.permissionOverwrites.edit(client.user.id, {
    ViewChannel: true,
    SendMessages: true,
    ReadMessageHistory: true,
    ManageChannels: true,
  });

  await channel.permissionOverwrites.edit(staffRole, {
    ViewChannel: true,
    SendMessages: true,
    ReadMessageHistory: true,
  });
}

/**
 * Create/reuse the GleeMart layout and apply the existing Custy/Staff role permissions.
 * Existing channels referenced by the ticket config (Uber Eats panel/logs/categories)
 * are excluded by protectedIds() and are never modified.
 *
 * IMPORTANT:
 * - Custy is an existing server role; setup never creates it.
 * - Staff is an existing server role; setup never creates it.
 * - Existing non-protected GleeMart channels/categories are re-permissioned for these roles.
 * - Protected Uber Eats channels are never re-permissioned.
 */
export async function setupLayout(client, guild, { staffRole } = {}) {
  await guild.channels.fetch();

  const protectedSet = await protectedIds(client, guild.id);
  const report = { created: [], reused: [], skipped: [] };
  const everyone = guild.roles.everyone.id;

  // Use the existing server roles. Do not create replacement roles.
  const custyRole = await getRole(guild, 'Custy', { create: false });
  const resolvedStaffRole = staffRole || await getRole(guild, 'Staff', { create: false });

  if (!custyRole) {
    throw new Error('GleeMart setup could not find the existing "Custy" role. No replacement role was created.');
  }

  if (!resolvedStaffRole) {
    throw new Error('GleeMart setup could not find the existing "Staff" role. No replacement role was created.');
  }

  const staffOverwrites = [
    { id: everyone, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: client.user.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageChannels,
      ],
    },
    {
      id: resolvedStaffRole.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
      ],
    },
  ];

  const found = {};

  await setupUberCategory(client, guild, report);

  for (const group of LAYOUT) {
    let category = guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory
      && !protectedSet.has(c.id) && norm(c.name) === norm(group.category));

    if (!category) {
      category = await guild.channels.create({
        name: group.category,
        type: ChannelType.GuildCategory,
        permissionOverwrites: group.staffOnly
          ? staffOverwrites
          : [{
              id: custyRole.id,
              allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
              deny: [PermissionFlagsBits.SendMessages],
            }],
        reason: 'GleeMart setup',
      });
      report.created.push(group.category);
    } else if (group.staffOnly) {
      // Existing staff category: apply the Staff role permissions instead of leaving
      // only @everyone permissions in place.
      await category.permissionOverwrites.set(staffOverwrites);
      report.reused.push(group.category);
    } else {
      await applyCustyPermissions(category, custyRole, false);
      report.reused.push(group.category);
    }

    for (const def of group.channels) {
      const type = def.type === 'voice' ? ChannelType.GuildVoice : ChannelType.GuildText;
      const names = [def.name, ...(def.legacyNames || [])].map(norm);
      if (def.id === 'status') names.push(...Object.values(STATUS).map((s) => norm(s.name)));

      const sameName = guild.channels.cache.filter((c) => c.type === type && names.includes(norm(c.name)));
      const existing = sameName.find((c) => !protectedSet.has(c.id));

      if (existing) {
        found[def.id] = existing.id;

        if (group.staffOnly || def.staff) {
          await existing.permissionOverwrites.set(staffOverwrites);
        } else {
          await applyCustyPermissions(existing, custyRole, def.id === 'general');
        }

        report.reused.push(def.name);
        continue;
      }

      if (sameName.size) {
        report.skipped.push(def.name + ' (name belongs to a protected existing channel)');
        continue;
      }

      let overwrites;

      if (def.type === 'voice') {
        overwrites = [
          {
            id: everyone,
            allow: [PermissionFlagsBits.ViewChannel],
            deny: [
              PermissionFlagsBits.Connect,
              PermissionFlagsBits.Speak,
              PermissionFlagsBits.Stream,
              PermissionFlagsBits.UseVAD,
            ],
          },
          {
            id: custyRole.id,
            allow: [PermissionFlagsBits.ViewChannel],
            deny: [
              PermissionFlagsBits.Connect,
              PermissionFlagsBits.Speak,
              PermissionFlagsBits.Stream,
              PermissionFlagsBits.UseVAD,
            ],
          },
        ];
      } else if (def.staff) {
        overwrites = staffOverwrites;
      } else {
        overwrites = [{
          id: custyRole.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.ReadMessageHistory,
            ...(def.id === 'general' ? [PermissionFlagsBits.SendMessages] : []),
          ],
          deny: def.id === 'general'
            ? [
                PermissionFlagsBits.SendMessagesInThreads,
                PermissionFlagsBits.CreatePublicThreads,
                PermissionFlagsBits.CreatePrivateThreads,
              ]
            : [
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.SendMessagesInThreads,
                PermissionFlagsBits.CreatePublicThreads,
                PermissionFlagsBits.CreatePrivateThreads,
              ],
        }];
      }

      const ch = await guild.channels.create({
        name: def.name,
        type,
        parent: category.id,
        ...(overwrites ? { permissionOverwrites: overwrites } : {}),
        reason: 'GleeMart setup',
      });

      found[def.id] = ch.id;
      report.created.push(def.name);
    }
  }

  const vip = await getRole(guild, 'VIP', { create: true });
  const boosters = await getRole(guild, 'Boosters', { create: true });

  await updateState(client, guild.id, (s) => {
    Object.assign(s.channels, found);
    s.roles = {
      vip: vip.id,
      boosters: boosters.id,
      custy: custyRole.id,
      staff: resolvedStaffRole.id,
    };
    s.staffRoleId = resolvedStaffRole.id;
  });

  return report;
}
