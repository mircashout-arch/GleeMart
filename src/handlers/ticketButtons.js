  name: 'ubereats_delivery_detail_button',
  async execute(interaction, client, args) {
    const action = args?.[0];
    try {
      if (!(await ensureGuildContext(interaction))) return;

      if (action === 'continue_group_link') {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const ticketData = await getTicketData(interaction.guildId, interaction.channelId);
        if (!ticketData || String(ticketData.userId) !== String(interaction.user.id)) {
          return await replyUserError(interaction, { type: ErrorTypes.PERMISSION, message: 'Only the customer who opened this ticket can continue.' });
        }

        const flow = ticketData.uberEatsFlow || {};
        const restaurantName = String(flow.restaurantName || '').trim();
        const deliveryAddress = String(flow.deliveryAddress || '').trim();
        if (!restaurantName || !deliveryAddress) {
          return await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'Your delivery details are incomplete. Please press Edit Details and enter the restaurant and delivery address.' });
        }

        const updatedFlow = { ...flow, stage: 'awaiting_group_link' };
        await saveTicketData(interaction.guildId, interaction.channelId, { ...ticketData, uberEatsFlow: updatedFlow });

        const embed = buildUberEatsFlowEmbed(interaction.guild, '🔗 Add Your Uber Eats Group Link', [
          '**Step 3 of 6 · Group Order** ▰▰▱▱▱▱',
          '',
          'Build your Uber Eats group cart using the restaurant and delivery address above.',
          'Keep the group order **unlocked** while building it.',
          'When your cart is ready, press **Send Uber Eats Group Link** and paste the invite link.',
          '',
          '🍽️ **Restaurant**',
          restaurantName,
          '📍 **Delivery Address**',
          deliveryAddress,
        ].join('\n'));

        await interaction.channel.send({
          embeds: [embed],
          components: [new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('ubereats_group_link').setLabel('Send Uber Eats Group Link').setStyle(ButtonStyle.Primary).setEmoji('🔗'),
          )],
        });
        return await interaction.editReply({ content: 'Step 3 group-order instructions are now posted in the ticket.' });
      }

      const context = await assertUberEatsCustomer(interaction, client, 'update your delivery details');
      const flow = context.ticketData.uberEatsFlow || {};

      if (action === 'start_over') {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        await saveTicketData(interaction.guildId, interaction.channelId, { ...context.ticketData, uberEatsFlow: { ...flow, stage: 'awaiting_fulfillment', groupLink: null, screenshotUrl: null, finalTotal: null, customerTotal: null } });
        await interaction.channel.send({ embeds: [buildUberEatsFulfillmentChoiceEmbed(interaction.guild, `<@${interaction.user.id}>`)], components: buildUberEatsFulfillmentButtons() });
        return await interaction.editReply({ content: 'Started over. Choose Pickup or Delivery below.' });
      }

      if (action === 'edit_details') {
        const modal = new ModalBuilder().setCustomId(`ubereats_delivery_details_modal:${flow.fulfillmentType || 'delivery'}`).setTitle('Delivery Order Details');
        const makeInput = (id, label, value, style = TextInputStyle.Short, required = false, maxLength = 500) => new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setValue(String(value || '').slice(0, maxLength)).setRequired(required).setMaxLength(maxLength);
        modal.addComponents(
          new ActionRowBuilder().addComponents(makeInput('restaurant_name', 'Restaurant Name (full name please)', flow.restaurantName, TextInputStyle.Short, true, 100)),
          new ActionRowBuilder().addComponents(makeInput('delivery_address', 'Your Delivery Address (NOT restaurant)', flow.deliveryAddress, TextInputStyle.Short, true, 200)),
          new ActionRowBuilder().addComponents(makeInput('order_name', 'Name on the Order (optional)', flow.orderName)),
          new ActionRowBuilder().addComponents(makeInput('phone', 'Your Phone Number (optional)', flow.phone)),
          new ActionRowBuilder().addComponents(makeInput('delivery_instructions', 'Delivery Instructions (optional)', flow.deliveryInstructions, TextInputStyle.Paragraph)),
        );
        return await interaction.showModal(modal);
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const updates = {};
      if (action === 'leave_at_door' || action === 'meet_at_door') updates.deliveryHandoff = action === 'leave_at_door' ? 'Leave at Door' : 'Meet at Door';
      else if (action === 'standard_delivery') updates.deliveryType = 'Standard Delivery';
      else if (action === 'remember_info') updates.rememberedInfoAt = new Date().toISOString();
      else return await replyUserError(interaction, { type: ErrorTypes.VALIDATION, message: 'Unknown delivery detail action.' });

      await saveTicketData(interaction.guildId, interaction.channelId, { ...context.ticketData, uberEatsFlow: { ...flow, ...updates } });
      await interaction.channel.send({ embeds: [buildUberEatsDeliveryDetailsEmbed(interaction.guild, { ...flow, ...updates })], components: buildUberEatsDeliveryDetailsButtons() });
      await interaction.editReply({ content: 'Saved.' });
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId, handler: 'ubereats_delivery_detail_button' });
    }
  }  },
};

const uberEatsGroupLinkModalHandler = {
  name: 'ubereats_group_link_modal',
  async execute(interaction) {
    try {