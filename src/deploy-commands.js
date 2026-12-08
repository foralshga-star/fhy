import { registerCommands } from "./register.js";

const token = process.env.DISCORD_TOKEN?.trim();
if (!token) {
  throw new Error("DISCORD_TOKEN is required to register slash commands.");
}

const { count, scope } = await registerCommands({
  token,
  clientId: process.env.DISCORD_CLIENT_ID?.trim(),
  guildId: process.env.DISCORD_GUILD_ID?.trim(),
});
console.log(`Registered ${count} Kizer slash commands ${scope}.`);
