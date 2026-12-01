import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { buildUberEatsFlowEmbed } from './uberEatsFlow.js';

export function buildUberEatsPaymentConfirmationButtons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ubereats_payment_confirmed').setLabel('Staff: Payment Confirmed').setStyle(ButtonStyle.Success).setEmoji('💵'),
    ),
  ];
}

export function buildUberEatsHourWaitButtons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ubereats_wait').setLabel('Wait').setStyle(ButtonStyle.Primary).setEmoji('⏳'),
      new ButtonBuilder().setCustomId('ubereats_save_credit').setLabel('Save as Credit').setStyle(ButtonStyle.Secondary).setEmoji('💳'),
    ),
  ];
}

export function buildUberEatsOrderPlacedStaffButton() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ubereats_order_placed').setLabel('Staff: Order Placed').setStyle(ButtonStyle.Success).setEmoji('🛒'),
    ),
  ];
}

export function buildUberEatsOrderPlacedButtons(trackingUrl) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setLabel('Track').setStyle(ButtonStyle.Link).setURL(trackingUrl).setEmoji('⚡️'),
      new ButtonBuilder().setCustomId('ubereats_review').setLabel('Leave Review').setStyle(ButtonStyle.Primary).setEmoji('⭐'),
    ),
  ];
}

export function buildUberEatsOrderPlacedEmbed(guild, customerTotal) {
  return buildUberEatsFlowEmbed(guild, '✅ Uber Eats Order Placed', [
    'Your Uber Eats order has been placed successfully.',
    '**Amount Paid:** 
  ].join('\n'));
}

export function buildUberEatsPlacingOrderEmbed(guild, customerTotal) {
  return buildUberEatsFlowEmbed(guild, '💵 Payment Confirmed · Placing Your Order', [
    '**Payment has been confirmed.**',
    'GleeMart staff is now placing your Uber Eats order.',
    '**Please wait while your order is being placed.**',
    '**Amount Paid:** 
  ].join('\n'));
}

export function buildUberEatsProofEmbed(guild, flow, trackingUrl) {
  const orderDetails = flow?.orderDetails?.trim() || 'Order details were provided in the ticket.';
  const embed = buildUberEatsFlowEmbed(guild, '🍔 Uber Eats Order Proof', [
    '**Customer:** <@' + flow.userId + '>',
    '**Order:** ' + orderDetails,
    '**Original Uber Eats Total:** $' + Number(flow.finalTotal || 0).toFixed(2),
    '**GleeMart 50% OFF Price:** $' + Number(flow.customerTotal || 0).toFixed(2),
    '**Tracking:** ' + trackingUrl,
  ].join('\n'));
  if (flow?.screenshotUrl) embed.setImage(flow.screenshotUrl);
  return embed;
}

export function buildUberEatsReviewEmbed(guild, review, userId) {
  return buildUberEatsFlowEmbed(guild, '⭐ New Uber Eats Review', [
    '**Customer:** <@' + userId + '>',
    '',
    review.trim(),
  ].join('\n'));
}
 + Number(customerTotal || 0).toFixed(2),
    '**Status:** Order placed — use **⚡️ Track** below to follow your order.',
    'Thank you for ordering with GleeMart. Please leave a review using the button below.',
  ].join('\n'));
}

export function buildUberEatsPlacingOrderEmbed(guild, customerTotal) {
  return buildUberEatsFlowEmbed(guild, '💵 Payment Confirmed · Placing Your Order', [
    '**Payment has been confirmed.**',
    '',
    'GleeMart staff is now placing your Uber Eats order.',
    '**Please wait while your order is being placed.**',
    '',
    '**Amount Paid:** $' + Number(customerTotal || 0).toFixed(2),
    '',
    'If the order wait reaches **1 hour**, you will receive options to continue waiting or save the paid amount as credit for a future order.',
  ].join('\n'));
}

export function buildUberEatsProofEmbed(guild, flow, trackingUrl) {
  const orderDetails = flow?.orderDetails?.trim() || 'Order details were provided in the ticket.';
  const embed = buildUberEatsFlowEmbed(guild, '🍔 Uber Eats Order Proof', [
    '**Customer:** <@' + flow.userId + '>',
    '**Order:** ' + orderDetails,
    '**Original Uber Eats Total:** $' + Number(flow.finalTotal || 0).toFixed(2),
    '**GleeMart 50% OFF Price:** $' + Number(flow.customerTotal || 0).toFixed(2),
    '**Tracking:** ' + trackingUrl,
  ].join('\n'));
  if (flow?.screenshotUrl) embed.setImage(flow.screenshotUrl);
  return embed;
}

export function buildUberEatsReviewEmbed(guild, review, userId) {
  return buildUberEatsFlowEmbed(guild, '⭐ New Uber Eats Review', [
    '**Customer:** <@' + userId + '>',
    '',
    review.trim(),
  ].join('\n'));
}
 + Number(customerTotal || 0).toFixed(2),
    'If the order wait reaches **1 hour**, you will receive options to continue waiting or save the paid amount as credit for a future order.',
  ].join('\n'));
}

export function buildUberEatsProofEmbed(guild, flow, trackingUrl) {
  const orderDetails = flow?.orderDetails?.trim() || 'Order details were provided in the ticket.';
  const embed = buildUberEatsFlowEmbed(guild, '🍔 Uber Eats Order Proof', [
    '**Customer:** <@' + flow.userId + '>',
    '**Order:** ' + orderDetails,
    '**Original Uber Eats Total:** $' + Number(flow.finalTotal || 0).toFixed(2),
    '**GleeMart 50% OFF Price:** $' + Number(flow.customerTotal || 0).toFixed(2),
    '**Tracking:** ' + trackingUrl,
  ].join('\n'));
  if (flow?.screenshotUrl) embed.setImage(flow.screenshotUrl);
  return embed;
}

export function buildUberEatsReviewEmbed(guild, review, userId) {
  return buildUberEatsFlowEmbed(guild, '⭐ New Uber Eats Review', [
    '**Customer:** <@' + userId + '>',
    '',
    review.trim(),
  ].join('\n'));
}
 + Number(customerTotal || 0).toFixed(2),
    '**Status:** Order placed — use **⚡️ Track** below to follow your order.',
    'Thank you for ordering with GleeMart. Please leave a review using the button below.',
  ].join('\n'));
}

export function buildUberEatsPlacingOrderEmbed(guild, customerTotal) {
  return buildUberEatsFlowEmbed(guild, '💵 Payment Confirmed · Placing Your Order', [
    '**Payment has been confirmed.**',
    '',
    'GleeMart staff is now placing your Uber Eats order.',
    '**Please wait while your order is being placed.**',
    '',
    '**Amount Paid:** $' + Number(customerTotal || 0).toFixed(2),
    '',
    'If the order wait reaches **1 hour**, you will receive options to continue waiting or save the paid amount as credit for a future order.',
  ].join('\n'));
}

export function buildUberEatsProofEmbed(guild, flow, trackingUrl) {
  const orderDetails = flow?.orderDetails?.trim() || 'Order details were provided in the ticket.';
  const embed = buildUberEatsFlowEmbed(guild, '🍔 Uber Eats Order Proof', [
    '**Customer:** <@' + flow.userId + '>',
    '**Order:** ' + orderDetails,
    '**Original Uber Eats Total:** $' + Number(flow.finalTotal || 0).toFixed(2),
    '**GleeMart 50% OFF Price:** $' + Number(flow.customerTotal || 0).toFixed(2),
    '**Tracking:** ' + trackingUrl,
  ].join('\n'));
  if (flow?.screenshotUrl) embed.setImage(flow.screenshotUrl);
  return embed;
}

export function buildUberEatsReviewEmbed(guild, review, userId) {
  return buildUberEatsFlowEmbed(guild, '⭐ New Uber Eats Review', [
    '**Customer:** <@' + userId + '>',
    '',
    review.trim(),
  ].join('\n'));
}
