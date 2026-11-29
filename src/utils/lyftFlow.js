import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';

export const LYFT_PAYMENT_METHODS = 'Chime • Zelle • Crypto';

export function buildLyftFlowEmbed(guild, title, description) {
  return new EmbedBuilder()
    .setAuthor({
      name: 'GleeMart · Lyft',
      iconURL: guild?.client?.user?.displayAvatarURL({ extension: 'png', size: 128 }),
    })
    .setTitle(title)
    .setDescription(description)
    .setColor('#FF00BF')
    .setFooter({ text: 'GleeMart · Lyft · Private ride support' });
}

export function buildLyftInitialGuide(guild, member = null) {
  const embed = buildLyftFlowEmbed(guild, 'Lyft · Ride Services · Guided Checkout', [
    '**55% off your ride.**',
    '',
    'Enter your pickup location, then your drop-off location, then send a screenshot of the ride quote. Staff confirms your price before payment and books your ride afterward.',
    '',
    '**Ride types:** Regular • XL • Black Truck (Luxury)',
    '',
    '**Yes, I Agree** starts your ride. **No, Close Ticket** deletes this ticket.',
    '',
    '**Store**',
    'Lyft',
    '',
    '**Order Type**',
    'Ride Services',
    '',
    '**Customer**',
    member ? `${member} (customer)` : 'Your Discord account is shown in this private ticket.',
    '',
    '**Public checkout privacy** · Anonymous is **ON** by default. Leave it on to hide your identity from checkout posts, or turn it OFF to show who ordered. Staff still sees your private ticket details.',
  ].join('\n'));

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('lyft_agree')
      .setLabel('Yes, I Agree')
      .setStyle(ButtonStyle.Success)
      .setEmoji('✅'),
    new ButtonBuilder()
      .setCustomId('lyft_close')
      .setLabel('No, Close Ticket')
      .setStyle(ButtonStyle.Danger)
      .setEmoji('❌'),
    new ButtonBuilder()
      .setCustomId('lyft_question')
      .setLabel('I Have A Question')
      .setStyle(ButtonStyle.Secondary)
      .setEmoji('❓'),
  );

  return { embed, components: [row] };
}

export function buildLyftPickupStep(guild) {
  return buildLyftFlowEmbed(guild, 'Lyft · Pickup Details', [
    '**Step 1 of 3 — Pickup location**',
    '',
    'Enter your **full pickup address**. Include the street address, city, state, ZIP code, and apartment/unit when applicable.',
    '',
    'Your pickup address stays inside this private ticket and is only used by staff to prepare the ride request.',
  ].join('\n'));
}

export function buildLyftDropoffStep(guild, pickupAddress) {
  return buildLyftFlowEmbed(guild, 'Lyft · Drop-off Details', [
    '**Step 2 of 3 — Drop-off location**',
    '',
    'Pickup saved:',
    `**${pickupAddress}**`,
    '',
    'Now enter your **full drop-off address**. Include the street address, city, state, ZIP code, and apartment/unit when applicable.',
  ].join('\n'));
}

export function buildLyftRideDetailsStep(guild, flow) {
  return buildLyftFlowEmbed(guild, 'Lyft · Confirm Ride Details', [
    '**Step 3 of 3 — Confirm your ride**',
    '',
    `**Pickup:** ${flow.pickupAddress || 'Not entered'}`,
    `**Drop-off:** ${flow.dropoffAddress || 'Not entered'}`,
    `**Ride Type:** ${flow.rideType || 'Not selected'}`,
    '',
    'Select your ride type above, then use **Confirm Ride** when everything is correct.',
    '',
    '**55% OFF** will be applied to the staff-confirmed ride quote. Staff will confirm the final amount before payment.',
  ].join('\n'));
}

export function buildLyftRideTypeSelect(selectedRideType = null) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('lyft_ride_type')
      .setPlaceholder('Select your ride type')
      .setMinValues(1)
      .setMaxValues(1)
      .addOptions(
        {
          label: 'Regular',
          value: 'Regular',
          description: 'Standard Lyft ride',
          emoji: '🚗',
          default: selectedRideType === 'Regular',
        },
        {
          label: 'XL',
          value: 'XL',
          description: 'Extra seating capacity',
          emoji: '🚙',
          default: selectedRideType === 'XL',
        },
        {
          label: 'Black Truck (Luxury)',
          value: 'Black Truck (Luxury)',
          description: 'Luxury ride option',
          emoji: '🖤',
          default: selectedRideType === 'Black Truck (Luxury)',
        },
      ),
  );
}

export function buildLyftPickupButtons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('lyft_enter_pickup')
        .setLabel('Enter Pickup Details')
        .setStyle(ButtonStyle.Primary)
        .setEmoji('📍'),
      new ButtonBuilder()
        .setCustomId('lyft_back_start')
        .setLabel('Back')
        .setStyle(ButtonStyle.Secondary)
        .setEmoji('↩️'),
    ),
  ];
}

export function buildLyftDropoffButtons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('lyft_enter_dropoff')
        .setLabel('Enter Drop-off Details')
        .setStyle(ButtonStyle.Primary)
        .setEmoji('📍'),
      new ButtonBuilder()
        .setCustomId('lyft_back_pickup')
        .setLabel('Back')
        .setStyle(ButtonStyle.Secondary)
        .setEmoji('↩️'),
    ),
  ];
}

export function buildLyftConfirmButtons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('lyft_confirm_ride')
        .setLabel('Confirm Ride')
        .setStyle(ButtonStyle.Success)
        .setEmoji('✅'),
      new ButtonBuilder()
        .setCustomId('lyft_edit_ride_details')
        .setLabel('Edit Ride Details')
        .setStyle(ButtonStyle.Primary)
        .setEmoji('✏️'),
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('lyft_back_pickup')
        .setLabel('Back')
        .setStyle(ButtonStyle.Secondary)
        .setEmoji('↩️'),
      new ButtonBuilder()
        .setCustomId('lyft_help')
        .setLabel('Help')
        .setStyle(ButtonStyle.Secondary)
        .setEmoji('❓'),
    ),
  ];
}

export function buildLyftStaffAwaitingQuoteEmbed(guild) {
  return buildLyftFlowEmbed(guild, 'Lyft · Ride Submitted', [
    'Your ride details have been confirmed and sent to GleeMart staff.',
    '',
    '**Next:** Staff will review the ride request, confirm the quote, apply **55% OFF**, and reply in this ticket with the final amount and accepted payment methods.',
    '',
    '**Accepted Payment Methods:** ' + LYFT_PAYMENT_METHODS,
    '',
    'Please wait for staff to confirm the final amount before sending payment.',
  ].join('\n'));
}
