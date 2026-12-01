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
    if (!message.attachments?.size) return false;

    const attachment = message.attachments.first();
    if (!attachment?.url) return false;

    // The database is useful for ownership/state, but it must never be the
    // only way to recognize this customer-facing screenshot step. A database
    // miss/timeout previously caused the message to fall through with no
    // response. The visible screenshot prompt in the ticket is the durable
    // Discord-side marker for this exact step.
    let ticketData = null;
    try {
      ticketData = await Promise.race([
        getTicketData(message.guild.id, message.channel.id),
        new Promise((resolve) => setTimeout(() => resolve(null), 1500)),
      ]);
    } catch (error) {
      logger.warn('Could not load ticket data before Uber Eats screenshot handling:', {
        error: error.message,
        guildId: message.guild.id,
        channelId: message.channel.id,
      });
    }

    const authorId = String(message.author.id);
    const ticketOwnerId = ticketData?.userId ? String(ticketData.userId) : null;
    const isTicketOwner = ticketOwnerId === authorId;

    // If the ticket record is unavailable, identify the flow from the actual
    // Uber Eats screenshot-instructions message that was posted immediately
    // before the customer upload. This is much safer than treating every
    // attachment in every ticket as an Uber Eats checkout screenshot.
    let hasUberEatsScreenshotPrompt = false;
    try {
      const recentMessages = await message.channel.messages.fetch({ limit: 12 });
      hasUberEatsScreenshotPrompt = recentMessages.some((candidate) =>
        candidate.author?.bot
        && candidate.id !== message.id
        && candidate.createdTimestamp < message.createdTimestamp
        && candidate.embeds?.some((embed) =>
          String(embed.title || '').trim() === '📝 Send a Picture of Your Totals'
        )
      );
    } catch (historyError) {
      logger.warn('Could not inspect recent ticket messages for Uber Eats screenshot prompt:', {
        error: historyError.message,
        guildId: message.guild.id,
        channelId: message.channel.id,
      });
    }

    // Existing saved ticket ownership is authoritative. If the DB is missing
    // or temporarily unavailable, the screenshot prompt + customer's channel
    // permission is the fallback identity check.
    let isUberEatsCustomerScreenshot = isTicketOwner;

    if (!isUberEatsCustomerScreenshot && hasUberEatsScreenshotPrompt) {
      const memberOverwrite = message.channel.permissionOverwrites.cache.get(message.author.id);
      const hasCustomerTicketPermissions = Boolean(
        memberOverwrite
        && memberOverwrite.allow.has('ViewChannel')
        && memberOverwrite.allow.has('SendMessages')
      );

      // The screenshot prompt is the strongest Discord-side proof that this
      // channel is currently waiting for an Uber Eats checkout screenshot.
      // Do NOT require the parent category name here. The real server uses
      // ticket channels whose category/channel naming can vary, and that
      // category-name requirement was allowing the exact screenshot in the
      // customer's ticket to fall through with no response.
      isUberEatsCustomerScreenshot = hasCustomerTicketPermissions;
    }

    if (!isUberEatsCustomerScreenshot) return false;

    const flow = ticketData?.uberEatsFlow || {};
    const customerMention = '<@' + authorId + '>';

    logger.info('Uber Eats checkout screenshot received:', {
      guildId: message.guild.id,
      channelId: message.channel.id,
      userId: authorId,
      ticketOwnerId,
      hasUberEatsFlow: Boolean(ticketData?.uberEatsFlow),
      flowStage: flow.stage || null,
      usedPromptFallback: !isTicketOwner && hasUberEatsScreenshotPrompt,
      attachmentId: attachment.id || null,
      attachmentName: attachment.name || null,
      attachmentContentType: attachment.contentType || null,
    });

    // The reference layout puts the customer's screenshot ABOVE the next-step
    // message. Repost it first, but never let a repost failure prevent the
    // actual unlock instruction from being sent.
    try {
      await message.channel.send({
        files: [{
          attachment: attachment.url,
          name: attachment.name || 'uber-eats-checkout.png',
        }],
      });
    } catch (attachmentError) {
      logger.warn('Could not re-upload Uber Eats checkout screenshot; using image embed fallback:', {
        error: attachmentError.message,
        guildId: message.guild.id,
        channelId: message.channel.id,
      });

      await message.channel.send({
        embeds: [{ image: { url: attachment.url } }],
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

    // Send the customer-facing next step immediately after the screenshot.
    // Do not wait for OCR or a database write. If the rich embed cannot be
    // constructed/sent, use a plain-text/button fallback so the customer can
    // never be left with "nothing happens".
    try {
      await message.channel.send({
        embeds: [buildGroupLinkReceivedEmbed(message.guild, flow.groupLink, {
          ...checkoutDetails,
          customerMention,
        })],
        components: buildUnlockButtons(),
      });
    } catch (nextStepError) {
      logger.error('Uber Eats unlock step embed failed; sending plain fallback:', {
        error: nextStepError.message,
        guildId: message.guild.id,
        channelId: message.channel.id,
      });

      try {
        await message.channel.send({
          content: [
            '✅ **Unlock Your Group Order**',
            '',
            '**Step 3 of 6 · Cart & Checkout Total**',
            '',
            '**Screenshot saved. One last step:**',
            '1. Return to your Uber Eats group order and unlock it.',
            '2. Come back here and press **I Unlocked My Group Order**.',
            '',
            'Keep the group unlocked. Staff reviews your cart next.',
          ].join('\n'),
          components: buildUnlockButtons(),
        });
      } catch (fallbackError) {
        logger.error('Uber Eats unlock step fallback also failed:', {
          error: fallbackError.message,
          guildId: message.guild.id,
          channelId: message.channel.id,
        });
      }
    }

    // OCR is only used to calculate the final Total for later staff pricing.
    // It is intentionally after the customer-facing transition.
    let ocrText = '';
    let extracted = null;
    try {
      ocrText = await ocrImageUrl(attachment.url);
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

    if (ticketData) {
      try {
        await saveTicketData(message.guild.id, message.channel.id, {
          ...ticketData,
          uberEatsFlow: {
            ...flow,
            stage: 'awaiting_unlock',
            screenshotUrl: attachment.url,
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
    }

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