import { Events } from 'discord.js';
import { logger } from '../utils/logger.js';
import { getLevelingConfig, getUserLevelData } from '../services/leveling/leveling.js';
import { addXp } from '../services/leveling/xpSystem.js';
import { checkRateLimit } from '../utils/rateLimiter.js';
import { parsePrefixCommand } from '../utils/prefixParser.js';
import { supportsPrefixExecution, executePrefixCommand, resolvePrefixAccessKey } from '../utils/messageAdapter.js';
import { resolveCommandAlias, resolveSubcommandAlias } from '../config/commands/commandAliases.js';
import { getPrefixRestriction } from '../config/commands/prefixRestrictions.js';
import { getGuildConfig } from '../services/config/guildConfig.js';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { getCommandPrefix, getBotMessage, isBotOwner, isCommandCategoryEnabled, isMaintenanceMode } from '../config/bot.js';
import { enforceAbuseProtection, formatCooldownDuration } from '../utils/abuseProtection.js';
import { createEmbed } from '../utils/embeds.js';
import { getTicketData, saveTicketData } from '../utils/database.js';
import { handleProofMessage } from '../services/gleemart/vouches.js';
import { isCommandEnabled } from '../services/commandAccessService.js';
import { enforceLinkPolicy } from '../services/linkModerationService.js';
import {
  buildUberEatsFlowEmbed,
  buildPaymentResultEmbed,
  buildStaffReviewEmbed,
  buildStaffCheckoutReviewEmbed,
  buildGroupLinkReceivedEmbed,
  buildStaffReviewButtons,
  buildUnlockButtons,
  extractCheckoutDetailsFromOcr,
  buildRetryScreenshotEmbed,
  ocrImageUrl,
  extractFinalTotalFromOcr,
} from '../utils/uberEatsFlow.js';
import {
  getCountingGameConfig,
  saveCountingGameConfig,
  isValidCountingMessage,
  recordCorrectCount,
} from '../services/countingGameService.js';

const MESSAGE_XP_RATE_LIMIT_ATTEMPTS = 12;
const MESSAGE_XP_RATE_LIMIT_WINDOW_MS = 10000;

export default {
  name: Events.MessageCreate,
  async execute(message, client) {
    try {
      if (message.author.bot || !message.guild) return;

      logger.debug(`Message received from ${message.author.tag}: ${message.content}`);

      // Handle Uber Eats checkout screenshots before generic message middleware.
      // The screenshot is the customer-facing trigger and must not be swallowed
      // by link moderation or another message handler first.
      const uberEatsFlowProcessed = await handleUberEatsCheckoutFlow(message);
      if (uberEatsFlowProcessed) return;

      const linkModerationProcessed = await enforceLinkPolicy(message, client);
      if (linkModerationProcessed) return;

      const gleeMartProofProcessed = await handleProofMessage(message, client);
      if (gleeMartProofProcessed) return;

      const countingProcessed = await handleCountingGame(message, client);
      if (countingProcessed) {
        return;
      }

      await handlePrefixCommand(message, client);

      await handleLeveling(message, client);
    } catch (error) {
      logger.error('Error in messageCreate event:', error);
    }
  }
};

async function handlePrefixCommand(message, client) {
  try {
    const guildConfig = await getGuildConfig(client, message.guild.id);
    const prefix = guildConfig?.prefix || getCommandPrefix();
    const parsed = parsePrefixCommand(message.content, prefix);
    
    if (!parsed) {
      return; 
    }

    let { commandName, args } = parsed;
    const musicPrefixShortcut = commandName.toLowerCase();
    const MUSIC_PREFIX_SHORTCUTS = new Set(['leave', 'pause', 'resume', 'skip', 'stop', 'volume']);
    if (MUSIC_PREFIX_SHORTCUTS.has(musicPrefixShortcut)) {
      commandName = 'music';
      args = [musicPrefixShortcut, ...args];
    }

    logger.info(`Prefix command detected: ${commandName}, args: ${args.join(', ')}`);

    const resolvedCommandName = resolveCommandAlias(commandName);
    logger.info(`Resolved command name: ${resolvedCommandName}`);
    const command = client.commands.get(resolvedCommandName);

    if (!command) {
      logger.warn(`Command not found: ${resolvedCommandName}`);
      return; 
    }

    if (isMaintenanceMode() && !isBotOwner(message.author.id)) {
      await message.channel.send({
        embeds: [createEmbed({
          title: 'Maintenance Mode',
          description: getBotMessage('maintenanceMode'),
          color: 'warning',
        })],
      }).catch(() => {});
      return;
    }

    if (!isCommandCategoryEnabled(command.category)) {
      await message.channel.send({
        embeds: [createEmbed({
          title: 'Feature Disabled',
          description: getBotMessage('commandDisabled'),
          color: 'error',
        })],
      }).catch(() => {});
      return;
    }

    const restriction = getPrefixRestriction(command, args, resolveSubcommandAlias);
    if (!supportsPrefixExecution(command) || restriction.blocked) {
      if (restriction.blocked && restriction.reason) {
        const embed = createEmbed({
          title: 'Slash Command Only',
          description: `${restriction.reason}\nUse `/${resolvedCommandName}` instead.`,
          color: 'info',
        });
        await message.channel.send({ embeds: [embed] }).catch(() => {});
      }
      return;
    }

    if (!(await isCommandEnabled(client, message.guild.id, resolvePrefixAccessKey(command.data, args), command.category))) {
      const embed = createEmbed({
        title: 'Command Disabled',
        description: 'This command has been disabled for this server.',
        color: 'error',
      });
      await message.channel.send({ embeds: [embed] }).catch(() => {});
      return;
    }

    const mockInteractionForProtection = {
      guildId: message.guild.id,
      user: message.author,
    };
    const abuseProtection = await enforceAbuseProtection(
      mockInteractionForProtection,
      command,
      resolvedCommandName,
    );
    if (!abuseProtection.allowed) {
      const formattedCooldown = formatCooldownDuration(abuseProtection.remainingMs);
      const embed = createEmbed({
        title: 'Command Cooldown',
        description: `This command is on cooldown. Please wait ${formattedCooldown} before trying again.`,
        color: 'error',
      });
      await message.channel.send({ embeds: [embed] }).catch(() => {});
      return;
    }

    logger.info(`Executing prefix command: ${prefix}${commandName} (resolved to ${resolvedCommandName}) by ${message.author.tag}`);
    
    await executePrefixCommand(command, message, args, client, prefix, guildConfig);
  } catch (error) {
    logger.error('Error handling prefix command:', error);
  }
}

async function handleCountingGame(message, client) {
  try {
    const config = await getCountingGameConfig(client, message.guild.id);
    if (!config.enabled || !config.channelId || message.channel.id !== config.channelId) {
      return false;
    }

    const content = message.content.trim();
    const validCount = isValidCountingMessage(content, config);
    const invalidAttempt = !validCount || message.author.id === config.lastUserId;

    if (invalidAttempt) {
      await message.delete().catch(() => {});
      await saveCountingGameConfig(client, message.guild.id, {
        ...config,
        nextNumber: 1,
        lastUserId: null,
        currentStreak: 0,
      });

      const failureMessage = await message.channel.send(`❌ Count broken by <@${message.author.id}>. The sequence has been reset to **1**.`);
      setTimeout(() => {
        failureMessage.delete().catch(() => {});
      }, 10000);

      return true;
    }

    await recordCorrectCount(client, message.guild.id, message.author.id);
    return true;
  } catch (error) {
    logger.error('Error handling counting game:', error);
    return false;
  }
}

async function handleLeveling(message, client) {
  try {
    const rateLimitKey = `xp-event:${message.guild.id}:${message.author.id}`;
    const canProcess = await checkRateLimit(rateLimitKey, MESSAGE_XP_RATE_LIMIT_ATTEMPTS, MESSAGE_XP_RATE_LIMIT_WINDOW_MS);
    if (!canProcess) {
      return;
    }

    const levelingConfig = await getLevelingConfig(client, message.guild.id);
    
    if (!levelingConfig?.enabled) {
      return;
    }

    if (levelingConfig.ignoredChannels?.includes(message.channel.id)) {
      return;
    }

    if (levelingConfig.ignoredRoles?.length > 0) {
      const member = await message.guild.members.fetch(message.author.id).catch(() => {
        return null;
      });
      if (member && member.roles.cache.some(role => levelingConfig.ignoredRoles.includes(role.id))) {
        return;
      }
    }

    if (levelingConfig.blacklistedUsers?.includes(message.author.id)) {
      return;
    }

    if (!message.content || message.content.trim().length === 0) {
      return;
    }

    const userData = await getUserLevelData(client, message.guild.id, message.author.id);

    const cooldownTime = levelingConfig.xpCooldown || 60;
    const now = Date.now();
    const timeSinceLastMessage = now - (userData.lastMessage || 0);

    if (timeSinceLastMessage < cooldownTime * 1000) {
      return;
    }

    const minXP = levelingConfig.xpRange?.min || levelingConfig.xpPerMessage?.min || 15;
    const maxXP = levelingConfig.xpRange?.max || levelingConfig.xpPerMessage?.max || 25;

    const safeMinXP = Math.max(1, minXP);
    const safeMaxXP = Math.max(safeMinXP, maxXP);

    const xpToGive = Math.floor(Math.random() * (safeMaxXP - safeMinXP + 1)) + safeMinXP;

    let finalXP = xpToGive;
    if (levelingConfig.xpMultiplier && levelingConfig.xpMultiplier > 1) {
      finalXP = Math.floor(finalXP * levelingConfig.xpMultiplier);
    }

    const result = await addXp(client, message.guild, message.member, finalXP);

    if (result?.leveledUp) {
      logger.info(
        `${message.author.tag} leveled up to level ${result.level} in ${message.guild.name}`
      );
    }
  } catch (error) {
    logger.error('Error handling leveling for message:', error);
  }
}
async function handleUberEatsCheckoutFlow(message) {
  try {
    // Only an actual image attachment can trigger this flow. Check the
    // attachment before doing any database work so unrelated middleware
    // cannot silently block the customer-facing transition.
    const imageAttachment = [...message.attachments.values()].find((attachment) => {
      const contentType = String(attachment.contentType || '').toLowerCase();
      const name = String(attachment.name || '').toLowerCase();
      return contentType.startsWith('image/')
        || /\.(png|jpe?g|webp|gif|heic|heif|bmp)$/i.test(name);
    });
    if (!imageAttachment) return false;

    const ticketData = await getTicketData(message.guild.id, message.channel.id).catch((error) => {
      logger.warn('Could not load ticket data before Uber Eats screenshot handling:', {
        error: error.message,
        guildId: message.guild.id,
        channelId: message.channel.id,
      });
      return null;
    });

    // Normal path: use the saved ticket owner. Fallback path: older/broken
    // ticket records can still be identified by the customer's individual
    // channel permission overwrite, preventing a missing database row from
    // silently dropping the screenshot.
    let isTicketOwner = Boolean(
      ticketData?.userId
      && String(ticketData.userId) === String(message.author.id)
    );

    if (!isTicketOwner && message.channel.parent?.name) {
      const parentName = message.channel.parent.name
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
      const isUberEatsCategory = parentName === 'ubereats';

      if (isUberEatsCategory) {
        const memberOverwrite = message.channel.permissionOverwrites.cache.get(message.author.id);
        isTicketOwner = Boolean(
          memberOverwrite
          && memberOverwrite.allow.has('ViewChannel')
          && memberOverwrite.allow.has('SendMessages')
        );
      }
    }

    if (!isTicketOwner) return false;

    const flow = ticketData?.uberEatsFlow || {};

    logger.info('Uber Eats checkout screenshot received:', {
      guildId: message.guild.id,
      channelId: message.channel.id,
      userId: message.author.id,
      ticketOwnerId: ticketData.userId,
      hasUberEatsFlow: Boolean(ticketData.uberEatsFlow),
      flowStage: flow.stage || null,
      attachmentId: imageAttachment.id,
      attachmentName: imageAttachment.name || null,
      attachmentContentType: imageAttachment.contentType || null,
    });

    // Re-post the customer's screenshot first. If the bot cannot re-upload
    // the attachment, fall back to the original Discord CDN URL. Neither
    // failure is allowed to block the next-step message.
    try {
      await message.channel.send({
        files: [{
          attachment: imageAttachment.url,
          name: imageAttachment.name || 'uber-eats-checkout.png',
        }],
      });
    } catch (attachmentError) {
      logger.warn('Could not re-upload Uber Eats checkout screenshot; using image embed fallback:', {
        error: attachmentError.message,
        guildId: message.guild.id,
        channelId: message.channel.id,
      });

      await message.channel.send({
        embeds: [{
          image: { url: imageAttachment.url },
        }],
      }).catch((embedError) => {
        logger.warn('Could not post Uber Eats screenshot embed fallback:', {
          error: embedError.message,
          guildId: message.guild.id,
          channelId: message.channel.id,
        });
      });
    }

    const checkoutDetails = {
      restaurant: flow.restaurantName || 'See checkout screenshot',
      address: flow.deliveryAddress || 'See checkout screenshot',
      phone: flow.phone && flow.phone !== 'Not provided' ? flow.phone : 'N/A',
    };

    // This customer-facing transition is independent of screenshot re-upload,
    // OCR, and database persistence.
    await message.channel.send({
      embeds: [buildGroupLinkReceivedEmbed(message.guild, flow.groupLink, {
        ...checkoutDetails,
        customerMention: '<@' + ticketData.userId + '>',
      })],
      components: buildUnlockButtons(),
    });

    // OCR is only used to calculate the final Total for the later staff
    // pricing step. OCR failure must never block the customer transition.
    let ocrText = '';
    let extracted = null;
    try {
      ocrText = await ocrImageUrl(imageAttachment.url);
      extracted = extractFinalTotalFromOcr(ocrText);
    } catch (ocrError) {
      logger.warn('Uber Eats checkout OCR failed:', {
        error: ocrError.message,
        guildId: message.guild.id,
        channelId: message.channel.id,
      });
    }

    const ocrCheckoutDetails = extractCheckoutDetailsFromOcr(ocrText);
    const finalCheckoutDetails = {
      restaurant: flow.restaurantName || ocrCheckoutDetails.restaurant,
      address: flow.deliveryAddress || ocrCheckoutDetails.address,
      phone: flow.phone && flow.phone !== 'Not provided' ? flow.phone : ocrCheckoutDetails.phone,
    };
    const finalTotal = extracted?.amount || null;
    const customerTotal = finalTotal == null ? null : Math.round(finalTotal * 0.5 * 100) / 100;

    try {
      await saveTicketData(message.guild.id, message.channel.id, {
        ...ticketData,
        uberEatsFlow: {
          ...flow,
          stage: 'staff_review',
          screenshotUrl: imageAttachment.url,
          screenshotSubmittedAt: new Date().toISOString(),
          ...(finalTotal == null ? {} : {
            finalTotal,
            customerTotal,
            calculatedAt: new Date().toISOString(),
          }),
          checkoutDetails: finalCheckoutDetails,
        },
      });
    } catch (saveError) {
      logger.error('Could not save Uber Eats checkout screenshot state:', {
        error: saveError.message,
        guildId: message.guild.id,
        channelId: message.channel.id,
      });
    }

    await message.channel.send({
      embeds: [buildStaffReviewEmbed(message.guild, imageAttachment.url, {
        ...finalCheckoutDetails,
        groupLink: flow.groupLink,
        customerMention: '<@' + ticketData.userId + '>',
      })],
    });

    await message.channel.send({
      embeds: [buildStaffCheckoutReviewEmbed(message.guild, imageAttachment.url)],
      components: buildStaffReviewButtons(),
    });

    return true;
  } catch (error) {
    logger.error('Error handling Uber Eats checkout flow:', {
      error: error.message,
      stack: error.stack,
      guildId: message.guild?.id,
      channelId: message.channel?.id,
      userId: message.author?.id,
      attachmentCount: message.attachments?.size || 0,
    });
    return false;
  }
}
