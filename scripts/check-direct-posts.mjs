import assert from 'node:assert/strict';
import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} from 'discord.js';
import { refreshDirectEatsPosts } from '../src/services/gleemart/uberInfo.js';
const client = { user: { id: 'bot' }, db: new Map() };
const edits = [];
const info = {
  author: client.user,
  embeds: [
    new EmbedBuilder()
      .setTitle('🍔 Uber Eats')
      .setDescription('My Uber Eats rules'),
  ],
  components: [],
  edit: async (data) => edits.push(data),
};
const panel = {
  ...info,
  embeds: [
    new EmbedBuilder()
      .setAuthor({ name: 'GleeMart — Powered by Uber Eats' })
      .setDescription('Uber Eats group link'),
  ],
  components: [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Success)
        .setCustomId('create_ticket')
        .setLabel('Create Ticket'),
    ),
  ],
};
const messages = new Map([
  ['1', info],
  ['2', panel],
  ['3', { ...info, author: { id: 'other' } }],
]);
const channel = {
  type: 0,
  id: '4',
  name: 'uber-eats-info',
  messages: { fetch: async () => messages },
};
const guild = {
  id: '1281775484102774879',
  channels: { fetch: async () => new Map([['4', channel]]) },
};
for (let i = 0; i < 2; i++) await refreshDirectEatsPosts(client, guild, {});
assert.equal(edits.length, 2);
assert.equal(edits[0].embeds[0].description, 'My Direct Eats rules');
assert.equal(
  edits[1].embeds[0].author.name,
  'GleeMart — Powered by Direct Eats',
);
assert.equal(edits[1].components[0].components[0].custom_id, 'create_ticket');
assert.equal(channel.name, 'uber-eats-info');
console.log('Direct Eats post checks passed');
