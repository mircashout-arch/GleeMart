import { logger } from '../../utils/logger.js';

export const BOOSTER_ROLE_ID = '1576785008872657028';
export const LEGACY_BOOSTER_ROLE_ID = '1284454953502376048';

export async function syncBoosterRole(member) {
  if (!member?.guild || member.user.bot) return;
  const role = await member.guild.roles.fetch(BOOSTER_ROLE_ID);
  if (!role || role.managed || !role.editable) throw new Error('Configured Booster role is missing or cannot be managed');
  const boosting = Boolean(member.premiumSince);
  const has = member.roles.cache.has(role.id);
  if (boosting && !has) await member.roles.add(role, 'Server booster');
  else if (!boosting && has) await member.roles.remove(role, 'No longer boosting');
  // Never remove the legacy VIP role without proof that it was granted for boosting.
  // Discord-managed subscription roles cannot be removed by a bot.
}

export async function syncAllBoosters(client, guild) {
  const members = await guild.members.fetch();
  for (const m of members.values()) {
    if (!m.premiumSince && !m.roles.cache.has(BOOSTER_ROLE_ID)) continue;
    await syncBoosterRole(m).catch(e => logger.warn(`Booster sync failed ${m.id}: ${e.message}`));
  }
}

export const isBooster = member => Boolean(member?.premiumSince)
  || Boolean(member?.roles?.cache?.has(BOOSTER_ROLE_ID));
