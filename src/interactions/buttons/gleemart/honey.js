import { MessageFlags } from 'discord.js';
import { requestTicketCredit, resolveTicketCredit } from '../../../services/gleemart/honeyTickets.js';

function handle(name, run) {
  return { name, async execute(interaction, client) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try { await interaction.editReply({ content: await run(interaction, client) }); }
    catch (e) { await interaction.editReply({ content: 'Honey Credits unavailable: ' + e.message }); }
  } };
}

export default [
  handle('honey_request', requestTicketCredit),
  handle('honey_approve', (i, c) => resolveTicketCredit(i, c, true)),
  handle('honey_cancel', (i, c) => resolveTicketCredit(i, c, false)),
];
