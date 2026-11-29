import { getColor } from '../../config/bot.js';
import {
    ActionRowBuilder,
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

const TICKET_OPENER_ROLE_ID = '1576393151680225290';

const PANEL_MESSAGE = `:svc_ubereats: **GleeMart — Uber Eats Guide**\n\n**60% OFF Uber Eats Delivery**\nYour favorites for less. Open a ticket and we’ll guide you through your delivery order.\n\n🛵 **Delivery only**\n💸 **60% off before rounding**\n🍽️ **Big chains & local restaurants**\n\n**Your team:** <@754770403049865237>\n\n**Start Here**\n1. Open a ticket and follow the Uber Eats guide.\n2. Confirm your restaurant and delivery address.\n3. Follow the order instructions and add your items.\n4. Pay your confirmed total, then watch for order updates.\n\n:cur_money_bag: **Accepted Payments**\n:pay_cashapp: CashApp • :pay_zelle: Zelle • :pay_venmo: Venmo • :pay_chime: Chime • 💳 Card & more`;

function resolveCustomEmojis(guild, message) {
    return message.replace(/:([a-zA-Z0-9_]+):/g, (match, name) => {
        const emoji = guild.emojis.cache.find((item) => item.name === name);
        return emoji ? emoji.toString() : match;
    });
}

export default {
    data: new SlashCommandBuilder()
        .setName('ubereatspanel')
        .setDescription('Post the GleeMart Uber Eats ticket panel.')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
    category: 'ticket',

    async execute(interaction, config, client) {
        if (!interaction.member?.permissions.has(PermissionFlagsBits.ManageChannels)) {
            return replyUserError(interaction, {
                type: ErrorTypes.PERMISSION,
                message: 'You need the Manage Channels permission to post the Uber Eats panel.',
            });
        }

        const deferred = await InteractionHelper.safeDefer(interaction, {
            flags: MessageFlags.Ephemeral,
        });
        if (!deferred) return;

        const guildConfig = await getGuildConfig(client, interaction.guildId);
        const panelChannelId = guildConfig?.ticketPanelChannelId;

        if (!panelChannelId) {
            return replyUserError(interaction, {
                type: ErrorTypes.CONFIGURATION,
                message: 'The ticket system has not been set up yet. Run /ticket setup first so I know which channel to use.',
            });
        }

        const panelChannel = await interaction.guild.channels.fetch(panelChannelId).catch(() => null);
        if (!panelChannel?.isTextBased()) {
            return replyUserError(interaction, {
                type: ErrorTypes.CONFIGURATION,
                message: 'The configured ticket panel channel could not be found. Use /ticket dashboard to fix the ticket setup.',
            });
        }

        const panelMessage = resolveCustomEmojis(interaction.guild, PANEL_MESSAGE);

        const embed = new EmbedBuilder()
            .setTitle('GleeMart — Uber Eats Guide')
            .setDescription(panelMessage)
            .setColor(0x57F287)
            .setThumbnail('https://cdn.discordapp.com/emojis/1520126641618288851.webp?size=96');

        const buttonRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('create_ticket')
                .setLabel(guildConfig.ticketButtonLabel || 'Create Ticket')
                .setStyle(ButtonStyle.Primary)
                .setEmoji('📩'),
        );

        const sentPanel = await panelChannel.send({
            embeds: [embed],
            components: [buttonRow],
        });

        guildConfig.ticketPanelMessageId = sentPanel.id;
        guildConfig.ticketPanelMessage = panelMessage;
        guildConfig.ticketOpenerRoleId = TICKET_OPENER_ROLE_ID;
        guildConfig.uberEatsDeliveryGuideEnabled = true;

        if (client.db) {
            await setGuildConfig(client, interaction.guildId, guildConfig);
        }

        return InteractionHelper.safeEditReply(interaction, {
            content: `✅ Uber Eats panel posted in ${panelChannel}.`,
        });
    },
};
