import fs from "node:fs";
import path from "node:path";

const dataDirectory = process.env.DATA_DIR || path.resolve("data");
const dataFile = path.join(dataDirectory, "kizer-store.json");
const backupDirectory = path.join(dataDirectory, "backups");
const backupEveryMs = 30 * 60 * 1000;
const keepBackups = 40;

let state;
let writeQueue = Promise.resolve();
let lastBackupAt = 0;

// Tells the rest of the bot how the data was loaded (used to warn the owner).
export const storeStatus = { createdFresh: false, recoveredFrom: null, corruptFile: null };

function emptyState() {
  return {
    ticketConfigs: {},
    applicationConfigs: {},
    tickets: {},
    applications: {},
    dmSessions: {},
    guildSettings: {},
    warnings: {},
    meta: {},
  };
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalize(candidate) {
  const result = candidate;
  for (const [key, value] of Object.entries(emptyState())) {
    if (!isPlainObject(result[key])) result[key] = value;
  }
  return result;
}

function listBackups() {
  try {
    return fs
      .readdirSync(backupDirectory)
      .filter((name) => name.startsWith("kizer-store-") && name.endsWith(".json"))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

function readJsonFile(file) {
  const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!isPlainObject(parsed)) throw new Error("Store file is not a JSON object");
  return parsed;
}

function recoverFromBackups() {
  // Newest first: the previous version of the live file, then the timed backups.
  const candidates = [
    { label: path.basename(`${dataFile}.bak`), file: `${dataFile}.bak` },
    ...listBackups().map((name) => ({ label: name, file: path.join(backupDirectory, name) })),
  ];
  for (const { label, file } of candidates) {
    try {
      const recovered = readJsonFile(file);
      storeStatus.recoveredFrom = label;
      console.warn(`Recovered bot data from ${label}.`);
      return recovered;
    } catch {
      // try the next candidate
    }
  }
  return null;
}

function ensureState() {
  if (state) return state;
  fs.mkdirSync(dataDirectory, { recursive: true });

  let loaded = null;
  try {
    loaded = readJsonFile(dataFile);
  } catch (error) {
    if (error.code !== "ENOENT") {
      // Never overwrite a damaged file: keep it aside, then fall back to a backup.
      const aside = `${dataFile}.corrupt-${Date.now()}`;
      try {
        fs.renameSync(dataFile, aside);
        storeStatus.corruptFile = path.basename(aside);
        console.error(`Bot data file was unreadable (${error.message}). Kept it as ${aside}.`);
      } catch {
        // ignore
      }
    }
    loaded = recoverFromBackups();
    if (!loaded) storeStatus.createdFresh = true;
  }

  state = normalize(loaded ?? emptyState());
  return state;
}

export function getStore() {
  return ensureState();
}

async function writeBackup(snapshot) {
  await fs.promises.mkdir(backupDirectory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  await fs.promises.writeFile(path.join(backupDirectory, `kizer-store-${stamp}.json`), snapshot, { mode: 0o600 });
  for (const old of listBackups().slice(keepBackups)) {
    await fs.promises.unlink(path.join(backupDirectory, old)).catch(() => {});
  }
}

export function saveStore() {
  const snapshot = JSON.stringify(ensureState(), null, 2);
  writeQueue = writeQueue.catch(() => {}).then(async () => {
    await fs.promises.mkdir(dataDirectory, { recursive: true });
    const temporaryFile = `${dataFile}.tmp`;
    const handle = await fs.promises.open(temporaryFile, "w", 0o600);
    try {
      await handle.writeFile(snapshot);
      await handle.sync();
    } finally {
      await handle.close();
    }
    // Keep the previous version next to the live file, then swap atomically.
    await fs.promises.copyFile(dataFile, `${dataFile}.bak`).catch(() => {});
    await fs.promises.rename(temporaryFile, dataFile);

    if (Date.now() - lastBackupAt > backupEveryMs) {
      lastBackupAt = Date.now();
      await writeBackup(snapshot).catch((error) => console.error("Backup failed:", error.message));
    }
  });
  return writeQueue;
}

export function exportStoreJson() {
  return JSON.stringify(ensureState(), null, 2);
}

// Replaces ALL data with an uploaded backup. The current data is backed up first.
export async function importStoreJson(text) {
  const parsed = JSON.parse(text);
  if (!isPlainObject(parsed)) throw new Error("Backup is not a JSON object");
  for (const key of Object.keys(emptyState())) {
    if (key in parsed && !isPlainObject(parsed[key])) throw new Error(`Section "${key}" is invalid`);
  }
  if (!Object.keys(emptyState()).some((key) => key in parsed)) {
    throw new Error("This file does not look like a Kizer backup");
  }
  await writeBackup(JSON.stringify(ensureState(), null, 2));
  state = normalize(parsed);
  await saveStore();
}

export function guildSettings(guildId, { create = false } = {}) {
  const all = getStore().guildSettings;
  if (!all[guildId]) {
    if (!create) return undefined;
    all[guildId] = {};
  }
  const settings = all[guildId];
  settings.prefix ??= "";
  if (!isPlainObject(settings.aliases)) settings.aliases = {};
  if (!Array.isArray(settings.replies)) settings.replies = [];
  if (!Array.isArray(settings.reactionRoles)) settings.reactionRoles = [];
  settings.welcome ??= null;
  settings.autoRoleId ??= null;
  return settings;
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
