import { ChannelType, EmbedBuilder, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import { adminCommands } from "./admin-commands.js";

const manageGuild = PermissionFlagsBits.ManageGuild;
const commandList = [];

const ticketSetup = new SlashCommandBuilder()
  .setName("ticket-setup")
  .setDescription("إعداد نوع تذكرة وربط الروم والرتبة والسجل")
  .setDefaultMemberPermissions(manageGuild)
  .addIntegerOption((option) =>
    option.setName("number").setDescription("رقم نظام التذاكر").setMinValue(1).setMaxValue(10).setRequired(true),
  )
  .addStringOption((option) =>
    option.setName("name").setDescription("اسم نوع التذكرة").setMaxLength(45),
  )
  .addChannelOption((option) =>
    option
      .setName("category")
      .setDescription("الفئة التي ستفتح فيها التذاكر")
      .addChannelTypes(ChannelType.GuildCategory)
      .setRequired(false),
  )
  .addRoleOption((option) =>
    option.setName("staff-role").setDescription("رتبة فريق الدعم").setRequired(false),
  )
  .addChannelOption((option) =>
    option
      .setName("log-channel")
      .setDescription("روم السجل الذي سيستقبل صور المحادثة")
      .addChannelTypes(ChannelType.GuildText)
      .setRequired(false),
  )
  .addStringOption((option) =>
    option.setName("image-url").setDescription("رابط صورة اختيارية لواجهة التذكرة").setMaxLength(400),
  );

for (const option of [
  {
    name: "embed-title",
    description: "عنوان التذكرة. استخدم افتراضي لإعادة النص الأصلي.",
    maxLength: 256,
  },
  {
    name: "embed-description",
    description: "وصف التذكرة. استخدم افتراضي لإعادة النص الأصلي.",
    maxLength: 4000,
  },
  {
    name: "author-text",
    description: "النص أعلى التذكرة. استخدم بدون لإخفائه.",
    maxLength: 256,
  },
  {
    name: "field-title",
    description: "عنوان الحقل. استخدم بدون لإخفاء الحقل.",
    maxLength: 256,
  },
  {
    name: "field-value",
    description: "محتوى الحقل. استخدم بدون لإخفاء الحقل.",
    maxLength: 1024,
  },
  {
    name: "footer-text",
    description: "النص أسفل التذكرة. استخدم بدون لإخفائه.",
    maxLength: 2048,
  },
  {
    name: "opened-message",
    description: "رسالة تأكيد فتح التذكرة.",
    maxLength: 1800,
  },
]) {
  ticketSetup.addStringOption((optionBuilder) =>
    optionBuilder
      .setName(option.name)
      .setDescription(option.description)
      .setMaxLength(option.maxLength),
  );
}

for (const option of [
  {
    name: "controls-placeholder",
    description: "عنوان قائمة إدارة التذكرة.",
  },
  {
    name: "claim-label",
    description: "اسم خيار استلام التذكرة.",
  },
  {
    name: "staff-label",
    description: "اسم خيار طلب المشرف.",
  },
  {
    name: "close-label",
    description: "اسم خيار إغلاق التذكرة.",
  },
  {
    name: "notify-label",
    description: "اسم خيار استدعاء صاحب التذكرة.",
  },
  {
    name: "rename-label",
    description: "اسم خيار تغيير اسم الروم.",
  },
  {
    name: "add-label",
    description: "اسم خيار إضافة عضو.",
  },
  {
    name: "remove-label",
    description: "اسم خيار إزالة عضو.",
  },
  {
    name: "reset-label",
    description: "اسم خيار إعادة ضبط قائمة التذكرة.",
  },
]) {
  ticketSetup.addStringOption((optionBuilder) =>
    optionBuilder
      .setName(option.name)
      .setDescription(`${option.description} اكتب افتراضي لإعادة النص الأصلي.`)
      .setMaxLength(100),
  );
}

const ticketPanel = new SlashCommandBuilder()
  .setName("ticket-panel")
  .setDescription("إنشاء لوحة تذاكر تفاعلية أو إرسالها مباشرة")
  .setDefaultMemberPermissions(manageGuild)
  .addChannelOption((option) =>
    option
      .setName("channel")
      .setDescription("الروم الذي سترسل إليه اللوحة")
      .addChannelTypes(ChannelType.GuildText)
      .setRequired(false),
  )
  .addStringOption((option) =>
    option.setName("title").setDescription("عنوان اللوحة").setMaxLength(150),
  )
  .addStringOption((option) =>
    option.setName("description").setDescription("شرح اللوحة").setMaxLength(3500),
  )
  .addStringOption((option) =>
    option
      .setName("style")
      .setDescription("طريقة فتح التذكرة")
      .addChoices({ name: "قائمة اختيار", value: "menu" }, { name: "زر", value: "button" })
  )
  .addStringOption((option) =>
    option.setName("image-url").setDescription("رابط صورة اختيارية للوحة").setMaxLength(400),
  );

for (let index = 1; index <= 10; index += 1) {
  ticketPanel.addIntegerOption((option) =>
    option
      .setName(`type-${index}`)
      .setDescription(`رقم نوع التذكرة ${index}`)
      .addChoices(
        ...Array.from({ length: 10 }, (_, choiceIndex) => ({
          name: `نوع ${choiceIndex + 1}`,
          value: choiceIndex + 1,
        })),
      ),
  );
}

const ticketClose = new SlashCommandBuilder()
  .setName("ticket-close")
  .setDescription("حفظ صور المحادثة ثم حذف روم التذكرة");

const ticketClaim = new SlashCommandBuilder()
  .setName("ticket-claim")
  .setDescription("استلام التذكرة");

const ticketRename = new SlashCommandBuilder()
  .setName("ticket-rename")
  .setDescription("تغيير اسم روم التذكرة")
  .addStringOption((option) =>
    option.setName("name").setDescription("الاسم الجديد").setMaxLength(90).setRequired(true),
  );

const ticketAdd = new SlashCommandBuilder()
  .setName("ticket-add")
  .setDescription("إضافة عضو إلى التذكرة")
  .addUserOption((option) => option.setName("member").setDescription("العضو").setRequired(true));

const ticketRemove = new SlashCommandBuilder()
  .setName("ticket-remove")
  .setDescription("إزالة عضو من التذكرة")
  .addUserOption((option) => option.setName("member").setDescription("العضو").setRequired(true));

const applicationSetup = new SlashCommandBuilder()
  .setName("application-setup")
  .setDescription("إعداد نموذج تقديم وأسئلته وروم المراجعة")
  .setDefaultMemberPermissions(manageGuild)
  .addIntegerOption((option) =>
    option.setName("number").setDescription("رقم نموذج التقديم").setMinValue(1).setMaxValue(10).setRequired(true),
  )
  .addStringOption((option) =>
    option.setName("name").setDescription("اسم التقديم").setMaxLength(45).setRequired(true),
  )
  .addChannelOption((option) =>
    option
      .setName("review-channel")
      .setDescription("الروم الذي يستقبل الطلبات")
      .addChannelTypes(ChannelType.GuildText)
      .setRequired(true),
  )
  .addRoleOption((option) =>
    option.setName("pending-role").setDescription("رتبة انتظار القبول").setRequired(true),
  )
  .addRoleOption((option) =>
    option.setName("accepted-role").setDescription("الرتبة بعد القبول").setRequired(true),
  )
  .addStringOption((option) =>
    option
      .setName("answer-method")
      .setDescription("طريقة استقبال الإجابات")
      .addChoices({ name: "نموذج داخل Discord", value: "modal" }, { name: "رسائل الخاص", value: "dm" })
      .setRequired(true),
  );

for (let index = 1; index <= 5; index += 1) {
  applicationSetup.addStringOption((option) => {
    const answer = option
      .setName(`question-${index}`)
      .setDescription(`السؤال ${index}`)
      .setMaxLength(45);
    return index === 1 ? answer.setRequired(true) : answer;
  });
}

const applicationPanel = new SlashCommandBuilder()
  .setName("application-panel")
  .setDescription("إرسال لوحة تضم عدة نماذج تقديم إلى روم تختاره")
  .setDefaultMemberPermissions(manageGuild)
  .addChannelOption((option) =>
    option
      .setName("channel")
      .setDescription("الروم الذي سترسل إليه اللوحة")
      .addChannelTypes(ChannelType.GuildText)
      .setRequired(true),
  )
  .addStringOption((option) =>
    option.setName("title").setDescription("عنوان اللوحة").setMaxLength(150).setRequired(true),
  )
  .addStringOption((option) =>
    option.setName("description").setDescription("شرح التقديم").setMaxLength(3500).setRequired(true),
  )
  .addStringOption((option) =>
    option.setName("image-url").setDescription("رابط صورة اختيارية للوحة").setMaxLength(400),
  );

for (let index = 1; index <= 10; index += 1) {
  applicationPanel.addIntegerOption((option) =>
    option
      .setName(`form-${index}`)
      .setDescription(`رقم نموذج التقديم ${index}`)
      .addChoices(
        ...Array.from({ length: 10 }, (_, choiceIndex) => ({
          name: `نموذج ${choiceIndex + 1}`,
          value: choiceIndex + 1,
        })),
      ),
  );
}

const applicationSubmit = new SlashCommandBuilder()
  .setName("application-submit")
  .setDescription("بدء تقديم جديد")
  .addIntegerOption((option) =>
    option.setName("number").setDescription("رقم نموذج التقديم").setMinValue(1).setMaxValue(10).setRequired(true),
  );

const applicationCancel = new SlashCommandBuilder()
  .setName("application-cancel")
  .setDescription("إلغاء جلسة التقديم عبر الخاص");

const kizerHelp = new SlashCommandBuilder()
  .setName("kizer-help")
  .setDescription("عرض أوامر التذاكر والتقديم");

commandList.push(
  ticketSetup,
  ticketPanel,
  ticketClose,
  ticketClaim,
  ticketRename,
  ticketAdd,
  ticketRemove,
  applicationSetup,
  applicationPanel,
  applicationSubmit,
  applicationCancel,
  kizerHelp,
  ...adminCommands,
);

export const commands = commandList;
export const helpEmbed = new EmbedBuilder()
  .setColor(0x625ff2)
  .setTitle("مساعدة Kizer")
  .setDescription(
    [
      "**إعداد التذاكر**",
      "`/ticket-setup` إعداد رقم التذكرة والفئة والرتبة وروم السجل.",
      "`/ticket-panel` نشر لوحة تجمع عدة أنواع تذاكر في قائمة واحدة.",
      "`/ticket-close` حفظ صور المحادثة ثم حذف روم التذكرة ورسائله.",
      "`/ticket-claim` استلام التذكرة.",
      "`/ticket-rename` تغيير اسم روم التذكرة.",
      "`/ticket-add` و`/ticket-remove` إدارة أعضاء التذكرة.",
      "",
      "**إعداد التقديم**",
      "`/application-setup` إعداد النموذج والأسئلة والرتب.",
      "`/application-panel` نشر لوحة تجمع عدة نماذج تقديم في قائمة واحدة.",
      "`/application-submit` بدء التقديم.",
      "`/application-cancel` إلغاء جلسة الخاص.",
      "",
      "**الإدارة**",
      "`/ban` `/unban` `/kick` `/timeout` `/untimeout` `/warn` `/warnings` `/clear-warnings`",
      "`/clear` `/lock` `/unlock` `/slowmode` `/role-add` `/role-remove` `/nickname` `/userinfo` `/serverinfo`",
      "`/alias` اختصارات للأوامر (مثل بنعالي للحظر) و`/reply` ردود تلقائية.",
      "",
      "**الأتمتة**",
      "`/welcome` الترحيب، `/autorole` رتبة تلقائية، `/reaction-role` رتبة بالإيموجي.",
      "`/backup` نسخ البيانات واستعادتها (للمالك).",
    ].join("\n"),
  );

export function commandJson() {
  return commandList.map((command) => command.toJSON());
}

