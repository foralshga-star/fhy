import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  EmbedBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder,
} from "discord.js";
import {
  activeTicketFor,
  getStore,
  newId,
  saveStore,
  ticketConfigKey,
} from "./store.js";
import { makeTranscriptPages, sendTranscriptPages } from "./transcripts.js";
import { canManageTickets, cleanChannelPart, isAdministrator, replyPrivate } from "./utils.js";

const brandColor = 0x625ff2;
const panelDrafts = new Map();
const panelDraftLifetimeMs = 15 * 60 * 1000;

export function buildPanelBuilderStartComponents() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("ticket:panel-builder-start")
        .setLabel("بانل التذكرة")
        .setStyle(ButtonStyle.Primary),
    ),
  ];
}

function buildPanelBuilderModal(draftId) {
  return new ModalBuilder()
    .setCustomId(`ticket:panel-builder-modal:${draftId}`)
    .setTitle("إنشاء معلومات الايمبد")
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("description")
          .setLabel("رسالة الايمبد (اختياري)")
          .setStyle(TextInputStyle.Paragraph)
          .setMaxLength(4000)
          .setRequired(false),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("title")
          .setLabel("عنوان الايمبد (اختياري)")
          .setStyle(TextInputStyle.Short)
          .setMaxLength(200)
          .setRequired(false),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("image-url")
          .setLabel("رابط صورة الايمبد (اختياري)")
          .setStyle(TextInputStyle.Short)
          .setMaxLength(400)
          .setRequired(false),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("button-label")
          .setLabel("اسم زر فتح التذكرة")
          .setStyle(TextInputStyle.Short)
          .setMaxLength(80)
          .setRequired(false),
      ),
    );
}

export function buildPanelThumbnailComponents(draftId) {
  return [
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`ticket:panel-image:${draftId}`)
        .setPlaceholder("صورة الايمبد على اليمين")
        .addOptions(
          { label: "صورتك", value: "user", description: "استخدام صورتك الشخصية" },
          { label: "صورة السيرفر", value: "server", description: "استخدام صورة السيرفر" },
          { label: "صورة البوت", value: "bot", description: "استخدام صورة البوت" },
          { label: "لا شيء", value: "none", description: "بدون صورة جانبية" },
        ),
    ),
  ];
}

export function buildPanelChannelComponents(draftId) {
  const picker = new ChannelSelectMenuBuilder()
    .setCustomId(`ticket:panel-channel:${draftId}`)
    .setPlaceholder("اختر روم لإرسال البانل له")
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    .setMinValues(1)
    .setMaxValues(1);
  return [new ActionRowBuilder().addComponents(picker)];
}

export function buildPanelTypePickerComponents(configs, customId, multiple = false) {
  if (!configs.length) return [];
  const picker = new StringSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder(multiple ? "اختر عدد التذاكر" : "اختر نوع التذكرة")
    .setMinValues(1)
    .setMaxValues(multiple ? configs.length : 1)
    .addOptions(
      ...configs.map((config) => ({
        label: config.name.slice(0, 100),
        description: `فتح تذكرة ${config.name}`.slice(0, 100),
        value: String(config.number),
      })),
    );
  return [new ActionRowBuilder().addComponents(picker)];
}

export function buildTicketPanelButtonComponents(numbers, label = "بانل التذكرة") {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`ticket:panel-open:${numbers.join(".")}`)
        .setLabel(label || "بانل التذكرة")
        .setStyle(ButtonStyle.Primary),
    ),
  ];
}

function buildPanelPreviewEmbed(draft) {
  const embed = new EmbedBuilder()
    .setColor(brandColor)
    .setTitle(draft.title || "معاينة لوحة التذاكر")
    .setDescription(draft.description || "سيظهر شرح اللوحة هنا.");
  if (draft.thumbnailUrl) embed.setThumbnail(draft.thumbnailUrl);
  if (draft.imageUrl) embed.setImage(draft.imageUrl);
  return embed;
}

function createPanelDraft(interaction) {
  const now = Date.now();
  for (const [id, draft] of panelDrafts) {
    if (draft.expiresAt <= now) panelDrafts.delete(id);
  }
  const id = newId("panel");
  panelDrafts.set(id, {
    guildId: interaction.guildId,
    userId: interaction.user.id,
    expiresAt: now + panelDraftLifetimeMs,
  });
  return id;
}

function getPanelDraft(interaction, draftId) {
  const draft = panelDrafts.get(draftId);
  if (!draft || draft.expiresAt <= Date.now()) {
    if (draft) panelDrafts.delete(draftId);
    return null;
  }
  if (draft.guildId !== interaction.guildId || draft.userId !== interaction.user.id) return null;
  draft.expiresAt = Date.now() + panelDraftLifetimeMs;
  return draft;
}

function ticketConfigsForGuild(guildId) {
  return Array.from({ length: 10 }, (_, index) =>
    getStore().ticketConfigs[ticketConfigKey(guildId, index + 1)],
  ).filter(Boolean);
}

function buildFinalPanelEmbed(draft) {
  const embed = new EmbedBuilder()
    .setColor(brandColor)
    .setTitle(draft.title || "مركز العناية")
    .setDescription(draft.description || "اضغط على الزر بالأسفل لاختيار نوع التذكرة.");
  if (draft.thumbnailUrl) embed.setThumbnail(draft.thumbnailUrl);
  if (draft.imageUrl) embed.setImage(draft.imageUrl);
  return embed;
}

export function buildTicketControls(ticket) {
  const labels = ticket.controlCopy ?? {};
  return [
    new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`ticket:actions:${ticket.id}`)
      .setPlaceholder(labels.controlsPlaceholder || "إدارة التذكرة")
      .addOptions(
        {
          label:
            labels.claimLabel ||
            (ticket.claimedBy ? "تغيير مستلم التذكرة" : "استلام التذكرة"),
          value: "claim",
        },
        { label: labels.staffLabel || "طلب مشرف", value: "staff" },
        { label: labels.closeLabel || "إغلاق التذكرة", value: "close" },
        { label: labels.notifyLabel || "استدعاء صاحب التذكرة", value: "notify" },
        { label: labels.renameLabel || "تغيير اسم التذكرة", value: "rename" },
        { label: labels.addLabel || "إضافة عضو", value: "add" },
        { label: labels.removeLabel || "إزالة عضو", value: "remove" },
        { label: labels.resetLabel || "إعادة ضبط القائمة", value: "reset" },
      ),
    ),
  ];
}

export function buildClosedTicketControls(ticket) {
  const labels = ticket.controlCopy ?? {};
  return [
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`ticket:closed:${ticket.id}`)
        .setPlaceholder(labels.closedPlaceholder || "إدارة التذكرة المغلقة")
        .addOptions(
          { label: labels.reopenLabel || "إعادة فتح التذكرة", value: "reopen" },
          { label: labels.closedResetLabel || "إعادة ضبط القائمة", value: "reset" },
        ),
    ),
  ];
}

export function buildTicketPanelComponents(configs) {
  const numbers = configs.map((config) => config.number);
  return [
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`ticket:panel:${numbers.join(".")}`)
        .setPlaceholder("اختر نوع التذكرة المناسبة")
        .addOptions(
          ...configs.map((config) => ({
            label: config.name.slice(0, 100),
            description: `فتح تذكرة ${config.name}`.slice(0, 100),
            value: String(config.number),
          })),
          {
            label: "إعادة ضبط القائمة",
            description: "مسح الاختيار والعودة للقائمة",
            value: "reset",
          },
        ),
    ),
  ];
}

function getTicket(interaction, ticketId) {
  const ticket = getStore().tickets[ticketId];
  if (!ticket || ticket.guildId !== interaction.guildId) return null;
  return ticket;
}

function safeImageUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

const ticketCopyDefaults = {
  embedTitle: "تذكرة {{ticket_type}}",
  embedDescription:
    "مرحباً {{user}}، اكتب تفاصيل طلبك بوضوح وسيقوم فريق الدعم بمتابعته.\n\nرقم الطلب: {{ticket_number}}",
  authorText: "KIZER SUPPORT | تذكرة جديدة",
  fieldTitle: "نوع التذكرة",
  fieldValue: "{{ticket_type}}",
  footerText: "Kizer Support • رقم {{ticket_number}}",
  openedMessage: "تم فتح تذكرتك: {{channel}}",
};

export function renderTicketCopy(template, values) {
  return String(template ?? "").replace(
    /\{\{\s*(user|ticket_type|ticket_number|channel)\s*\}\}/g,
    (_, key) => String(values[key] ?? ""),
  );
}

export function buildTicketOpeningEmbed(config, values) {
  const embed = new EmbedBuilder().setColor(brandColor);
  const copyValues = {
    user: `<@${values.userId}>`,
    ticket_type: config.name,
    ticket_number: values.number,
    channel: values.channel ? `<#${values.channel}>` : "",
  };
  const title = renderTicketCopy(config.embedTitle ?? ticketCopyDefaults.embedTitle, copyValues);
  const description = renderTicketCopy(
    config.embedDescription ?? ticketCopyDefaults.embedDescription,
    copyValues,
  );
  const author = renderTicketCopy(config.authorText ?? ticketCopyDefaults.authorText, copyValues);
  const fieldTitle = renderTicketCopy(config.fieldTitle ?? ticketCopyDefaults.fieldTitle, copyValues);
  const fieldValue = renderTicketCopy(config.fieldValue ?? ticketCopyDefaults.fieldValue, copyValues);
  const footer = renderTicketCopy(config.footerText ?? ticketCopyDefaults.footerText, copyValues);

  if (title) embed.setTitle(title);
  if (description) embed.setDescription(description);
  if (author) embed.setAuthor({ name: author });
  if (fieldTitle && fieldValue) embed.addFields({ name: fieldTitle, value: fieldValue });
  if (footer) embed.setFooter({ text: footer });
  embed.setTimestamp();
  if (config.imageUrl) embed.setImage(config.imageUrl);
  return embed;
}

function updatedCopySetting(interaction, optionName, config, configName, allowNone = false) {
  const value = interaction.options.getString(optionName);
  if (value === null) return config[configName];
  const normalized = value.trim();
  if (normalized.toLowerCase() === "افتراضي" || normalized.toLowerCase() === "default") {
    return undefined;
  }
  if (allowNone && (normalized === "بدون" || normalized.toLowerCase() === "none")) return "";
  return value;
}

async function createTicket(interaction, number) {
  const store = getStore();
  const key = ticketConfigKey(interaction.guildId, number);
  const config = store.ticketConfigs[key];
  if (!config) {
    return replyPrivate(interaction, "لم يتم إعداد نظام التذاكر بهذا الرقم بعد.");
  }

  const existing = activeTicketFor(interaction.guildId, interaction.user.id, number);
  if (existing) {
    return replyPrivate(
      interaction,
      `لديك تذكرة مفتوحة بالفعل: <#${existing.channelId}>`,
    );
  }

  await interaction.deferReply({ ephemeral: true });
  const category = await interaction.guild.channels.fetch(config.categoryId).catch(() => null);
  const staffRole = await interaction.guild.roles.fetch(config.staffRoleId).catch(() => null);
  const logChannel = await interaction.guild.channels.fetch(config.logChannelId).catch(() => null);
  if (!category || category.type !== ChannelType.GuildCategory || !staffRole || !logChannel?.isTextBased()) {
    return replyPrivate(
      interaction,
      "تعذر العثور على الفئة أو رتبة الدعم أو روم السجل. أعد إعداد التذكرة باستخدام عناصر موجودة.",
    );
  }

  const ticketId = newId("ticket");
  const channelName = cleanChannelPart(`ticket-${number}-${interaction.user.username}`);
  const channel = await interaction.guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: category.id,
    topic: `Kizer ticket ${ticketId}; owner ${interaction.user.id}`,
    permissionOverwrites: [
      {
        id: interaction.guild.roles.everyone.id,
        deny: [PermissionFlagsBits.ViewChannel],
      },
      {
        id: interaction.user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks,
        ],
      },
      {
        id: staffRole.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks,
        ],
      },
    ],
    reason: `Kizer support ticket for ${interaction.user.tag}`,
  });

  const ticket = {
    id: ticketId,
    guildId: interaction.guildId,
    channelId: channel.id,
    ownerId: interaction.user.id,
    number,
    name: config.name,
    staffRoleId: config.staffRoleId,
    logChannelId: config.logChannelId,
    imageUrl: config.imageUrl,
    controlCopy: {
      controlsPlaceholder: config.controlsPlaceholder,
      claimLabel: config.claimLabel,
      staffLabel: config.staffLabel,
      closeLabel: config.closeLabel,
      notifyLabel: config.notifyLabel,
      renameLabel: config.renameLabel,
      addLabel: config.addLabel,
      removeLabel: config.removeLabel,
      resetLabel: config.resetLabel,
      closedPlaceholder: config.closedPlaceholder,
      reopenLabel: config.reopenLabel,
      closedResetLabel: config.closedResetLabel,
    },
    status: "open",
    claimedBy: null,
    createdAt: new Date().toISOString(),
    closedAt: null,
  };
  store.tickets[ticketId] = ticket;
  await saveStore();

  const embed = buildTicketOpeningEmbed(config, {
    userId: interaction.user.id,
    number,
    channel: channel.id,
  });

  try {
    const controlMessage = await channel.send({
      content: `<@${interaction.user.id}> <@&${staffRole.id}>`,
      embeds: [embed],
      components: buildTicketControls(ticket),
      allowedMentions: { users: [interaction.user.id], roles: [staffRole.id] },
    });
    ticket.controlMessageId = controlMessage.id;
    await saveStore();
  } catch (error) {
    await channel.delete("Kizer ticket could not post its opening controls").catch(() => {});
    delete store.tickets[ticketId];
    await saveStore();
    throw error;
  }

  const openedMessage = renderTicketCopy(
    config.openedMessage ?? ticketCopyDefaults.openedMessage,
    {
      user: `<@${interaction.user.id}>`,
      ticket_type: config.name,
      ticket_number: number,
      channel: `<#${channel.id}>`,
    },
  );
  return replyPrivate(interaction, openedMessage);
}

export async function handleTicketCommand(interaction) {
  if (interaction.commandName === "ticket-setup") {
    const number = interaction.options.getInteger("number", true);
    const key = ticketConfigKey(interaction.guildId, number);
    const existing = getStore().ticketConfigs[key];
    const staffRole = interaction.options.getRole("staff-role");
    if (staffRole?.id === interaction.guild.roles.everyone.id) {
      return replyPrivate(interaction, "اختر رتبة دعم محددة، ولا تستخدم رتبة everyone.");
    }
    const requestedImage = interaction.options.getString("image-url");
    const imageUrl = requestedImage === null ? existing?.imageUrl ?? null : safeImageUrl(requestedImage);
    if (requestedImage !== null && requestedImage && !imageUrl) {
      return replyPrivate(interaction, "رابط الصورة غير صالح. أرسل رابط HTTPS صحيحاً أو اتركه فارغاً.");
    }
    const name = interaction.options.getString("name") ?? existing?.name;
    const category = interaction.options.getChannel("category");
    const logChannel = interaction.options.getChannel("log-channel");
    const categoryId = category?.id ?? existing?.categoryId;
    const staffRoleId = staffRole?.id ?? existing?.staffRoleId;
    const logChannelId = logChannel?.id ?? existing?.logChannelId;
    if (!name || !categoryId || !staffRoleId || !logChannelId) {
      return replyPrivate(
        interaction,
        "لإنشاء نوع تذكرة جديد، حدّد الاسم والفئة ورتبة الدعم وروم السجل. بعد ذلك يمكنك تشغيل /ticket-setup بالرقم نفسه وتعديل النصوص فقط.",
      );
    }
    const config = {
      ...existing,
      number,
      name,
      categoryId,
      staffRoleId,
      logChannelId,
      imageUrl,
      configuredBy: interaction.user.id,
      updatedAt: new Date().toISOString(),
    };
    for (const [optionName, configName, allowNone] of [
      ["embed-title", "embedTitle", true],
      ["embed-description", "embedDescription", true],
      ["author-text", "authorText", true],
      ["field-title", "fieldTitle", true],
      ["field-value", "fieldValue", true],
      ["footer-text", "footerText", true],
      ["opened-message", "openedMessage", false],
      ["controls-placeholder", "controlsPlaceholder", false],
      ["claim-label", "claimLabel", false],
      ["staff-label", "staffLabel", false],
      ["close-label", "closeLabel", false],
      ["notify-label", "notifyLabel", false],
      ["rename-label", "renameLabel", false],
      ["add-label", "addLabel", false],
      ["remove-label", "removeLabel", false],
      ["reset-label", "resetLabel", false],
      ["closed-placeholder", "closedPlaceholder", false],
      ["reopen-label", "reopenLabel", false],
      ["closed-reset-label", "closedResetLabel", false],
    ]) {
      const updated = updatedCopySetting(interaction, optionName, config, configName, allowNone);
      if (updated === undefined) delete config[configName];
      else if (updated !== undefined) config[configName] = updated;
    }
    getStore().ticketConfigs[key] = config;
    await saveStore();
    return replyPrivate(
      interaction,
      `تم حفظ إعدادات التذكرة رقم ${number} باسم "${config.name}". يمكنك تخصيص نص البطاقة ورسالة الفتح وخيارات إدارة التذكرة من الخيارات، واستخدام {{user}} و{{ticket_type}} و{{ticket_number}} و{{channel}} داخل النصوص.`,
    );
  }

  if (interaction.commandName === "ticket-panel") {
    const destination = interaction.options.getChannel("channel");
    const title = interaction.options.getString("title");
    const description = interaction.options.getString("description");
    const style = interaction.options.getString("style");
    const requestedImage = interaction.options.getString("image-url");
    const numbers = [
      ...new Set(
        Array.from({ length: 10 }, (_, index) =>
          interaction.options.getInteger(`type-${index + 1}`),
        ).filter((number) => number !== null),
      ),
    ];
    const hasLegacyOptions = Boolean(destination || title || description || style || requestedImage || numbers.length);

    if (!hasLegacyOptions) {
      const embed = new EmbedBuilder()
        .setColor(brandColor)
        .setAuthor({ name: "KIZER SUPPORT | مركز العناية" })
        .setTitle("إنشاء لوحة التذاكر")
        .setDescription("اضغط على الزر بالأسفل واملأ معلومات الايمبد لإرسال بانل التذكرة.");
      return interaction.reply({
        embeds: [embed],
        components: buildPanelBuilderStartComponents(),
        ephemeral: true,
      });
    }

    if (!destination || !title || !description || !style) {
      return replyPrivate(
        interaction,
        "للإرسال المباشر حدّد الروم والعنوان والوصف وطريقة العرض. أو استخدم /ticket-panel بدون خيارات لفتح المعالج.",
      );
    }

    if (!numbers.length) {
      return replyPrivate(interaction, "اختر نوع تذكرة واحداً على الأقل من خيارات type-1 إلى type-10.");
    }
    const configs = numbers.map((number) => getStore().ticketConfigs[ticketConfigKey(interaction.guildId, number)]);
    if (configs.some((config) => !config)) {
      return replyPrivate(interaction, "أحد أنواع التذاكر المختارة غير معد. أعده باستخدام /ticket-setup أولاً.");
    }
    const imageUrl = safeImageUrl(requestedImage);
    if (requestedImage && !imageUrl) {
      return replyPrivate(interaction, "رابط الصورة غير صالح. أرسل رابط HTTPS صحيحاً أو اتركه فارغاً.");
    }
    await interaction.deferReply({ ephemeral: true });
    const embed = new EmbedBuilder()
      .setColor(brandColor)
      .setAuthor({ name: "KIZER SUPPORT | مركز العناية" })
      .setTitle(title)
      .setDescription(
        `${description}\n\n**اختر نوع الخدمة من القائمة**\nسيفتح لك روم خاص مع فريق الدعم. اختر نوعاً واحداً في كل مرة.`,
      )
      .addFields({
        name: "الخدمات المتاحة",
        value: configs.map((config) => `• **${config.name}**`).join("\n").slice(0, 1024),
      })
      .setFooter({ text: `Kizer Support • ${configs.length} ${configs.length === 1 ? "خدمة" : "خدمات"}` });
    const panelImage = imageUrl || configs.find((config) => config.imageUrl)?.imageUrl;
    if (panelImage) embed.setImage(panelImage);
    await destination.send({
      embeds: [embed],
      components:
        style === "button"
          ? buildTicketPanelButtonComponents(numbers)
          : buildTicketPanelComponents(configs),
    });
    return replyPrivate(interaction, `تم إرسال لوحة التذاكر إلى <#${destination.id}>.`);
  }

  if (interaction.commandName === "ticket-close") {
    return closeTicket(interaction, getStore().tickets, interaction.channelId);
  }

  if (interaction.commandName === "ticket-claim") {
    return claimTicket(interaction, getStore().tickets, interaction.channelId);
  }

  if (interaction.commandName === "ticket-reopen") {
    return reopenTicket(interaction, getStore().tickets, interaction.channelId);
  }

  if (interaction.commandName === "ticket-rename") {
    const ticket = Object.values(getStore().tickets).find(
      (item) => item.channelId === interaction.channelId && item.guildId === interaction.guildId,
    );
    if (!ticket) return replyPrivate(interaction, "هذا الروم ليس تذكرة مسجلة.");
    if (!canManageTickets(interaction, ticket)) return replyPrivate(interaction, "هذا الأمر لفريق الدعم فقط.");
    await renameTicket(interaction.channel, interaction.options.getString("name", true));
    return replyPrivate(interaction, "تم تغيير اسم روم التذكرة.");
  }

  if (interaction.commandName === "ticket-add" || interaction.commandName === "ticket-remove") {
    const ticket = Object.values(getStore().tickets).find(
      (item) => item.channelId === interaction.channelId && item.guildId === interaction.guildId,
    );
    if (!ticket) return replyPrivate(interaction, "هذا الروم ليس تذكرة مسجلة.");
    if (!canManageTickets(interaction, ticket)) return replyPrivate(interaction, "هذا الأمر لفريق الدعم فقط.");
    const member = interaction.options.getMember("member");
    if (!member) return replyPrivate(interaction, "تعذر العثور على العضو في هذا السيرفر.");
    if (interaction.commandName === "ticket-add") {
      await addMember(interaction.channel, member);
      return replyPrivate(interaction, `تمت إضافة <@${member.id}> إلى التذكرة.`);
    }
    await removeMember(interaction.channel, member);
    return replyPrivate(interaction, `تمت إزالة <@${member.id}> من التذكرة.`);
  }
}

async function claimTicket(interaction, tickets, channelId) {
  const ticket = Object.values(tickets).find(
    (item) => item.channelId === channelId && item.guildId === interaction.guildId,
  );
  if (!ticket) return replyPrivate(interaction, "هذا الروم ليس تذكرة مسجلة.");
  if (ticket.status !== "open") return replyPrivate(interaction, "هذه التذكرة مغلقة.");
  if (!canManageTickets(interaction, ticket)) return replyPrivate(interaction, "استلام التذكرة متاح لفريق الدعم فقط.");

  await interaction.deferReply({ ephemeral: true });
  ticket.claimedBy = interaction.user.id;
  await saveStore();
  await refreshTicketMessage(interaction, ticket);
  return replyPrivate(interaction, "تم تسجيل استلام التذكرة باسمك.");
}

async function closeTicket(interaction, tickets, channelId) {
  const ticket = Object.values(tickets).find(
    (item) => item.channelId === channelId && item.guildId === interaction.guildId,
  );
  if (!ticket) return replyPrivate(interaction, "هذا الروم ليس تذكرة مسجلة.");
  if (ticket.status === "closed") return replyPrivate(interaction, "التذكرة مغلقة بالفعل.");
  if (interaction.user.id !== ticket.ownerId && !canManageTickets(interaction, ticket)) {
    return replyPrivate(interaction, "إغلاق التذكرة متاح لصاحبها أو لفريق الدعم.");
  }

  await interaction.deferReply({ ephemeral: true });
  const logChannel = await interaction.guild.channels.fetch(ticket.logChannelId).catch(() => null);
  if (!logChannel?.isTextBased()) {
    return replyPrivate(interaction, "روم السجل المحدد غير موجود. لم يتم إغلاق التذكرة.");
  }

  try {
    if (!ticket.transcriptSaved) {
      await interaction.channel.permissionOverwrites.edit(ticket.ownerId, {
        SendMessages: false,
        AddReactions: false,
      });
      const pages = await makeTranscriptPages(interaction.channel);
      await sendTranscriptPages(logChannel, pages, ticket, interaction.user);
      ticket.transcriptSaved = true;
      ticket.transcriptSavedAt = new Date().toISOString();
      await saveStore();
    }
    await interaction.channel.delete("Kizer ticket closed after its image transcript was saved");
    delete tickets[ticket.id];
    await saveStore();
    return replyPrivate(interaction, "حُفظت صور المحادثة في روم السجل، ثم حُذف روم التذكرة ورسائله.");
  } catch (error) {
    console.error("Ticket close failed:", error);
    if (!ticket.transcriptSaved) {
      await interaction.channel.permissionOverwrites
        .edit(ticket.ownerId, { SendMessages: true, AddReactions: true })
        .catch(() => {});
    }
    return replyPrivate(
      interaction,
      ticket.transcriptSaved
        ? "حُفظت صور المحادثة، لكن تعذر حذف روم التذكرة. تحقق من صلاحية إدارة القنوات ثم أعد المحاولة."
        : "تعذر حفظ صور المحادثة، ولم يُحذف الروم. تحقق من صلاحيات البوت ثم أعد المحاولة.",
    );
  }
}

async function reopenTicket(interaction, tickets, channelId) {
  const ticket = Object.values(tickets).find(
    (item) => item.channelId === channelId && item.guildId === interaction.guildId,
  );
  if (!ticket) return replyPrivate(interaction, "هذا الروم ليس تذكرة مسجلة.");
  if (!canManageTickets(interaction, ticket)) return replyPrivate(interaction, "إعادة فتح التذكرة متاحة لفريق الدعم فقط.");
  if (ticket.status === "open") return replyPrivate(interaction, "التذكرة مفتوحة بالفعل.");

  await interaction.deferReply({ ephemeral: true });
  await interaction.channel.permissionOverwrites.edit(ticket.ownerId, {
    ViewChannel: true,
    SendMessages: true,
    ReadMessageHistory: true,
    AttachFiles: true,
    EmbedLinks: true,
  });
  ticket.status = "open";
  ticket.closedAt = null;
  ticket.closedBy = null;
  await interaction.channel.setName(cleanChannelPart(`ticket-${ticket.number}-${interaction.user.username}`));
  await saveStore();
  await refreshTicketMessage(interaction, ticket);
  return replyPrivate(interaction, "تمت إعادة فتح التذكرة.");
}

async function refreshTicketMessage(interaction, ticket) {
  const channel = await interaction.guild.channels.fetch(ticket.channelId).catch(() => null);
  if (!channel?.isTextBased() || !ticket.controlMessageId) return;
  const message = await channel.messages.fetch(ticket.controlMessageId).catch(() => null);
  if (!message) return;

  // نحافظ على البطاقة المخصصة ونضيف عليها المستلم فقط
  const embed = message.embeds[0] ? EmbedBuilder.from(message.embeds[0]) : new EmbedBuilder().setColor(brandColor);
  const fields = (embed.data.fields ?? []).filter((field) => field.name !== "المستلم");
  embed.setFields(
    ...fields,
    { name: "المستلم", value: ticket.claimedBy ? `<@${ticket.claimedBy}>` : "لم يستلمها أحد" },
  );
  await message.edit({
    embeds: [embed],
    components: ticket.status === "open" ? buildTicketControls(ticket) : buildClosedTicketControls(ticket),
  });
}

async function renameTicket(channel, name) {
  await channel.setName(cleanChannelPart(name));
}

async function addMember(channel, member) {
  await channel.permissionOverwrites.edit(member.id, {
    ViewChannel: true,
    SendMessages: true,
    ReadMessageHistory: true,
    AttachFiles: true,
    EmbedLinks: true,
  });
}

async function removeMember(channel, member) {
  await channel.permissionOverwrites.delete(member.id).catch(() => {});
}

export async function handleTicketComponent(interaction) {
  const [scope, action, value] = interaction.customId.split(":");
  if (scope !== "ticket") return false;

  if (action === "panel-builder-start") {
    if (!isAdministrator(interaction)) {
      return replyPrivate(interaction, "إنشاء لوحة التذاكر متاح لإدارة السيرفر فقط.");
    }
    const draftId = createPanelDraft(interaction);
    return interaction.showModal(buildPanelBuilderModal(draftId));
  }

  if (action === "panel-image") {
    const draft = getPanelDraft(interaction, value);
    if (!draft || !isAdministrator(interaction)) {
      return replyPrivate(interaction, "انتهت جلسة إعداد اللوحة أو لم تعد تملك صلاحية إدارتها.");
    }
    const imageChoice = interaction.values[0];
    if (imageChoice === "user") {
      draft.thumbnailUrl = interaction.user.displayAvatarURL({ extension: "png", size: 512 });
    } else if (imageChoice === "server") {
      draft.thumbnailUrl = interaction.guild.iconURL({ extension: "png", size: 512 });
    } else if (imageChoice === "bot") {
      draft.thumbnailUrl =
        interaction.client.user?.displayAvatarURL({ extension: "png", size: 512 }) ?? null;
    } else if (imageChoice === "none") {
      draft.thumbnailUrl = null;
    } else {
      return replyPrivate(interaction, "اختيار الصورة غير صالح.");
    }
    return interaction.update({
      content: "اختر روم لإرسال البانل له.",
      embeds: [buildPanelPreviewEmbed(draft)],
      components: buildPanelChannelComponents(value),
    });
  }

  if (action === "panel-channel") {
    const draft = getPanelDraft(interaction, value);
    if (!draft || !isAdministrator(interaction)) {
      return replyPrivate(interaction, "انتهت جلسة إعداد اللوحة أو لم تعد تملك صلاحية إدارتها.");
    }
    const channel = await interaction.guild.channels.fetch(interaction.values[0]).catch(() => null);
    if (
      !channel?.isTextBased() ||
      ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)
    ) {
      return replyPrivate(interaction, "اختر روم نصياً موجوداً في هذا السيرفر.");
    }
    const botMember = interaction.guild.members.me;
    const permissions = botMember ? channel.permissionsFor(botMember) : null;
    if (
      !permissions?.has([
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks,
      ])
    ) {
      return replyPrivate(interaction, "البوت يحتاج صلاحيات عرض الروم وإرسال الرسائل وتضمين الروابط.");
    }
    const configs = ticketConfigsForGuild(interaction.guildId);
    if (!configs.length) {
      panelDrafts.delete(value);
      return interaction.update({
        content: "لا توجد أنواع تذاكر معدّة. استخدم /ticket-setup أولاً ثم ابدأ إنشاء اللوحة.",
        embeds: [],
        components: [],
      });
    }
    draft.channelId = channel.id;
    return interaction.update({
      content: "اختر أنواع التذاكر التي تريد إضافتها إلى اللوحة.",
      embeds: [buildPanelPreviewEmbed(draft)],
      components: buildPanelTypePickerComponents(configs, `ticket:panel-types:${value}`, true),
    });
  }

  if (action === "panel-types") {
    const draft = getPanelDraft(interaction, value);
    if (!draft || !isAdministrator(interaction)) {
      return replyPrivate(interaction, "انتهت جلسة إعداد اللوحة أو لم تعد تملك صلاحية إدارتها.");
    }
    const numbers = [...new Set(interaction.values.map(Number))].filter(
      (number) => Number.isInteger(number) && number >= 1 && number <= 10,
    );
    const configs = numbers
      .map((number) => getStore().ticketConfigs[ticketConfigKey(interaction.guildId, number)])
      .filter(Boolean);
    if (!configs.length || configs.length !== numbers.length) {
      return replyPrivate(interaction, "تعذر العثور على أنواع التذاكر المحددة. ابدأ إعداد اللوحة من جديد.");
    }
    const destination = await interaction.guild.channels.fetch(draft.channelId).catch(() => null);
    if (
      !destination?.isTextBased() ||
      ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(destination.type)
    ) {
      panelDrafts.delete(value);
      return replyPrivate(interaction, "الروم المحدد لم يعد متاحاً. ابدأ إعداد اللوحة من جديد.");
    }

    await interaction.deferUpdate();
    try {
      await destination.send({
        embeds: [buildFinalPanelEmbed(draft)],
        components: buildTicketPanelButtonComponents(numbers, draft.buttonLabel),
      });
      panelDrafts.delete(value);
      return interaction.editReply({
        content: `تم إرسال لوحة التذاكر إلى <#${destination.id}>.`,
        embeds: [],
        components: [],
      });
    } catch (error) {
      console.error("Ticket panel publish failed:", error);
      return interaction.editReply({
        content: "تعذر إرسال اللوحة. تحقق من صلاحيات البوت في الروم ثم ابدأ الإعداد من جديد.",
        embeds: [],
        components: [],
      });
    }
  }

  if (action === "panel-open") {
    const numbers = [...new Set(value.split(".").map(Number))].filter(
      (number) => Number.isInteger(number) && number >= 1 && number <= 10,
    );
    const configs = numbers
      .map((number) => getStore().ticketConfigs[ticketConfigKey(interaction.guildId, number)])
      .filter(Boolean);
    if (!configs.length) {
      return replyPrivate(interaction, "لا توجد أنواع تذاكر متاحة في هذه اللوحة.");
    }
    return interaction.reply({
      content: "اختر نوع التذكرة التي تريد فتحها.",
      components: buildPanelTypePickerComponents(
        configs,
        `ticket:panel-open-type:${numbers.join(".")}`,
      ),
      ephemeral: true,
    });
  }

  if (action === "panel-open-type") {
    const availableNumbers = value.split(".").map(Number);
    const number = Number(interaction.values[0]);
    if (!availableNumbers.includes(number)) {
      return replyPrivate(interaction, "هذا النوع غير موجود في اللوحة.");
    }
    return createTicket(interaction, number);
  }

  if (action === "panel") {
    const configuredNumbers = value.split(".").map(Number).filter(Number.isFinite);
    if (interaction.values[0] === "reset") {
      const configs = configuredNumbers
        .map((number) => getStore().ticketConfigs[ticketConfigKey(interaction.guildId, number)])
        .filter(Boolean);
      if (!configs.length) return replyPrivate(interaction, "لم تعد أنواع التذاكر في هذه اللوحة متاحة.");
      await interaction.update({ components: buildTicketPanelComponents(configs) });
      return true;
    }
    const number = Number(interaction.values[0]);
    if (!configuredNumbers.includes(number)) {
      await replyPrivate(interaction, "هذا النوع غير موجود في اللوحة.");
      return true;
    }
    await createTicket(interaction, number);
    return true;
  }

  if (action === "panel-button" || action === "panel-menu") {
    const number = Number(action === "panel-menu" ? interaction.values[0] : value);
    await createTicket(interaction, number);
    return true;
  }

  if (action === "panel-reset") {
    const number = Number(value);
    const config = getStore().ticketConfigs[ticketConfigKey(interaction.guildId, number)];
    if (!config) return replyPrivate(interaction, "إعداد التذكرة غير موجود.");
    await interaction.update({ components: buildTicketPanelComponents([config]) });
    return true;
  }

  const ticket = getTicket(interaction, value);
  if (!ticket) {
    await replyPrivate(interaction, "تعذر العثور على بيانات التذكرة.");
    return true;
  }

  if (action === "actions" || action === "closed") {
    const selected = interaction.values[0];
    if (selected === "reset") {
      await interaction.update({
        components: ticket.status === "open" ? buildTicketControls(ticket) : buildClosedTicketControls(ticket),
      });
      return true;
    }
    if (action === "closed") {
      if (selected === "reopen") {
        await reopenTicket(interaction, getStore().tickets, ticket.channelId);
      } else {
        await replyPrivate(interaction, "اختر إجراءً من القائمة.");
      }
      return true;
    }
    if (ticket.status !== "open") {
      await replyPrivate(interaction, "هذه التذكرة مغلقة. استخدم قائمة التذكرة لإعادة فتحها.");
      return true;
    }
    if (selected === "claim") {
      await claimTicket(interaction, getStore().tickets, ticket.channelId);
    } else if (selected === "close") {
      await closeTicket(interaction, getStore().tickets, ticket.channelId);
    } else if (selected === "staff") {
      if (!canManageTickets(interaction, ticket) && interaction.user.id !== ticket.ownerId) {
        await replyPrivate(interaction, "طلب المشرف متاح لصاحب التذكرة وفريق الدعم.");
        return true;
      }
      await interaction.channel.send({
        content: `طلب صاحب التذكرة مساعدة فريق الدعم <@&${ticket.staffRoleId}>.`,
        allowedMentions: { roles: [ticket.staffRoleId] },
      });
      await replyPrivate(interaction, "تم تنبيه فريق الدعم.");
    } else if (selected === "notify" || selected === "rename" || selected === "add" || selected === "remove") {
      if (!canManageTickets(interaction, ticket)) {
        await replyPrivate(interaction, "تعديل التذكرة متاح لفريق الدعم فقط.");
        return true;
      }
      if (selected === "notify") {
        await interaction.channel.send({
          content: `<@${ticket.ownerId}> تم استدعاؤك إلى التذكرة.`,
          allowedMentions: { users: [ticket.ownerId] },
        });
        await replyPrivate(interaction, "تم استدعاء صاحب التذكرة.");
      } else if (selected === "rename") {
        const modal = new ModalBuilder()
          .setCustomId(`ticket:rename-modal:${ticket.id}`)
          .setTitle("تغيير اسم التذكرة")
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId("ticket-name")
                .setLabel("الاسم الجديد")
                .setStyle(TextInputStyle.Short)
                .setMinLength(2)
                .setMaxLength(90)
                .setRequired(true),
            ),
          );
        await interaction.showModal(modal);
      } else {
        const picker = new UserSelectMenuBuilder()
          .setCustomId(`ticket:${selected}-member:${ticket.id}`)
          .setPlaceholder(selected === "add" ? "اختر عضواً لإضافته" : "اختر عضواً لإزالته")
          .setMinValues(1)
          .setMaxValues(1);
        await interaction.reply({
          content: selected === "add" ? "اختر العضو الذي تريد إضافته." : "اختر العضو الذي تريد إزالته.",
          components: [new ActionRowBuilder().addComponents(picker)],
          ephemeral: true,
        });
      }
    }
    return true;
  }

  if (action === "claim") {
    await claimTicket(interaction, getStore().tickets, ticket.channelId);
    return true;
  }
  if (action === "close") {
    await closeTicket(interaction, getStore().tickets, ticket.channelId);
    return true;
  }
  if (action === "reopen") {
    await reopenTicket(interaction, getStore().tickets, ticket.channelId);
    return true;
  }
  if (action === "staff") {
    if (!canManageTickets(interaction, ticket) && interaction.user.id !== ticket.ownerId) {
      await replyPrivate(interaction, "هذا الزر لصاحب التذكرة وفريق الدعم.");
      return true;
    }
    await interaction.channel.send({
      content: `طلب صاحب التذكرة مساعدة فريق الدعم <@&${ticket.staffRoleId}>.`,
      allowedMentions: { roles: [ticket.staffRoleId] },
    });
    await replyPrivate(interaction, "تم تنبيه فريق الدعم.");
    return true;
  }
  if (action === "reset") {
    await interaction.update({ components: buildTicketControls(ticket) });
    return true;
  }
  if (action === "edit") {
    if (ticket.status !== "open") return replyPrivate(interaction, "أعد فتح التذكرة قبل تعديلها.");
    const selected = interaction.values[0];
    if (selected === "notify") {
      await interaction.channel.send({
        content: `<@${ticket.ownerId}> تم استدعاؤك إلى التذكرة.`,
        allowedMentions: { users: [ticket.ownerId] },
      });
      await replyPrivate(interaction, "تم استدعاء صاحب التذكرة.");
    } else if (selected === "rename") {
      const modal = new ModalBuilder()
        .setCustomId(`ticket:rename-modal:${ticket.id}`)
        .setTitle("تغيير اسم التذكرة")
        .addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId("ticket-name")
              .setLabel("الاسم الجديد")
              .setStyle(TextInputStyle.Short)
              .setMinLength(2)
              .setMaxLength(90)
              .setRequired(true),
          ),
        );
      await interaction.showModal(modal);
    } else if (selected === "add" || selected === "remove") {
      const picker = new UserSelectMenuBuilder()
        .setCustomId(`ticket:${selected}-member:${ticket.id}`)
        .setPlaceholder(selected === "add" ? "اختر عضواً لإضافته" : "اختر عضواً لإزالته")
        .setMinValues(1)
        .setMaxValues(1);
      await interaction.reply({
        content: selected === "add" ? "اختر العضو الذي تريد إضافته." : "اختر العضو الذي تريد إزالته.",
        components: [new ActionRowBuilder().addComponents(picker)],
        ephemeral: true,
      });
    }
    return true;
  }

  if (action === "add-member" || action === "remove-member") {
    if (!canManageTickets(interaction, ticket)) {
      await replyPrivate(interaction, "تعديل أعضاء التذكرة متاح لفريق الدعم فقط.");
      return true;
    }
    const userId = interaction.values[0];
    const member = await interaction.guild.members.fetch(userId).catch(() => null);
    if (!member) return replyPrivate(interaction, "تعذر العثور على العضو.");
    if (action === "add-member") {
      await addMember(interaction.channel, member);
      await replyPrivate(interaction, `تمت إضافة <@${userId}> إلى التذكرة.`);
    } else {
      await removeMember(interaction.channel, member);
      await replyPrivate(interaction, `تمت إزالة <@${userId}> من التذكرة.`);
    }
    return true;
  }

  return false;
}

export async function handleTicketModal(interaction) {
  if (interaction.customId.startsWith("ticket:panel-builder-modal:")) {
    const draftId = interaction.customId.split(":")[2];
    const draft = getPanelDraft(interaction, draftId);
    if (!draft || !isAdministrator(interaction)) {
      return replyPrivate(interaction, "انتهت جلسة إعداد اللوحة أو لم تعد تملك صلاحية إدارتها.");
    }

    const requestedImage = interaction.fields.getTextInputValue("image-url").trim();
    const imageUrl = safeImageUrl(requestedImage);
    if (requestedImage && !imageUrl) {
      panelDrafts.delete(draftId);
      return replyPrivate(interaction, "رابط الصورة غير صالح. أرسل رابط HTTPS صحيحاً وابدأ /ticket-panel من جديد.");
    }
    draft.title = interaction.fields.getTextInputValue("title").trim() || "مركز العناية";
    draft.description =
      interaction.fields.getTextInputValue("description").trim() ||
      "اضغط على الزر بالأسفل لاختيار نوع التذكرة.";
    draft.buttonLabel = interaction.fields.getTextInputValue("button-label").trim() || "بانل التذكرة";
    draft.imageUrl = imageUrl;
    return interaction.reply({
      content: "اختر صورة الايمبد على اليمين.",
      embeds: [buildPanelPreviewEmbed(draft)],
      components: buildPanelThumbnailComponents(draftId),
      ephemeral: true,
    });
  }

  if (!interaction.customId.startsWith("ticket:rename-modal:")) return false;
  const ticketId = interaction.customId.split(":")[2];
  const ticket = getTicket(interaction, ticketId);
  if (!ticket || !canManageTickets(interaction, ticket)) {
    await replyPrivate(interaction, "لا تملك صلاحية تغيير اسم هذه التذكرة.");
    return true;
  }
  await renameTicket(interaction.channel, interaction.fields.getTextInputValue("ticket-name"));
  await replyPrivate(interaction, "تم تغيير اسم التذكرة.");
  return true;
}
