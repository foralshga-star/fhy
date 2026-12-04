import { MessageFlags, PermissionFlagsBits } from "discord.js";

export function cleanChannelPart(value) {
  const cleaned = value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}-]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70);
  return cleaned || "ticket";
}

export function canManageTickets(interaction, config) {
  return (
    interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels) ||
    interaction.member?.roles?.cache?.has(config.staffRoleId)
  );
}

export function isAdministrator(interaction) {
  return Boolean(
    interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ||
      interaction.memberPermissions?.has(PermissionFlagsBits.Administrator),
  );
}

export async function replyPrivate(interaction, content) {
  if (interaction.deferred || interaction.replied) {
    return interaction.followUp({ content, flags: MessageFlags.Ephemeral });
  }
  return interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

export function truncate(value, max = 3900) {
  const text = String(value ?? "");
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}
