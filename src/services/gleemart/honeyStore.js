import { pgConfig } from '../../config/database/postgres.js';
import { freshHoney } from './honeyLedger.js';

const key = guildId => `gleemart:${guildId}:honey-credits-v1`;
const table = pgConfig.tables.temp_data;

function poolFor(client) {
  if (client.db?.isDegraded?.() || !client.db?.db?.pool || !client.db.db.isAvailable()) {
    throw new Error('Persistent database unavailable. No Honey Credit changes were made.');
  }
  return client.db.db.pool;
}

export async function readHoney(client, guildId) {
  const result = await poolFor(client).query(`SELECT value FROM ${table} WHERE key = $1`, [key(guildId)]);
  return result.rows[0]?.value || freshHoney();
}

// The existing durable JSON table avoids a schema change. A row lock serializes
// all changes across processes and prevents concurrent redemptions from overspending.
export async function changeHoney(client, guildId, mutate) {
  const db = await poolFor(client).connect();
  try {
    await db.query('BEGIN');
    await db.query(`INSERT INTO ${table} (key, value, expires_at) VALUES ($1, $2, NULL) ON CONFLICT (key) DO NOTHING`,
      [key(guildId), JSON.stringify(freshHoney())]);
    const { rows } = await db.query(`SELECT value FROM ${table} WHERE key = $1 FOR UPDATE`, [key(guildId)]);
    const state = rows[0].value;
    const result = await mutate(state);
    await db.query(`UPDATE ${table} SET value = $2, expires_at = NULL WHERE key = $1`,
      [key(guildId), JSON.stringify(state)]);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}
