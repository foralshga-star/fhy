import {
  ActionRowBuilder,
  AuditLogEvent,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  EmbedBuilder,
  Events,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
} from "discord.js";
import { getStore, saveStore } from "./store.js";
import { isAdministrator, replyPrivate, truncate } from "./utils.js";

export const logTypes = {
  general: ["📋", "لوق عام", "يستقبل أي لوق ما له روم خاص"],
  messageDelete: ["🗑️", "حذف الرسائل"],
  messageEdit: ["✏️", "تعديل الرسائل"],
  bulkDelete: ["🧹", "الحذف الجماعي"],
  ban: ["🔨", "لوق الباند"],
  unban: ["🔓", "فك الباند"],
  kick: ["👢", "لوق الكيك"],
  timeout: ["⏳", "التايم أوت"],
  join: ["📥", "دخول الأعضاء"],
  leave: ["📤", "خروج الأعضاء"],
  memberRoles: ["🎭", "رتب الأعضاء"],
  nickname: ["🏷️", "تغيير الأسماء"],
  roles: ["🛡️", "إنشاء وتعديل الرتب"],
  channels: ["📁", "إنشاء وتعديل الرومات"],
  voice: ["🔊", "الرومات الصوتية"],
  invites: ["🔗", "الدعوات"],
  server: ["⚙️", "إعدادات السيرفر والإيموجي"],
};

const channelTypes = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const settingsOf = (guildId) => getStore().logConfigs[guildId] ?? {};

// false = موقوف، غير محدد = يروح للوق العام
export function resolveLogChannel(settings, type) {
  if (settings[type] === false) return null;
  return settings[type] || settings.general || null;
}

export function setLogChannel(settings, type, channelId) {
  const next = { ...settings };
  for (const key of type === "all" ? Object.keys(logTypes) : [type]) next[key] = channelId;
  return next;
}

export function buildLogPanel(settings, notice) {
  const lines = Object.entries(logTypes).map(([key, [emoji, name]]) => {
    const channelId = resolveLogChannel(settings, key);
    return `${emoji} **${name}:** ${channelId ? `<#${channelId}>` : "غير مفعّل"}`;
  });
  const menu = new StringSelectMenuBuilder()
    .setCustomId("logs:type")
    .setPlaceholder("اختر نوع اللوق")
    .addOptions(
      { label: "جميع اللوقات", value: "all", emoji: "🌐", description: "روم واحد لكل الأنواع" },
      ...Object.entries(logTypes).map(([value, [emoji, label, description]]) => ({
        value,
        label,
        emoji,
        ...(description ? { description } : {}),
      })),
    );
  return {
    content: notice ?? "",
    embeds: [new EmbedBuilder().setColor(0x625ff2).setTitle("⚙️ ضبط اللوقات").setDescription(lines.join("\n"))],
    components: [new ActionRowBuilder().addComponents(menu)],
  };
}

function buildChannelStep(type) {
  const [emoji, name] = type === "all" ? ["🌐", "جميع اللوقات"] : logTypes[type];
  return {
    content: `${emoji} **${name}**: اختر الروم.`,
    embeds: [],
    components: [
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId(`logs:channel:${type}`)
          .setPlaceholder("📌 تعيين روم")
          .setChannelTypes(...channelTypes),
      ),
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`logs:off:${type}`).setLabel("إيقاف").setEmoji("🚫").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId("logs:back").setLabel("رجوع").setEmoji("↩️").setStyle(ButtonStyle.Secondary),
      ),
    ],
  };
}

export async function handleLogCommand(interaction) {
  if (!interaction.guildId || !isAdministrator(interaction)) {
    return replyPrivate(interaction, "ضبط اللوقات لإدارة السيرفر فقط.");
  }
  return interaction.reply({ ...buildLogPanel(settingsOf(interaction.guildId)), ephemeral: true });
}

export async function handleLogComponent(interaction) {
  if (!interaction.guildId || !isAdministrator(interaction)) {
    return replyPrivate(interaction, "ضبط اللوقات لإدارة السيرفر فقط.");
  }
  const [, action, value] = interaction.customId.split(":");
  const settings = settingsOf(interaction.guildId);
  if (action === "back") return interaction.update(buildLogPanel(settings));

  const type = action === "type" ? interaction.values[0] : value;
  if (type !== "all" && !Object.hasOwn(logTypes, type)) return replyPrivate(interaction, "نوع لوق غير معروف.");
  if (action === "type") return interaction.update(buildChannelStep(type));

  let channelId = false;
  if (action === "channel") {
    const channel = await interaction.guild.channels.fetch(interaction.values[0]).catch(() => null);
    const me = interaction.guild.members.me;
    const allowed =
      channel &&
      me &&
      channel.permissionsFor(me)?.has([
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks,
      ]);
    if (!allowed) return replyPrivate(interaction, "البوت يحتاج في هذا الروم: عرض الروم، إرسال الرسائل، تضمين الروابط.");
    channelId = channel.id;
  }
  const next = setLogChannel(settings, type, channelId);
  getStore().logConfigs[interaction.guildId] = next;
  await saveStore();
  return interaction.update(buildLogPanel(next, channelId ? "✅ تم تعيين الروم." : "🚫 تم الإيقاف."));
}

async function sendLog(guild, type, description, fields = [], color = 0x625ff2) {
  const channelId = resolveLogChannel(settingsOf(guild.id), type);
  if (!channelId) return;
  try {
    const channel = await guild.channels.fetch(channelId);
    const [emoji, name] = logTypes[type];
    const embed = new EmbedBuilder()
      .setColor(color)
      .setTitle(`${emoji} ${name}`)
      .setDescription(truncate(description))
      .setTimestamp();
    for (const [fieldName, fieldValue] of fields) {
      if (fieldValue) embed.addFields({ name: fieldName, value: truncate(fieldValue, 1024) });
    }
    await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
  } catch (error) {
    console.warn(`Could not send ${type} log in guild ${guild.id}: ${error.message}`);
  }
}

const red = 0xd9455f;
const green = 0x2e9e6b;
const orange = 0xe39b32;
const user = (id) => (id ? `<@${id}> (\`${id}\`)` : "غير معروف");
const attachmentList = (message) => [...(message.attachments?.values() ?? [])].map((file) => file.name).join("\n");

// تحويل سجل التدقيق إلى [النوع، الوصف، اللون]
export function describeAuditEntry(entry) {
  const { action, targetId, changes = [] } = entry;
  const changed = (key) => changes.find((change) => change.key === key);
  const name = changed("name")?.new ?? changed("name")?.old ?? entry.target?.name ?? targetId ?? "";
  switch (action) {
    case AuditLogEvent.MemberBanAdd:
      return ["ban", `تم تبنيد ${user(targetId)}`, red];
    case AuditLogEvent.MemberBanRemove:
      return ["unban", `تم فك الباند عن ${user(targetId)}`, green];
    case AuditLogEvent.MemberKick:
      return ["kick", `تم طرد ${user(targetId)}`, red];
    case AuditLogEvent.MemberUpdate: {
      const timeout = changed("communication_disabled_until");
      if (timeout) {
        return timeout.new
          ? ["timeout", `تايم أوت لـ ${user(targetId)} حتى <t:${Math.floor(Date.parse(timeout.new) / 1000)}:f>`, orange]
          : ["timeout", `تم فك التايم أوت عن ${user(targetId)}`, green];
      }
      const nick = changed("nick");
      if (nick) return ["nickname", `${user(targetId)}\nمن: ${nick.old ?? "بدون"}\nإلى: ${nick.new ?? "بدون"}`, orange];
      return null;
    }
    case AuditLogEvent.MemberRoleUpdate: {
      const list = (key) => (changed(key)?.new ?? []).map((role) => `<@&${role.id}>`).join(" ");
      const lines = [user(targetId)];
      if (list("$add")) lines.push(`➕ ${list("$add")}`);
      if (list("$remove")) lines.push(`➖ ${list("$remove")}`);
      return ["memberRoles", lines.join("\n"), orange];
    }
    case AuditLogEvent.RoleCreate:
      return ["roles", `إنشاء رتبة: ${name}`, green];
    case AuditLogEvent.RoleUpdate:
      return ["roles", `تعديل رتبة: ${name}`, orange];
    case AuditLogEvent.RoleDelete:
      return ["roles", `حذف رتبة: ${name}`, red];
    case AuditLogEvent.ChannelCreate:
      return ["channels", `إنشاء روم: ${name}`, green];
    case AuditLogEvent.ChannelUpdate:
    case AuditLogEvent.ChannelOverwriteCreate:
    case AuditLogEvent.ChannelOverwriteUpdate:
    case AuditLogEvent.ChannelOverwriteDelete:
      return ["channels", `تعديل روم: <#${targetId}>`, orange];
    case AuditLogEvent.ChannelDelete:
      return ["channels", `حذف روم: ${name}`, red];
    case AuditLogEvent.InviteCreate:
      return ["invites", `إنشاء دعوة: ${changed("code")?.new ?? ""}`, green];
    case AuditLogEvent.InviteDelete:
      return ["invites", `حذف دعوة: ${changed("code")?.old ?? ""}`, red];
    case AuditLogEvent.GuildUpdate:
      return ["server", "تم تعديل إعدادات السيرفر", orange];
    case AuditLogEvent.EmojiCreate:
    case AuditLogEvent.EmojiUpdate:
    case AuditLogEvent.EmojiDelete:
      return ["server", `تغيير في الإيموجي: ${name}`, orange];
    default:
      return null;
  }
}

export function registerLogEvents(client) {
  const on = (event, handler) =>
    client.on(event, (...args) => Promise.resolve(handler(...args)).catch((error) => console.error(`Log ${event} failed:`, error)));

  on(Events.GuildAuditLogEntryCreate, (entry, guild) => {
    const result = describeAuditEntry(entry);
    if (!result) return;
    const [type, description, color] = result;
    return sendLog(guild, type, description, [["بواسطة", user(entry.executorId)], ["السبب", entry.reason]], color);
  });

  on(Events.MessageDelete, (message) => {
    if (!message.guild) return;
    return sendLog(message.guild, "messageDelete", `رسالة محذوفة في <#${message.channelId}>`, [
      ["صاحب الرسالة", message.author ? user(message.author.id) : "غير معروف (رسالة قديمة)"],
      ["المحتوى", message.content || (message.partial ? "غير متوفر" : "بدون نص")],
      ["المرفقات", attachmentList(message)],
    ], red);
  });

  on(Events.MessageBulkDelete, (messages, channel) =>
    sendLog(channel.guild, "bulkDelete", `تم حذف ${messages.size} رسالة في <#${channel.id}>`, [], red));

  on(Events.MessageUpdate, (before, after) => {
    if (!after.guild || after.author?.bot || before.partial || before.content === after.content) return;
    return sendLog(after.guild, "messageEdit", `[رسالة معدلة](${after.url}) في <#${after.channelId}>`, [
      ["صاحب الرسالة", user(after.author?.id)],
      ["قبل", before.content || "بدون نص"],
      ["بعد", after.content || "بدون نص"],
    ], orange);
  });

  on(Events.GuildMemberAdd, (member) =>
    sendLog(member.guild, "join", `دخل ${user(member.id)}`, [
      ["عمر الحساب", `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`],
    ], green));

  on(Events.GuildMemberRemove, (member) => sendLog(member.guild, "leave", `خرج ${user(member.id)}`, [], red));

  on(Events.VoiceStateUpdate, (before, after) => {
    if (before.channelId === after.channelId) return;
    const text = !before.channelId
      ? `دخل <#${after.channelId}>`
      : !after.channelId
        ? `خرج من <#${before.channelId}>`
        : `انتقل من <#${before.channelId}> إلى <#${after.channelId}>`;
    return sendLog(after.guild, "voice", `${user(after.id)} ${text}`);
  });
}
