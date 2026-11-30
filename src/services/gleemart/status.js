import { STATUS } from './config.js';
import { getState, updateState } from './state.js';
import { logger } from '../../utils/logger.js';

export async function setServiceStatus(client, guild, key) {
  const def = STATUS[key];
  if (!def) throw new Error('Unknown status');
  const state = await getState(client, guild.id);
  const ch = state.channels.status && await guild.channels.fetch(state.channels.status).catch(() => null);
  if (!ch) throw new Error('Service status channel is not set up. Run /gleemart setup first.');
  await updateState(client, guild.id, (s) => { s.status = key; });
  if (ch.name !== def.name) await ch.setName(def.name, 'GleeMart service status');
  return def;
}

/** Re-apply the persisted status after a restart. */
export async function restoreServiceStatuses(client) {
  for (const guild of client.guilds.cache.values()) {
    try {
      const state = await getState(client, guild.id);
      if (!state.channels.status) continue;
      await setServiceStatus(client, guild, state.status);
    } catch (e) {
      logger.warn(`Service status restore failed for ${guild.id}: ${e.message}`);
    }
  }
}
