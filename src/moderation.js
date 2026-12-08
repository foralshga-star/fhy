import { MessageFlags } from "discord.js";
import { actionMeta } from "./action-meta.js";
import { guildSettings, getStore, newId, saveStore } from "./store.js";
import { panel, send } from "./ui.js";
import { isAdministrator } from "./utils.js";

export const actionNames = Object.keys(actionMeta);
export const moderationCommandNames = new Set([...actionNames, "alias"]);

const day = 86_400_000;
const fail = (description, title = "تعذر تنفيذ الأمر") => ({ ok: false, title, description });
const success = (title, description, extra = {}) => ({ ok: true, title, description, ...extra });

// ---------- parsing helpers ----------

export function parseDuration(input) {
  const match = /^(\d+)\s*(s|m|h|d|ث|د|س|ي)?$/i.exec(String(input ?? "").trim());
  if (!match) return null;
  const units = { s: 1000, ث: 1000, m: 60_000, د: 60_000, h: 3_600_000, س: 3_600_000, d: day, ي: day };
  const ms = Number(match[1]) * units[(match[2] ?? "m").toLowerCase()];
  return ms >= 1000 && ms <= 28 * day ? ms : null;
}

export function formatDuration(ms) {
  const parts = [];
  let left = Math.round(ms / 1000);
  for (const [seconds, name] of [[86400, "يوم"], [3600, "ساعة"], [60, "دقيقة"], [1, "ثانية"]]) {
    const value = Math.floor(left / seconds);
    if (value) parts.push(`${value} ${name}`);
    left -= value * seconds;
  }
  return parts.join(" و") || "0 ثانية";
}

export function extractId(token) {
  const text = String(token ?? "");
  const match = /^<(?:@[!&]?|#)(\d{15,25})>$/.exec(text) ?? /^(\d{15,25})$/.exec(text);
  return match ? match[1] : null;
}

const specs = {
  ban: ["user", "reason?"],
  unban: ["user", "reason?"],
  kick: ["user", "reason?"],
  timeout: ["user", "duration", "reason?"],
  untimeout: ["user"],
  warn: ["user", "reason?"],
  warnings: ["user?"],
  "clear-warnings": ["user"],
  clear: ["amount", "user?"],
  lock: ["channel?"],
  unlock: ["channel?"],
  slowmode: ["seconds"],
  "role-add": ["user", "role"],
  "role-remove": ["user", "role"],
  nickname: ["user", "nickname?"],
  userinfo: ["user?"],
  serverinfo: [],
};

const usageLabels = {
  user: "@عضو",
  reason: "السبب",
  duration: "المدة (10m / 2h / 1d)",
  amount: "العدد",
  channel: "#روم",
  seconds: "الثواني",
  role: "@رتبة",
  nickname: "اللقب الجديد",
};

export function usageOf(action) {
  return (specs[action] ?? [])
    .map((item) => {
      const label = usageLabels[item.replace("?", "")];
      return item.endsWith("?") ? `[${label}]` : label;
    })
    .join(" ");
}

// Turns the words after a command word into the same args the slash commands produce.
export function parseActionArgs(action, tokens, { guild, channel }) {
  const args = {};
  const rest = [...tokens];
  for (const item of specs[action] ?? []) {
    const optional = item.endsWith("?");
    const kind = item.replace("?", "");
    const token = rest[0];

    if (kind === "user") {
      const id = extractId(token);
      if (id) {
        args.userId = id;
        rest.shift();
      } else if (!optional) return { error: true };
    } else if (kind === "reason") {
      args.reason = rest.join(" ").trim() || null;
      rest.length = 0;
    } else if (kind === "nickname") {
      args.nickname = rest.join(" ").trim() || null;
      rest.length = 0;
    } else if (kind === "duration") {
      if (!token) return { error: true };
      args.duration = token;
      rest.shift();
    } else if (kind === "amount") {
      const value = Number(token);
      if (!Number.isInteger(value) || value < 1 || value > 100) return { error: true };
      args.amount = value;
      rest.shift();
    } else if (kind === "seconds") {
      const value = Number(token);
      if (!Number.isInteger(value) || value < 0 || value > 21600) return { error: true };
      args.seconds = value;
      rest.shift();
    } else if (kind === "channel") {
      const found = extractId(token) ? guild.channels.cache.get(extractId(token)) : null;
      args.channel = found ?? channel;
      if (found) rest.shift();
    } else if (kind === "role") {
      const id = extractId(token);
      let role = id ? guild.roles.cache.get(id) : null;
      if (role) rest.shift();
      else if (rest.length) {
        const name = rest.join(" ").toLowerCase();
        role = guild.roles.cache.find((candidate) => candidate.name.toLowerCase() === name);
        rest.length = 0;
      }
      if (!role) return { error: true };
      args.role = role;
    }
  }
  return { args };
}

// ---------- action implementations ----------

const reasonText = (reason) => reason || "بدون سبب";
const auditReason = (ctx, reason) => `${reasonText(reason)} | ${ctx.executor.user.tag}`.slice(0, 500);

async function getMember(guild, userId) {
  return guild.members.fetch(userId).catch(() => null);
}

function hierarchyProblem(ctx, member) {
  const { guild, executor } = ctx;
  const me = guild.members.me;
  if (member.id === executor.id) return "ما تقدر تنفذ هذا الأمر على نفسك.";
  if (member.id === guild.ownerId) return "ما يمكن تنفيذ هذا الأمر على مالك السيرفر.";
  if (member.id === me.id) return "ما أقدر أنفذ الأمر على نفسي.";
  if (executor.id !== guild.ownerId && member.roles.highest.position >= executor.roles.highest.position) {
    return "رتبة العضو أعلى من رتبتك أو تساويها.";
  }
  if (member.roles.highest.position >= me.roles.highest.position) {
    return "رتبة العضو أعلى من رتبة البوت أو تساويها. ارفع رتبة البوت في إعدادات الرتب.";
  }
  return null;
}

function roleProblem(ctx, role) {
  const { guild, executor } = ctx;
  if (role.managed || role.id === guild.id) return "هذه الرتبة لا يمكن إعطاؤها أو سحبها يدوياً.";
  if (executor.id !== guild.ownerId && role.position >= executor.roles.highest.position) {
    return "هذه الرتبة أعلى من رتبتك أو تساويها.";
  }
  if (role.position >= guild.members.me.roles.highest.position) {
    return "هذه الرتبة أعلى من رتبة البوت أو تساويها. ارفع رتبة البوت.";
  }
  return null;
}

async function notify(user, guild, title, lines) {
  if (!user) return;
  await user
    .send({ embeds: [panel("warning", title, lines.join("\n"), { footer: guild.name })] })
    .catch(() => {});
}

const mention = (id) => `<@${id}>`;

async function memberTarget(ctx, args) {
  if (!args.userId) return { problem: fail("حدد العضو.") };
  const member = await getMember(ctx.guild, args.userId);
  if (!member) return { problem: fail("هذا العضو ليس في السيرفر.") };
  const problem = hierarchyProblem(ctx, member);
  return problem ? { problem: fail(problem) } : { member };
}

const handlers = {
  async ban(ctx, args) {
    if (!args.userId) return fail("حدد العضو.");
    const member = await getMember(ctx.guild, args.userId);
    if (member) {
      const problem = hierarchyProblem(ctx, member);
      if (problem) return fail(problem);
      if (!member.bannable) return fail("البوت ما يقدر يحظر هذا العضو.");
      await notify(member.user, ctx.guild, `تم حظرك من ${ctx.guild.name}`, [`**السبب:** ${reasonText(args.reason)}`]);
    }
    await ctx.guild.members.ban(args.userId, {
      reason: auditReason(ctx, args.reason),
      deleteMessageSeconds: (args.deleteDays ?? 0) * 86400,
    });
    return success("تم حظر العضو", `${mention(args.userId)} انحظر من السيرفر.`, {
      fields: [
        { name: "السبب", value: reasonText(args.reason) },
        { name: "بواسطة", value: mention(ctx.executor.id), inline: true },
      ],
    });
  },

  async unban(ctx, args) {
    if (!args.userId) return fail("اكتب آيدي العضو المحظور.");
    await ctx.guild.members.unban(args.userId, auditReason(ctx, args.reason));
    return success("تم فك الحظر", `تم فك الحظر عن ${mention(args.userId)}.`);
  },

  async kick(ctx, args) {
    const { member, problem } = await memberTarget(ctx, args);
    if (problem) return problem;
    if (!member.kickable) return fail("البوت ما يقدر يطرد هذا العضو.");
    await notify(member.user, ctx.guild, `تم طردك من ${ctx.guild.name}`, [`**السبب:** ${reasonText(args.reason)}`]);
    await member.kick(auditReason(ctx, args.reason));
    return success("تم طرد العضو", `${mention(member.id)} انطرد من السيرفر.`, {
      fields: [
        { name: "السبب", value: reasonText(args.reason) },
        { name: "بواسطة", value: mention(ctx.executor.id), inline: true },
      ],
    });
  },

  async timeout(ctx, args) {
    const ms = parseDuration(args.duration);
    if (!ms) return fail("المدة غير صحيحة. أمثلة: `30m` و`2h` و`1d` (الحد الأقصى 28 يوم).");
    const { member, problem } = await memberTarget(ctx, args);
    if (problem) return problem;
    if (!member.moderatable) return fail("البوت ما يقدر يطبق تايم أوت على هذا العضو.");
    await member.timeout(ms, auditReason(ctx, args.reason));
    await notify(member.user, ctx.guild, `تم إعطاؤك تايم أوت في ${ctx.guild.name}`, [
      `**المدة:** ${formatDuration(ms)}`,
      `**السبب:** ${reasonText(args.reason)}`,
    ]);
    return success("تم تطبيق التايم أوت", `${mention(member.id)} ما يقدر يتكلم لمدة **${formatDuration(ms)}**.`, {
      fields: [
        { name: "السبب", value: reasonText(args.reason) },
        { name: "بواسطة", value: mention(ctx.executor.id), inline: true },
      ],
    });
  },

  async untimeout(ctx, args) {
    const { member, problem } = await memberTarget(ctx, args);
    if (problem) return problem;
    await member.timeout(null, auditReason(ctx, null));
    return success("تم فك التايم أوت", `${mention(member.id)} يقدر يتكلم من جديد.`);
  },

  async warn(ctx, args) {
    const { member, problem } = await memberTarget(ctx, args);
    if (problem) return problem;
    const key = `${ctx.guild.id}:${member.id}`;
    const list = (getStore().warnings[key] ??= []);
    list.push({ id: newId("warn"), reason: reasonText(args.reason), by: ctx.executor.id, at: Date.now() });
    await saveStore();
    await notify(member.user, ctx.guild, `تحذير في ${ctx.guild.name}`, [
      `**السبب:** ${reasonText(args.reason)}`,
      `**عدد تحذيراتك:** ${list.length}`,
    ]);
    return success("تم تحذير العضو", `${mention(member.id)} عنده الحين **${list.length}** تحذير.`, {
      fields: [
        { name: "السبب", value: reasonText(args.reason) },
        { name: "بواسطة", value: mention(ctx.executor.id), inline: true },
      ],
    });
  },

  async warnings(ctx, args) {
    const userId = args.userId ?? ctx.executor.id;
    const list = getStore().warnings[`${ctx.guild.id}:${userId}`] ?? [];
    if (!list.length) return success("سجل التحذيرات", `${mention(userId)} ما عنده أي تحذير.`);
    const lines = list
      .slice(-10)
      .map((item, index) => `**${index + 1}.** ${item.reason} — <t:${Math.floor(item.at / 1000)}:R> بواسطة ${mention(item.by)}`);
    return success("سجل التحذيرات", `${mention(userId)} عنده **${list.length}** تحذير:\n${lines.join("\n")}`);
  },

  async "clear-warnings"(ctx, args) {
    if (!args.userId) return fail("حدد العضو.");
    delete getStore().warnings[`${ctx.guild.id}:${args.userId}`];
    await saveStore();
    return success("تم مسح التحذيرات", `تم مسح كل تحذيرات ${mention(args.userId)}.`);
  },

  async clear(ctx, args) {
    const channel = ctx.channel;
    if (!channel?.bulkDelete) return fail("هذا الأمر يعمل داخل الرومات النصية فقط.");
    let deleted;
    if (args.userId) {
      const fetched = await channel.messages.fetch({ limit: 100 });
      const mine = [...fetched.values()]
        .filter((item) => item.author.id === args.userId && Date.now() - item.createdTimestamp < 14 * day)
        .slice(0, args.amount);
      deleted = await channel.bulkDelete(mine, true);
    } else {
      deleted = await channel.bulkDelete(args.amount, true);
    }
    return success("تم مسح الرسائل", `تم حذف **${deleted.size}** رسالة. الرسائل الأقدم من 14 يوم لا يمكن حذفها بهذه الطريقة.`);
  },

  async lock(ctx, args) {
    const channel = args.channel ?? ctx.channel;
    await channel.permissionOverwrites.edit(ctx.guild.roles.everyone, { SendMessages: false }, { reason: auditReason(ctx, "قفل الروم") });
    return success("تم قفل الروم", `${channel} مقفل، الأعضاء ما يقدرون يكتبون فيه.`);
  },

  async unlock(ctx, args) {
    const channel = args.channel ?? ctx.channel;
    await channel.permissionOverwrites.edit(ctx.guild.roles.everyone, { SendMessages: null }, { reason: auditReason(ctx, "فتح الروم") });
    return success("تم فتح الروم", `${channel} مفتوح، الأعضاء يقدرون يكتبون من جديد.`);
  },

  async slowmode(ctx, args) {
    const channel = args.channel ?? ctx.channel;
    await channel.setRateLimitPerUser(args.seconds, auditReason(ctx, "الوضع البطيء"));
    return success(
      "تم ضبط الوضع البطيء",
      args.seconds ? `${channel} صار فيه وضع بطيء **${args.seconds} ثانية**.` : `تم إيقاف الوضع البطيء في ${channel}.`,
    );
  },

  async "role-add"(ctx, args) {
    const { member, problem } = await memberTarget(ctx, args);
    if (problem) return problem;
    const role = ctx.guild.roles.cache.get(args.role.id) ?? args.role;
    const issue = roleProblem(ctx, role);
    if (issue) return fail(issue);
    await member.roles.add(role, auditReason(ctx, null));
    return success("تم إعطاء الرتبة", `${mention(member.id)} أخذ الرتبة ${role}.`);
  },

  async "role-remove"(ctx, args) {
    const { member, problem } = await memberTarget(ctx, args);
    if (problem) return problem;
    const role = ctx.guild.roles.cache.get(args.role.id) ?? args.role;
    const issue = roleProblem(ctx, role);
    if (issue) return fail(issue);
    await member.roles.remove(role, auditReason(ctx, null));
    return success("تم سحب الرتبة", `تم سحب الرتبة ${role} من ${mention(member.id)}.`);
  },

  async nickname(ctx, args) {
    const { member, problem } = await memberTarget(ctx, args);
    if (problem) return problem;
    if (!member.manageable) return fail("البوت ما يقدر يغير لقب هذا العضو.");
    await member.setNickname(args.nickname ?? null, auditReason(ctx, null));
    return success("تم تغيير اللقب", args.nickname ? `لقب ${mention(member.id)} صار **${args.nickname}**.` : `تم مسح لقب ${mention(member.id)}.`);
  },

  async userinfo(ctx, args) {
    const userId = args.userId ?? ctx.executor.id;
    const member = await getMember(ctx.guild, userId);
    const user = member?.user ?? (await ctx.guild.client.users.fetch(userId).catch(() => null));
    if (!user) return fail("ما لقيت هذا العضو.");
    const fields = [
      { name: "الآيدي", value: user.id, inline: true },
      { name: "إنشاء الحساب", value: `<t:${Math.floor(user.createdTimestamp / 1000)}:R>`, inline: true },
    ];
    if (member) {
      fields.push({ name: "دخل السيرفر", value: `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>`, inline: true });
      const roles = [...member.roles.cache.values()].filter((role) => role.id !== ctx.guild.id).map((role) => `${role}`);
      fields.push({ name: `الرتب (${roles.length})`, value: roles.slice(0, 15).join(" ") || "لا يوجد" });
    }
    return success("معلومات العضو", mention(user.id), { fields, thumbnail: user.displayAvatarURL({ size: 256 }) });
  },

  async serverinfo(ctx) {
    const guild = ctx.guild;
    return success("معلومات السيرفر", guild.name, {
      thumbnail: guild.iconURL({ size: 256 }) ?? undefined,
      fields: [
        { name: "المالك", value: mention(guild.ownerId), inline: true },
        { name: "الأعضاء", value: String(guild.memberCount), inline: true },
        { name: "الرومات", value: String(guild.channels.cache.size), inline: true },
        { name: "الرتب", value: String(guild.roles.cache.size), inline: true },
        { name: "البوستات", value: String(guild.premiumSubscriptionCount ?? 0), inline: true },
        { name: "الإنشاء", value: `<t:${Math.floor(guild.createdTimestamp / 1000)}:R>`, inline: true },
      ],
    });
  },
};

export async function runAction(action, ctx, args) {
  const meta = actionMeta[action];
  if (!meta || !handlers[action]) return fail("أمر غير معروف.");
  if (meta.perm && !ctx.executor.permissions.has(meta.perm)) return fail("ما عندك صلاحية لتنفيذ هذا الأمر.", "صلاحيات ناقصة");
  if (meta.perm && !ctx.guild.members.me.permissions.has(meta.perm)) {
    return fail("البوت ما عنده الصلاحية المطلوبة لهذا الأمر. أعطِ رتبة البوت الصلاحية.", "صلاحيات البوت ناقصة");
  }
  try {
    return await handlers[action](ctx, args);
  } catch (error) {
    console.error(`Action ${action} failed:`, error);
    return fail(
      error.code === 50013
        ? "صلاحيات البوت ما تكفي. تأكد أن رتبة البوت أعلى من العضو أو الرتبة."
        : "تعذر التنفيذ. تأكد من المعطيات وصلاحيات البوت ثم أعد المحاولة.",
    );
  }
}

function resultEmbed(result) {
  return panel(result.ok ? "success" : "error", result.title, result.description, {
    fields: result.fields,
    thumbnail: result.thumbnail,
  });
}

// ---------- slash commands ----------

function argsFromInteraction(interaction) {
  const options = interaction.options;
  return {
    userId: options.getUser("user")?.id ?? options.getString("user-id") ?? undefined,
    reason: options.getString("reason"),
    deleteDays: options.getInteger("delete-days"),
    duration: options.getString("duration"),
    amount: options.getInteger("amount"),
    seconds: options.getInteger("seconds"),
    channel: options.getChannel("channel") ?? interaction.channel,
    role: options.getRole("role"),
    nickname: options.getString("nickname"),
  };
}

export async function handleModerationCommand(interaction) {
  if (interaction.commandName === "alias") return handleAliasCommand(interaction);
  const action = interaction.commandName;
  const privateReply = action === "clear";
  await interaction.deferReply(privateReply ? { flags: MessageFlags.Ephemeral } : {});

  const ctx = { guild: interaction.guild, executor: interaction.member, channel: interaction.channel };
  const result = await runAction(action, ctx, argsFromInteraction(interaction));
  const embed = resultEmbed(result);

  if (!result.ok && !privateReply) {
    await interaction.deleteReply().catch(() => {});
    await interaction.followUp({ embeds: [embed], flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.editReply({ embeds: [embed] });
}

// ---------- shortcuts (aliases) ----------

function normalizeAlias(value) {
  return String(value ?? "").trim().toLowerCase();
}

async function handleAliasCommand(interaction) {
  if (!isAdministrator(interaction)) {
    return send(interaction, panel("error", "صلاحيات ناقصة", "هذا الأمر لمن عنده صلاحية Manage Server."), { ephemeral: true });
  }
  const sub = interaction.options.getSubcommand();
  const settings = guildSettings(interaction.guildId, { create: true });

  if (sub === "add") {
    const action = interaction.options.getString("command", true);
    const alias = normalizeAlias(interaction.options.getString("alias", true));
    if (!alias || /\s/.test(alias) || alias.length > 25) {
      return send(interaction, panel("error", "اختصار غير صالح", "الاختصار كلمة واحدة بدون مسافات وأقل من 25 حرف."), { ephemeral: true });
    }
    if (actionNames.includes(alias) && alias !== action) {
      return send(interaction, panel("error", "اختصار محجوز", `\`${alias}\` اسم أمر أساسي، اختر كلمة ثانية.`), { ephemeral: true });
    }
    const existing = settings.aliases[alias];
    if (existing && existing !== action) {
      return send(interaction, panel("error", "الاختصار مستخدم", `\`${alias}\` مربوط بأمر \`${existing}\`. احذفه أولاً بـ \`/alias remove\`.`), { ephemeral: true });
    }
    settings.aliases[alias] = action;
    await saveStore();
    const prefix = settings.prefix;
    return send(
      interaction,
      panel("success", "تم حفظ الاختصار", `الحين تقدر تكتب في الشات:\n\`${prefix}${alias} ${usageOf(action)}\`\nوينفذ أمر **${actionMeta[action].label}**.`),
      { ephemeral: true },
    );
  }

  if (sub === "remove") {
    const alias = normalizeAlias(interaction.options.getString("alias", true));
    if (!settings.aliases[alias]) {
      return send(interaction, panel("error", "ما لقيته", "هذا الاختصار غير موجود."), { ephemeral: true });
    }
    delete settings.aliases[alias];
    await saveStore();
    return send(interaction, panel("success", "تم حذف الاختصار", `تم حذف \`${alias}\`.`), { ephemeral: true });
  }

  if (sub === "prefix") {
    const value = interaction.options.getString("value", true).trim();
    settings.prefix = value === "بدون" ? "" : value;
    await saveStore();
    return send(
      interaction,
      panel("success", "تم حفظ البادئة", settings.prefix ? `البادئة الحين: \`${settings.prefix}\`` : "تم إلغاء البادئة. الاختصارات تشتغل بالكلمة مباشرة."),
      { ephemeral: true },
    );
  }

  const grouped = {};
  for (const [alias, action] of Object.entries(settings.aliases)) (grouped[action] ??= []).push(alias);
  const lines = Object.entries(grouped).map(([action, aliases]) => `**${actionMeta[action]?.label ?? action}** (\`${action}\`): ${aliases.map((a) => `\`${a}\``).join("، ")}`);
  return send(
    interaction,
    panel("info", "اختصارات الأوامر", `${lines.join("\n") || "ما أضفت أي اختصار بعد. استخدم `/alias add`."}\n\n**البادئة:** ${settings.prefix ? `\`${settings.prefix}\`` : "بدون"}`),
    { ephemeral: true },
  );
}

// ---------- shortcuts typed in chat ----------

export async function handlePrefixCommand(message) {
  if (!message.guild || message.author.bot || !message.member) return false;
  const settings = guildSettings(message.guildId);
  if (!settings) return false;

  let content = message.content.trim();
  if (!content) return false;
  const prefix = settings.prefix ?? "";
  if (prefix) {
    if (!content.startsWith(prefix)) return false;
    content = content.slice(prefix.length).trim();
  }

  const tokens = content.split(/\s+/);
  const word = normalizeAlias(tokens.shift());
  const action = settings.aliases[word] ?? (prefix && actionNames.includes(word) ? word : null);
  if (!action || !actionMeta[action]) return false;

  const ctx = { guild: message.guild, executor: message.member, channel: message.channel };
  const parsed = parseActionArgs(action, tokens, ctx);
  let result;
  if (parsed.error) {
    result = fail(`الاستخدام الصحيح:\n\`${prefix}${word} ${usageOf(action)}\``, "طريقة الاستخدام");
  } else {
    if (action === "clear" && message.member.permissions.has(actionMeta.clear.perm)) await message.delete().catch(() => {});
    result = await runAction(action, ctx, parsed.args);
  }

  const reply = await message.channel
    .send({ embeds: [resultEmbed(result)], allowedMentions: { parse: [] } })
    .catch(() => null);
  if (action === "clear" && reply) setTimeout(() => reply.delete().catch(() => {}), 6000).unref();
  return true;
}
