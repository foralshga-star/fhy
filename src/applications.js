import {
  ActionRowBuilder,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import {
  applicationConfigKey,
  getStore,
  newId,
  saveStore,
} from "./store.js";
import { replyPrivate, truncate } from "./utils.js";

const brandColor = 0x625ff2;

function questionsOf(config) {
  return config.questions || [];
}

function submissionModal(number, config) {
  const modal = new ModalBuilder()
    .setCustomId(`application:form:${number}`)
    .setTitle(`تقديم ${config.name}`.slice(0, 45));

  modal.addComponents(
    ...questionsOf(config).map((question, index) =>
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId(`answer-${index + 1}`)
          .setLabel(question.slice(0, 45))
          .setStyle(TextInputStyle.Paragraph)
          .setMinLength(1)
          .setMaxLength(4000)
          .setRequired(true),
      ),
    ),
  );
  return modal;
}

export function buildApplicationPanelComponents(configs) {
  const numbers = configs.map((config) => config.number);
  return [
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`application:panel:${numbers.join(".")}`)
        .setPlaceholder("اختر نموذج التقديم")
        .addOptions(
          ...configs.map((config) => ({
            label: config.name.slice(0, 100),
            description: `بدء تقديم ${config.name}`.slice(0, 100),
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

export function reviewComponents(applicationId) {
  return [
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`application:decision:${applicationId}`)
        .setPlaceholder("اختر قرار التقديم")
        .addOptions(
          { label: "قبول", description: "منح رتبة القبول", value: "accept" },
          { label: "رفض", description: "إنهاء الطلب دون قبول", value: "reject" },
          { label: "إعادة ضبط القائمة", description: "مسح الاختيار والعودة للقائمة", value: "reset" },
        ),
    ),
  ];
}

function isReviewer(interaction) {
  return Boolean(
    interaction.memberPermissions?.has(PermissionFlagsBits.ManageRoles) ||
      interaction.memberPermissions?.has(PermissionFlagsBits.Administrator),
  );
}

export async function handleApplicationCommand(interaction) {
  if (interaction.commandName === "application-setup") {
    const number = interaction.options.getInteger("number", true);
    const questions = [];
    let foundGap = false;
    for (let index = 1; index <= 5; index += 1) {
      const question = interaction.options.getString(`question-${index}`);
      if (question) {
        if (foundGap) {
          return replyPrivate(interaction, "أدخل الأسئلة بالترتيب دون ترك سؤال فارغ بين سؤالين.");
        }
        questions.push(question.trim());
      } else if (questions.length) {
        foundGap = true;
      }
    }
    if (questions.some((question) => !question)) {
      return replyPrivate(interaction, "كل سؤال مضاف يجب أن يحتوي على نص.");
    }
    if (!questions.length) return replyPrivate(interaction, "أضف سؤالاً واحداً على الأقل.");

    const pendingRole = interaction.options.getRole("pending-role", true);
    const acceptedRole = interaction.options.getRole("accepted-role", true);
    if (
      pendingRole.id === interaction.guild.roles.everyone.id ||
      acceptedRole.id === interaction.guild.roles.everyone.id ||
      pendingRole.id === acceptedRole.id
    ) {
      return replyPrivate(interaction, "اختر رتبتين مختلفتين للانتظار والقبول، ولا تستخدم رتبة everyone.");
    }
    const config = {
      number,
      name: interaction.options.getString("name", true),
      reviewChannelId: interaction.options.getChannel("review-channel", true).id,
      pendingRoleId: pendingRole.id,
      acceptedRoleId: acceptedRole.id,
      answerMethod: interaction.options.getString("answer-method", true),
      questions,
      configuredBy: interaction.user.id,
      updatedAt: new Date().toISOString(),
    };
    getStore().applicationConfigs[applicationConfigKey(interaction.guildId, number)] = config;
    await saveStore();
    return replyPrivate(
      interaction,
      `تم إعداد نموذج "${config.name}" بالرقم ${number}، وعدد أسئلته ${questions.length}. استخدم /application-panel لنشره في روم تختاره.`,
    );
  }

  if (interaction.commandName === "application-panel") {
    const channel = interaction.options.getChannel("channel", true);
    const numbers = [
      ...new Set(
        Array.from({ length: 10 }, (_, index) =>
          interaction.options.getInteger(`form-${index + 1}`),
        ).filter((number) => number !== null),
      ),
    ];
    if (!numbers.length) {
      return replyPrivate(interaction, "اختر نموذج تقديم واحداً على الأقل من خيارات form-1 إلى form-10.");
    }
    const configs = numbers.map(
      (number) => getStore().applicationConfigs[applicationConfigKey(interaction.guildId, number)],
    );
    if (configs.some((config) => !config)) {
      return replyPrivate(interaction, "أحد نماذج التقديم المختارة غير معد. أعده باستخدام /application-setup أولاً.");
    }
    const requestedImage = interaction.options.getString("image-url");
    const embed = new EmbedBuilder()
      .setColor(brandColor)
      .setAuthor({ name: "KIZER | نظام التقديم" })
      .setTitle(interaction.options.getString("title", true))
      .setDescription(
        `${interaction.options.getString("description", true)}\n\n**اختر النموذج المناسب من القائمة**\nستصلك أسئلة التقديم بالطريقة المحددة لكل نموذج.`,
      )
      .addFields({
        name: "النماذج المتاحة",
        value: configs.map((config) => `• **${config.name}**`).join("\n").slice(0, 1024),
      })
      .setFooter({ text: `Kizer Applications • ${configs.length} نماذج` });
    if (requestedImage) {
      try {
        const parsed = new URL(requestedImage);
        if (parsed.protocol !== "https:") throw new Error("HTTPS is required");
        embed.setImage(parsed.toString());
      } catch {
        return replyPrivate(interaction, "رابط الصورة غير صالح. أرسل رابط HTTPS صحيحاً أو اتركه فارغاً.");
      }
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await channel.send({ embeds: [embed], components: buildApplicationPanelComponents(configs) });
    return replyPrivate(interaction, `تم إرسال لوحة التقديم إلى <#${channel.id}>.`);
  }

  if (interaction.commandName === "application-submit") {
    if (!interaction.guildId) {
      return replyPrivate(interaction, "ابدأ التقديم من السيرفر باستخدام /application-submit.");
    }
    const number = interaction.options.getInteger("number", true);
    return beginApplication(interaction, number);
  }

  if (interaction.commandName === "application-cancel") {
    const session = getStore().dmSessions[interaction.user.id];
    if (!session) return replyPrivate(interaction, "لا توجد جلسة تقديم خاصة نشطة.");
    delete getStore().dmSessions[interaction.user.id];
    await saveStore();
    return replyPrivate(interaction, "تم إلغاء جلسة التقديم.");
  }
}

async function beginApplication(interaction, number) {
  const config = getStore().applicationConfigs[applicationConfigKey(interaction.guildId, number)];
  if (!config) return replyPrivate(interaction, "نموذج التقديم بهذا الرقم غير معد.");

  if (config.answerMethod === "modal") {
    await interaction.showModal(submissionModal(number, config));
    return;
  }

  const dm = await interaction.user.createDM().catch(() => null);
  if (!dm) return replyPrivate(interaction, "تعذر إرسال رسالة خاصة. فعّل استقبال الرسائل الخاصة من أعضاء السيرفر.");
  getStore().dmSessions[interaction.user.id] = {
    guildId: interaction.guildId,
    number,
    questionIndex: 0,
    answers: [],
    startedAt: Date.now(),
  };
  await saveStore();
  await dm.send(
    `بدأ تقديم "${config.name}".\n\nالسؤال 1 من ${config.questions.length}:\n${config.questions[0]}\n\nأرسل إجابتك كرسالة. أرسل /application-cancel في السيرفر لإلغاء الجلسة.`,
  );
  return replyPrivate(interaction, "أرسلت لك أسئلة التقديم في الخاص.");
}

export async function handleApplicationModal(interaction) {
  if (!interaction.customId.startsWith("application:form:")) return false;
  const number = Number(interaction.customId.split(":")[2]);
  const config = getStore().applicationConfigs[applicationConfigKey(interaction.guildId, number)];
  if (!config) {
    await replyPrivate(interaction, "تعذر العثور على إعدادات نموذج التقديم. اطلب من الإدارة إعداده من جديد.");
    return true;
  }
  const answers = questionsOf(config).map((_, index) =>
    interaction.fields.getTextInputValue(`answer-${index + 1}`).trim(),
  );
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    await createApplication(interaction.guild, interaction.user, config, answers);
    await replyPrivate(interaction, "تم إرسال طلبك للمراجعة.");
  } catch (error) {
    await replyPrivate(interaction, error.message || "تعذر إرسال التقديم. تواصل مع إدارة السيرفر.");
  }
  return true;
}

async function createApplication(guild, user, config, answers) {
  const existing = Object.values(getStore().applications).find(
    (application) =>
      application.guildId === guild.id &&
      application.userId === user.id &&
      application.number === config.number &&
      application.status === "pending",
  );
  if (existing) {
    throw new Error("لديك طلب مفتوح بالفعل لهذا النموذج.");
  }

  const member = await guild.members.fetch(user.id).catch(() => null);
  const channel = await guild.channels.fetch(config.reviewChannelId).catch(() => null);
  const pendingRole = await guild.roles.fetch(config.pendingRoleId).catch(() => null);
  if (!member || !channel?.isTextBased() || !pendingRole) {
    throw new Error("تعذر العثور على العضو أو روم المراجعة أو رتبة الانتظار.");
  }

  await member.roles.add(pendingRole, "Kizer application submitted");
  const applicationId = newId("application");
  const application = {
    id: applicationId,
    guildId: guild.id,
    userId: user.id,
    number: config.number,
    name: config.name,
    answers,
    status: "pending",
    createdAt: new Date().toISOString(),
    reviewChannelId: channel.id,
    pendingRoleId: config.pendingRoleId,
    acceptedRoleId: config.acceptedRoleId,
  };

  const embed = new EmbedBuilder()
    .setColor(brandColor)
    .setAuthor({ name: "KIZER APPLICATIONS | مراجعة الطلب" })
    .setTitle(`تقديم جديد: ${config.name}`)
    .setDescription(`المتقدم: <@${user.id}>\nرقم الطلب: ${applicationId}`)
    .setFooter({ text: `Kizer Applications • ${config.name}` })
    .setTimestamp(new Date(application.createdAt));
  config.questions.forEach((question, index) => {
    embed.addFields({
      name: `السؤال ${index + 1}: ${truncate(question, 240)}`,
      value: truncate(answers[index] || "بدون إجابة", 1000),
    });
  });

  try {
    const reviewMessage = await channel.send({
      content: `<@${user.id}>`,
      embeds: [embed],
      components: reviewComponents(applicationId),
      allowedMentions: { users: [user.id] },
    });
    application.reviewMessageId = reviewMessage.id;
    getStore().applications[applicationId] = application;
    await saveStore();
  } catch (error) {
    await member.roles.remove(pendingRole, "Kizer application could not be delivered").catch(() => {});
    throw error;
  }

  await user.send(`وصل تقديمك "${config.name}" إلى فريق المراجعة.`).catch(() => {});
}

export async function handleDmApplicationMessage(message) {
  if (message.author.bot || message.guild || !message.channel.isDMBased()) return false;
  const session = getStore().dmSessions[message.author.id];
  if (!session) return false;
  if (Date.now() - session.startedAt > 24 * 60 * 60 * 1000) {
    delete getStore().dmSessions[message.author.id];
    await saveStore();
    await message.reply("انتهت مدة هذه الجلسة. ابدأ التقديم من السيرفر مرة أخرى.");
    return true;
  }

  const answer = message.content.trim();
  if (!answer) {
    await message.reply("أرسل إجابتك كنص، أو ابدأ طلباً جديداً من السيرفر.");
    return true;
  }

  session.answers.push(answer);
  session.questionIndex += 1;
  const config = getStore().applicationConfigs[applicationConfigKey(session.guildId, session.number)];
  if (!config) {
    delete getStore().dmSessions[message.author.id];
    await saveStore();
    await message.reply("لم يعد نموذج التقديم متاحاً. تواصل مع إدارة السيرفر.");
    return true;
  }

  if (session.questionIndex < config.questions.length) {
    const next = session.questionIndex + 1;
    await saveStore();
    await message.reply(`السؤال ${next} من ${config.questions.length}:\n${config.questions[session.questionIndex]}`);
    return true;
  }

  delete getStore().dmSessions[message.author.id];
  await saveStore();
  try {
    const guild = await message.client.guilds.fetch(session.guildId);
    await createApplication(guild, message.author, config, session.answers);
    await message.reply("تم إرسال إجاباتك إلى فريق المراجعة.");
  } catch (error) {
    await message.reply(error.message || "تعذر إرسال التقديم. تواصل مع إدارة السيرفر.");
  }
  return true;
}

export async function handleApplicationComponent(interaction) {
  const [scope, action, value] = interaction.customId.split(":");
  if (scope !== "application") return false;

  if (action === "panel") {
    const configuredNumbers = value.split(".").map(Number).filter(Number.isFinite);
    if (interaction.values[0] === "reset") {
      const configs = configuredNumbers
        .map((number) => getStore().applicationConfigs[applicationConfigKey(interaction.guildId, number)])
        .filter(Boolean);
      if (!configs.length) return replyPrivate(interaction, "لم تعد نماذج التقديم في هذه اللوحة متاحة.");
      await interaction.update({ components: buildApplicationPanelComponents(configs) });
      return true;
    }
    const number = Number(interaction.values[0]);
    if (!configuredNumbers.includes(number)) {
      await replyPrivate(interaction, "هذا النموذج غير موجود في اللوحة.");
      return true;
    }
    if (!interaction.guildId) {
      await replyPrivate(interaction, "يجب بدء التقديم من لوحة داخل السيرفر.");
      return true;
    }
    await beginApplication(interaction, number);
    return true;
  }

  if (action === "submit") {
    if (!interaction.guildId) {
      await replyPrivate(interaction, "يجب بدء التقديم من لوحة داخل السيرفر.");
      return true;
    }
    await beginApplication(interaction, Number(value));
    return true;
  }

  if (action === "reset") {
    const application = getStore().applications[value];
    if (!application) {
      await replyPrivate(interaction, "تعذر العثور على طلب التقديم.");
      return true;
    }
    await interaction.update({ components: reviewComponents(value) });
    return true;
  }

  if (action === "decision") {
    const application = getStore().applications[value];
    if (!application || application.guildId !== interaction.guildId) {
      await replyPrivate(interaction, "تعذر العثور على طلب التقديم.");
      return true;
    }
    if (interaction.values[0] === "reset") {
      await interaction.update({ components: reviewComponents(value) });
      return true;
    }
    if (!isReviewer(interaction)) {
      await replyPrivate(interaction, "قرار القبول والرفض متاح لمن لديهم صلاحية إدارة الرتب فقط.");
      return true;
    }
    if (application.status !== "pending") {
      await replyPrivate(interaction, "تمت مراجعة هذا الطلب من قبل.");
      return true;
    }

    await interaction.deferUpdate();
    const decision = interaction.values[0];
    const member = await interaction.guild.members.fetch(application.userId).catch(() => null);
    if (!member) {
      await replyPrivate(interaction, "تعذر العثور على المتقدم في السيرفر.");
      return true;
    }

    try {
      if (decision === "accept") {
        await member.roles.add(application.acceptedRoleId, "Kizer application accepted");
      }
      await member.roles.remove(application.pendingRoleId, "Kizer application reviewed");
    } catch (error) {
      console.error("Application role update failed:", error);
      await replyPrivate(interaction, "تعذر تحديث الرتب. تأكد من صلاحية إدارة الرتب وترتيب رتب البوت.");
      return true;
    }

    application.status = decision === "accept" ? "accepted" : "rejected";
    application.reviewedBy = interaction.user.id;
    application.reviewedAt = new Date().toISOString();
    await saveStore();

    const resultText = decision === "accept" ? "مقبول" : "مرفوض";
    const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
      .setColor(decision === "accept" ? 0x198754 : 0x9b3544)
      .addFields(
        { name: "القرار", value: resultText, inline: true },
        { name: "المراجع", value: `<@${interaction.user.id}>`, inline: true },
      )
      .setTimestamp();
    await interaction.message.edit({ embeds: [updatedEmbed], components: [] });
    await member
      .send(`تمت مراجعة تقديمك "${application.name}". الحالة: ${resultText}.`)
      .catch(() => {});
    return true;
  }

  return false;
}
