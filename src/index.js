import {
  Client,
  MessageFlags,
  GatewayIntentBits,
  PermissionFlagsBits,
  PermissionsBitField,
  Partials,
} from "discord.js";
import { handleApplicationCommand, handleApplicationComponent, handleApplicationModal, handleDmApplicationMessage } from "./applications.js";
import { handleTicketCommand, handleTicketComponent, handleTicketModal } from "./tickets.js";
import { commandJson, helpEmbed } from "./commands.js";
import { registerCommands } from "./register.js";
import { getStore, saveStore } from "./store.js";
import { createHash } from "node:crypto";
import { handleModerationCommand, handlePrefixCommand, moderationCommandNames } from "./moderation.js";
import {
  automationCommandNames,
  handleAutoReply,
  handleAutomationCommand,
  handleMemberJoin,
  handleReactionAdd,
  handleReactionRemove,
} from "./automation.js";
import { backupCommandNames, handleBackupCommand, startBackupJob } from "./backup.js";
import { handleBroadcastComponent, handleBroadcastMessage, handleBroadcastModal } from "./broadcast.js";

const token = process.env.DISCORD_TOKEN?.trim();
if (!token) {
  throw new Error("DISCORD_TOKEN is missing. Add it to Railway Variables (or a local .env file) before starting the bot.");
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Channel, Partials.Message, Partials.Reaction, Partials.User],
});

// Registers the slash commands by itself whenever they change (set AUTO_REGISTER_COMMANDS=false to disable).
async function syncCommands() {
  if (process.env.AUTO_REGISTER_COMMANDS === "false") return;
  try {
    const guildId = process.env.DISCORD_GUILD_ID?.trim() || "";
    const hash = createHash("sha256").update(`${guildId}:${JSON.stringify(commandJson())}`).digest("hex");
    const meta = getStore().meta;
    if (meta.commandsHash === hash) return;
    const { count, scope } = await registerCommands({
      token,
      clientId: process.env.DISCORD_CLIENT_ID?.trim() || client.user.id,
      guildId,
    });
    meta.commandsHash = hash;
    await saveStore();
    console.log(`Registered ${count} slash commands ${scope}.`);
  } catch (error) {
    console.error("Could not register slash commands automatically:", error.message);
  }
}

client.once("clientReady", () => {
  console.log(`Kizer Support Bot is online as ${client.user.tag}`);
  console.log(`The bot is currently in ${client.guilds.cache.size} server(s).`);
  const permissions = PermissionsBitField.resolve([
    PermissionFlagsBits.ManageChannels,
    PermissionFlagsBits.ManageRoles,
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.ReadMessageHistory,
    PermissionFlagsBits.AttachFiles,
    PermissionFlagsBits.EmbedLinks,
    PermissionFlagsBits.BanMembers,
    PermissionFlagsBits.KickMembers,
    PermissionFlagsBits.ModerateMembers,
    PermissionFlagsBits.ManageMessages,
    PermissionFlagsBits.ManageNicknames,
    PermissionFlagsBits.AddReactions,
  ]);
  const invite = new URL("https://discord.com/oauth2/authorize");
  invite.searchParams.set("client_id", client.user.id);
  invite.searchParams.set("permissions", permissions.toString());
  invite.searchParams.set("scope", "bot applications.commands");
  console.log(`Bot invite link: ${invite.toString()}`);
  startBackupJob(client);
  syncCommands();
});

client.on("interactionCreate", async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "kizer-help") {
        await interaction.reply({ embeds: [helpEmbed], flags: MessageFlags.Ephemeral });
      } else if (interaction.commandName.startsWith("ticket-")) {
        await handleTicketCommand(interaction);
      } else if (interaction.commandName.startsWith("application-")) {
        await handleApplicationCommand(interaction);
      } else if (moderationCommandNames.has(interaction.commandName)) {
        await handleModerationCommand(interaction);
      } else if (automationCommandNames.has(interaction.commandName)) {
        await handleAutomationCommand(interaction);
      } else if (backupCommandNames.has(interaction.commandName)) {
        await handleBackupCommand(interaction, client);
      }
      return;
    }

    if (interaction.isModalSubmit()) {
      if (interaction.customId.startsWith("broadcast:")) {
        await handleBroadcastModal(interaction, client);
      } else if (interaction.customId.startsWith("ticket:")) {
        await handleTicketModal(interaction);
      } else if (interaction.customId.startsWith("application:")) {
        await handleApplicationModal(interaction);
      }
      return;
    }

    if (
      interaction.isButton() ||
      interaction.isStringSelectMenu() ||
      interaction.isChannelSelectMenu() ||
      interaction.isUserSelectMenu()
    ) {
      if (interaction.customId.startsWith("broadcast:")) {
        await handleBroadcastComponent(interaction, client);
      } else if (interaction.customId.startsWith("ticket:")) {
        await handleTicketComponent(interaction);
      } else if (interaction.customId.startsWith("application:")) {
        await handleApplicationComponent(interaction);
      }
    }
  } catch (error) {
    console.error("Interaction failed:", error);
    if (!interaction.isRepliable()) return;
    const message = "تعذر إكمال هذا الإجراء. تحقق من صلاحيات البوت والإعدادات ثم أعد المحاولة.";
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ content: message, flags: MessageFlags.Ephemeral }).catch(() => {});
    } else {
      await interaction.reply({ content: message, flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  }
});

client.on("messageCreate", async (message) => {
  try {
    if (message.guild) {
      if (await handlePrefixCommand(message)) return;
      await handleAutoReply(message);
      return;
    }
    if (await handleBroadcastMessage(message, client)) return;
    await handleDmApplicationMessage(message);
  } catch (error) {
    console.error("Private application flow failed:", error);
    if (message.channel.isDMBased()) {
      await message.reply("تعذر متابعة التقديم. أعد المحاولة أو تواصل مع إدارة السيرفر.").catch(() => {});
    }
  }
});

client.on("guildMemberAdd", (member) => {
  handleMemberJoin(member).catch((error) => console.error("Member join flow failed:", error));
});

client.on("messageReactionAdd", (reaction, user) => {
  handleReactionAdd(reaction, user).catch((error) => console.error("Reaction add failed:", error));
});

client.on("messageReactionRemove", (reaction, user) => {
  handleReactionRemove(reaction, user).catch((error) => console.error("Reaction remove failed:", error));
});

client.on("error", (error) => {
  console.error("Discord client error:", error);
});

await client.login(token);
