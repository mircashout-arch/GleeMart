import {
  ActionRowBuilder,
  ChannelType,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { getGuildConfig, setGuildConfig } from '../../services/config/guildConfig.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { replyUserError, ErrorTypes } from '../../utils/errorHandler.js';

const LYFT_LOGO = 'https://img.icons8.com/color/512/lyft.png';

const PANEL_MESSAGE = [
  '**55% off your ride.**',
  '',
  '**1.** Enter your pickup location, then your drop-off. Choose Regular, XL or Black Truck (Luxury).',
  '**2.** Send a screenshot of your ride quote.',
  '**3.** Pay the staff-confirmed price.',
  '',
  'Use the Ticket Tool panel in this channel to open your private ride ticket.',
  'Your driver, vehicle and tracking details appear there after booking.',
  '',
  '**NoEats · Lyft · Private ride support**',
].join('\n');

export default {
  data: new SlashCommandBuilder()
    .setName('lyftpanel')
    .setDescription('Post the GleeMart Lyft ride-services ticket panel.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addChannelOption(option =>
      option
        .setName('panel_channel')
        .setDescription('Channel where the Lyft panel should be posted.')
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(false)
    ),
  category: 'ticket',

  async execute(interaction, config, client) {
    if (!interaction.member?.permissions.has(PermissionFlagsBits.ManageChannels)) {
      return replyUserError(interaction, {
        type: ErrorTypes.PERMISSION,
        message: 'You need the Manage Channels permission to post the Lyft panel.',
      });
    }

    const deferred = await InteractionHelper.safeDefer(interaction, {
      flags: MessageFlags.Ephemeral,
    });
    if (!deferred) return;

    const guildConfig = await getGuildConfig(client, interaction.guildId);
    if (!guildConfig?.ticketCategoryId) {
      return replyUserError(interaction, {
        type: ErrorTypes.CONFIGURATION,
        message: 'The ticket system has not been set up yet. Run /ticket setup first so Lyft tickets have a category to use.',
      });
    }

    const selectedChannel = interaction.options.getChannel('panel_channel');
    const panelChannelId = selectedChannel?.id || guildConfig.lyftPanelChannelId || interaction.channelId;
    const panelChannel = await interaction.guild.channels.fetch(panelChannelId).catch(() => null);

    if (!panelChannel?.isTextBased()) {
      return replyUserError(interaction, {
        type: ErrorTypes.CONFIGURATION,
        message: 'The selected Lyft panel channel could not be found.',
      });
    }

    const embed = new EmbedBuilder()
      .setAuthor({
        name: 'GleeMart — Powered by Lyft',
        iconURL: LYFT_LOGO,
      })
      .setTitle('🚕 **55% OFF Lyft — Ride Services**')
      .setDescription(PANEL_MESSAGE)
      .setThumbnail(LYFT_LOGO)
      .setColor('#FF00BF')
      .setFooter({ text: 'GleeMart • Lyft • Private ride support' });

    const buttonRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('create_lyft_ticket')
        .setLabel('Create Ride Ticket')
        .setStyle(ButtonStyle.Success)
        .setEmoji('🎫'),
    );

    const sentPanel = await panelChannel.send({
      embeds: [embed],
      components: [buttonRow],
    });

    await setGuildConfig(client, interaction.guildId, {
      lyftPanelChannelId: panelChannel.id,
      lyftPanelMessageId: sentPanel.id,
      lyftPanelMessage: PANEL_MESSAGE,
    });

    return InteractionHelper.safeEditReply(interaction, {
      content: `✅ Lyft panel posted in ${panelChannel}.`,
    });
  },
};
