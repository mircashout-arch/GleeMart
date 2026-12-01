import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';

export const UBER_EATS_PAYMENT_METHODS = 'Chime • Zelle • Crypto';

export function buildUberEatsFlowEmbed(guild, title, description) {
  return new EmbedBuilder()
    .setAuthor({
      name: 'GleeMart · Uber Eats',
      iconURL: guild?.client?.user?.displayAvatarURL({ extension: 'png', size: 128 }),
    })
    .setTitle(title)
    .setDescription(description)
    .setColor('#00D084')
    .setFooter({ text: 'GleeMart · Uber Eats · Private guide help' });
}

export function buildUnlockButtons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ubereats_group_unlock').setLabel('I Unlocked My Group Order').setStyle(ButtonStyle.Success).setEmoji('✅'),
      new ButtonBuilder().setCustomId('ubereats_group_unlock_help').setLabel('Help With This Step').setStyle(ButtonStyle.Secondary).setEmoji('❓'),
    ),
  ];
}

export function buildScreenshotButtons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ubereats_review_help').setLabel('Help With This Step').setStyle(ButtonStyle.Secondary).setEmoji('❓'),
    ),
  ];
}

export function buildStaffReviewButtons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ubereats_staff_verify').setLabel('Staff: Verify Cart Details').setStyle(ButtonStyle.Success).setEmoji('✅'),
      new ButtonBuilder().setCustomId('ubereats_staff_decline').setLabel('Staff: Decline Cart').setStyle(ButtonStyle.Danger).setEmoji('❌'),
      new ButtonBuilder().setCustomId('ubereats_staff_request_screenshot').setLabel('Staff: Request New Screenshot').setStyle(ButtonStyle.Secondary).setEmoji('📸'),
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ubereats_edit_order_details').setLabel('Edit Order Details').setStyle(ButtonStyle.Primary).setEmoji('✏️'),
      new ButtonBuilder().setCustomId('ubereats_review_help').setLabel('Help with this step').setStyle(ButtonStyle.Secondary).setEmoji('❓'),
    ),
  ];
}

export function buildUnlockHelpEmbed(guild) {
  return buildUberEatsFlowEmbed(guild, 'Help for This Step', [
    '**Unlock your group inside Uber Eats.** Return here and press **I Unlocked My Group Order**. Keep it unlocked while staff works.',
    '',
    '**Need a person?**',
    'Type your question in this ticket so staff can help.',
  ].join('\n'));
}

export function buildReviewHelpEmbed(guild) {
  return buildUberEatsFlowEmbed(guild, 'Help for This Step', [
    '**Choose pickup or delivery, then enter the restaurant and location.** For pickup, enter the restaurant’s full address. For delivery, enter your own full address, apartment/unit and phone. Review everything before continuing. You will see your price before payment.',
    '',
    '**Need a person?**',
    'Type your question in this ticket so staff can help.',
  ].join('\n'));
}

export function buildScreenshotPromptEmbed(guild) {
  return buildUberEatsFlowEmbed(guild, 'Checkout Screenshot', [
    '**I Unlocked My Group Order** has been confirmed.',
    '',
    'Now continue to checkout in Uber Eats and send a **clear screenshot showing the final Total, fees, and taxes** in this ticket.',
    '',
    'Do **not** place the order yet. GleeMart will read the checkout total from your screenshot and calculate your **60% OFF** price automatically.',
  ].join('\n'));
}

export function buildStaffReviewEmbed(guild, screenshotUrl = null) {
  const embed = buildUberEatsFlowEmbed(guild, 'Staff · Review Customer Checkout Total', [
    'Check that this shows the final **Total**, fees and taxes. If correct, leave it here and continue normally. If it only shows items/Subtotal, press **Request New Screenshot**.',
  ].join('\n'));
  if (screenshotUrl) embed.setImage(screenshotUrl);
  return embed;
}

export function buildPaymentResultEmbed(guild, finalTotal, customerTotal) {
  return buildUberEatsFlowEmbed(guild, 'GleeMart · Uber Eats Total', [
    '**Uber Eats Final Total:** $' + finalTotal.toFixed(2),
    '**50% OFF:** 
    '**GleeMart Price / Amount You Pay:** $' + customerTotal.toFixed(2),
    '',
    '**Accepted Payment Methods:** ' + UBER_EATS_PAYMENT_METHODS,
    '',
    'GleeMart staff will ask how you would like to pay. Pay using the method staff provides, then wait for staff to confirm that your payment was received.',
  ].join('\n'));
}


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
    '',
    '**Amount Paid:** 
  return buildUberEatsFlowEmbed(guild, 'Checkout Screenshot Could Not Be Verified', [
    'I could not confidently identify the final **Total** from that screenshot.',
    '',
    'Please send a clearer Uber Eats checkout screenshot that shows the final **Total**, fees, and taxes. Do not type the total manually.',
  ].join('\n'));
}

export function buildGroupLinkReceivedEmbed(guild, groupLink = null) {
  return buildUberEatsFlowEmbed(guild, 'Group Order Received', [
    'Your Uber Eats group-order link has been received. The cart is already attached to that group order.',
    '',
    '**Next Step**',
    'Open the group-order link you submitted and select **Unlock Your Group Order**. Continue with the items already in the group order until you reach checkout.',
    '',
    '**Then send a clear screenshot of the Uber Eats checkout page showing the final Total, fees, and taxes in this ticket.**',
    'Do **not** place the order yet. GleeMart will read the final Total from the screenshot and calculate your **60% OFF** price automatically.',
  ].join('\n'));
}

export function extractFinalTotalFromOcr(text) {
  const lines = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const amountPattern = /(?:USD\s*)?\$?\s*(\d{1,4}(?:,\d{3})*(?:\.\d{2})?)/i;
  const totalPattern = /\b(?:tota[l1i]|grand\s+tota[l1i])\b/i;
  const candidates = [];

  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i];
    const next = lines[i + 1] || '';

    if (!totalPattern.test(current)) continue;
    if (/sub\s*tota[l1i]|total\s+(?:before|after)\s+(?:tax|discount|fees?)/i.test(current)) continue;

    const sameLine = current.match(amountPattern);
    if (sameLine) {
      const amount = Number(sameLine[1].replace(/,/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current });
        continue;
      }
    }

    const nextIsAmountOnly = /^\s*(?:USD\s*)?\$?\s*\d{1,4}(?:,\d{3})*(?:\.\d{2})?\s*$/.test(next);
    if (nextIsAmountOnly) {
      const amount = Number(next.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current + ' ' + next });
      }
    }
  }

  if (candidates.length === 0) return null;

  const candidate = candidates[candidates.length - 1];
  return {
    amount: Math.round(candidate.amount * 100) / 100,
    sourceLine: candidate.line,
  };
}

export async function ocrImageUrl(imageUrl) {
  const apiKey = process.env.OCR_SPACE_API_KEY || 'helloworld';
  const body = new URLSearchParams({
    url: imageUrl,
    language: 'auto',
    OCREngine: '2',
    isTable: 'true',
    scale: 'true',
    detectOrientation: 'true',
    isOverlayRequired: 'false',
  });

  const response = await fetch('https://api.ocr.space/parse/image', {
    method: 'POST',
    headers: { apikey: apiKey, 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) throw new Error('OCR service returned HTTP ' + response.status);

  const data = await response.json();
  if (data.IsErroredOnProcessing) {
    const details = Array.isArray(data.ErrorMessage) ? data.ErrorMessage.join('; ') : String(data.ErrorMessage || data.ErrorDetails || 'Unknown OCR error');
    throw new Error(details);
  }

  const text = Array.isArray(data.ParsedResults) ? data.ParsedResults.map(result => result?.ParsedText || '').join('\n') : '';
  if (!text.trim()) throw new Error('OCR returned no readable text');
  return text;
}
 + (finalTotal * 0.5).toFixed(2),
    '**GleeMart Price / Amount You Pay:** $' + customerTotal.toFixed(2),
    '',
    '**Accepted Payment Methods:** ' + UBER_EATS_PAYMENT_METHODS,
    '',
    'GleeMart staff will provide the payment information through the accepted payment methods above. Please wait for staff to confirm the payment details before sending payment.',
  ].join('\n'));
}

export function buildRetryScreenshotEmbed(guild) {
  return buildUberEatsFlowEmbed(guild, 'Checkout Screenshot Could Not Be Verified', [
    'I could not confidently identify the final **Total** from that screenshot.',
    '',
    'Please send a clearer Uber Eats checkout screenshot that shows the final **Total**, fees, and taxes. Do not type the total manually.',
  ].join('\n'));
}

export function buildGroupLinkReceivedEmbed(guild, groupLink = null) {
  return buildUberEatsFlowEmbed(guild, 'Group Order Received', [
    'Your Uber Eats group-order link has been received. The cart is already attached to that group order.',
    '',
    '**Next Step**',
    'Open the group-order link you submitted and select **Unlock Your Group Order**. Continue with the items already in the group order until you reach checkout.',
    '',
    '**Then send a clear screenshot of the Uber Eats checkout page showing the final Total, fees, and taxes in this ticket.**',
    'Do **not** place the order yet. GleeMart will read the final Total from the screenshot and calculate your **60% OFF** price automatically.',
  ].join('\n'));
}

export function extractFinalTotalFromOcr(text) {
  const lines = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const amountPattern = /(?:USD\s*)?\$?\s*(\d{1,4}(?:,\d{3})*(?:\.\d{2})?)/i;
  const totalPattern = /\b(?:tota[l1i]|grand\s+tota[l1i])\b/i;
  const candidates = [];

  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i];
    const next = lines[i + 1] || '';

    if (!totalPattern.test(current)) continue;
    if (/sub\s*tota[l1i]|total\s+(?:before|after)\s+(?:tax|discount|fees?)/i.test(current)) continue;

    const sameLine = current.match(amountPattern);
    if (sameLine) {
      const amount = Number(sameLine[1].replace(/,/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current });
        continue;
      }
    }

    const nextIsAmountOnly = /^\s*(?:USD\s*)?\$?\s*\d{1,4}(?:,\d{3})*(?:\.\d{2})?\s*$/.test(next);
    if (nextIsAmountOnly) {
      const amount = Number(next.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current + ' ' + next });
      }
    }
  }

  if (candidates.length === 0) return null;

  const candidate = candidates[candidates.length - 1];
  return {
    amount: Math.round(candidate.amount * 100) / 100,
    sourceLine: candidate.line,
  };
}

export async function ocrImageUrl(imageUrl) {
  const apiKey = process.env.OCR_SPACE_API_KEY || 'helloworld';
  const body = new URLSearchParams({
    url: imageUrl,
    language: 'auto',
    OCREngine: '2',
    isTable: 'true',
    scale: 'true',
    detectOrientation: 'true',
    isOverlayRequired: 'false',
  });

  const response = await fetch('https://api.ocr.space/parse/image', {
    method: 'POST',
    headers: { apikey: apiKey, 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) throw new Error('OCR service returned HTTP ' + response.status);

  const data = await response.json();
  if (data.IsErroredOnProcessing) {
    const details = Array.isArray(data.ErrorMessage) ? data.ErrorMessage.join('; ') : String(data.ErrorMessage || data.ErrorDetails || 'Unknown OCR error');
    throw new Error(details);
  }

  const text = Array.isArray(data.ParsedResults) ? data.ParsedResults.map(result => result?.ParsedText || '').join('\n') : '';
  if (!text.trim()) throw new Error('OCR returned no readable text');
  return text;
}
 + Number(customerTotal || 0).toFixed(2),
    '**Status:** Order placed — use **⚡️ Track** below to follow your order.',
    '',
    'Thank you for ordering with GleeMart. Please leave a review using the button below.',
  ].join('\\n'));
}

export function buildUberEatsPlacingOrderEmbed(guild, customerTotal) {
  return buildUberEatsFlowEmbed(guild, '💵 Payment Confirmed · Placing Your Order', [
    '**Payment has been confirmed.**',
    '',
    'GleeMart staff is now placing your Uber Eats order.',
    '**Please wait while your order is being placed.**',
    '',
    '**Amount Paid:** 
  return buildUberEatsFlowEmbed(guild, 'Checkout Screenshot Could Not Be Verified', [
    'I could not confidently identify the final **Total** from that screenshot.',
    '',
    'Please send a clearer Uber Eats checkout screenshot that shows the final **Total**, fees, and taxes. Do not type the total manually.',
  ].join('\n'));
}

export function buildGroupLinkReceivedEmbed(guild, groupLink = null) {
  return buildUberEatsFlowEmbed(guild, 'Group Order Received', [
    'Your Uber Eats group-order link has been received. The cart is already attached to that group order.',
    '',
    '**Next Step**',
    'Open the group-order link you submitted and select **Unlock Your Group Order**. Continue with the items already in the group order until you reach checkout.',
    '',
    '**Then send a clear screenshot of the Uber Eats checkout page showing the final Total, fees, and taxes in this ticket.**',
    'Do **not** place the order yet. GleeMart will read the final Total from the screenshot and calculate your **60% OFF** price automatically.',
  ].join('\n'));
}

export function extractFinalTotalFromOcr(text) {
  const lines = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const amountPattern = /(?:USD\s*)?\$?\s*(\d{1,4}(?:,\d{3})*(?:\.\d{2})?)/i;
  const totalPattern = /\b(?:tota[l1i]|grand\s+tota[l1i])\b/i;
  const candidates = [];

  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i];
    const next = lines[i + 1] || '';

    if (!totalPattern.test(current)) continue;
    if (/sub\s*tota[l1i]|total\s+(?:before|after)\s+(?:tax|discount|fees?)/i.test(current)) continue;

    const sameLine = current.match(amountPattern);
    if (sameLine) {
      const amount = Number(sameLine[1].replace(/,/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current });
        continue;
      }
    }

    const nextIsAmountOnly = /^\s*(?:USD\s*)?\$?\s*\d{1,4}(?:,\d{3})*(?:\.\d{2})?\s*$/.test(next);
    if (nextIsAmountOnly) {
      const amount = Number(next.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current + ' ' + next });
      }
    }
  }

  if (candidates.length === 0) return null;

  const candidate = candidates[candidates.length - 1];
  return {
    amount: Math.round(candidate.amount * 100) / 100,
    sourceLine: candidate.line,
  };
}

export async function ocrImageUrl(imageUrl) {
  const apiKey = process.env.OCR_SPACE_API_KEY || 'helloworld';
  const body = new URLSearchParams({
    url: imageUrl,
    language: 'auto',
    OCREngine: '2',
    isTable: 'true',
    scale: 'true',
    detectOrientation: 'true',
    isOverlayRequired: 'false',
  });

  const response = await fetch('https://api.ocr.space/parse/image', {
    method: 'POST',
    headers: { apikey: apiKey, 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) throw new Error('OCR service returned HTTP ' + response.status);

  const data = await response.json();
  if (data.IsErroredOnProcessing) {
    const details = Array.isArray(data.ErrorMessage) ? data.ErrorMessage.join('; ') : String(data.ErrorMessage || data.ErrorDetails || 'Unknown OCR error');
    throw new Error(details);
  }

  const text = Array.isArray(data.ParsedResults) ? data.ParsedResults.map(result => result?.ParsedText || '').join('\n') : '';
  if (!text.trim()) throw new Error('OCR returned no readable text');
  return text;
}
 + (finalTotal * 0.5).toFixed(2),
    '**GleeMart Price / Amount You Pay:** $' + customerTotal.toFixed(2),
    '',
    '**Accepted Payment Methods:** ' + UBER_EATS_PAYMENT_METHODS,
    '',
    'GleeMart staff will provide the payment information through the accepted payment methods above. Please wait for staff to confirm the payment details before sending payment.',
  ].join('\n'));
}

export function buildRetryScreenshotEmbed(guild) {
  return buildUberEatsFlowEmbed(guild, 'Checkout Screenshot Could Not Be Verified', [
    'I could not confidently identify the final **Total** from that screenshot.',
    '',
    'Please send a clearer Uber Eats checkout screenshot that shows the final **Total**, fees, and taxes. Do not type the total manually.',
  ].join('\n'));
}

export function buildGroupLinkReceivedEmbed(guild, groupLink = null) {
  return buildUberEatsFlowEmbed(guild, 'Group Order Received', [
    'Your Uber Eats group-order link has been received. The cart is already attached to that group order.',
    '',
    '**Next Step**',
    'Open the group-order link you submitted and select **Unlock Your Group Order**. Continue with the items already in the group order until you reach checkout.',
    '',
    '**Then send a clear screenshot of the Uber Eats checkout page showing the final Total, fees, and taxes in this ticket.**',
    'Do **not** place the order yet. GleeMart will read the final Total from the screenshot and calculate your **60% OFF** price automatically.',
  ].join('\n'));
}

export function extractFinalTotalFromOcr(text) {
  const lines = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const amountPattern = /(?:USD\s*)?\$?\s*(\d{1,4}(?:,\d{3})*(?:\.\d{2})?)/i;
  const totalPattern = /\b(?:tota[l1i]|grand\s+tota[l1i])\b/i;
  const candidates = [];

  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i];
    const next = lines[i + 1] || '';

    if (!totalPattern.test(current)) continue;
    if (/sub\s*tota[l1i]|total\s+(?:before|after)\s+(?:tax|discount|fees?)/i.test(current)) continue;

    const sameLine = current.match(amountPattern);
    if (sameLine) {
      const amount = Number(sameLine[1].replace(/,/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current });
        continue;
      }
    }

    const nextIsAmountOnly = /^\s*(?:USD\s*)?\$?\s*\d{1,4}(?:,\d{3})*(?:\.\d{2})?\s*$/.test(next);
    if (nextIsAmountOnly) {
      const amount = Number(next.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current + ' ' + next });
      }
    }
  }

  if (candidates.length === 0) return null;

  const candidate = candidates[candidates.length - 1];
  return {
    amount: Math.round(candidate.amount * 100) / 100,
    sourceLine: candidate.line,
  };
}

export async function ocrImageUrl(imageUrl) {
  const apiKey = process.env.OCR_SPACE_API_KEY || 'helloworld';
  const body = new URLSearchParams({
    url: imageUrl,
    language: 'auto',
    OCREngine: '2',
    isTable: 'true',
    scale: 'true',
    detectOrientation: 'true',
    isOverlayRequired: 'false',
  });

  const response = await fetch('https://api.ocr.space/parse/image', {
    method: 'POST',
    headers: { apikey: apiKey, 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) throw new Error('OCR service returned HTTP ' + response.status);

  const data = await response.json();
  if (data.IsErroredOnProcessing) {
    const details = Array.isArray(data.ErrorMessage) ? data.ErrorMessage.join('; ') : String(data.ErrorMessage || data.ErrorDetails || 'Unknown OCR error');
    throw new Error(details);
  }

  const text = Array.isArray(data.ParsedResults) ? data.ParsedResults.map(result => result?.ParsedText || '').join('\n') : '';
  if (!text.trim()) throw new Error('OCR returned no readable text');
  return text;
}
 + Number(customerTotal || 0).toFixed(2),
    '',
    'If the order wait reaches **1 hour**, you will receive options to continue waiting or save the paid amount as credit for a future order.',
  ].join('\\n'));
}

export function buildUberEatsProofEmbed(guild, flow, trackingUrl) {
  const orderDetails = flow?.orderDetails?.trim() || 'Order details were provided in the ticket.';
  const embed = buildUberEatsFlowEmbed(guild, '🍔 Uber Eats Order Proof', [
    '**Customer:** <@' + flow.userId + '>',
    '**Order:** ' + orderDetails,
    '**Original Uber Eats Total:** 
  return buildUberEatsFlowEmbed(guild, 'Checkout Screenshot Could Not Be Verified', [
    'I could not confidently identify the final **Total** from that screenshot.',
    '',
    'Please send a clearer Uber Eats checkout screenshot that shows the final **Total**, fees, and taxes. Do not type the total manually.',
  ].join('\n'));
}

export function buildGroupLinkReceivedEmbed(guild, groupLink = null) {
  return buildUberEatsFlowEmbed(guild, 'Group Order Received', [
    'Your Uber Eats group-order link has been received. The cart is already attached to that group order.',
    '',
    '**Next Step**',
    'Open the group-order link you submitted and select **Unlock Your Group Order**. Continue with the items already in the group order until you reach checkout.',
    '',
    '**Then send a clear screenshot of the Uber Eats checkout page showing the final Total, fees, and taxes in this ticket.**',
    'Do **not** place the order yet. GleeMart will read the final Total from the screenshot and calculate your **60% OFF** price automatically.',
  ].join('\n'));
}

export function extractFinalTotalFromOcr(text) {
  const lines = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const amountPattern = /(?:USD\s*)?\$?\s*(\d{1,4}(?:,\d{3})*(?:\.\d{2})?)/i;
  const totalPattern = /\b(?:tota[l1i]|grand\s+tota[l1i])\b/i;
  const candidates = [];

  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i];
    const next = lines[i + 1] || '';

    if (!totalPattern.test(current)) continue;
    if (/sub\s*tota[l1i]|total\s+(?:before|after)\s+(?:tax|discount|fees?)/i.test(current)) continue;

    const sameLine = current.match(amountPattern);
    if (sameLine) {
      const amount = Number(sameLine[1].replace(/,/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current });
        continue;
      }
    }

    const nextIsAmountOnly = /^\s*(?:USD\s*)?\$?\s*\d{1,4}(?:,\d{3})*(?:\.\d{2})?\s*$/.test(next);
    if (nextIsAmountOnly) {
      const amount = Number(next.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current + ' ' + next });
      }
    }
  }

  if (candidates.length === 0) return null;

  const candidate = candidates[candidates.length - 1];
  return {
    amount: Math.round(candidate.amount * 100) / 100,
    sourceLine: candidate.line,
  };
}

export async function ocrImageUrl(imageUrl) {
  const apiKey = process.env.OCR_SPACE_API_KEY || 'helloworld';
  const body = new URLSearchParams({
    url: imageUrl,
    language: 'auto',
    OCREngine: '2',
    isTable: 'true',
    scale: 'true',
    detectOrientation: 'true',
    isOverlayRequired: 'false',
  });

  const response = await fetch('https://api.ocr.space/parse/image', {
    method: 'POST',
    headers: { apikey: apiKey, 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) throw new Error('OCR service returned HTTP ' + response.status);

  const data = await response.json();
  if (data.IsErroredOnProcessing) {
    const details = Array.isArray(data.ErrorMessage) ? data.ErrorMessage.join('; ') : String(data.ErrorMessage || data.ErrorDetails || 'Unknown OCR error');
    throw new Error(details);
  }

  const text = Array.isArray(data.ParsedResults) ? data.ParsedResults.map(result => result?.ParsedText || '').join('\n') : '';
  if (!text.trim()) throw new Error('OCR returned no readable text');
  return text;
}
 + (finalTotal * 0.5).toFixed(2),
    '**GleeMart Price / Amount You Pay:** $' + customerTotal.toFixed(2),
    '',
    '**Accepted Payment Methods:** ' + UBER_EATS_PAYMENT_METHODS,
    '',
    'GleeMart staff will provide the payment information through the accepted payment methods above. Please wait for staff to confirm the payment details before sending payment.',
  ].join('\n'));
}

export function buildRetryScreenshotEmbed(guild) {
  return buildUberEatsFlowEmbed(guild, 'Checkout Screenshot Could Not Be Verified', [
    'I could not confidently identify the final **Total** from that screenshot.',
    '',
    'Please send a clearer Uber Eats checkout screenshot that shows the final **Total**, fees, and taxes. Do not type the total manually.',
  ].join('\n'));
}

export function buildGroupLinkReceivedEmbed(guild, groupLink = null) {
  return buildUberEatsFlowEmbed(guild, 'Group Order Received', [
    'Your Uber Eats group-order link has been received. The cart is already attached to that group order.',
    '',
    '**Next Step**',
    'Open the group-order link you submitted and select **Unlock Your Group Order**. Continue with the items already in the group order until you reach checkout.',
    '',
    '**Then send a clear screenshot of the Uber Eats checkout page showing the final Total, fees, and taxes in this ticket.**',
    'Do **not** place the order yet. GleeMart will read the final Total from the screenshot and calculate your **60% OFF** price automatically.',
  ].join('\n'));
}

export function extractFinalTotalFromOcr(text) {
  const lines = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const amountPattern = /(?:USD\s*)?\$?\s*(\d{1,4}(?:,\d{3})*(?:\.\d{2})?)/i;
  const totalPattern = /\b(?:tota[l1i]|grand\s+tota[l1i])\b/i;
  const candidates = [];

  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i];
    const next = lines[i + 1] || '';

    if (!totalPattern.test(current)) continue;
    if (/sub\s*tota[l1i]|total\s+(?:before|after)\s+(?:tax|discount|fees?)/i.test(current)) continue;

    const sameLine = current.match(amountPattern);
    if (sameLine) {
      const amount = Number(sameLine[1].replace(/,/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current });
        continue;
      }
    }

    const nextIsAmountOnly = /^\s*(?:USD\s*)?\$?\s*\d{1,4}(?:,\d{3})*(?:\.\d{2})?\s*$/.test(next);
    if (nextIsAmountOnly) {
      const amount = Number(next.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current + ' ' + next });
      }
    }
  }

  if (candidates.length === 0) return null;

  const candidate = candidates[candidates.length - 1];
  return {
    amount: Math.round(candidate.amount * 100) / 100,
    sourceLine: candidate.line,
  };
}

export async function ocrImageUrl(imageUrl) {
  const apiKey = process.env.OCR_SPACE_API_KEY || 'helloworld';
  const body = new URLSearchParams({
    url: imageUrl,
    language: 'auto',
    OCREngine: '2',
    isTable: 'true',
    scale: 'true',
    detectOrientation: 'true',
    isOverlayRequired: 'false',
  });

  const response = await fetch('https://api.ocr.space/parse/image', {
    method: 'POST',
    headers: { apikey: apiKey, 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) throw new Error('OCR service returned HTTP ' + response.status);

  const data = await response.json();
  if (data.IsErroredOnProcessing) {
    const details = Array.isArray(data.ErrorMessage) ? data.ErrorMessage.join('; ') : String(data.ErrorMessage || data.ErrorDetails || 'Unknown OCR error');
    throw new Error(details);
  }

  const text = Array.isArray(data.ParsedResults) ? data.ParsedResults.map(result => result?.ParsedText || '').join('\n') : '';
  if (!text.trim()) throw new Error('OCR returned no readable text');
  return text;
}
 + Number(flow.finalTotal || 0).toFixed(2),
    '**GleeMart 50% OFF Price:** 
  return buildUberEatsFlowEmbed(guild, 'Checkout Screenshot Could Not Be Verified', [
    'I could not confidently identify the final **Total** from that screenshot.',
    '',
    'Please send a clearer Uber Eats checkout screenshot that shows the final **Total**, fees, and taxes. Do not type the total manually.',
  ].join('\n'));
}

export function buildGroupLinkReceivedEmbed(guild, groupLink = null) {
  return buildUberEatsFlowEmbed(guild, 'Group Order Received', [
    'Your Uber Eats group-order link has been received. The cart is already attached to that group order.',
    '',
    '**Next Step**',
    'Open the group-order link you submitted and select **Unlock Your Group Order**. Continue with the items already in the group order until you reach checkout.',
    '',
    '**Then send a clear screenshot of the Uber Eats checkout page showing the final Total, fees, and taxes in this ticket.**',
    'Do **not** place the order yet. GleeMart will read the final Total from the screenshot and calculate your **60% OFF** price automatically.',
  ].join('\n'));
}

export function extractFinalTotalFromOcr(text) {
  const lines = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const amountPattern = /(?:USD\s*)?\$?\s*(\d{1,4}(?:,\d{3})*(?:\.\d{2})?)/i;
  const totalPattern = /\b(?:tota[l1i]|grand\s+tota[l1i])\b/i;
  const candidates = [];

  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i];
    const next = lines[i + 1] || '';

    if (!totalPattern.test(current)) continue;
    if (/sub\s*tota[l1i]|total\s+(?:before|after)\s+(?:tax|discount|fees?)/i.test(current)) continue;

    const sameLine = current.match(amountPattern);
    if (sameLine) {
      const amount = Number(sameLine[1].replace(/,/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current });
        continue;
      }
    }

    const nextIsAmountOnly = /^\s*(?:USD\s*)?\$?\s*\d{1,4}(?:,\d{3})*(?:\.\d{2})?\s*$/.test(next);
    if (nextIsAmountOnly) {
      const amount = Number(next.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current + ' ' + next });
      }
    }
  }

  if (candidates.length === 0) return null;

  const candidate = candidates[candidates.length - 1];
  return {
    amount: Math.round(candidate.amount * 100) / 100,
    sourceLine: candidate.line,
  };
}

export async function ocrImageUrl(imageUrl) {
  const apiKey = process.env.OCR_SPACE_API_KEY || 'helloworld';
  const body = new URLSearchParams({
    url: imageUrl,
    language: 'auto',
    OCREngine: '2',
    isTable: 'true',
    scale: 'true',
    detectOrientation: 'true',
    isOverlayRequired: 'false',
  });

  const response = await fetch('https://api.ocr.space/parse/image', {
    method: 'POST',
    headers: { apikey: apiKey, 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) throw new Error('OCR service returned HTTP ' + response.status);

  const data = await response.json();
  if (data.IsErroredOnProcessing) {
    const details = Array.isArray(data.ErrorMessage) ? data.ErrorMessage.join('; ') : String(data.ErrorMessage || data.ErrorDetails || 'Unknown OCR error');
    throw new Error(details);
  }

  const text = Array.isArray(data.ParsedResults) ? data.ParsedResults.map(result => result?.ParsedText || '').join('\n') : '';
  if (!text.trim()) throw new Error('OCR returned no readable text');
  return text;
}
 + (finalTotal * 0.5).toFixed(2),
    '**GleeMart Price / Amount You Pay:** $' + customerTotal.toFixed(2),
    '',
    '**Accepted Payment Methods:** ' + UBER_EATS_PAYMENT_METHODS,
    '',
    'GleeMart staff will provide the payment information through the accepted payment methods above. Please wait for staff to confirm the payment details before sending payment.',
  ].join('\n'));
}

export function buildRetryScreenshotEmbed(guild) {
  return buildUberEatsFlowEmbed(guild, 'Checkout Screenshot Could Not Be Verified', [
    'I could not confidently identify the final **Total** from that screenshot.',
    '',
    'Please send a clearer Uber Eats checkout screenshot that shows the final **Total**, fees, and taxes. Do not type the total manually.',
  ].join('\n'));
}

export function buildGroupLinkReceivedEmbed(guild, groupLink = null) {
  return buildUberEatsFlowEmbed(guild, 'Group Order Received', [
    'Your Uber Eats group-order link has been received. The cart is already attached to that group order.',
    '',
    '**Next Step**',
    'Open the group-order link you submitted and select **Unlock Your Group Order**. Continue with the items already in the group order until you reach checkout.',
    '',
    '**Then send a clear screenshot of the Uber Eats checkout page showing the final Total, fees, and taxes in this ticket.**',
    'Do **not** place the order yet. GleeMart will read the final Total from the screenshot and calculate your **60% OFF** price automatically.',
  ].join('\n'));
}

export function extractFinalTotalFromOcr(text) {
  const lines = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const amountPattern = /(?:USD\s*)?\$?\s*(\d{1,4}(?:,\d{3})*(?:\.\d{2})?)/i;
  const totalPattern = /\b(?:tota[l1i]|grand\s+tota[l1i])\b/i;
  const candidates = [];

  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i];
    const next = lines[i + 1] || '';

    if (!totalPattern.test(current)) continue;
    if (/sub\s*tota[l1i]|total\s+(?:before|after)\s+(?:tax|discount|fees?)/i.test(current)) continue;

    const sameLine = current.match(amountPattern);
    if (sameLine) {
      const amount = Number(sameLine[1].replace(/,/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current });
        continue;
      }
    }

    const nextIsAmountOnly = /^\s*(?:USD\s*)?\$?\s*\d{1,4}(?:,\d{3})*(?:\.\d{2})?\s*$/.test(next);
    if (nextIsAmountOnly) {
      const amount = Number(next.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current + ' ' + next });
      }
    }
  }

  if (candidates.length === 0) return null;

  const candidate = candidates[candidates.length - 1];
  return {
    amount: Math.round(candidate.amount * 100) / 100,
    sourceLine: candidate.line,
  };
}

export async function ocrImageUrl(imageUrl) {
  const apiKey = process.env.OCR_SPACE_API_KEY || 'helloworld';
  const body = new URLSearchParams({
    url: imageUrl,
    language: 'auto',
    OCREngine: '2',
    isTable: 'true',
    scale: 'true',
    detectOrientation: 'true',
    isOverlayRequired: 'false',
  });

  const response = await fetch('https://api.ocr.space/parse/image', {
    method: 'POST',
    headers: { apikey: apiKey, 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) throw new Error('OCR service returned HTTP ' + response.status);

  const data = await response.json();
  if (data.IsErroredOnProcessing) {
    const details = Array.isArray(data.ErrorMessage) ? data.ErrorMessage.join('; ') : String(data.ErrorMessage || data.ErrorDetails || 'Unknown OCR error');
    throw new Error(details);
  }

  const text = Array.isArray(data.ParsedResults) ? data.ParsedResults.map(result => result?.ParsedText || '').join('\n') : '';
  if (!text.trim()) throw new Error('OCR returned no readable text');
  return text;
}
 + Number(flow.customerTotal || 0).toFixed(2),
    '**Tracking:** ' + trackingUrl,
  ].join('\\n'));
  if (flow?.screenshotUrl) embed.setImage(flow.screenshotUrl);
  return embed;
}

export function buildUberEatsReviewEmbed(guild, review, userId) {
  return buildUberEatsFlowEmbed(guild, '⭐ New Uber Eats Review', [
    '**Customer:** <@' + userId + '>',
    '',
    review.trim(),
  ].join('\\n'));
}

export function buildRetryScreenshotEmbed(guild) {
  return buildUberEatsFlowEmbed(guild, 'Checkout Screenshot Could Not Be Verified', [
    'I could not confidently identify the final **Total** from that screenshot.',
    '',
    'Please send a clearer Uber Eats checkout screenshot that shows the final **Total**, fees, and taxes. Do not type the total manually.',
  ].join('\n'));
}

export function buildGroupLinkReceivedEmbed(guild, groupLink = null) {
  return buildUberEatsFlowEmbed(guild, 'Group Order Received', [
    'Your Uber Eats group-order link has been received. The cart is already attached to that group order.',
    '',
    '**Next Step**',
    'Open the group-order link you submitted and select **Unlock Your Group Order**. Continue with the items already in the group order until you reach checkout.',
    '',
    '**Then send a clear screenshot of the Uber Eats checkout page showing the final Total, fees, and taxes in this ticket.**',
    'Do **not** place the order yet. GleeMart will read the final Total from the screenshot and calculate your **60% OFF** price automatically.',
  ].join('\n'));
}

export function extractFinalTotalFromOcr(text) {
  const lines = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const amountPattern = /(?:USD\s*)?\$?\s*(\d{1,4}(?:,\d{3})*(?:\.\d{2})?)/i;
  const totalPattern = /\b(?:tota[l1i]|grand\s+tota[l1i])\b/i;
  const candidates = [];

  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i];
    const next = lines[i + 1] || '';

    if (!totalPattern.test(current)) continue;
    if (/sub\s*tota[l1i]|total\s+(?:before|after)\s+(?:tax|discount|fees?)/i.test(current)) continue;

    const sameLine = current.match(amountPattern);
    if (sameLine) {
      const amount = Number(sameLine[1].replace(/,/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current });
        continue;
      }
    }

    const nextIsAmountOnly = /^\s*(?:USD\s*)?\$?\s*\d{1,4}(?:,\d{3})*(?:\.\d{2})?\s*$/.test(next);
    if (nextIsAmountOnly) {
      const amount = Number(next.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current + ' ' + next });
      }
    }
  }

  if (candidates.length === 0) return null;

  const candidate = candidates[candidates.length - 1];
  return {
    amount: Math.round(candidate.amount * 100) / 100,
    sourceLine: candidate.line,
  };
}

export async function ocrImageUrl(imageUrl) {
  const apiKey = process.env.OCR_SPACE_API_KEY || 'helloworld';
  const body = new URLSearchParams({
    url: imageUrl,
    language: 'auto',
    OCREngine: '2',
    isTable: 'true',
    scale: 'true',
    detectOrientation: 'true',
    isOverlayRequired: 'false',
  });

  const response = await fetch('https://api.ocr.space/parse/image', {
    method: 'POST',
    headers: { apikey: apiKey, 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) throw new Error('OCR service returned HTTP ' + response.status);

  const data = await response.json();
  if (data.IsErroredOnProcessing) {
    const details = Array.isArray(data.ErrorMessage) ? data.ErrorMessage.join('; ') : String(data.ErrorMessage || data.ErrorDetails || 'Unknown OCR error');
    throw new Error(details);
  }

  const text = Array.isArray(data.ParsedResults) ? data.ParsedResults.map(result => result?.ParsedText || '').join('\n') : '';
  if (!text.trim()) throw new Error('OCR returned no readable text');
  return text;
}
 + (finalTotal * 0.5).toFixed(2),
    '**GleeMart Price / Amount You Pay:** $' + customerTotal.toFixed(2),
    '',
    '**Accepted Payment Methods:** ' + UBER_EATS_PAYMENT_METHODS,
    '',
    'GleeMart staff will provide the payment information through the accepted payment methods above. Please wait for staff to confirm the payment details before sending payment.',
  ].join('\n'));
}

export function buildRetryScreenshotEmbed(guild) {
  return buildUberEatsFlowEmbed(guild, 'Checkout Screenshot Could Not Be Verified', [
    'I could not confidently identify the final **Total** from that screenshot.',
    '',
    'Please send a clearer Uber Eats checkout screenshot that shows the final **Total**, fees, and taxes. Do not type the total manually.',
  ].join('\n'));
}

export function buildGroupLinkReceivedEmbed(guild, groupLink = null) {
  return buildUberEatsFlowEmbed(guild, 'Group Order Received', [
    'Your Uber Eats group-order link has been received. The cart is already attached to that group order.',
    '',
    '**Next Step**',
    'Open the group-order link you submitted and select **Unlock Your Group Order**. Continue with the items already in the group order until you reach checkout.',
    '',
    '**Then send a clear screenshot of the Uber Eats checkout page showing the final Total, fees, and taxes in this ticket.**',
    'Do **not** place the order yet. GleeMart will read the final Total from the screenshot and calculate your **60% OFF** price automatically.',
  ].join('\n'));
}

export function extractFinalTotalFromOcr(text) {
  const lines = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const amountPattern = /(?:USD\s*)?\$?\s*(\d{1,4}(?:,\d{3})*(?:\.\d{2})?)/i;
  const totalPattern = /\b(?:tota[l1i]|grand\s+tota[l1i])\b/i;
  const candidates = [];

  for (let i = 0; i < lines.length; i += 1) {
    const current = lines[i];
    const next = lines[i + 1] || '';

    if (!totalPattern.test(current)) continue;
    if (/sub\s*tota[l1i]|total\s+(?:before|after)\s+(?:tax|discount|fees?)/i.test(current)) continue;

    const sameLine = current.match(amountPattern);
    if (sameLine) {
      const amount = Number(sameLine[1].replace(/,/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current });
        continue;
      }
    }

    const nextIsAmountOnly = /^\s*(?:USD\s*)?\$?\s*\d{1,4}(?:,\d{3})*(?:\.\d{2})?\s*$/.test(next);
    if (nextIsAmountOnly) {
      const amount = Number(next.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(amount) && amount > 0 && amount < 10000) {
        candidates.push({ amount, line: current + ' ' + next });
      }
    }
  }

  if (candidates.length === 0) return null;

  const candidate = candidates[candidates.length - 1];
  return {
    amount: Math.round(candidate.amount * 100) / 100,
    sourceLine: candidate.line,
  };
}

export async function ocrImageUrl(imageUrl) {
  const apiKey = process.env.OCR_SPACE_API_KEY || 'helloworld';
  const body = new URLSearchParams({
    url: imageUrl,
    language: 'auto',
    OCREngine: '2',
    isTable: 'true',
    scale: 'true',
    detectOrientation: 'true',
    isOverlayRequired: 'false',
  });

  const response = await fetch('https://api.ocr.space/parse/image', {
    method: 'POST',
    headers: { apikey: apiKey, 'content-type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) throw new Error('OCR service returned HTTP ' + response.status);

  const data = await response.json();
  if (data.IsErroredOnProcessing) {
    const details = Array.isArray(data.ErrorMessage) ? data.ErrorMessage.join('; ') : String(data.ErrorMessage || data.ErrorDetails || 'Unknown OCR error');
    throw new Error(details);
  }

  const text = Array.isArray(data.ParsedResults) ? data.ParsedResults.map(result => result?.ParsedText || '').join('\n') : '';
  if (!text.trim()) throw new Error('OCR returned no readable text');
  return text;
}
