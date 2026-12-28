import { Events } from 'discord.js';
import { rememberInvite } from '../services/gleemart/honeyTracking.js';
import { logger } from '../utils/logger.js';

export default {
  name: Events.InviteCreate,
  async execute(invite) { await rememberInvite(invite).catch(e => logger.warn('Honey invite create: ' + e.message)); },
};
