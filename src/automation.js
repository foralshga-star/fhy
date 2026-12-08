import { EmbedBuilder, MessageFlags } from "discord.js";
import { guildSettings, newId, saveStore } from "./store.js";
import { panel, send } from "./ui.js";
import { isAdministrator, truncate } from "./utils.js";

export const automationCommandNames = new Set(["reply", "welcome", "autorole", "reaction-role"]);

const defaultWelcome = {
  title: "أهلاً بك في {server}",
  description: "حياك الله {user}\nأنت العضو رقم **{number}** في السيرفر.",
  color: "#625ff2",
};

export function fillTemplate(text, vars) {
  return String(text ?? "").replace(/\{\{?(\w+)\}\}?/g, (match, key) => (key in vars ? vars[key] : match));
}

function parseColor(value) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(value ?? "").trim());
  return match ? parseInt(match[1], 16) : 0x625ff2;
}

const isUrl = (value) => /^https?:\/\/\S+$/i.test(value);
const normalizeText = (value) => String(value ?? "").trim().toLowerCase();
const denied = (interaction) =>
  send(interaction, panel("error", "صلاحيات ناقصة", "هذا الأمر لمن عنده صلاحية Manage Server."), { ephemeral: true });
const failure = (interaction, title, description) =>
  send(interaction, panel("error", title, description), { ephemeral: true });

// ---------- automatic replies ----------

const replyCooldowns = new Map();

export async function handleAutoReply(message) {
  if (!message.guild || message.author.bot || !message.content) return false;
  const settings = guildSettings(message.guildId);
  if (!settings?.replies.length) return false;

  const text = normalizeText(message.content);
  const entry = settings.replies.find((reply) =>
    reply.triggers.some((trigger) => (reply.match === "contains" ? text.includes(trigger) : text === trigger)),
  );
  if (!entry) return false;

  const cooldownKey = `${message.guildId}:${message.channelId}:${entry.id}`;
  if (Date.now() - (replyCooldowns.get(cooldownKey) ?? 0) < 4000) return true;
  replyCooldowns.set(cooldownKey, Date.now());

  const vars = { user: `<@${message.author.id}>`, username: message.author.username, server: message.guild.name };
  const body = fillTemplate(entry.response, vars);
  const payload = entry.embed
    ? { embeds: [panel("info", "Kizer", body)] }
    : { content: truncate(body, 1900) };
  await message.reply({ ...payload, allowedMentions: { users: [message.author.id], repliedUser: false } }).catch(() => {});
  return true;
}

async function handleReplyCommand(interaction) {
  const settings = guildSettings(interaction.guildId, { create: true });
  const sub = interaction.options.getSubcommand();

  if (sub === "add") {
    const trigger = normalizeText(interaction.options.getString("trigger", true));
    const response = interaction.options.getString("response", true);
    if (settings.replies.some((reply) => reply.triggers.includes(trigger))) {
      return failure(interaction, "الكلمة مستخدمة", "هذي الكلمة عندها رد مسبقاً. احذفها أولاً بـ `/reply remove`.");
    }
    if (settings.replies.length >= 100) return failure(interaction, "وصلت للحد", "الحد الأقصى 100 رد في السيرفر.");
    settings.replies.push({
      id: newId("reply"),
      triggers: [trigger],
      response,
      match: interaction.options.getString("match") ?? "exact",
      embed: interaction.options.getBoolean("embed") ?? false,
    });
    await saveStore();
    return send(interaction, panel("success", "تمت إضافة الرد", `إذا كتب أحد \`${trigger}\` يرد البوت عليه.`), { ephemeral: true });
  }

  if (sub === "alias") {
    const trigger = normalizeText(interaction.options.getString("trigger", true));
    const shortcut = normalizeText(interaction.options.getString("shortcut", true));
    const entry = settings.replies.find((reply) => reply.triggers.includes(trigger));
    if (!entry) return failure(interaction, "ما لقيت الرد", "الكلمة الأصلية ما عندها رد. أضفه أولاً بـ `/reply add`.");
    if (settings.replies.some((reply) => reply.triggers.includes(shortcut))) {
      return failure(interaction, "الاختصار مستخدم", "هذي الكلمة مستخدمة في رد ثاني.");
    }
    entry.triggers.push(shortcut);
    await saveStore();
    return send(interaction, panel("success", "تمت إضافة الاختصار", `\`${shortcut}\` يعطي نفس رد \`${trigger}\`.`), { ephemeral: true });
  }

  if (sub === "remove") {
    const trigger = normalizeText(interaction.options.getString("trigger", true));
    const entry = settings.replies.find((reply) => reply.triggers.includes(trigger));
    if (!entry) return failure(interaction, "ما لقيته", "هذي الكلمة ما عندها رد.");
    entry.triggers = entry.triggers.filter((item) => item !== trigger);
    if (!entry.triggers.length) settings.replies = settings.replies.filter((reply) => reply !== entry);
    await saveStore();
    return send(interaction, panel("success", "تم الحذف", `تم حذف \`${trigger}\`${entry.triggers.length ? "" : " وحذف الرد معه"}.`), { ephemeral: true });
  }

  const lines = settings.replies
    .slice(0, 25)
    .map((reply) => `• ${reply.triggers.map((item) => `\`${item}\``).join(" / ")} ← ${truncate(reply.response, 60).replace(/\n/g, " ")}`);
  return send(
    interaction,
    panel("info", `الردود (${settings.replies.length})`, lines.join("\n") || "ما أضفت أي رد بعد. استخدم `/reply add`."),
    { ephemeral: true },
  );
}

// ---------- welcome ----------

export function buildWelcomeEmbed(member, welcome) {
  const guild = member.guild;
  const number = guild.memberCount;
  const vars = {
    user: `<@${member.id}>`,
    username: member.user.username,
    server: guild.name,
    number: String(number),
    count: String(number),
  };
  const embed = new EmbedBuilder()
    .setColor(parseColor(welcome.color || defaultWelcome.color))
    .setTitle(truncate(fillTemplate(welcome.title || defaultWelcome.title, vars), 256))
    .setDescription(truncate(fillTemplate(welcome.description || defaultWelcome.description, vars), 4000))
    .setThumbnail(member.displayAvatarURL({ size: 256 }))
    .addFields(
      { name: "رقم العضو", value: `#${number}`, inline: true },
      { name: "انضم", value: `<t:${Math.floor(Date.now() / 1000)}:R>`, inline: true },
    )
    .setFooter({ text: guild.name, iconURL: guild.iconURL?.() ?? undefined })
    .setTimestamp();
  if (welcome.imageUrl) embed.setImage(welcome.imageUrl);
  return embed;
}

async function handleWelcomeCommand(interaction) {
  const settings = guildSettings(interaction.guildId, { create: true });
  const sub = interaction.options.getSubcommand();

  if (sub === "setup") {
    const welcome = (settings.welcome ??= { enabled: true });
    const channel = interaction.options.getChannel("channel");
    const title = interaction.options.getString("title");
    const description = interaction.options.getString("description");
    const image = interaction.options.getString("image-url");
    const color = interaction.options.getString("color");

    if (!channel && !welcome.channelId) return failure(interaction, "حدد الروم", "أول مرة لازم تحدد روم الترحيب في خيار `channel`.");
    if (image && image !== "بدون" && !isUrl(image)) return failure(interaction, "رابط غير صالح", "رابط الصورة لازم يبدأ بـ https://");
    if (color && !/^#?[0-9a-f]{6}$/i.test(color)) return failure(interaction, "لون غير صالح", "اكتب اللون بصيغة مثل `#625ff2`.");

    if (channel) welcome.channelId = channel.id;
    if (title) welcome.title = title === "افتراضي" ? "" : title;
    if (description) welcome.description = description === "افتراضي" ? "" : description.replace(/\\n/g, "\n");
    if (image) welcome.imageUrl = image === "بدون" ? "" : image;
    if (color) welcome.color = color.startsWith("#") ? color : `#${color}`;
    welcome.enabled = true;
    await saveStore();
    return send(
      interaction,
      panel("success", "تم حفظ الترحيب", `روم الترحيب: <#${welcome.channelId}>\nجرّبه بـ \`/welcome test\`.\n\nتقدر تستخدم داخل النص: \`{user}\` \`{username}\` \`{server}\` \`{number}\`. اكتب \`افتراضي\` لإرجاع النص الأصلي، و\`بدون\` لحذف الصورة.`),
      { ephemeral: true },
    );
  }

  if (sub === "off") {
    if (settings.welcome) settings.welcome.enabled = false;
    await saveStore();
    return send(interaction, panel("success", "تم إيقاف الترحيب", "ما راح يرسل البوت رسائل ترحيب."), { ephemeral: true });
  }

  // test
  const welcome = settings.welcome;
  if (!welcome?.channelId) return failure(interaction, "الترحيب غير مضبوط", "استخدم `/welcome setup` أولاً.");
  const embed = buildWelcomeEmbed(interaction.member, welcome);
  if (interaction.options.getBoolean("post")) {
    const channel = interaction.guild.channels.cache.get(welcome.channelId);
    if (!channel?.isTextBased()) return failure(interaction, "الروم غير موجود", "روم الترحيب انحذف أو ما أقدر أوصله.");
    await channel.send({ content: `<@${interaction.user.id}>`, embeds: [embed], allowedMentions: { users: [interaction.user.id] } });
    return send(interaction, panel("success", "تم إرسال التجربة", `أرسلت رسالة تجريبية في <#${welcome.channelId}>.`), { ephemeral: true });
  }
  return interaction.reply({ content: "هذي معاينة لرسالة الترحيب:", embeds: [embed], flags: MessageFlags.Ephemeral });
}

// ---------- auto role ----------

async function handleAutoRoleCommand(interaction) {
  const settings = guildSettings(interaction.guildId, { create: true });
  if (interaction.options.getSubcommand() === "off") {
    settings.autoRoleId = null;
    await saveStore();
    return send(interaction, panel("success", "تم إيقاف الرتبة التلقائية", "ما راح يعطي البوت رتبة للأعضاء الجدد."), { ephemeral: true });
  }
  const role = interaction.options.getRole("role", true);
  const guildRole = interaction.guild.roles.cache.get(role.id);
  const me = interaction.guild.members.me;
  if (!guildRole || guildRole.managed || guildRole.id === interaction.guildId) {
    return failure(interaction, "رتبة غير صالحة", "هذه الرتبة لا يمكن إعطاؤها تلقائياً.");
  }
  if (guildRole.position >= me.roles.highest.position) {
    return failure(interaction, "رتبة أعلى من البوت", "ارفع رتبة البوت فوق هذه الرتبة في إعدادات الرتب.");
  }
  settings.autoRoleId = guildRole.id;
  await saveStore();
  return send(interaction, panel("success", "تم حفظ الرتبة التلقائية", `كل عضو يدخل السيرفر ياخذ ${guildRole} تلقائياً.`), { ephemeral: true });
}

export async function handleMemberJoin(member) {
  const settings = guildSettings(member.guild.id);
  if (!settings || member.user.bot) return;

  if (settings.autoRoleId) {
    try {
      const role = member.guild.roles.cache.get(settings.autoRoleId);
      if (role) await member.roles.add(role, "Kizer auto role");
    } catch (error) {
      console.error("Auto role failed:", error.message);
    }
  }

  const welcome = settings.welcome;
  if (welcome?.enabled && welcome.channelId) {
    try {
      const channel = member.guild.channels.cache.get(welcome.channelId);
      if (channel?.isTextBased()) {
        await channel.send({
          content: `<@${member.id}>`,
          embeds: [buildWelcomeEmbed(member, welcome)],
          allowedMentions: { users: [member.id] },
        });
      }
    } catch (error) {
      console.error("Welcome message failed:", error.message);
    }
  }
}

// ---------- reaction roles ----------

export function parseEmoji(input) {
  const text = String(input ?? "").trim();
  const custom = /^<a?:(\w+):(\d+)>$/.exec(text);
  if (custom) return { key: custom[2], identifier: `${custom[1]}:${custom[2]}`, label: text };
  return text ? { key: text, identifier: text, label: text } : null;
}

async function handleReactionRoleCommand(interaction) {
  const settings = guildSettings(interaction.guildId, { create: true });
  const sub = interaction.options.getSubcommand();

  if (sub === "list") {
    const lines = settings.reactionRoles
      .slice(0, 25)
      .map((entry) => `${entry.emojiLabel} ← <@&${entry.roleId}> (رسالة \`${entry.messageId}\`)`);
    return send(interaction, panel("info", `رتب الإيموجي (${settings.reactionRoles.length})`, lines.join("\n") || "ما أضفت أي رتبة إيموجي."), { ephemeral: true });
  }

  const messageId = interaction.options.getString("message-id", true).trim();
  const emoji = parseEmoji(interaction.options.getString("emoji", true));
  if (!emoji) return failure(interaction, "إيموجي غير صالح", "اكتب إيموجي واحد.");

  if (sub === "remove") {
    const before = settings.reactionRoles.length;
    settings.reactionRoles = settings.reactionRoles.filter((entry) => !(entry.messageId === messageId && entry.emojiKey === emoji.key));
    if (settings.reactionRoles.length === before) return failure(interaction, "ما لقيته", "ما فيه رتبة مربوطة بهذا الإيموجي على هذه الرسالة.");
    await saveStore();
    return send(interaction, panel("success", "تم الحذف", "تم فصل الرتبة عن هذا الإيموجي."), { ephemeral: true });
  }

  // add
  const role = interaction.guild.roles.cache.get(interaction.options.getRole("role", true).id);
  const channel = interaction.options.getChannel("channel") ?? interaction.channel;
  const me = interaction.guild.members.me;
  if (!role || role.managed || role.id === interaction.guildId) return failure(interaction, "رتبة غير صالحة", "هذه الرتبة لا يمكن إعطاؤها بالإيموجي.");
  if (role.position >= me.roles.highest.position) return failure(interaction, "رتبة أعلى من البوت", "ارفع رتبة البوت فوق هذه الرتبة.");
  if (interaction.user.id !== interaction.guild.ownerId && role.position >= interaction.member.roles.highest.position) {
    return failure(interaction, "رتبة أعلى منك", "ما تقدر تربط رتبة أعلى من رتبتك أو تساويها.");
  }
  if (settings.reactionRoles.length >= 100) return failure(interaction, "وصلت للحد", "الحد الأقصى 100 ربط في السيرفر.");

  const message = await channel.messages.fetch(messageId).catch(() => null);
  if (!message) return failure(interaction, "ما لقيت الرسالة", "تأكد من آيدي الرسالة، وإن كانت في روم ثاني حدده في خيار `channel`.");
  try {
    await message.react(emoji.identifier);
  } catch {
    return failure(interaction, "تعذر استخدام الإيموجي", "الإيموجي غير صالح أو ما أقدر أستخدمه (الإيموجي المخصص لازم يكون من سيرفر البوت).");
  }

  settings.reactionRoles = settings.reactionRoles.filter((entry) => !(entry.messageId === message.id && entry.emojiKey === emoji.key));
  settings.reactionRoles.push({ messageId: message.id, channelId: channel.id, emojiKey: emoji.key, emojiLabel: emoji.label, roleId: role.id });
  await saveStore();
  return send(interaction, panel("success", "تم الربط", `من يضغط ${emoji.label} على [الرسالة](${message.url}) ياخذ ${role}، وإذا شال الإيموجي تنسحب منه.`), { ephemeral: true });
}

async function applyReaction(reaction, user, add) {
  if (user.bot) return;
  try {
    if (reaction.partial) await reaction.fetch();
    if (reaction.message.partial) await reaction.message.fetch();
  } catch {
    return;
  }
  const message = reaction.message;
  if (!message.guildId) return;
  const entries = guildSettings(message.guildId)?.reactionRoles;
  if (!entries?.length) return;
  const key = reaction.emoji.id ?? reaction.emoji.name;
  const entry = entries.find((item) => item.messageId === message.id && item.emojiKey === key);
  if (!entry) return;
  try {
    const member = await message.guild.members.fetch(user.id);
    if (add) await member.roles.add(entry.roleId, "Kizer reaction role");
    else await member.roles.remove(entry.roleId, "Kizer reaction role");
  } catch (error) {
    console.error("Reaction role failed:", error.message);
  }
}

export const handleReactionAdd = (reaction, user) => applyReaction(reaction, user, true);
export const handleReactionRemove = (reaction, user) => applyReaction(reaction, user, false);

// ---------- slash command router ----------

export async function handleAutomationCommand(interaction) {
  if (!isAdministrator(interaction)) return denied(interaction);
  switch (interaction.commandName) {
    case "reply":
      return handleReplyCommand(interaction);
    case "welcome":
      return handleWelcomeCommand(interaction);
    case "autorole":
      return handleAutoRoleCommand(interaction);
    case "reaction-role":
      return handleReactionRoleCommand(interaction);
    default:
      return undefined;
  }
}
