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
      new ButtonBuilder().setCustomId('ubereats_screenshot_help').setLabel('Help With This Step').setStyle(ButtonStyle.Secondary).setEmoji('❓'),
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

export function buildScreenshotHelpEmbed(guild) {
  return buildUberEatsFlowEmbed(guild, 'Help for This Step', [
    '**Checkout screenshot help**',
    'Continue through Uber Eats checkout until the final **Total**, fees, and taxes are visible.',
    'Send a clear screenshot of that checkout screen in this ticket. Do not type the total manually.',
    '',
    '**Need a person?**',
    'Type your question in this ticket so staff can help.',
  ].join('\n'));
}

export function buildScreenshotPromptEmbed(guild) {
  return buildUberEatsFlowEmbed(guild, 'Step 3 — Send your checkout screenshot', [
    'After unlocking, continue to checkout and send a **clear screenshot showing the final Total, fees, and taxes**.',
    'GleeMart will read the total automatically and calculate your **50% OFF** price.',
  ].join('\n'));
}

export function extractCheckoutDetailsFromOcr(text) {
  const lines = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const addressIndex = lines.findIndex(line =>
    /\b\d{1,6}\s+[A-Za-z0-9.'-]+(?:\s+[A-Za-z0-9.'-]+){1,5}\s+(?:Dr|Drive|St|Street|Rd|Road|Ave|Avenue|Blvd|Boulevard|Ln|Lane|Ct|Court|Pkwy|Parkway)\b/i.test(line)
  );

  const address = addressIndex >= 0 ? lines[addressIndex] : 'See checkout screenshot';
  const restaurant = addressIndex > 0 ? lines[addressIndex - 1] : 'See checkout screenshot';
  const phoneMatch = lines.join(' ').match(/(?:phone|tel|mobile)[:\s-]*([+]?1?[\s.-]?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/i);

  return { restaurant, address, phone: phoneMatch?.[1] || 'N/A' };
}

export function buildStaffReviewEmbed(guild, screenshotUrl = null, details = {}) {
  const groupLink = details.groupLink || '';
  const description = [
    '**Step 4 of 6 · Staff Review** ▰▰▰▰▱▱\n\n**Your group link and totals screenshot are saved.**',
    `**Customer:** ${details.customerMention || 'Customer'} — check the restaurant, group link and delivery address below.`,
    '**Confirm Cart Details** continues to staff pricing; it does not place or pay for the order.',
    '**Staff:** inspect the checkout Total, fees and taxes before setting the customer’s price.',
    '',
    '📦 **Your food will be delivered to whatever address the group order is set to** — make sure it matches your delivery address below.',
    '',
    '**Cart over the limit?** Split it into 2 orders. Place the first, then tap **Build Another Cart** and reuse the same link.',
  ].join('\n');

  const embed = buildUberEatsFlowEmbed(guild, 'Review Cart Before Pricing', description)
    .addFields(
      { name: '🍽️ Restaurant', value: String(details.restaurant || 'See checkout screenshot'), inline: false },
      { name: '📍 Address', value: String(details.address || 'See checkout screenshot'), inline: false },
      { name: '🔗 Group Link', value: groupLink ? `[Join Cart](${groupLink})` : 'See ticket history', inline: false },
      { name: '📞 Phone', value: String(details.phone || 'N/A'), inline: false },
      { name: '👤 Customer', value: String(details.customerMention || 'Customer'), inline: false },
    );

  if (screenshotUrl) embed.setImage(screenshotUrl);
  return embed;
}

export function buildStaffCheckoutReviewEmbed(guild, screenshotUrl = null) {
  const embed = buildUberEatsFlowEmbed(guild, 'Staff · Review Customer Checkout Total', [
    'Check that this shows the final **Total**, fees and taxes. If correct, leave it here and continue normally. If it only shows items/Subtotal, press **Request New Screenshot**.',
  ].join('\n'));
  if (screenshotUrl) embed.setImage(screenshotUrl);
  return embed;
}

export function buildPaymentResultEmbed(guild, finalTotal, customerTotal) {
  return buildUberEatsFlowEmbed(guild, 'Step 4 — Payment', [
    '**Uber Eats Final Total:** $' + finalTotal.toFixed(2),
    '**50% OFF:** $' + (finalTotal * 0.5).toFixed(2),
    '**GleeMart Price / Amount You Pay:** $' + customerTotal.toFixed(2),
    '**Accepted Payment Methods:** ' + UBER_EATS_PAYMENT_METHODS,
    'Staff will ask how you would like to pay. Pay using the method staff provides, then wait for staff to confirm that your payment was received.',
    '**50% OFF before rounding** • **Delivery only** • **Minimum $30**',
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
  return buildUberEatsFlowEmbed(guild, 'Step 2 — Unlock Your Group Order', [
    'The group link already contains your cart. You do **not** need to build another order.',
    'Open the group-order link and select **Unlock Your Group Order**. Return to this ticket and press **I Unlocked My Group Order**.',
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
