import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  Team,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import { newId } from "./store.js";
import { truncate } from "./utils.js";

const brandColor = 0x625ff2;
const sendDelayMs = 1500;
const maxConsecutiveFailures = 40;
const draftLifetimeMs = 15 * 60 * 1000;
const drafts = new Map();
let activeBroadcast = false;
let cachedOwnerIds = null;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function ownerIdsOf(client) {
  if (cachedOwnerIds) return cachedOwnerIds;
  const ids = new Set(
    (process.env.OWNER_ID || "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
  try {
    const application = await client.application.fetch();
    const owner = application.owner;
    if (owner instanceof Team) {
      for (const memberId of owner.members.keys()) ids.add(memberId);
    } else if (owner?.id) {
      ids.add(owner.id);
    }
  } catch (error) {
    console.error("Could not read bot owner:", error.message);
  }
  cachedOwnerIds = ids;
  return ids;
}

async function isOwner(client, userId) {
  return (await ownerIdsOf(client)).has(userId);
}

export function buildBroadcastMenu() {
  return [
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId("broadcast:menu")
        .setPlaceholder("اختر إجراءً")
        .addOptions({
          label: "إرسال رسالة لكل الأعضاء",
          description: "رسالة خاصة من Kizer لأعضاء كل السيرفرات",
          value: "compose",
        }),
    ),
  ];
}

export function buildBroadcastEmbed(botUser, title, text) {
  const avatar = botUser.displayAvatarURL?.() ?? undefined;
  const embed = new EmbedBuilder()
    .setColor(brandColor)
    .setAuthor({ name: botUser.username, iconURL: avatar })
    .setTitle(truncate(title, 256))
    .setDescription(truncate(text, 4000))
    .setFooter({ text: "Kizer" })
    .setTimestamp();
  if (avatar) embed.setThumbnail(avatar);
  return embed;
}

function composeModal() {
  return new ModalBuilder()
    .setCustomId("broadcast:modal")
    .setTitle("رسالة من Kizer")
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("title")
          .setLabel("عنوان الرسالة")
          .setStyle(TextInputStyle.Short)
          .setMaxLength(256)
          .setRequired(true),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("text")
          .setLabel("نص الرسالة")
          .setStyle(TextInputStyle.Paragraph)
          .setMaxLength(4000)
          .setRequired(true),
      ),
    );
}

export async function handleBroadcastMessage(message, client) {
  if (message.author.bot || !message.channel.isDMBased()) return false;
  if (message.content.trim().toLowerCase() !== "-kizer") return false;

  if (!(await isOwner(client, message.author.id))) {
    await message.reply("هذا الأمر متاح لمالك البوت فقط.");
    return true;
  }

  const embed = new EmbedBuilder()
    .setColor(brandColor)
    .setTitle("لوحة Kizer")
    .setDescription("اختر من القائمة لكتابة رسالة وإرسالها من البوت إلى أعضاء السيرفرات التي فيها Kizer.");
  await message.reply({ embeds: [embed], components: buildBroadcastMenu() });
  return true;
}

export async function handleBroadcastComponent(interaction, client) {
  if (!(await isOwner(client, interaction.user.id))) {
    return interaction.reply({ content: "هذا الإجراء لمالك البوت فقط." });
  }

  const [, action, draftId] = interaction.customId.split(":");

  if (action === "menu") {
    await interaction.showModal(composeModal());
    await interaction.message.edit({ components: buildBroadcastMenu() }).catch(() => {});
    return;
  }

  const draft = drafts.get(draftId);
  if (!draft || draft.ownerId !== interaction.user.id) {
    return interaction.update({ content: "انتهت صلاحية هذه المسودة. اكتب `-kizer` من جديد.", embeds: [], components: [] });
  }

  if (action === "cancel") {
    drafts.delete(draftId);
    return interaction.update({ content: "تم إلغاء الإرسال.", embeds: [], components: [] });
  }

  if (action === "confirm") {
    if (activeBroadcast) {
      return interaction.reply({ content: "يوجد إرسال جارٍ حالياً. انتظر حتى ينتهي." });
    }
    drafts.delete(draftId);
    await interaction.update({ content: "جارٍ تجهيز قائمة الأعضاء...", embeds: [], components: [] });
    runBroadcast(client, interaction.message, draft).catch((error) => {
      console.error("Broadcast failed:", error);
      activeBroadcast = false;
      interaction.message.edit({ content: "توقف الإرسال بسبب خطأ غير متوقع. راجع السجل." }).catch(() => {});
    });
  }
}

export async function handleBroadcastModal(interaction, client) {
  if (!(await isOwner(client, interaction.user.id))) {
    return interaction.reply({ content: "هذا الإجراء لمالك البوت فقط." });
  }
  const title = interaction.fields.getTextInputValue("title").trim();
  const text = interaction.fields.getTextInputValue("text").trim();
  if (!title || !text) return interaction.reply({ content: "العنوان والنص مطلوبان." });

  const draftId = newId("broadcast");
  drafts.set(draftId, { ownerId: interaction.user.id, title, text });
  setTimeout(() => drafts.delete(draftId), draftLifetimeMs).unref();

  const guilds = client.guilds.cache;
  const members = guilds.reduce((total, guild) => total + guild.memberCount, 0);
  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`broadcast:confirm:${draftId}`).setLabel("تأكيد الإرسال").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`broadcast:cancel:${draftId}`).setLabel("إلغاء").setStyle(ButtonStyle.Danger),
  );
  await interaction.reply({
    content: `هذه معاينة الرسالة. ستُرسل لأعضاء ${guilds.size} سيرفر (حوالي ${members} عضو، دون تكرار ودون البوتات). الإرسال بطيء عمداً لحماية البوت، وقد يستغرق وقتاً طويلاً.`,
    embeds: [buildBroadcastEmbed(client.user, title, text)],
    components: [buttons],
  });
}

async function collectRecipients(client) {
  const recipients = new Map();
  for (const guild of client.guilds.cache.values()) {
    try {
      const members = await guild.members.fetch();
      for (const member of members.values()) {
        if (!member.user.bot) recipients.set(member.id, member.user);
      }
    } catch (error) {
      console.error(`Could not fetch members of ${guild.name}:`, error.message);
    }
  }
  return [...recipients.values()];
}

async function runBroadcast(client, statusMessage, draft) {
  activeBroadcast = true;
  const recipients = await collectRecipients(client);
  const embed = buildBroadcastEmbed(client.user, draft.title, draft.text);
  let sent = 0;
  let failed = 0;
  let consecutiveFailures = 0;
  let stoppedReason = null;

  const progress = (done) =>
    `${done ? "انتهى الإرسال" : "جارٍ الإرسال"}\nالمستلمون: ${recipients.length}\nتم الإرسال: ${sent}\nتعذر الإرسال (الخاص مغلق أو غير متاح): ${failed}${
      stoppedReason ? `\nتوقف مبكراً: ${stoppedReason}` : ""
    }`;
  await statusMessage.edit({ content: progress(false) }).catch(() => {});

  for (const [index, user] of recipients.entries()) {
    try {
      await user.send({ embeds: [embed] });
      sent += 1;
      consecutiveFailures = 0;
    } catch (error) {
      failed += 1;
      consecutiveFailures += 1;
      if (error.code === 40002 || error.code === 40003) {
        stoppedReason = "ديسكورد قيّد إرسال الرسائل الخاصة مؤقتاً";
        break;
      }
      if (consecutiveFailures >= maxConsecutiveFailures) {
        stoppedReason = "فشل متتالي كبير";
        break;
      }
    }
    if ((index + 1) % 25 === 0) await statusMessage.edit({ content: progress(false) }).catch(() => {});
    await wait(sendDelayMs);
  }

  activeBroadcast = false;
  await statusMessage.edit({ content: progress(true) }).catch(() => {});
}

export { isOwner as isBotOwner, ownerIdsOf };
