import assert from 'node:assert/strict';
import { Collection, PermissionFlagsBits as P } from 'discord.js';
import {
  ensureDirectSuccess,
  postDirectSuccess,
} from '../src/services/gleemart/directSuccess.js';
const client = { user: { id: 'bot' }, db: new Map() };
const cache = new Collection([
  ['panel', { type: 0, name: '🎫・uber-eats-ticket', parentId: 'orders' }],
]);
const posts = [];
let created = 0;
const guild = {
  id: 'server',
  roles: {
    fetch: async () =>
      new Collection([['custy', { id: 'custy', name: 'Custy' }]]),
  },
  channels: {
    cache,
    fetch: async () => cache,
    create: async (options) => {
      created++;
      assert.equal(options.parent, 'orders');
      assert.ok(
        options.permissionOverwrites
          .find((r) => r.id === 'custy')
          .deny.includes(P.SendMessages),
      );
      const c = {
        ...options,
        id: 'success',
        send: async (p) => {
          posts.push(p);
          return { id: 'post' };
        },
      };
      cache.set(c.id, c);
      return c;
    },
  },
};
await Promise.all([
  ensureDirectSuccess(client, guild),
  ensureDirectSuccess(client, guild),
]);
assert.equal(created, 1);
const flow = {
  stage: 'order_placed',
  orderPlacedAt: new Date().toISOString(),
  finalTotal: 42,
  customerTotal: 21,
  trackingLink: 'private',
  userId: 'private',
  address: 'private',
};
const post = () => postDirectSuccess(client, guild, '123', flow);
await postDirectSuccess(client, guild, '123', {
  ...flow,
  stage: 'placing_order',
});
assert.equal(posts.length, 0);
await Promise.all([post(), post()]);
await post();
assert.equal(posts.length, 1);
assert.equal(posts[0].embeds[0].fields[2].value, '$21.00');
assert.ok(!JSON.stringify(posts).includes('private'));
console.log('Direct Eats success checks passed');
