import { REST, Routes } from "discord.js";
import { commandJson } from "./commands.js";

const token = process.env.DISCORD_TOKEN?.trim();
let clientId = process.env.DISCORD_CLIENT_ID?.trim();
const guildId = process.env.DISCORD_GUILD_ID?.trim();

if (!token) {
  throw new Error("DISCORD_TOKEN is required to register slash commands.");
}

const rest = new REST({ version: "10" }).setToken(token);
if (!clientId) {
  const botUser = await rest.get(Routes.user());
  clientId = botUser.id;
}
const route = guildId
  ? Routes.applicationGuildCommands(clientId, guildId)
  : Routes.applicationCommands(clientId);

const commands = commandJson();
await rest.put(route, { body: commands });
console.log(
  `Registered ${commands.length} Kizer slash commands ${guildId ? `for server ${guildId}` : "globally"}.`,
);
