import { getState } from './state.js';
import { getRole } from './common.js';
import { logger } from '../../utils/logger.js';

export async function syncBoosterRole(member) {
  if (!member?.guild || member.user.bot) return;
  const role = await getRole(member.guild, 'Boosters');
  if (!role) return;
  const boosting = Boolean(member.premiumSince);
  const has = member.roles.cache.has(role.id);
  if (boosting && !has) await member.roles.add(role, 'Server booster');
  else if (!boosting && has) await member.roles.remove(role, 'No longer boosting');
}

export async function syncAllBoosters(client, guild) {
  const state = await getState(client, guild.id);
  if (!state.roles.boosters) return;
  const members = await guild.members.fetch().catch(() => null);
  for (const m of members?.values() || []) {
    await syncBoosterRole(m).catch((e) => logger.warn(`Booster sync failed ${m.id}: ${e.message}`));
  }
}

export const isBooster = (member) => Boolean(member?.premiumSince)
  || member?.roles?.cache?.some((r) => r.name === 'Boosters');
