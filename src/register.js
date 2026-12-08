import { REST, Routes } from "discord.js";
import { commandJson } from "./commands.js";

export async function registerCommands({ token, clientId, guildId }) {
  const rest = new REST({ version: "10" }).setToken(token);
  const applicationId = clientId || (await rest.get(Routes.user())).id;
  const route = guildId
    ? Routes.applicationGuildCommands(applicationId, guildId)
    : Routes.applicationCommands(applicationId);
  const commands = commandJson();
  await rest.put(route, { body: commands });
  return { count: commands.length, scope: guildId ? `server ${guildId}` : "globally" };
}
