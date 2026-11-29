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

const PANEL_MESSAGE = `:svc_ubereats: **60% OFF Uber Eats — Delivery Only**
Your favorites, for less. Open a ticket and we’ll guide you through your order.

🍽️ **Big chains & local restaurants**
🛵 **Delivery subtotal: $15–$30**

Start Here
1. Open a ticket and follow the Uber Eats guide.
2. Confirm your restaurant and delivery address.
3. Follow the group-order instructions and add your items.
4. Pay your confirmed total, then watch for order updates.

:cur_money_bag: **Accepted Payments**
:pay_cashapp: CashApp • :pay_zelle: Zelle • :pay_venmo: Venmo • :pay_chime: Chime • 💳 Card & more

👑 **Your Team**
<@754770403049865237>`;

const UBER_EATS_LOGO_URL = 'https://cdn.discordapp.com/emojis/1520126641618288851.webp?size=96';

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
            .setAuthor({
                name: 'GleeMart — Powered by Uber Eats',
                iconURL: interaction.client.user?.displayAvatarURL({ extension: 'png', size: 128 }),
            })
            .setTitle('60% OFF Uber Eats — Delivery Only')
            .setDescription(panelMessage)
            .setThumbnail(UBER_EATS_LOGO_URL)
            .setColor('#00D084')
            .setFooter({ text: 'GleeMart • Uber Eats Delivery' });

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
