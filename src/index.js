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
import { helpEmbed } from "./commands.js";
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
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Channel],
});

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
  ]);
  const invite = new URL("https://discord.com/oauth2/authorize");
  invite.searchParams.set("client_id", client.user.id);
  invite.searchParams.set("permissions", permissions.toString());
  invite.searchParams.set("scope", "bot applications.commands");
  console.log(`Bot invite link: ${invite.toString()}`);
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
    if (await handleBroadcastMessage(message, client)) return;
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

await client.login(token);
