import {
  Client,
  GatewayIntentBits,
  PermissionFlagsBits,
  PermissionsBitField,
  Partials,
} from "discord.js";
import { handleApplicationCommand, handleApplicationComponent, handleApplicationModal, handleDmApplicationMessage } from "./applications.js";
import { handleTicketCommand, handleTicketComponent, handleTicketModal } from "./tickets.js";
import { commandJson, helpEmbed } from "./commands.js";
import { handleLogCommand, handleLogComponent, registerLogEvents } from "./logs.js";

const token = process.env.DISCORD_TOKEN?.trim();
if (!token) {
  throw new Error("DISCORD_TOKEN is missing. Add it to Replit Secrets before starting the bot.");
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildVoiceStates,
  ],
  partials: [Partials.Channel, Partials.Message, Partials.GuildMember],
});

client.once("clientReady", async () => {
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
    PermissionFlagsBits.ViewAuditLog,
  ]);
  const invite = new URL("https://discord.com/oauth2/authorize");
  invite.searchParams.set("client_id", client.user.id);
  invite.searchParams.set("permissions", permissions.toString());
  invite.searchParams.set("scope", "bot applications.commands");
  console.log(`Bot invite link: ${invite.toString()}`);

  try {
    const guildId = process.env.DISCORD_GUILD_ID?.trim();
    await client.application.commands.set(commandJson(), guildId || undefined);
    console.log("Slash commands registered.");
  } catch (error) {
    console.error("Slash command registration failed:", error);
  }
});

client.on("interactionCreate", async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "kizer-help") {
        await interaction.reply({ embeds: [helpEmbed], ephemeral: true });
      } else if (interaction.commandName === "ضبط-لوقات") {
        await handleLogCommand(interaction);
      } else if (interaction.commandName.startsWith("ticket-")) {
        await handleTicketCommand(interaction);
      } else if (interaction.commandName.startsWith("application-")) {
        await handleApplicationCommand(interaction);
      }
      return;
    }

    if (interaction.isModalSubmit()) {
      if (interaction.customId.startsWith("ticket:")) {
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
      if (interaction.customId.startsWith("logs:")) {
        await handleLogComponent(interaction);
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
      await interaction.followUp({ content: message, ephemeral: true }).catch(() => {});
    } else {
      await interaction.reply({ content: message, ephemeral: true }).catch(() => {});
    }
  }
});

client.on("messageCreate", async (message) => {
  try {
    await handleDmApplicationMessage(message);
  } catch (error) {
    console.error("Private application flow failed:", error);
    if (message.channel.isDMBased()) {
      await message.reply("تعذر متابعة التقديم. أعد المحاولة أو تواصل مع إدارة السيرفر.").catch(() => {});
    }
  }
});

client.on("error", (error) => {
  console.error("Discord client error:", error);
});

registerLogEvents(client);
process.on("unhandledRejection", (error) => console.error("Unhandled rejection:", error));

await client.login(token);
