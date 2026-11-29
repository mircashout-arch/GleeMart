import { getTicketData, saveTicketData } from '../../../utils/database.js';
import { buildLyftRideDetailsStep, buildLyftRideTypeSelect, buildLyftConfirmButtons } from '../../../utils/lyftFlow.js';
import { getTicketPermissionContext } from '../../../utils/ticket/ticketPermissions.js';
import { createError, ErrorTypes, handleInteractionError } from '../../../utils/errorHandler.js';

export default {
  name: 'lyft_ride_type',

  async execute(interaction, client) {
    try {
      if (!interaction.inGuild()) {
        await interaction.reply({
          content: 'This action can only be used in a server.',
          ephemeral: true,
        });
        return;
      }

      const context = await getTicketPermissionContext({ client, interaction });
      if (
        !context.ticketData ||
        String(context.ticketData.userId) !== String(interaction.user.id) ||
        context.ticketData.service !== 'lyft'
      ) {
        throw createError(
          'Lyft customer permission denied',
          ErrorTypes.PERMISSION,
          'Only the customer who opened this Lyft ticket can select the ride type.',
        );
      }

      const rideType = interaction.values?.[0];
      if (!['Regular', 'XL', 'Black Truck (Luxury)'].includes(rideType)) {
        await interaction.reply({
          content: 'Please select a valid Lyft ride type.',
          ephemeral: true,
        });
        return;
      }

      await interaction.deferUpdate();

      const flow = context.ticketData.lyftFlow || {};
      const updatedFlow = {
        ...flow,
        stage: 'ride_details',
        rideType,
        rideTypeSelectedAt: new Date().toISOString(),
      };

      await saveTicketData(interaction.guildId, interaction.channelId, {
        ...context.ticketData,
        service: 'lyft',
        lyftFlow: updatedFlow,
      });

      await interaction.message.edit({
        embeds: [buildLyftRideDetailsStep(interaction.guild, updatedFlow)],
        components: [
          buildLyftRideTypeSelect(rideType),
          ...buildLyftConfirmButtons(),
        ],
      });
    } catch (error) {
      await handleInteractionError(interaction, error, {
        type: 'select_menu',
        customId: interaction.customId,
        handler: 'lyft_ride_type',
      });
    }
  },
};
