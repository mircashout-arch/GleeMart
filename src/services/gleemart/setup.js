import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { LAYOUT, STATUS } from './config.js';
import { getRole, protectedIds } from './common.js';
import { updateState } from './state.js';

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

/**
 * Create the GleeMart layout and apply the Custy role permissions.
 * Existing channels referenced by the ticket config (Uber Eats panel/logs/categories)
 * are excluded from matching and are never modified.
 */
export async function setupLayout(client, guild, { staffRole } = {}) {
  await guild.channels.fetch();
  const protectedSet = await protectedIds(client, guild.id);
  const report = { created: [], reused: [], skipped: [] };
  const everyone = guild.roles.everyone.id;
  const staffAllow = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory];
  const staffOverwrites = (extraStaffRole) => [
    { id: everyone, deny: [PermissionFlagsBits.ViewChannel] },
    { id: client.user.id, allow: [...staffAllow, PermissionFlagsBits.ManageChannels] },
    ...(extraStaffRole ? [{ id: extraStaffRole.id, allow: staffAllow }] : []),
  ];
  const found = {};

  const custyRole = await getRole(guild, 'Custy', { create: true });

  for (const group of LAYOUT) {
    let category = guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory
      && !protectedSet.has(c.id) && norm(c.name) === norm(group.category));

    if (!category) {
      category = await guild.channels.create({
        name: group.category,
        type: ChannelType.GuildCategory,
        permissionOverwrites: group.staffOnly
          ? staffOverwrites(staffRole)
          : [{ id: custyRole.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory], deny: [PermissionFlagsBits.SendMessages] }],
        reason: 'GleeMart setup',
      });
      report.created.push(group.category);
    } else if (!group.staffOnly) {
      await applyCustyPermissions(category, custyRole, false);
    }

    for (const def of group.channels) {
      const type = def.type === 'voice' ? ChannelType.GuildVoice : ChannelType.GuildText;
      const names = [def.name, ...(def.legacyNames || [])].map(norm);
      if (def.id === 'status') names.push(...Object.values(STATUS).map((s) => norm(s.name)));

      const sameName = guild.channels.cache.filter((c) => c.type === type && names.includes(norm(c.name)));
      const existing = sameName.find((c) => !protectedSet.has(c.id));

      if (existing) {
        found[def.id] = existing.id;
        if (!group.staffOnly) await applyCustyPermissions(existing, custyRole, def.id === 'general');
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
          { id: everyone, allow: [PermissionFlagsBits.ViewChannel], deny: [PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.Stream, PermissionFlagsBits.UseVAD] },
          { id: custyRole.id, allow: [PermissionFlagsBits.ViewChannel], deny: [PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.Stream, PermissionFlagsBits.UseVAD] },
        ];
      } else if (def.staff) {
        overwrites = staffOverwrites(staffRole);
      } else {
        overwrites = [{
          id: custyRole.id,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, ...(def.id === 'general' ? [PermissionFlagsBits.SendMessages] : [])],
          deny: def.id === 'general'
            ? [PermissionFlagsBits.SendMessagesInThreads, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.CreatePrivateThreads]
            : [PermissionFlagsBits.SendMessages, PermissionFlagsBits.SendMessagesInThreads, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.CreatePrivateThreads],
        }];
      }

      const ch = await guild.channels.create({
        name: def.name, type, parent: category.id,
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
    s.roles = { vip: vip.id, boosters: boosters.id, custy: custyRole.id };
    if (staffRole) s.staffRoleId = staffRole.id;
  });
  return report;
}