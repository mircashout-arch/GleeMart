let nextChannelId = 100;
import assert from 'node:assert/strict';
import { Collection, PermissionFlagsBits as P } from 'discord.js';
import { restoreUberChannels } from '../src/services/gleemart/restoreUberChannels.js';
const roles = new Collection();
for (const [id, name, position] of [
  ['1576393151680225290', 'Custy', 1],
  ['2', 'Staff', 2],
  ['3', 'Manager', 3],
])
  roles.set(id, { id, name, position });
const channels = new Collection();
const guild = {
  id: '1',
  client: { user: { id: '9' } },
  roles: { fetch: async () => roles },
  channels: {
    fetch: async () => channels,
    create: async (options) => {
      const channel = { ...options, id: String(nextChannelId++) };
      channels.set(channel.id, channel);
      return channel;
    },
  },
};
const config = {
  ticketPanelChannelId: 'deleted',
  ticketPanelMessageId: 'old',
  ticketTranscriptChannelId: 'missing',
};
const updates = await restoreUberChannels(guild, config);
assert.equal(channels.size, 6);
assert.equal(updates.ticketPanelMessageId, null);
for (const field of [
  'ticketLogsChannelId',
  'ticketTranscriptChannelId',
  'uberEatsGroupLinkLogChannelId',
]) {
  const rules = channels.get(updates[field]).permissionOverwrites;
  assert.ok(rules.find((r) => r.id === '1').deny.includes(P.ViewChannel));
  assert.ok(!rules.some((r) => r.id === '1576393151680225290'));
  assert.ok(rules.find((r) => r.id === '2').deny.includes(P.SendMessages));
}
Object.assign(config, updates);
await restoreUberChannels(guild, config);
assert.equal(channels.size, 6);
channels.delete(config.ticketPanelChannelId);
const fixed = await restoreUberChannels(guild, config);
assert.equal(channels.size, 6);
assert.notEqual(fixed.ticketPanelChannelId, config.ticketPanelChannelId);
assert.equal(fixed.ticketLogsChannelId, config.ticketLogsChannelId);
roles.delete('2');
await assert.rejects(restoreUberChannels(guild, config), /Staff/);
console.log('Recovery checks passed');
