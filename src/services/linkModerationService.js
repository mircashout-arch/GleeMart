import { logEvent, EVENT_TYPES } from './loggingService.js';
import { logger } from '../utils/logger.js';

const STAFF_ROLE_NAME = /staff/i;
const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>()]+|(?<![@\w])(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>()]*)?/gi;
const GIF_HOSTS = new Set([
  'tenor.com',
  'www.tenor.com',
  'media.tenor.com',
  'giphy.com',
  'www.giphy.com',
  'media.giphy.com',
]);

function cleanUrl(candidate) {
  return candidate.replace(/[.,!?;:]+$/g, '').replace(/[)\]}]+$/g, '');
}

function isAllowedGifUrl(candidate) {
  try {
    const url = new URL(/^https?:\/\//i.test(candidate) ? candidate : `https://${candidate.replace(/^www\./i, 'www.')}`);
    const host = url.hostname.toLowerCase();
    if (GIF_HOSTS.has(host)) {
      if (/\.gif$/i.test(url.pathname)) return true;
      if ((host === 'tenor.com' || host === 'www.tenor.com') && /\/view\/[^/]+/i.test(url.pathname)) return true;
      if ((host === 'giphy.com' || host === 'www.giphy.com') && /\/gifs\/[^/]+/i.test(url.pathname)) return true;
      return false;
    }
    if (host === 'cdn.discordapp.com' || host === 'media.discordapp.net') {
      return /\.gif$/i.test(url.pathname);
    }
    return false;
  } catch {
    return false;
  }
}

function findNonGifLinks(content = '') {
  const matches = content.match(URL_PATTERN) || [];
  return matches.map(cleanUrl).filter((url) => url && !isAllowedGifUrl(url));
}

function getStaffBoundary(guild) {
  const staffRoles = guild.roles.cache.filter((role) => STAFF_ROLE_NAME.test(role.name));
  if (!staffRoles.size) return null;
  return Math.max(...staffRoles.map((role) => role.position));
}

function memberMayPostLinks(member, staffBoundary) {
  if (member.id === member.guild.ownerId) return true;
  const highestPosition = member.roles.highest?.position ?? 0;
  return highestPosition > staffBoundary;
}

export async function enforceLinkPolicy(message, client) {
  if (!message?.guild || message.author?.bot) return false;

  // Uber Eats customer group-order links are part of the ticket workflow.
  // They must be allowed through the global link filter so the Uber Eats
  // ticket handler can process Step 1. Only allow them when this is a valid
  // Uber Eats ticket waiting for the customer's group link.
  try {
    const { getTicketData } = await import('../utils/database.js');
    const ticketData = await getTicketData(message.guild.id, message.channel.id);
    const uberEatsFlow = ticketData?.uberEatsFlow;
    if (
      uberEatsFlow?.stage === 'awaiting_group_link' &&
      typeof message.content === 'string' &&
      /(?:https?:\/\/)?(?:www\.)?ubereats\.com\//i.test(message.content)
    ) {
      return false;
    }
  } catch (error) {
    logger.warn('Could not check Uber Eats ticket link exception:', {
      guildId: message.guild.id,
      channelId: message.channel.id,
      error: error.message,
    });
  }

  const member = message.member || await message.guild.members.fetch(message.author.id).catch(() => null);
  if (!member) return false;

  const staffBoundary = getStaffBoundary(message.guild);
  if (staffBoundary === null) {
    logger.error('Link filter is not enforcing: no server role with "staff" in its name was found.', {
      guildId: message.guild.id,
    });
    return false;
  }

  if (memberMayPostLinks(member, staffBoundary)) return false;

  const blockedLinks = findNonGifLinks(message.content || '');
  if (!blockedLinks.length) return false;

  await message.delete().catch((error) => {
    logger.warn('Could not delete a message containing a prohibited link.', {
      guildId: message.guild.id,
      channelId: message.channel.id,
      messageId: message.id,
      error: error.message,
    });
  });

  const warning = await message.channel.send({
    content: `⚠️ <@${message.author.id}>, regular links aren't allowed here. GIF links from Tenor, Giphy, and Discord GIF attachments are allowed.`,
    allowedMentions: { users: [message.author.id] },
  }).catch(() => null);

  if (warning) {
    setTimeout(() => warning.delete().catch(() => {}), 8000).unref?.();
  }

  await logEvent({
    client,
    guildId: message.guild.id,
    eventType: EVENT_TYPES.MODERATION_WARN,
    data: {
      title: 'Link filter: prohibited link removed',
      description: 'A member below the staff role boundary posted a regular link. The message was deleted.',
      lines: [
        `**Member:** ${message.author.tag} (${message.author.id})`,
        `**Channel:** ${message.channel}`,
        `**Detected link(s):** ${blockedLinks.slice(0, 3).join(', ').slice(0, 900)}`,
        `**Message ID:** ${message.id}`,
      ],
      userId: message.author.id,
      channelId: message.channel.id,
    },
  });

  logger.warn('Prohibited link removed by GleeMart link filter.', {
    guildId: message.guild.id,
    channelId: message.channel.id,
    userId: message.author.id,
    messageId: message.id,
    blockedLinks,
  });

  return true;
}
