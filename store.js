import fs from "node:fs";
import path from "node:path";

const dataDirectory = process.env.DATA_DIR || path.resolve("data");
const dataFile = path.join(dataDirectory, "kizer-store.json");
let state;
let writeQueue = Promise.resolve();

function emptyState() {
  return {
    ticketConfigs: {},
    applicationConfigs: {},
    tickets: {},
    applications: {},
    dmSessions: {},
    logConfigs: {},
  };
}

function ensureState() {
  if (state) return state;

  fs.mkdirSync(dataDirectory, { recursive: true });
  try {
    state = JSON.parse(fs.readFileSync(dataFile, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw new Error(`Could not read bot data file: ${error.message}`);
    }
    state = emptyState();
  }

  for (const [key, value] of Object.entries(emptyState())) {
    if (!state[key] || typeof state[key] !== "object") state[key] = value;
  }
  return state;
}

export function getStore() {
  return ensureState();
}

export function saveStore() {
  const snapshot = JSON.stringify(ensureState(), null, 2);
  writeQueue = writeQueue.catch(() => {}).then(async () => {
    fs.mkdirSync(dataDirectory, { recursive: true });
    const temporaryFile = `${dataFile}.tmp`;
    await fs.promises.writeFile(temporaryFile, snapshot, { mode: 0o600 });
    await fs.promises.rename(temporaryFile, dataFile);
  });
  return writeQueue;
}

export function ticketConfigKey(guildId, number) {
  return `${guildId}:${number}`;
}

export function applicationConfigKey(guildId, number) {
  return `${guildId}:${number}`;
}

export function activeTicketFor(guildId, userId, number) {
  return Object.values(getStore().tickets).find(
    (ticket) =>
      ticket.guildId === guildId &&
      ticket.ownerId === userId &&
      ticket.number === number &&
      ticket.status === "open",
  );
}

export function newId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
