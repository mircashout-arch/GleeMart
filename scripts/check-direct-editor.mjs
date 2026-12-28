import assert from 'node:assert/strict';
import { Embed } from 'discord.js';
import cmd from '../src/commands/Ticket/editdirectticket.js';
import handlers from '../src/interactions/modals/gleemart/editDirectTicket.js';
import { panelKey } from '../src/services/gleemart/directPanel.js';
const client = { user: { id: '1' }, db: new Map() };
let admin = true,
  modal,
  edits = 0;
const message = {
  author: client.user,
  url: 'https://discord.com/channels/2/3/4',
  embeds: [
    new Embed({
      title: 'Old',
      description: 'Old text',
      footer: { text: 'Old footer' },
    }),
  ],
  components: [{ components: [{ customId: 'create_ticket' }] }],
  edit: async (payload) => {
    assert.ok(!('components' in payload));
    edits++;
    message.embeds = payload.embeds.map((e) => new Embed(e));
  },
};
const fields = {
  title: 'Direct Eats',
  description: 'New **details**',
  footer: 'New footer',
};
const i = {
  inGuild: () => true,
  memberPermissions: { has: () => admin },
  user: { id: '5' },
  guildId: '2',
  guild: {
    channels: {
      fetch: async (id) => {
        assert.equal(id, '3');
        return {
          isTextBased: () => true,
          messages: {
            fetch: async (options) => {
              assert.deepEqual(options, { message: '4', force: true });
              return message;
            },
          },
        };
      },
    },
  },
  fields: { getTextInputValue: (key) => fields[key] },
  deferReply: async () => {},
  editReply: (s) => s,
  showModal: (m) => (modal = m.toJSON()),
};
assert.equal(cmd.data.toJSON().name, 'editdirectticket');
await cmd.execute(
  i,
  { ticketPanelChannelId: '3', ticketPanelMessageId: '4' },
  client,
);
assert.equal(modal.components[1].components[0].value, 'Old text');
const [name, ...args] = modal.custom_id.split(':');
assert.equal(name, handlers[0].name);
const save = () => handlers[0].execute(i, client, args);
admin = false;
await save();
assert.equal(edits, 0);
admin = true;
assert.ok((await save()).includes(message.url));
assert.equal(edits, 1);
assert.deepEqual(client.db.get(panelKey('2')), fields);
message.edit = async () => {};
fields.description = 'unsaved';
assert.match(await save(), /Could not verify/);
assert.equal(client.db.get(panelKey('2')).description, 'New **details**');
console.log('Ticket editor checks passed');
