import assert from 'node:assert/strict';
import { Collection } from 'discord.js';
import cmd from '../src/commands/GleeMart/edituberinfo.js';
import handlers from '../src/interactions/modals/gleemart/editUberInfo.js';
import { publishUberInfo } from '../src/services/gleemart/uberInfo.js';
const db = new Map(),
  client = { db, user: { id: '1' } };
let count = 0,
  modal,
  admin = true;
const msg = {
  author: client.user,
  id: '345',
  embeds: [{ title: '🍔 Uber Eats' }],
  edit: async (p) => {
    count++;
    return Object.assign(msg, p);
  },
};
const channel = {
  id: '12',
  guild: { id: '2' },
  type: 0,
  name: 'ℹ️・uber-eats-info',
  messages: { fetch: async (arg) => (arg === msg.id ? msg : [msg]) },
};
const i = {
  options: { getChannel: () => null },
  user: { id: '3' },
  inGuild: () => true,
  guildId: '2',
  guild: {
    id: '2',
    channels: { fetch: async () => new Collection([[channel.id, channel]]) },
  },
  memberPermissions: { has: () => admin },
  showModal: (m) => (modal = m.toJSON()),
  deferReply: async () => {},
  editReply: (s) => s,
  fields: { getTextInputValue: () => 'New **info**' },
};
assert.equal(cmd.data.toJSON().name, 'edituberinfo');
await cmd.execute(i, null, client);
assert.equal(modal.custom_id, 'edit_uber_info:3');
admin = false;
await handlers[0].execute(i, client, ['3']);
assert.equal(count, 0);
admin = true;
await handlers[0].execute(i, client, ['3']);
await publishUberInfo(client, channel);
assert.equal(count, 2);
assert.equal(msg.embeds[0].description, 'New **info**');
await cmd.execute(i, null, client);
assert.equal(modal.components[0].components[0].value, 'New **info**');
db.clear();
const channels = await i.guild.channels.fetch();
channels.set('99', { ...channel, id: '99', messages: null });
i.guild.channels.fetch = async () => channels;
assert.match(await handlers[0].execute(i, client, ['3']), /channel option/);
i.options.getChannel = () => channel;
await cmd.execute(i, null, client);
assert.equal(modal.custom_id, 'edit_uber_info:3:12');
channel.name = 'custom-name';
await handlers[0].execute(i, client, ['3', '12']);
await handlers[0].execute(i, client, ['3']);
assert.equal(count, 4);
assert.match(
  await handlers[0].execute(i, client, ['3', 'deleted']),
  /channel option/,
);
console.log('Editor checks passed');
