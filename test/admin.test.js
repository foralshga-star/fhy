import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "kizer-test-"));
process.env.DATA_DIR = dataDir;

const moderation = await import("../src/moderation.js");
const automation = await import("../src/automation.js");
const store = await import("../src/store.js");
const { commandJson } = await import("../src/commands.js");

test("durations are parsed in English and Arabic units", () => {
  assert.equal(moderation.parseDuration("30m"), 30 * 60_000);
  assert.equal(moderation.parseDuration("2h"), 2 * 3_600_000);
  assert.equal(moderation.parseDuration("1d"), 86_400_000);
  assert.equal(moderation.parseDuration("5س"), 5 * 3_600_000);
  assert.equal(moderation.parseDuration("10"), 10 * 60_000);
  assert.equal(moderation.parseDuration("30d"), null);
  assert.equal(moderation.parseDuration("abc"), null);
});

test("chat shortcuts are parsed into command arguments", () => {
  const roles = new Map([["222222222222222222", { id: "222222222222222222", name: "VIP" }]]);
  roles.find = (fn) => [...roles.values()].find(fn);
  const guild = { channels: { cache: new Map() }, roles: { cache: roles } };
  const channel = { id: "chan" };
  const context = { guild, channel };

  const ban = moderation.parseActionArgs("ban", ["<@111111111111111111>", "spam", "links"], context);
  assert.equal(ban.args.userId, "111111111111111111");
  assert.equal(ban.args.reason, "spam links");

  const timeout = moderation.parseActionArgs("timeout", ["111111111111111111", "2h", "calm", "down"], context);
  assert.equal(timeout.args.duration, "2h");
  assert.equal(timeout.args.reason, "calm down");

  assert.equal(moderation.parseActionArgs("ban", [], context).error, true);
  assert.equal(moderation.parseActionArgs("clear", ["500"], context).error, true);
  assert.equal(moderation.parseActionArgs("clear", ["20"], context).args.amount, 20);
  assert.equal(moderation.parseActionArgs("role-add", ["111111111111111111", "<@&222222222222222222>"], context).args.role.name, "VIP");
  assert.equal(moderation.parseActionArgs("role-add", ["111111111111111111", "vip"], context).args.role.name, "VIP");
  assert.equal(moderation.parseActionArgs("warnings", [], context).args.userId, undefined);
});

function fakeContext({ executorPosition = 5, targetPosition = 1, perms = true } = {}) {
  const member = {
    id: "111111111111111111",
    user: { send: async () => {}, username: "target", displayAvatarURL: () => "" },
    roles: { highest: { position: targetPosition } },
  };
  return {
    guild: {
      id: "guild1",
      ownerId: "owner",
      members: {
        me: { id: "bot", roles: { highest: { position: 10 } }, permissions: { has: () => perms } },
        fetch: async () => member,
      },
    },
    executor: {
      id: "mod",
      user: { tag: "mod#0" },
      permissions: { has: () => perms },
      roles: { highest: { position: executorPosition } },
    },
    channel: {},
  };
}

test("warn stores a warning and warnings lists it", async () => {
  const ctx = fakeContext();
  const first = await moderation.runAction("warn", ctx, { userId: "111111111111111111", reason: "spam" });
  assert.equal(first.ok, true);
  const second = await moderation.runAction("warn", ctx, { userId: "111111111111111111", reason: "again" });
  assert.match(second.description, /2/);
  const list = await moderation.runAction("warnings", ctx, { userId: "111111111111111111" });
  assert.match(list.description, /again/);
  const cleared = await moderation.runAction("clear-warnings", ctx, { userId: "111111111111111111" });
  assert.equal(cleared.ok, true);
});

test("moderation respects permissions and role hierarchy", async () => {
  const denied = await moderation.runAction("kick", fakeContext({ perms: false }), { userId: "111111111111111111" });
  assert.equal(denied.ok, false);
  const higher = await moderation.runAction("warn", fakeContext({ executorPosition: 1, targetPosition: 3 }), { userId: "111111111111111111" });
  assert.equal(higher.ok, false);
  assert.match(higher.description, /أعلى/);
});

test("welcome embed shows member avatar, number and custom text", () => {
  const member = {
    id: "111111111111111111",
    user: { username: "Sara" },
    displayAvatarURL: () => "https://cdn.discordapp.com/avatars/1.png",
    guild: { name: "Kizer HQ", memberCount: 128, iconURL: () => null },
  };
  const embed = automation
    .buildWelcomeEmbed(member, { title: "مرحباً {username}", description: "{user} أنت رقم {number} في {server}", imageUrl: "https://example.com/banner.png" })
    .toJSON();
  assert.equal(embed.title, "مرحباً Sara");
  assert.equal(embed.description, "<@111111111111111111> أنت رقم 128 في Kizer HQ");
  assert.equal(embed.thumbnail.url, "https://cdn.discordapp.com/avatars/1.png");
  assert.equal(embed.image.url, "https://example.com/banner.png");
  assert.ok(embed.fields.some((field) => field.value === "#128"));
});

test("custom and unicode emojis are parsed for reaction roles", () => {
  assert.deepEqual(automation.parseEmoji("<:kizer:123456789012345678>"), {
    key: "123456789012345678",
    identifier: "kizer:123456789012345678",
    label: "<:kizer:123456789012345678>",
  });
  assert.equal(automation.parseEmoji("✅").key, "✅");
  assert.equal(automation.parseEmoji("  "), null);
});

test("all slash commands are valid and unique", () => {
  const json = commandJson();
  const names = json.map((command) => command.name);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.length <= 100);
  for (const name of ["ban", "kick", "timeout", "alias", "reply", "welcome", "autorole", "reaction-role", "backup"]) {
    assert.ok(names.includes(name), `${name} is registered`);
  }
});

test("data survives a corrupted file by restoring the latest backup", async () => {
  const data = store.guildSettings("guildX", { create: true });
  data.aliases["بنعالي"] = "kick";
  data.replies.push({ id: "r1", triggers: ["هلا"], response: "هلا والله", match: "exact", embed: false });
  await store.saveStore();
  await store.saveStore();

  const file = path.join(dataDir, "kizer-store.json");
  fs.writeFileSync(file, "{ this is not json");

  const fresh = await import("../src/store.js?reload=1");
  const recovered = fresh.getStore();
  assert.equal(recovered.guildSettings.guildX.aliases["بنعالي"], "kick");
  assert.ok(fresh.storeStatus.recoveredFrom);
  assert.ok(fs.readdirSync(dataDir).some((name) => name.includes(".corrupt-")), "the damaged file is kept aside");
});

test("export and import round-trip and reject bad files", async () => {
  const json = store.exportStoreJson();
  await store.importStoreJson(json);
  await assert.rejects(() => store.importStoreJson("[]"));
  await assert.rejects(() => store.importStoreJson("not json"));
  await assert.rejects(() => store.importStoreJson(JSON.stringify({ hello: "world" })));
  assert.equal(store.getStore().guildSettings.guildX.aliases["بنعالي"], "kick");
});
