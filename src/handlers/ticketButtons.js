import { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, AttachmentBuilder, MessageFlags } from 'discord.js';
import { createEmbed, successEmbed } from '../utils/embeds.js';
import { createTicket, closeTicket, claimTicket, updateTicketPriority } from '../services/ticket.js';
import { getTicketData, saveTicketData } from '../utils/database.js';
import { getState, updateState } from '../services/gleemart/state.js';
import { getGmChannel } from '../services/gleemart/common.js';
import { getGuildConfig } from '../services/config/guildConfig.js';
import { logTicketEvent, logUberEatsGroupLink } from '../utils/ticket/ticketLogging.js';
import { logger } from '../utils/logger.js';
import { InteractionHelper } from '../utils/interactionHelper.js';
import { checkRateLimit } from '../utils/rateLimiter.js';
import { replyUserError, ErrorTypes, handleInteractionError, createError } from '../utils/errorHandler.js';
import { getTicketPermissionContext } from '../utils/ticket/ticketPermissions.js';
import {
  buildGroupLinkReceivedEmbed,
  buildUnlockButtons,
  buildUnlockHelpEmbed,
  buildScreenshotPromptEmbed,
  buildScreenshotButtons,
  buildReviewHelpEmbed,
  buildStaffReviewEmbed,
  buildStaffReviewButtons,
  buildUberEatsFlowEmbed,
  buildRetryScreenshotEmbed,
  buildUberEatsPaymentConfirmationButtons,
  buildUberEatsHourWaitButtons,
  buildUberEatsOrderPlacedButtons,
  buildUberEatsOrderPlacedEmbed,
  buildUberEatsPlacingOrderEmbed,
  buildUberEatsProofEmbed,
  buildUberEatsReviewEmbed,
} from '../utils/uberEatsFlow.js';

function escapeHtml(text) {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

async function ensureGuildContext(interaction) {
  if (interaction.inGuild()) {
    return true;
  }

  if (!interaction.replied && !interaction.deferred) {
    await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'This action can only be used in a server.' });
  }

  return false;
}

async function assertTicketPermission(interaction, client, actionLabel, options = {}, timeoutMs = 2500) {
  const { allowTicketCreator = false } = options;

  let context;
  try {
    const contextPromise = getTicketPermissionContext({ client, interaction });
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Timeout')), timeoutMs)
    );
    context = await Promise.race([contextPromise, timeoutPromise]);
  } catch (error) {
    if (error.message === 'Timeout') {
      throw createError(
        'Ticket permission timeout',
        ErrorTypes.RATE_LIMIT,
        'The permission check took too long. Please try again.'
      );
    }
    throw createError(
      'Ticket permission check failed',
      ErrorTypes.UNKNOWN,
      `Failed to check permissions: ${error.message}`
    );
  }

  if (!context.ticketData) {
    throw createError(
      'Not a ticket channel',
      ErrorTypes.VALIDATION,
      'This action can only be used in a valid ticket channel.'
    );
  }

  const allowed = allowTicketCreator ? context.canCloseTicket : context.canManageTicket;
  if (!allowed) {
    const permissionMessage = allowTicketCreator
      ? 'You must have **Manage Channels**, the configured **Ticket Staff Role**, or be the **ticket creator**.'
      : 'You must have **Manage Channels** or the configured **Ticket Staff Role**.';
    throw createError(
      'Ticket permission denied',
      ErrorTypes.PERMISSION,
      `${permissionMessage}\n\nYou cannot ${actionLabel}.`
    );
  }

  return context;
}

async function ensureTicketPermission(interaction, client, actionLabel, options = {}) {
  const { allowTicketCreator = false } = options;

  const context = await getTicketPermissionContext({ client, interaction });

  if (!context.ticketData) {
    await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'This action can only be used in a valid ticket channel.' });
    return null;
  }

  const allowed = allowTicketCreator ? context.canCloseTicket : context.canManageTicket;
  if (!allowed) {
    const permissionMessage = allowTicketCreator
      ? 'You must have **Manage Channels**, the configured **Ticket Staff Role**, or be the **ticket creator**.'
      : 'You must have **Manage Channels** or the configured **Ticket Staff Role**.';

    await replyUserError(interaction, { type: ErrorTypes.PERMISSION, message: `${permissionMessage}\n\nYou cannot ${actionLabel}.` });
    return null;
  }

  return context;
}


async function assertUberEatsCustomer(interaction, client, actionLabel) {
  const context = await getTicketPermissionContext({ client, interaction });
  if (!context.ticketData || String(context.ticketData.userId) !== String(interaction.user.id)) {
    throw createError(
      'Uber Eats customer permission denied',
      ErrorTypes.PERMISSION,
      `Only the customer who opened this ticket can ${actionLabel}.`,
    );
  }
  return context;
}

const createTicketHandler = {
  name: 'create_ticket',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      // interactionCreate.js has already performed the single acknowledgement
      // for create_ticket. Do not route this response through InteractionHelper /
      // ResponseCoordinator again: that layer can treat the deferred interaction
      // as already handled and leave the user on Discord's "thinking" state.
      await interaction.editReply({
        content: '⏳ **Creating your GleeMart Uber Eats ticket...**',
      });

      const rateLimitKey = `${interaction.user.id}:create_ticket`;
      const allowed = await checkRateLimit(rateLimitKey, 3, 60000);
      if (!allowed) {
        await replyUserError(interaction, {
          type: ErrorTypes.RATE_LIMIT,
          message: 'You are creating tickets too quickly. Please wait a minute and try again.',
        });
        return;
      }

      const config = await getGuildConfig(client, interaction.guildId);
      const openerRoleId = config.ticketOpenerRoleId;
      if (openerRoleId && !interaction.member?.roles?.cache?.has(openerRoleId)) {
        return await interaction.editReply({
          content: `You need the <@&${openerRoleId}> role to open a ticket.`,
        });
      }

      const maxTicketsPerUser = config.maxTicketsPerUser || 3;
      const { getUserTicketCount } = await import('../services/ticket.js');
      const currentTicketCount = await getUserTicketCount(interaction.guildId, interaction.user.id, interaction.guild);

      if (currentTicketCount >= maxTicketsPerUser) {
        return await interaction.editReply({
          content: `You have reached the maximum number of open tickets (${maxTicketsPerUser}).\n\nPlease close your existing tickets before creating a new one.\n\n**Current Tickets:** ${currentTicketCount}/${maxTicketsPerUser}`,
        });
      }

      const { createTicket } = await import('../services/ticket.js');

      // Uber Eats tickets must always be created inside the existing Uber Eats category.
      // Do not change the existing Uber Eats ticket channel, panel, log, or group-link channel.
      const uberEatsCategory = interaction.guild.channels.cache.find((channel) =>
        channel.type === 4 && channel.name.toLowerCase() === '🍔 uber eats'
      );
      const uberEatsCategoryId = uberEatsCategory?.id || config.ticketCategoryId;

      await createTicket(
        interaction.guild,
        interaction.member,
        uberEatsCategoryId,
        'Uber Eats delivery order',
      );

      await interaction.editReply({
        content: '✅ Your GleeMart Uber Eats delivery ticket has been opened.',
      });
    } catch (error) {
      logger.error('Error creating ticket:', error);

      // The interaction is already acknowledged by this point, so the old
      // "only reply if not deferred" branch could leave Discord stuck on
      // "GleeMart is thinking" whenever ticket creation failed or timed out.
      await handleInteractionError(interaction, error, {
        type: 'button',
        customId: interaction.customId,
        handler: 'create_ticket',
      });
    }
  },
};
const createTicketModalHandler = {
  name: 'create_ticket_modal',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      
      const reason = interaction.fields.getTextInputValue('reason');
      const config = await getGuildConfig(client, interaction.guildId);
      const categoryId = config.ticketCategoryId || null;
      
      const { channel } = await createTicket(
        interaction.guild,
        interaction.member,
        categoryId,
        reason
      );
      await interaction.editReply({
        embeds: [successEmbed(
          'Ticket Created',
          `Your ticket has been created in ${channel}!`
        )]
      });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', handler: 'ticket', customId: interaction.customId });
    }
  }
};

const closeTicketHandler = {
  name: 'ticket_close',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      // Do not perform a database permission lookup before showModal().
      // Discord requires the button interaction to be acknowledged within ~3 seconds,
      // and the permission check is performed again on modal submission.
      const modal = new ModalBuilder()
        .setCustomId('ticket_close_modal')
        .setTitle('Close Ticket');

      const reasonInput = new TextInputBuilder()
        .setCustomId('reason')
        .setLabel('Reason for closing (optional)')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('Add an optional reason for closing this ticket...')
        .setRequired(false)
        .setMaxLength(1000);

      const actionRow = new ActionRowBuilder().addComponents(reasonInput);
      modal.addComponents(actionRow);

      await interaction.showModal(modal);
    } catch (error) {
      logger.error('Error closing ticket:', error);

      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'Could not open ticket close form.' });
      }
    }
  }
};

const uberEatsGroupLinkModalHandler = {
  name: 'ubereats_group_link_modal',
  async execute(interaction) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      // A modal submission must be acknowledged immediately. The group-link
      // flow can perform database writes and create/find the staff log channel,
      // which can exceed Discord's interaction acknowledgement window.
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const ticketData = await getTicketData(interaction.guildId, interaction.channelId);
      if (!ticketData) {
        return await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'This is not a ticket channel.' });
      }

      const groupLink = interaction.fields.getTextInputValue('group_link')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .trim()
        .replace(/^<|>$/g, '');

      let parsedGroupLink;
      try {
        const normalizedGroupLink =
          groupLink.toLowerCase().startsWith('http://') || groupLink.toLowerCase().startsWith('https://')
            ? groupLink
            : `https://${groupLink}`;
        parsedGroupLink = new URL(normalizedGroupLink);
      } catch {
        parsedGroupLink = null;
      }

      const hostname = parsedGroupLink?.hostname?.toLowerCase() || '';
      const pathname = parsedGroupLink?.pathname?.toLowerCase() || '';
      const isUberEatsHost =
        hostname === 'ubereats.com' ||
        hostname.endsWith('.ubereats.com') ||
        hostname === 'eats.uber.com';
      const isGroupOrderPath =
        pathname.startsWith('/group-order/') ||
        pathname.startsWith('/group-orders/');
      const isEatsUberJoinPath =
        hostname === 'eats.uber.com' &&
        /^\/group-orders\/[^/]+\/join\/?$/.test(pathname);

      if (
        !parsedGroupLink ||
        parsedGroupLink.protocol !== 'https:' ||
        !isUberEatsHost ||
        (!isGroupOrderPath && !isEatsUberJoinPath)
      ) {
        return await replyUserError(interaction, {
          type: ErrorTypes.VALIDATION,
          message: 'Please send a valid Uber Eats group-order invite link.',
        });
      }

      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...ticketData,
        uberEatsFlow: {
          ...(ticketData.uberEatsFlow || {}),
          stage: 'awaiting_screenshot',
          groupLink,
          groupLinkSubmittedAt: new Date().toISOString(),
        },
      });

      const ticketNumber =
        ticketData.ticketNumber ||
        interaction.channel.name.match(/(?:ticket-)?(\d+)$/i)?.[1] ||
        ticketData.id;

      await logUberEatsGroupLink({
        client: interaction.client,
        guildId: interaction.guildId,
        event: {
          type: 'ubereats_group_link',
          ticketId: interaction.channelId,
          ticketNumber,
          userId: interaction.user.id,
          executorId: interaction.user.id,
          metadata: { groupLink, submittedAt: new Date().toISOString() },
        },
      });

      await interaction.editReply({
        embeds: [buildGroupLinkReceivedEmbed(interaction.guild, groupLink)],
        components: buildScreenshotButtons(),
      });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'modal', handler: 'ubereats_group_link' });
    }
  },
};

const uberEatsGroupUnlockHandler = {
  name: 'ubereats_group_unlock',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertUberEatsCustomer(interaction, client, 'confirm that you unlocked the group order');
      if (context.ticketData.uberEatsFlow?.stage !== 'awaiting_unlock') {
        return await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'The group-order unlock step is not currently waiting for confirmation.' });
      }

      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...context.ticketData,
        uberEatsFlow: {
          ...(context.ticketData.uberEatsFlow || {}),
          stage: 'awaiting_screenshot',
          unlockedAt: new Date().toISOString(),
        },
      });

      await interaction.channel.send({
        embeds: [buildScreenshotPromptEmbed(interaction.guild)],
        components: buildScreenshotButtons(),
      });
      await interaction.editReply({ content: 'Group order unlock confirmed.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_group_unlock' });
    }
  },
};

const uberEatsGroupUnlockHelpHandler = {
  name: 'ubereats_group_unlock_help',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await assertUberEatsCustomer(interaction, client, 'view help for this step');
      await interaction.channel.send({ embeds: [buildUnlockHelpEmbed(interaction.guild)] });
      await interaction.editReply({ content: 'Help posted in this ticket.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_group_unlock_help' });
    }
  },
};

const uberEatsReviewHelpHandler = {
  name: 'ubereats_review_help',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await assertUberEatsCustomer(interaction, client, 'view help for this step');
      await interaction.channel.send({ embeds: [buildReviewHelpEmbed(interaction.guild)] });
      await interaction.editReply({ content: 'Help posted in this ticket.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_review_help' });
    }
  },
};

const uberEatsStaffVerifyHandler = {
  name: 'ubereats_staff_verify',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertTicketPermission(interaction, client, 'verify cart details', {}, 5000);
      const flow = context.ticketData.uberEatsFlow || {};
      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...context.ticketData,
        uberEatsFlow: { ...flow, stage: 'verified', cartVerifiedAt: new Date().toISOString(), cartVerifiedBy: interaction.user.id },
      });
      await interaction.channel.send({
        embeds: [buildUberEatsFlowEmbed(interaction.guild, 'Cart Verified', 'GleeMart staff verified the checkout details. The ticket can continue normally.')],
      });
      await interaction.editReply({ content: 'Cart details marked as verified.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_staff_verify' });
    }
  },
};


const uberEatsPaymentConfirmedHandler = {
  name: 'ubereats_payment_confirmed',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertTicketPermission(interaction, client, 'confirm that the customer payment was received', {}, 5000);
      const flow = context.ticketData.uberEatsFlow || {};
      if (flow.stage !== 'verified') {
        return await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'Payment can only be confirmed after the cart has been verified and the customer has been given the payment amount.' });
      }
      const paymentConfirmedAt = new Date().toISOString();
      const updatedTicket = {
        ...context.ticketData,
        uberEatsFlow: { ...flow, stage: 'placing_order', paymentConfirmedAt, paymentConfirmedBy: interaction.user.id },
      };
      await saveTicketData(interaction.guildId, interaction.channelId, updatedTicket);
      const placingMessage = await interaction.channel.send({ embeds: [buildUberEatsPlacingOrderEmbed(interaction.guild, flow.customerTotal)] });
      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...updatedTicket,
        uberEatsFlow: { ...updatedTicket.uberEatsFlow, placingMessageId: placingMessage.id },
      });
      setTimeout(async () => {
        try {
          const latest = await getTicketData(interaction.guildId, interaction.channelId);
          const latestFlow = latest?.uberEatsFlow;
          if (!latestFlow || !['placing_order', 'waiting_longer'].includes(latestFlow.stage)) return;
          if (Date.now() - new Date(latestFlow.paymentConfirmedAt).getTime() < 60 * 60 * 1000) return;
          await interaction.channel.send({
            embeds: [buildUberEatsFlowEmbed(interaction.guild, '⏰ 1 Hour Order Wait', 'Your order has been waiting for over **1 hour**. Choose below whether you want GleeMart to keep waiting or save the amount you paid as credit for a future order.')],
            components: buildUberEatsHourWaitButtons(),
          });
        } catch (error) {
          logger.warn('Could not post Uber Eats 1-hour wait options:', { error: error.message });
        }
      }, 60 * 60 * 1000);
      await interaction.editReply({ content: 'Payment confirmed. The order is now being placed.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_payment_confirmed' });
    }
  },
};

const uberEatsWaitHandler = {
  name: 'ubereats_wait',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertUberEatsCustomer(interaction, client, 'choose to keep waiting');
      const flow = context.ticketData.uberEatsFlow || {};
      if (!flow.paymentConfirmedAt || !['placing_order', 'waiting_longer'].includes(flow.stage)) return await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'The 1-hour wait option is not available for this order.' });
      if (Date.now() - new Date(flow.paymentConfirmedAt).getTime() < 60 * 60 * 1000) return await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'The wait options become available after the order has been waiting for 1 hour.' });
      await saveTicketData(interaction.guildId, interaction.channelId, { ...context.ticketData, uberEatsFlow: { ...flow, stage: 'waiting_longer', choseWaitAt: new Date().toISOString() } });
      await interaction.channel.send({ content: '<@' + interaction.user.id + '>', allowedMentions: { users: [interaction.user.id] }, embeds: [buildUberEatsFlowEmbed(interaction.guild, '⏳ Waiting Longer', 'You chose to keep waiting. GleeMart will continue working on the order. Staff will update you in this ticket when the order is placed.')] });
      await interaction.editReply({ content: 'You chose to keep waiting.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_wait' });
    }
  },
};

const uberEatsSaveCreditHandler = {
  name: 'ubereats_save_credit',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertUberEatsCustomer(interaction, client, 'save the payment as credit');
      const flow = context.ticketData.uberEatsFlow || {};
      if (!flow.customerTotal || !flow.paymentConfirmedAt || !['placing_order', 'waiting_longer'].includes(flow.stage)) return await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'Credit cannot be saved for this order.' });
      if (Date.now() - new Date(flow.paymentConfirmedAt).getTime() < 60 * 60 * 1000) return await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'The credit option becomes available after the order has been waiting for 1 hour.' });
      const amount = Number(flow.customerTotal);
      await updateState(client, interaction.guildId, (state) => {
        state.uberEatsCredits = state.uberEatsCredits || {};
        state.uberEatsCredits[interaction.user.id] = Math.round(((state.uberEatsCredits[interaction.user.id] || 0) + amount) * 100) / 100;
      });
      await saveTicketData(interaction.guildId, interaction.channelId, { ...context.ticketData, uberEatsFlow: { ...flow, stage: 'credit_saved', creditSavedAt: new Date().toISOString(), creditAmount: amount } });
      await interaction.channel.send({ content: '<@' + interaction.user.id + '>', allowedMentions: { users: [interaction.user.id] }, embeds: [buildUberEatsFlowEmbed(interaction.guild, '💳 Payment Saved as Credit', 'Your **
  name: 'ubereats_staff_decline',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertTicketPermission(interaction, client, 'decline the cart', {}, 5000);
      const flow = context.ticketData.uberEatsFlow || {};
      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...context.ticketData,
        uberEatsFlow: { ...flow, stage: 'declined', cartDeclinedAt: new Date().toISOString(), cartDeclinedBy: interaction.user.id },
      });
      await interaction.channel.send({
        embeds: [buildUberEatsFlowEmbed(interaction.guild, 'Cart Declined', 'GleeMart staff declined the submitted checkout details. Staff will explain what needs to be corrected in this ticket.')],
      });
      await interaction.editReply({ content: 'Cart marked as declined.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_staff_decline' });
    }
  },
};

const uberEatsStaffRequestScreenshotHandler = {
  name: 'ubereats_staff_request_screenshot',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertTicketPermission(interaction, client, 'request a new screenshot', {}, 5000);
      const flow = context.ticketData.uberEatsFlow || {};
      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...context.ticketData,
        uberEatsFlow: { ...flow, stage: 'awaiting_screenshot', screenshotRequestedAt: new Date().toISOString(), screenshotRequestedBy: interaction.user.id },
      });
      await interaction.channel.send({
        embeds: [buildRetryScreenshotEmbed(interaction.guild)],
        components: buildScreenshotButtons(),
      });
      await interaction.editReply({ content: 'A new checkout screenshot has been requested.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_staff_request_screenshot' });
    }
  },
};

const uberEatsEditOrderDetailsHandler = {
  name: 'ubereats_edit_order_details',
  async execute(interaction) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      const modal = new ModalBuilder().setCustomId('ubereats_edit_order_details_modal').setTitle('Edit Order Details');
      const details = new TextInputBuilder()
        .setCustomId('order_details')
        .setLabel('Restaurant / order details')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('Restaurant, pickup/delivery, address, apartment/unit, phone, or corrections...')
        .setRequired(true)
        .setMaxLength(1500);
      modal.addComponents(new ActionRowBuilder().addComponents(details));
      await interaction.showModal(modal);
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_edit_order_details' });
    }
  },
};

const uberEatsEditOrderDetailsModalHandler = {
  name: 'ubereats_edit_order_details_modal',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      const context = await assertUberEatsCustomer(interaction, client, 'edit the order details');
      const details = interaction.fields.getTextInputValue('order_details').trim();
      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...context.ticketData,
        uberEatsFlow: {
          ...(context.ticketData.uberEatsFlow || {}),
          orderDetails: details,
          orderDetailsUpdatedAt: new Date().toISOString(),
        },
      });
      await interaction.channel.send({
        embeds: [buildUberEatsFlowEmbed(interaction.guild, 'Order Details Updated', 'Your updated order details were saved to this ticket. Staff can use the corrected details when reviewing the checkout.')],
      });
      await interaction.editReply({ content: 'Your order details were updated.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'modal', handler: 'ubereats_edit_order_details' });
    }
  },
};

const uberEatsFinalTotalHandler = {
  name: 'ubereats_final_total',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertUberEatsCustomer(interaction, client, 'continue the automatic checkout flow');
      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...context.ticketData,
        uberEatsFlow: {
          ...(context.ticketData.uberEatsFlow || {}),
          stage: 'awaiting_screenshot',
        },
      });
      await interaction.channel.send({
        embeds: [buildScreenshotPromptEmbed(interaction.guild)],
        components: buildScreenshotButtons(),
      });
      await interaction.editReply({ content: 'The checkout total is now handled automatically from your screenshot.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_final_total' });
    }
  },
};

const uberEatsGroupLinkHandler = {
  name: 'ubereats_group_link',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;

    const modal = new ModalBuilder()
      .setCustomId('ubereats_group_link_modal')
      .setTitle('Uber Eats Group Link');

    const linkInput = new TextInputBuilder()
      .setCustomId('group_link')
      .setLabel('Paste the Uber Eats group link')
      .setStyle(TextInputStyle.Short)
      .setPlaceholder('https://eats.uber.com/group-orders/.../join')
      .setRequired(true)
      .setMaxLength(1000);

    modal.addComponents(new ActionRowBuilder().addComponents(linkInput));
    await interaction.showModal(modal);
  },
};

const closeTicketModalHandler = {
  name: 'ticket_close_modal',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;

      // Acknowledge the modal first, then perform the database-backed permission check.
      await assertTicketPermission(interaction, client, 'close this ticket', { allowTicketCreator: true }, 5000);

      const providedReason = interaction.fields.getTextInputValue('reason')?.trim();
      const reason = providedReason || 'Closed via ticket button without a specific reason.';

      await closeTicket(interaction.channel, interaction.user, reason);
      await interaction.editReply({ embeds: [successEmbed('Ticket Closed', 'This ticket has been closed.')] });
    } catch (error) {
      logger.error('Error submitting close ticket modal:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while closing the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while closing the ticket.' });
      }
    }
  }
};

const uberEatsAgreeHandler = {
  name: 'ubereats_agree',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;
    await interaction.reply({
      content: '✅ **You’re all set.** Keep your cart unlocked and Discord notifications on. Follow the ordering instructions above and pay your confirmed 50% off delivery total.',
      flags: MessageFlags.Ephemeral,
    });
  },
};

const uberEatsCloseHandler = {
  name: 'ubereats_close',
  async execute(interaction, client) {
    if (!(await ensureGuildContext(interaction))) return;

    await assertTicketPermission(interaction, client, 'close this ticket', { allowTicketCreator: true }, 2000);
    const { deleteTicket } = await import('../services/ticket.js');
    await deleteTicket(interaction.channel, interaction.member);
  },
};

const uberEatsQuestionHandler = {
  name: 'ubereats_question',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;
    await interaction.reply({
      content: '❓ **Have a question?** Send your question in this ticket and a GleeMart team member will help you.',
      flags: MessageFlags.Ephemeral,
    });
  },
};

const uberEatsBigChainHandler = {
  name: 'ubereats_big_chain',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;
    await interaction.reply({
      content: '🍔 **Big Chain:** Use this option when you want to confirm whether your restaurant qualifies as a major chain. A GleeMart team member can confirm it for you.',
      flags: MessageFlags.Ephemeral,
    });
  },
};

const uberEatsEligibleChainsHandler = {
  name: 'ubereats_eligible_chains',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;
    await interaction.reply({
      content: '📋 **Eligible Chains:** Send the restaurant you want to order from in this ticket and the GleeMart team will confirm eligibility.',
      flags: MessageFlags.Ephemeral,
    });
  },
};

const uberEatsAnonymousToggleHandler = {
  name: 'ubereats_anonymous_toggle',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;
    await interaction.reply({
      content: '🛡️ **Anonymous Checkout is ON.** Leave it on to hide your identity from checkout posts. Staff can still see your private ticket details.',
      flags: MessageFlags.Ephemeral,
    });
  },
};

const claimTicketHandler = {
  name: 'ticket_claim',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'claim tickets', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      
      await claimTicket(interaction.channel, interaction.user);
      await interaction.editReply({ embeds: [successEmbed('Ticket Claimed', 'You have claimed this ticket.')] });
    } catch (error) {
      logger.error('Error claiming ticket:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while claiming the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while claiming the ticket.' });
      }
    }
  }
};

const priorityTicketHandler = {
  name: 'ticket_priority',
  async execute(interaction, client, args) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'change ticket priority', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      
      const priority = args?.[0];
      if (!priority) {
        await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'A priority value is required.' });
        return;
      }

      await updateTicketPriority(interaction.channel, priority, interaction.user);
      await interaction.editReply({ embeds: [successEmbed('Priority Updated', `Ticket priority set to **${priority.toUpperCase()}**.`)] });
    } catch (error) {
      logger.error('Error updating ticket priority:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while updating the priority.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while updating the priority.' });
      }
    }
  }
};

const pinTicketHandler = {
  name: 'ticket_pin',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'pin tickets', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;

      const channel = interaction.channel;
      const category = channel.parent;

      if (!category) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'This ticket is not in a category.' });
        return;
      }

      const hasPingEmoji = channel.name.startsWith('📌');
      
      if (hasPingEmoji) {
        
        const newName = channel.name.replace(/^📌\s*/, '');
        await channel.edit({
          name: newName,
          position: 999 
        });

        await interaction.editReply({
          embeds: [createEmbed({
            title: '📌 Ticket Unpinned',
            description: 'This ticket has been unpinned and moved back to normal position.',
            color: 0x95A5A6
          })],
          flags: MessageFlags.Ephemeral
        });

        logger.info('Ticket unpinned', {
          guildId: interaction.guildId,
          channelId: channel.id,
          channelName: newName,
          userId: interaction.user.id
        });
      } else {
        
        const pinnedName = `📌 ${channel.name}`;
        await channel.edit({
          name: pinnedName,
          position: 0 
        });

        await interaction.editReply({
          embeds: [createEmbed({
            title: '📌 Ticket Pinned',
            description: 'This ticket has been pinned to the top of the category.',
            color: 0x3498db
          })],
          flags: MessageFlags.Ephemeral
        });

        logger.info('Ticket pinned', {
          guildId: interaction.guildId,
          channelId: channel.id,
          channelName: pinnedName,
          userId: interaction.user.id
        });
      }

      await logTicketEvent({
        client: interaction.client,
        guildId: interaction.guildId,
        event: {
          type: hasPingEmoji ? 'unpin' : 'pin',
          ticketId: channel.id,
          ticketNumber: channel.name.replace(/[^0-9]/g, ''),
          userId: interaction.user.id,
          executorId: interaction.user.id,
          metadata: {
            isPinned: !hasPingEmoji,
            newChannelName: hasPingEmoji ? channel.name.replace(/^📌\s*/, '') : `📌 ${channel.name}`
          }
        }
      });

    } catch (error) {
      logger.error('Error pinning/unpinning ticket:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'Failed to pin/unpin the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'Failed to pin/unpin the ticket.' });
      }
    }
  }
};

const unclaimTicketHandler = {
  name: 'ticket_unclaim',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'unclaim tickets', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      
      const { unclaimTicket } = await import('../services/ticket.js');
      await unclaimTicket(interaction.channel, interaction.member);
      await interaction.editReply({ embeds: [successEmbed('Ticket Unclaimed', 'This ticket has been unclaimed.')] });
    } catch (error) {
      logger.error('Error unclaiming ticket:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while unclaiming the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while unclaiming the ticket.' });
      }
    }
  }
};

const reopenTicketHandler = {
  name: 'ticket_reopen',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'reopen tickets', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      
      const { reopenTicket } = await import('../services/ticket.js');
      const { movedToOpenCategory, openCategoryMoveFailed } = await reopenTicket(interaction.channel, interaction.member);
      let reopenMessage = 'This ticket has been reopened.';
      if (openCategoryMoveFailed) {
        reopenMessage += ' Note: Could not move the channel back to the open tickets category.';
      }
      await interaction.editReply({ embeds: [successEmbed('Ticket Reopened', reopenMessage)] });
    } catch (error) {
      logger.error('Error reopening ticket:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while reopening the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while reopening the ticket.' });
      }
    }
  }
};

const deleteTicketHandler = {
  name: 'ticket_delete',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'delete tickets', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      
      const { deleteTicket } = await import('../services/ticket.js');
      await deleteTicket(interaction.channel, interaction.member);
      await interaction.editReply({ embeds: [successEmbed('Ticket Deleted', 'This ticket will be deleted shortly.')] });
    } catch (error) {
      logger.error('Error deleting ticket:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while deleting the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while deleting the ticket.' });
      }
    }
  }
};

export default createTicketHandler;
export { 
  createTicketModalHandler, 
  closeTicketModalHandler,
  closeTicketHandler, 
  claimTicketHandler, 
  priorityTicketHandler,
  pinTicketHandler,
  unclaimTicketHandler,
  reopenTicketHandler,
  deleteTicketHandler,
  uberEatsAgreeHandler,
  uberEatsCloseHandler,
  uberEatsQuestionHandler,
  uberEatsBigChainHandler,
  uberEatsEligibleChainsHandler,
  uberEatsAnonymousToggleHandler,
  uberEatsGroupLinkHandler,
  uberEatsFinalTotalHandler,
  uberEatsGroupLinkModalHandler,
  uberEatsGroupUnlockHandler,
  uberEatsGroupUnlockHelpHandler,
  uberEatsReviewHelpHandler,
  uberEatsStaffVerifyHandler,
  uberEatsPaymentConfirmedHandler,
  uberEatsWaitHandler,
  uberEatsSaveCreditHandler,
  uberEatsOrderPlacedHandler,
  uberEatsReviewHandler,
  uberEatsOrderPlacedModalHandler,
  uberEatsReviewModalHandler,
  uberEatsStaffDeclineHandler,
  uberEatsStaffRequestScreenshotHandler,
  uberEatsEditOrderDetailsHandler,
  uberEatsEditOrderDetailsModalHandler,
}; + amount.toFixed(2) + '** payment has been saved as GleeMart credit for a future Uber Eats order.')] });
      await interaction.editReply({ content: 'Saved 
  name: 'ubereats_staff_decline',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertTicketPermission(interaction, client, 'decline the cart', {}, 5000);
      const flow = context.ticketData.uberEatsFlow || {};
      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...context.ticketData,
        uberEatsFlow: { ...flow, stage: 'declined', cartDeclinedAt: new Date().toISOString(), cartDeclinedBy: interaction.user.id },
      });
      await interaction.channel.send({
        embeds: [buildUberEatsFlowEmbed(interaction.guild, 'Cart Declined', 'GleeMart staff declined the submitted checkout details. Staff will explain what needs to be corrected in this ticket.')],
      });
      await interaction.editReply({ content: 'Cart marked as declined.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_staff_decline' });
    }
  },
};

const uberEatsStaffRequestScreenshotHandler = {
  name: 'ubereats_staff_request_screenshot',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertTicketPermission(interaction, client, 'request a new screenshot', {}, 5000);
      const flow = context.ticketData.uberEatsFlow || {};
      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...context.ticketData,
        uberEatsFlow: { ...flow, stage: 'awaiting_screenshot', screenshotRequestedAt: new Date().toISOString(), screenshotRequestedBy: interaction.user.id },
      });
      await interaction.channel.send({
        embeds: [buildRetryScreenshotEmbed(interaction.guild)],
        components: buildScreenshotButtons(),
      });
      await interaction.editReply({ content: 'A new checkout screenshot has been requested.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_staff_request_screenshot' });
    }
  },
};

const uberEatsEditOrderDetailsHandler = {
  name: 'ubereats_edit_order_details',
  async execute(interaction) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      const modal = new ModalBuilder().setCustomId('ubereats_edit_order_details_modal').setTitle('Edit Order Details');
      const details = new TextInputBuilder()
        .setCustomId('order_details')
        .setLabel('Restaurant / order details')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('Restaurant, pickup/delivery, address, apartment/unit, phone, or corrections...')
        .setRequired(true)
        .setMaxLength(1500);
      modal.addComponents(new ActionRowBuilder().addComponents(details));
      await interaction.showModal(modal);
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_edit_order_details' });
    }
  },
};

const uberEatsEditOrderDetailsModalHandler = {
  name: 'ubereats_edit_order_details_modal',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      const context = await assertUberEatsCustomer(interaction, client, 'edit the order details');
      const details = interaction.fields.getTextInputValue('order_details').trim();
      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...context.ticketData,
        uberEatsFlow: {
          ...(context.ticketData.uberEatsFlow || {}),
          orderDetails: details,
          orderDetailsUpdatedAt: new Date().toISOString(),
        },
      });
      await interaction.channel.send({
        embeds: [buildUberEatsFlowEmbed(interaction.guild, 'Order Details Updated', 'Your updated order details were saved to this ticket. Staff can use the corrected details when reviewing the checkout.')],
      });
      await interaction.editReply({ content: 'Your order details were updated.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'modal', handler: 'ubereats_edit_order_details' });
    }
  },
};

const uberEatsFinalTotalHandler = {
  name: 'ubereats_final_total',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertUberEatsCustomer(interaction, client, 'continue the automatic checkout flow');
      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...context.ticketData,
        uberEatsFlow: {
          ...(context.ticketData.uberEatsFlow || {}),
          stage: 'awaiting_screenshot',
        },
      });
      await interaction.channel.send({
        embeds: [buildScreenshotPromptEmbed(interaction.guild)],
        components: buildScreenshotButtons(),
      });
      await interaction.editReply({ content: 'The checkout total is now handled automatically from your screenshot.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_final_total' });
    }
  },
};

const uberEatsGroupLinkHandler = {
  name: 'ubereats_group_link',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;

    const modal = new ModalBuilder()
      .setCustomId('ubereats_group_link_modal')
      .setTitle('Uber Eats Group Link');

    const linkInput = new TextInputBuilder()
      .setCustomId('group_link')
      .setLabel('Paste the Uber Eats group link')
      .setStyle(TextInputStyle.Short)
      .setPlaceholder('https://eats.uber.com/group-orders/.../join')
      .setRequired(true)
      .setMaxLength(1000);

    modal.addComponents(new ActionRowBuilder().addComponents(linkInput));
    await interaction.showModal(modal);
  },
};

const closeTicketModalHandler = {
  name: 'ticket_close_modal',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;

      // Acknowledge the modal first, then perform the database-backed permission check.
      await assertTicketPermission(interaction, client, 'close this ticket', { allowTicketCreator: true }, 5000);

      const providedReason = interaction.fields.getTextInputValue('reason')?.trim();
      const reason = providedReason || 'Closed via ticket button without a specific reason.';

      await closeTicket(interaction.channel, interaction.user, reason);
      await interaction.editReply({ embeds: [successEmbed('Ticket Closed', 'This ticket has been closed.')] });
    } catch (error) {
      logger.error('Error submitting close ticket modal:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while closing the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while closing the ticket.' });
      }
    }
  }
};

const uberEatsAgreeHandler = {
  name: 'ubereats_agree',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;
    await interaction.reply({
      content: '✅ **You’re all set.** Keep your cart unlocked and Discord notifications on. Follow the ordering instructions above and pay your confirmed 50% off delivery total.',
      flags: MessageFlags.Ephemeral,
    });
  },
};

const uberEatsCloseHandler = {
  name: 'ubereats_close',
  async execute(interaction, client) {
    if (!(await ensureGuildContext(interaction))) return;

    await assertTicketPermission(interaction, client, 'close this ticket', { allowTicketCreator: true }, 2000);
    const { deleteTicket } = await import('../services/ticket.js');
    await deleteTicket(interaction.channel, interaction.member);
  },
};

const uberEatsQuestionHandler = {
  name: 'ubereats_question',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;
    await interaction.reply({
      content: '❓ **Have a question?** Send your question in this ticket and a GleeMart team member will help you.',
      flags: MessageFlags.Ephemeral,
    });
  },
};

const uberEatsBigChainHandler = {
  name: 'ubereats_big_chain',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;
    await interaction.reply({
      content: '🍔 **Big Chain:** Use this option when you want to confirm whether your restaurant qualifies as a major chain. A GleeMart team member can confirm it for you.',
      flags: MessageFlags.Ephemeral,
    });
  },
};

const uberEatsEligibleChainsHandler = {
  name: 'ubereats_eligible_chains',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;
    await interaction.reply({
      content: '📋 **Eligible Chains:** Send the restaurant you want to order from in this ticket and the GleeMart team will confirm eligibility.',
      flags: MessageFlags.Ephemeral,
    });
  },
};

const uberEatsAnonymousToggleHandler = {
  name: 'ubereats_anonymous_toggle',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;
    await interaction.reply({
      content: '🛡️ **Anonymous Checkout is ON.** Leave it on to hide your identity from checkout posts. Staff can still see your private ticket details.',
      flags: MessageFlags.Ephemeral,
    });
  },
};

const claimTicketHandler = {
  name: 'ticket_claim',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'claim tickets', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      
      await claimTicket(interaction.channel, interaction.user);
      await interaction.editReply({ embeds: [successEmbed('Ticket Claimed', 'You have claimed this ticket.')] });
    } catch (error) {
      logger.error('Error claiming ticket:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while claiming the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while claiming the ticket.' });
      }
    }
  }
};

const priorityTicketHandler = {
  name: 'ticket_priority',
  async execute(interaction, client, args) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'change ticket priority', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      
      const priority = args?.[0];
      if (!priority) {
        await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'A priority value is required.' });
        return;
      }

      await updateTicketPriority(interaction.channel, priority, interaction.user);
      await interaction.editReply({ embeds: [successEmbed('Priority Updated', `Ticket priority set to **${priority.toUpperCase()}**.`)] });
    } catch (error) {
      logger.error('Error updating ticket priority:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while updating the priority.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while updating the priority.' });
      }
    }
  }
};

const pinTicketHandler = {
  name: 'ticket_pin',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'pin tickets', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;

      const channel = interaction.channel;
      const category = channel.parent;

      if (!category) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'This ticket is not in a category.' });
        return;
      }

      const hasPingEmoji = channel.name.startsWith('📌');
      
      if (hasPingEmoji) {
        
        const newName = channel.name.replace(/^📌\s*/, '');
        await channel.edit({
          name: newName,
          position: 999 
        });

        await interaction.editReply({
          embeds: [createEmbed({
            title: '📌 Ticket Unpinned',
            description: 'This ticket has been unpinned and moved back to normal position.',
            color: 0x95A5A6
          })],
          flags: MessageFlags.Ephemeral
        });

        logger.info('Ticket unpinned', {
          guildId: interaction.guildId,
          channelId: channel.id,
          channelName: newName,
          userId: interaction.user.id
        });
      } else {
        
        const pinnedName = `📌 ${channel.name}`;
        await channel.edit({
          name: pinnedName,
          position: 0 
        });

        await interaction.editReply({
          embeds: [createEmbed({
            title: '📌 Ticket Pinned',
            description: 'This ticket has been pinned to the top of the category.',
            color: 0x3498db
          })],
          flags: MessageFlags.Ephemeral
        });

        logger.info('Ticket pinned', {
          guildId: interaction.guildId,
          channelId: channel.id,
          channelName: pinnedName,
          userId: interaction.user.id
        });
      }

      await logTicketEvent({
        client: interaction.client,
        guildId: interaction.guildId,
        event: {
          type: hasPingEmoji ? 'unpin' : 'pin',
          ticketId: channel.id,
          ticketNumber: channel.name.replace(/[^0-9]/g, ''),
          userId: interaction.user.id,
          executorId: interaction.user.id,
          metadata: {
            isPinned: !hasPingEmoji,
            newChannelName: hasPingEmoji ? channel.name.replace(/^📌\s*/, '') : `📌 ${channel.name}`
          }
        }
      });

    } catch (error) {
      logger.error('Error pinning/unpinning ticket:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'Failed to pin/unpin the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'Failed to pin/unpin the ticket.' });
      }
    }
  }
};

const unclaimTicketHandler = {
  name: 'ticket_unclaim',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'unclaim tickets', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      
      const { unclaimTicket } = await import('../services/ticket.js');
      await unclaimTicket(interaction.channel, interaction.member);
      await interaction.editReply({ embeds: [successEmbed('Ticket Unclaimed', 'This ticket has been unclaimed.')] });
    } catch (error) {
      logger.error('Error unclaiming ticket:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while unclaiming the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while unclaiming the ticket.' });
      }
    }
  }
};

const reopenTicketHandler = {
  name: 'ticket_reopen',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'reopen tickets', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      
      const { reopenTicket } = await import('../services/ticket.js');
      const { movedToOpenCategory, openCategoryMoveFailed } = await reopenTicket(interaction.channel, interaction.member);
      let reopenMessage = 'This ticket has been reopened.';
      if (openCategoryMoveFailed) {
        reopenMessage += ' Note: Could not move the channel back to the open tickets category.';
      }
      await interaction.editReply({ embeds: [successEmbed('Ticket Reopened', reopenMessage)] });
    } catch (error) {
      logger.error('Error reopening ticket:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while reopening the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while reopening the ticket.' });
      }
    }
  }
};

const deleteTicketHandler = {
  name: 'ticket_delete',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'delete tickets', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      
      const { deleteTicket } = await import('../services/ticket.js');
      await deleteTicket(interaction.channel, interaction.member);
      await interaction.editReply({ embeds: [successEmbed('Ticket Deleted', 'This ticket will be deleted shortly.')] });
    } catch (error) {
      logger.error('Error deleting ticket:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while deleting the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while deleting the ticket.' });
      }
    }
  }
};

export default createTicketHandler;
export { 
  createTicketModalHandler, 
  closeTicketModalHandler,
  closeTicketHandler, 
  claimTicketHandler, 
  priorityTicketHandler,
  pinTicketHandler,
  unclaimTicketHandler,
  reopenTicketHandler,
  deleteTicketHandler,
  uberEatsAgreeHandler,
  uberEatsCloseHandler,
  uberEatsQuestionHandler,
  uberEatsBigChainHandler,
  uberEatsEligibleChainsHandler,
  uberEatsAnonymousToggleHandler,
  uberEatsGroupLinkHandler,
  uberEatsFinalTotalHandler,
  uberEatsGroupLinkModalHandler,
  uberEatsGroupUnlockHandler,
  uberEatsGroupUnlockHelpHandler,
  uberEatsReviewHelpHandler,
  uberEatsStaffVerifyHandler,
  uberEatsStaffDeclineHandler,
  uberEatsStaffRequestScreenshotHandler,
  uberEatsEditOrderDetailsHandler,
  uberEatsEditOrderDetailsModalHandler,
}; + amount.toFixed(2) + ' as credit.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_save_credit' });
    }
  },
};

const uberEatsOrderPlacedHandler = {
  name: 'ubereats_order_placed',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      const context = await assertTicketPermission(interaction, client, 'mark the order as placed', {}, 5000);
      const flow = context.ticketData.uberEatsFlow || {};
      if (!['placing_order', 'waiting_longer'].includes(flow.stage)) return await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'The order must be paid and in the placement stage before it can be marked placed.' });
      const modal = new ModalBuilder().setCustomId('ubereats_order_placed_modal').setTitle('Uber Eats Order Placed');
      const linkInput = new TextInputBuilder().setCustomId('tracking_link').setLabel('Uber Eats tracking order link').setStyle(TextInputStyle.Short).setPlaceholder('Paste the Uber Eats tracking/order link').setRequired(true).setMaxLength(1000);
      modal.addComponents(new ActionRowBuilder().addComponents(linkInput));
      await interaction.showModal(modal);
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_order_placed' });
    }
  },
};

const uberEatsReviewHandler = {
  name: 'ubereats_review',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertUberEatsCustomer(interaction, client, 'leave a review');
      const flow = context.ticketData.uberEatsFlow || {};
      if (flow.stage !== 'order_placed') return await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'The review button is available after the order is placed.' });
      const modal = new ModalBuilder().setCustomId('ubereats_review_modal').setTitle('Leave an Uber Eats Review');
      const reviewInput = new TextInputBuilder().setCustomId('review').setLabel('Your review').setStyle(TextInputStyle.Paragraph).setPlaceholder('Tell us how your GleeMart Uber Eats order went...').setRequired(true).setMaxLength(1000);
      modal.addComponents(new ActionRowBuilder().addComponents(reviewInput));
      await interaction.editReply({ content: 'Opening the review form...' });
      await interaction.showModal(modal);
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_review' });
    }
  },
};

const uberEatsOrderPlacedModalHandler = {
  name: 'ubereats_order_placed_modal',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertTicketPermission(interaction, client, 'submit the order tracking link', {}, 5000);
      const flow = context.ticketData.uberEatsFlow || {};
      if (!['placing_order', 'waiting_longer'].includes(flow.stage)) return await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'This Uber Eats order is not currently waiting to be marked as placed.' });
      const trackingLink = interaction.fields.getTextInputValue('tracking_link').replace(/[\u200B-\u200D\uFEFF]/g, '').trim().replace(/^<|>$/g, '');
      let parsed;
      try { parsed = new URL(trackingLink); } catch { parsed = null; }
      if (!parsed || !/^https?:$/i.test(parsed.protocol)) return await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'Please enter a valid tracking/order link.' });
      const updatedFlow = { ...flow, stage: 'order_placed', orderPlacedAt: new Date().toISOString(), orderPlacedBy: interaction.user.id, trackingLink };
      await saveTicketData(interaction.guildId, interaction.channelId, { ...context.ticketData, uberEatsFlow: updatedFlow });
      await interaction.channel.send({ content: '<@' + context.ticketData.userId + '>', allowedMentions: { users: [context.ticketData.userId] }, embeds: [buildUberEatsOrderPlacedEmbed(interaction.guild, flow.customerTotal)], components: buildUberEatsOrderPlacedButtons(trackingLink) });
      const proofChannel = await getGmChannel(client, interaction.guild, 'proof');
      if (proofChannel?.isTextBased()) await proofChannel.send({ embeds: [buildUberEatsProofEmbed(interaction.guild, { ...flow, userId: context.ticketData.userId }, trackingLink)] }).catch((error) => logger.warn('Could not post Uber Eats proof:', { error: error.message }));
      await interaction.editReply({ content: 'Order marked placed. Tracking link posted to the customer and proof channel.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'modal', handler: 'ubereats_order_placed' });
    }
  },
};

const uberEatsReviewModalHandler = {
  name: 'ubereats_review_modal',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertUberEatsCustomer(interaction, client, 'submit a review');
      const flow = context.ticketData.uberEatsFlow || {};
      if (flow.stage !== 'order_placed') return await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'The review form is only available after the order is placed.' });
      if (flow.reviewSubmittedAt) return await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'You already submitted a review for this order.' });
      const review = interaction.fields.getTextInputValue('review').trim();
      if (!review) return await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'Please write a review before submitting.' });
      const vouchesChannel = await getGmChannel(client, interaction.guild, 'vouches');
      if (!vouchesChannel?.isTextBased()) return await replyUserError(interaction, { type: ErrorTypes.CONFIGURATION, message: 'The review channel is unavailable. Please contact staff.' });
      await vouchesChannel.send({ embeds: [buildUberEatsReviewEmbed(interaction.guild, review, interaction.user.id)] });
      await saveTicketData(interaction.guildId, interaction.channelId, { ...context.ticketData, uberEatsFlow: { ...flow, reviewSubmittedAt: new Date().toISOString(), reviewText: review } });
      await interaction.editReply({ content: '⭐ Your review has been submitted. Thank you for ordering with GleeMart!' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'modal', handler: 'ubereats_review' });
    }
  },
};

const uberEatsStaffDeclineHandler = {
  name: 'ubereats_staff_decline',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertTicketPermission(interaction, client, 'decline the cart', {}, 5000);
      const flow = context.ticketData.uberEatsFlow || {};
      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...context.ticketData,
        uberEatsFlow: { ...flow, stage: 'declined', cartDeclinedAt: new Date().toISOString(), cartDeclinedBy: interaction.user.id },
      });
      await interaction.channel.send({
        embeds: [buildUberEatsFlowEmbed(interaction.guild, 'Cart Declined', 'GleeMart staff declined the submitted checkout details. Staff will explain what needs to be corrected in this ticket.')],
      });
      await interaction.editReply({ content: 'Cart marked as declined.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_staff_decline' });
    }
  },
};

const uberEatsStaffRequestScreenshotHandler = {
  name: 'ubereats_staff_request_screenshot',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertTicketPermission(interaction, client, 'request a new screenshot', {}, 5000);
      const flow = context.ticketData.uberEatsFlow || {};
      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...context.ticketData,
        uberEatsFlow: { ...flow, stage: 'awaiting_screenshot', screenshotRequestedAt: new Date().toISOString(), screenshotRequestedBy: interaction.user.id },
      });
      await interaction.channel.send({
        embeds: [buildRetryScreenshotEmbed(interaction.guild)],
        components: buildScreenshotButtons(),
      });
      await interaction.editReply({ content: 'A new checkout screenshot has been requested.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_staff_request_screenshot' });
    }
  },
};

const uberEatsEditOrderDetailsHandler = {
  name: 'ubereats_edit_order_details',
  async execute(interaction) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      const modal = new ModalBuilder().setCustomId('ubereats_edit_order_details_modal').setTitle('Edit Order Details');
      const details = new TextInputBuilder()
        .setCustomId('order_details')
        .setLabel('Restaurant / order details')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('Restaurant, pickup/delivery, address, apartment/unit, phone, or corrections...')
        .setRequired(true)
        .setMaxLength(1500);
      modal.addComponents(new ActionRowBuilder().addComponents(details));
      await interaction.showModal(modal);
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_edit_order_details' });
    }
  },
};

const uberEatsEditOrderDetailsModalHandler = {
  name: 'ubereats_edit_order_details_modal',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      const context = await assertUberEatsCustomer(interaction, client, 'edit the order details');
      const details = interaction.fields.getTextInputValue('order_details').trim();
      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...context.ticketData,
        uberEatsFlow: {
          ...(context.ticketData.uberEatsFlow || {}),
          orderDetails: details,
          orderDetailsUpdatedAt: new Date().toISOString(),
        },
      });
      await interaction.channel.send({
        embeds: [buildUberEatsFlowEmbed(interaction.guild, 'Order Details Updated', 'Your updated order details were saved to this ticket. Staff can use the corrected details when reviewing the checkout.')],
      });
      await interaction.editReply({ content: 'Your order details were updated.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'modal', handler: 'ubereats_edit_order_details' });
    }
  },
};

const uberEatsFinalTotalHandler = {
  name: 'ubereats_final_total',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const context = await assertUberEatsCustomer(interaction, client, 'continue the automatic checkout flow');
      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...context.ticketData,
        uberEatsFlow: {
          ...(context.ticketData.uberEatsFlow || {}),
          stage: 'awaiting_screenshot',
        },
      });
      await interaction.channel.send({
        embeds: [buildScreenshotPromptEmbed(interaction.guild)],
        components: buildScreenshotButtons(),
      });
      await interaction.editReply({ content: 'The checkout total is now handled automatically from your screenshot.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_final_total' });
    }
  },
};

const uberEatsGroupLinkHandler = {
  name: 'ubereats_group_link',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;

    const modal = new ModalBuilder()
      .setCustomId('ubereats_group_link_modal')
      .setTitle('Uber Eats Group Link');

    const linkInput = new TextInputBuilder()
      .setCustomId('group_link')
      .setLabel('Paste the Uber Eats group link')
      .setStyle(TextInputStyle.Short)
      .setPlaceholder('https://eats.uber.com/group-orders/.../join')
      .setRequired(true)
      .setMaxLength(1000);

    modal.addComponents(new ActionRowBuilder().addComponents(linkInput));
    await interaction.showModal(modal);
  },
};

const closeTicketModalHandler = {
  name: 'ticket_close_modal',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;

      // Acknowledge the modal first, then perform the database-backed permission check.
      await assertTicketPermission(interaction, client, 'close this ticket', { allowTicketCreator: true }, 5000);

      const providedReason = interaction.fields.getTextInputValue('reason')?.trim();
      const reason = providedReason || 'Closed via ticket button without a specific reason.';

      await closeTicket(interaction.channel, interaction.user, reason);
      await interaction.editReply({ embeds: [successEmbed('Ticket Closed', 'This ticket has been closed.')] });
    } catch (error) {
      logger.error('Error submitting close ticket modal:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while closing the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while closing the ticket.' });
      }
    }
  }
};

const uberEatsAgreeHandler = {
  name: 'ubereats_agree',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;
    await interaction.reply({
      content: '✅ **You’re all set.** Keep your cart unlocked and Discord notifications on. Follow the ordering instructions above and pay your confirmed 50% off delivery total.',
      flags: MessageFlags.Ephemeral,
    });
  },
};

const uberEatsCloseHandler = {
  name: 'ubereats_close',
  async execute(interaction, client) {
    if (!(await ensureGuildContext(interaction))) return;

    await assertTicketPermission(interaction, client, 'close this ticket', { allowTicketCreator: true }, 2000);
    const { deleteTicket } = await import('../services/ticket.js');
    await deleteTicket(interaction.channel, interaction.member);
  },
};

const uberEatsQuestionHandler = {
  name: 'ubereats_question',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;
    await interaction.reply({
      content: '❓ **Have a question?** Send your question in this ticket and a GleeMart team member will help you.',
      flags: MessageFlags.Ephemeral,
    });
  },
};

const uberEatsBigChainHandler = {
  name: 'ubereats_big_chain',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;
    await interaction.reply({
      content: '🍔 **Big Chain:** Use this option when you want to confirm whether your restaurant qualifies as a major chain. A GleeMart team member can confirm it for you.',
      flags: MessageFlags.Ephemeral,
    });
  },
};

const uberEatsEligibleChainsHandler = {
  name: 'ubereats_eligible_chains',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;
    await interaction.reply({
      content: '📋 **Eligible Chains:** Send the restaurant you want to order from in this ticket and the GleeMart team will confirm eligibility.',
      flags: MessageFlags.Ephemeral,
    });
  },
};

const uberEatsAnonymousToggleHandler = {
  name: 'ubereats_anonymous_toggle',
  async execute(interaction) {
    if (!(await ensureGuildContext(interaction))) return;
    await interaction.reply({
      content: '🛡️ **Anonymous Checkout is ON.** Leave it on to hide your identity from checkout posts. Staff can still see your private ticket details.',
      flags: MessageFlags.Ephemeral,
    });
  },
};

const claimTicketHandler = {
  name: 'ticket_claim',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'claim tickets', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      
      await claimTicket(interaction.channel, interaction.user);
      await interaction.editReply({ embeds: [successEmbed('Ticket Claimed', 'You have claimed this ticket.')] });
    } catch (error) {
      logger.error('Error claiming ticket:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while claiming the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while claiming the ticket.' });
      }
    }
  }
};

const priorityTicketHandler = {
  name: 'ticket_priority',
  async execute(interaction, client, args) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'change ticket priority', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      
      const priority = args?.[0];
      if (!priority) {
        await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'A priority value is required.' });
        return;
      }

      await updateTicketPriority(interaction.channel, priority, interaction.user);
      await interaction.editReply({ embeds: [successEmbed('Priority Updated', `Ticket priority set to **${priority.toUpperCase()}**.`)] });
    } catch (error) {
      logger.error('Error updating ticket priority:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while updating the priority.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while updating the priority.' });
      }
    }
  }
};

const pinTicketHandler = {
  name: 'ticket_pin',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'pin tickets', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;

      const channel = interaction.channel;
      const category = channel.parent;

      if (!category) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'This ticket is not in a category.' });
        return;
      }

      const hasPingEmoji = channel.name.startsWith('📌');
      
      if (hasPingEmoji) {
        
        const newName = channel.name.replace(/^📌\s*/, '');
        await channel.edit({
          name: newName,
          position: 999 
        });

        await interaction.editReply({
          embeds: [createEmbed({
            title: '📌 Ticket Unpinned',
            description: 'This ticket has been unpinned and moved back to normal position.',
            color: 0x95A5A6
          })],
          flags: MessageFlags.Ephemeral
        });

        logger.info('Ticket unpinned', {
          guildId: interaction.guildId,
          channelId: channel.id,
          channelName: newName,
          userId: interaction.user.id
        });
      } else {
        
        const pinnedName = `📌 ${channel.name}`;
        await channel.edit({
          name: pinnedName,
          position: 0 
        });

        await interaction.editReply({
          embeds: [createEmbed({
            title: '📌 Ticket Pinned',
            description: 'This ticket has been pinned to the top of the category.',
            color: 0x3498db
          })],
          flags: MessageFlags.Ephemeral
        });

        logger.info('Ticket pinned', {
          guildId: interaction.guildId,
          channelId: channel.id,
          channelName: pinnedName,
          userId: interaction.user.id
        });
      }

      await logTicketEvent({
        client: interaction.client,
        guildId: interaction.guildId,
        event: {
          type: hasPingEmoji ? 'unpin' : 'pin',
          ticketId: channel.id,
          ticketNumber: channel.name.replace(/[^0-9]/g, ''),
          userId: interaction.user.id,
          executorId: interaction.user.id,
          metadata: {
            isPinned: !hasPingEmoji,
            newChannelName: hasPingEmoji ? channel.name.replace(/^📌\s*/, '') : `📌 ${channel.name}`
          }
        }
      });

    } catch (error) {
      logger.error('Error pinning/unpinning ticket:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'Failed to pin/unpin the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'Failed to pin/unpin the ticket.' });
      }
    }
  }
};

const unclaimTicketHandler = {
  name: 'ticket_unclaim',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'unclaim tickets', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      
      const { unclaimTicket } = await import('../services/ticket.js');
      await unclaimTicket(interaction.channel, interaction.member);
      await interaction.editReply({ embeds: [successEmbed('Ticket Unclaimed', 'This ticket has been unclaimed.')] });
    } catch (error) {
      logger.error('Error unclaiming ticket:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while unclaiming the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while unclaiming the ticket.' });
      }
    }
  }
};

const reopenTicketHandler = {
  name: 'ticket_reopen',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'reopen tickets', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      
      const { reopenTicket } = await import('../services/ticket.js');
      const { movedToOpenCategory, openCategoryMoveFailed } = await reopenTicket(interaction.channel, interaction.member);
      let reopenMessage = 'This ticket has been reopened.';
      if (openCategoryMoveFailed) {
        reopenMessage += ' Note: Could not move the channel back to the open tickets category.';
      }
      await interaction.editReply({ embeds: [successEmbed('Ticket Reopened', reopenMessage)] });
    } catch (error) {
      logger.error('Error reopening ticket:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while reopening the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while reopening the ticket.' });
      }
    }
  }
};

const deleteTicketHandler = {
  name: 'ticket_delete',
  async execute(interaction, client) {
    try {
      if (!(await ensureGuildContext(interaction))) return;

      await assertTicketPermission(interaction, client, 'delete tickets', {}, 2000);

      const deferSuccess = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      if (!deferSuccess) return;
      
      const { deleteTicket } = await import('../services/ticket.js');
      await deleteTicket(interaction.channel, interaction.member);
      await interaction.editReply({ embeds: [successEmbed('Ticket Deleted', 'This ticket will be deleted shortly.')] });
    } catch (error) {
      logger.error('Error deleting ticket:', error);
      if (!interaction.replied && !interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while deleting the ticket.' });
      } else if (interaction.deferred) {
        await replyUserError(interaction, { type: ErrorTypes.UNKNOWN, message: 'An error occurred while deleting the ticket.' });
      }
    }
  }
};

export default createTicketHandler;
export { 
  createTicketModalHandler, 
  closeTicketModalHandler,
  closeTicketHandler, 
  claimTicketHandler, 
  priorityTicketHandler,
  pinTicketHandler,
  unclaimTicketHandler,
  reopenTicketHandler,
  deleteTicketHandler,
  uberEatsAgreeHandler,
  uberEatsCloseHandler,
  uberEatsQuestionHandler,
  uberEatsBigChainHandler,
  uberEatsEligibleChainsHandler,
  uberEatsAnonymousToggleHandler,
  uberEatsGroupLinkHandler,
  uberEatsFinalTotalHandler,
  uberEatsGroupLinkModalHandler,
  uberEatsGroupUnlockHandler,
  uberEatsGroupUnlockHelpHandler,
  uberEatsReviewHelpHandler,
  uberEatsStaffVerifyHandler,
  uberEatsStaffDeclineHandler,
  uberEatsStaffRequestScreenshotHandler,
  uberEatsEditOrderDetailsHandler,
  uberEatsEditOrderDetailsModalHandler,
};