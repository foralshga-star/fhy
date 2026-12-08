import { EmbedBuilder, MessageFlags } from "discord.js";
import { truncate } from "./utils.js";

export const colors = { success: 0x2ecc71, error: 0xe74c3c, info: 0x625ff2, warning: 0xf1c40f };
const icons = { success: "✅", error: "⛔", info: "ℹ️", warning: "⚠️" };

// Every bot answer goes through this so replies look like one consistent panel.
export function panel(kind, title, description, { fields, thumbnail, footer } = {}) {
  const embed = new EmbedBuilder()
    .setColor(colors[kind] ?? colors.info)
    .setTitle(truncate(`${icons[kind] ?? ""} ${title}`.trim(), 250))
    .setFooter({ text: footer ?? "Kizer" })
    .setTimestamp();
  if (description) embed.setDescription(truncate(description, 4000));
  if (fields?.length) embed.addFields(fields.slice(0, 25));
  if (thumbnail) embed.setThumbnail(thumbnail);
  return embed;
}

export async function send(interaction, embed, { ephemeral = false } = {}) {
  const payload = { embeds: [embed] };
  if (interaction.deferred) return interaction.editReply(payload);
  if (ephemeral) payload.flags = MessageFlags.Ephemeral;
  if (interaction.replied) return interaction.followUp(payload);
  return interaction.reply(payload);
}
