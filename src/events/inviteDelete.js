import { Events } from 'discord.js';
import { rememberInvite } from '../services/gleemart/honeyTracking.js';
import { logger } from '../utils/logger.js';

export default {
  name: Events.InviteDelete,
  async execute(invite) { await rememberInvite(invite, true).catch(e => logger.warn('Honey invite delete: ' + e.message)); },
};
