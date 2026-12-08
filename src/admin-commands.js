import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from "discord.js";
import { actionMeta } from "./action-meta.js";

const P = PermissionFlagsBits;
export const adminCommands = [];

function make(name, description, permission) {
  const builder = new SlashCommandBuilder().setName(name).setDescription(description).setDMPermission(false);
  if (permission) builder.setDefaultMemberPermissions(permission);
  adminCommands.push(builder);
  return builder;
}
const user = (b, required = true, text = "العضو") => b.addUserOption((o) => o.setName("user").setDescription(text).setRequired(required));
const reason = (b) => b.addStringOption((o) => o.setName("reason").setDescription("السبب").setMaxLength(400));
const textChannel = (b, text = "الروم (الافتراضي الروم الحالي)") =>
  b.addChannelOption((o) => o.setName("channel").setDescription(text).addChannelTypes(ChannelType.GuildText));

reason(user(make("ban", "حظر عضو من السيرفر", P.BanMembers)))
  .addIntegerOption((o) => o.setName("delete-days").setDescription("حذف رسائله لآخر كم يوم (0-7)").setMinValue(0).setMaxValue(7));
reason(make("unban", "فك الحظر عن عضو", P.BanMembers).addStringOption((o) =>
  o.setName("user-id").setDescription("آيدي العضو المحظور").setMinLength(15).setMaxLength(25).setRequired(true),
));
reason(user(make("kick", "طرد عضو من السيرفر", P.KickMembers)));
reason(
  user(make("timeout", "تايم أوت لعضو (يمنعه من الكتابة)", P.ModerateMembers)).addStringOption((o) =>
    o.setName("duration").setDescription("المدة مثل 30m أو 2h أو 1d (حتى 28 يوم)").setMaxLength(10).setRequired(true),
  ),
);
user(make("untimeout", "فك التايم أوت عن عضو", P.ModerateMembers));
reason(user(make("warn", "إعطاء عضو تحذير", P.ModerateMembers)));
user(make("warnings", "عرض تحذيرات عضو", P.ModerateMembers), false);
user(make("clear-warnings", "مسح كل تحذيرات عضو", P.ModerateMembers));
user(
  make("clear", "مسح عدد من الرسائل", P.ManageMessages).addIntegerOption((o) =>
    o.setName("amount").setDescription("عدد الرسائل (1-100)").setMinValue(1).setMaxValue(100).setRequired(true),
  ),
  false,
  "مسح رسائل هذا العضو فقط",
);
textChannel(make("lock", "قفل روم ومنع الأعضاء من الكتابة", P.ManageChannels));
textChannel(make("unlock", "فتح روم مقفل", P.ManageChannels));
textChannel(
  make("slowmode", "ضبط الوضع البطيء للروم", P.ManageChannels).addIntegerOption((o) =>
    o.setName("seconds").setDescription("الثواني بين كل رسالتين (0 للإيقاف)").setMinValue(0).setMaxValue(21600).setRequired(true),
  ),
);
for (const [name, text] of [["role-add", "إعطاء عضو رتبة"], ["role-remove", "سحب رتبة من عضو"]]) {
  user(make(name, text, P.ManageRoles)).addRoleOption((o) => o.setName("role").setDescription("الرتبة").setRequired(true));
}
user(make("nickname", "تغيير لقب عضو", P.ManageNicknames)).addStringOption((o) =>
  o.setName("nickname").setDescription("اللقب الجديد (اتركه فاضي للمسح)").setMaxLength(32),
);
user(make("userinfo", "معلومات عن عضو"), false);
make("serverinfo", "معلومات عن السيرفر");

// shortcuts for commands
make("alias", "اختصارات الأوامر الإدارية", P.ManageGuild)
  .addSubcommand((s) =>
    s
      .setName("add")
      .setDescription("إضافة اختصار لأمر")
      .addStringOption((o) =>
        o
          .setName("command")
          .setDescription("الأمر")
          .setRequired(true)
          .addChoices(...Object.entries(actionMeta).map(([value, meta]) => ({ name: `${meta.label} (${value})`, value }))),
      )
      .addStringOption((o) => o.setName("alias").setDescription("الكلمة المختصرة مثل بنعالي").setMaxLength(25).setRequired(true)),
  )
  .addSubcommand((s) =>
    s.setName("remove").setDescription("حذف اختصار").addStringOption((o) => o.setName("alias").setDescription("الاختصار").setRequired(true)),
  )
  .addSubcommand((s) => s.setName("list").setDescription("عرض كل الاختصارات"))
  .addSubcommand((s) =>
    s
      .setName("prefix")
      .setDescription("بادئة قبل الاختصار (اكتب بدون لإلغائها)")
      .addStringOption((o) => o.setName("value").setDescription("مثل ! أو - أو اكتب بدون").setMaxLength(3).setRequired(true)),
  );

// automatic replies
make("reply", "الردود التلقائية في الشات", P.ManageGuild)
  .addSubcommand((s) =>
    s
      .setName("add")
      .setDescription("إضافة رد تلقائي")
      .addStringOption((o) => o.setName("trigger").setDescription("الكلمة اللي يرد عليها البوت").setMaxLength(100).setRequired(true))
      .addStringOption((o) => o.setName("response").setDescription("نص الرد ({user} {server} متاحة)").setMaxLength(1900).setRequired(true))
      .addStringOption((o) =>
        o.setName("match").setDescription("طريقة المطابقة").addChoices({ name: "الرسالة كلها تطابق الكلمة", value: "exact" }, { name: "الرسالة تحتوي الكلمة", value: "contains" }),
      )
      .addBooleanOption((o) => o.setName("embed").setDescription("إرسال الرد داخل بانل")),
  )
  .addSubcommand((s) =>
    s
      .setName("alias")
      .setDescription("إضافة اختصار لرد موجود")
      .addStringOption((o) => o.setName("trigger").setDescription("كلمة الرد الأصلية").setRequired(true))
      .addStringOption((o) => o.setName("shortcut").setDescription("الكلمة المختصرة الجديدة").setMaxLength(100).setRequired(true)),
  )
  .addSubcommand((s) =>
    s.setName("remove").setDescription("حذف كلمة رد (وإذا كانت الأخيرة يُحذف الرد)").addStringOption((o) => o.setName("trigger").setDescription("الكلمة").setRequired(true)),
  )
  .addSubcommand((s) => s.setName("list").setDescription("عرض الردود"));

// welcome
make("welcome", "نظام الترحيب بالأعضاء الجدد", P.ManageGuild)
  .addSubcommand((s) =>
    s
      .setName("setup")
      .setDescription("ضبط الترحيب (تقدر تغيّر جزء فقط)")
      .addChannelOption((o) => o.setName("channel").setDescription("روم الترحيب").addChannelTypes(ChannelType.GuildText))
      .addStringOption((o) => o.setName("title").setDescription("العنوان ({server} {user} {number}). افتراضي للإرجاع").setMaxLength(200))
      .addStringOption((o) => o.setName("description").setDescription("النص. استخدم \\n لسطر جديد. افتراضي للإرجاع").setMaxLength(1500))
      .addStringOption((o) => o.setName("image-url").setDescription("رابط صورة كبيرة (بدون لحذفها)").setMaxLength(400))
      .addStringOption((o) => o.setName("color").setDescription("لون البانل مثل #625ff2").setMaxLength(7)),
  )
  .addSubcommand((s) =>
    s
      .setName("test")
      .setDescription("تجربة رسالة الترحيب")
      .addBooleanOption((o) => o.setName("post").setDescription("أرسلها فعلياً في روم الترحيب")),
  )
  .addSubcommand((s) => s.setName("off").setDescription("إيقاف الترحيب"));

// auto role
make("autorole", "رتبة تلقائية للأعضاء الجدد", P.ManageGuild)
  .addSubcommand((s) =>
    s.setName("set").setDescription("تحديد الرتبة التلقائية").addRoleOption((o) => o.setName("role").setDescription("الرتبة").setRequired(true)),
  )
  .addSubcommand((s) => s.setName("off").setDescription("إيقاف الرتبة التلقائية"));

// reaction roles
make("reaction-role", "رتبة لمن يضغط إيموجي على رسالة", P.ManageGuild)
  .addSubcommand((s) =>
    s
      .setName("add")
      .setDescription("ربط إيموجي برتبة")
      .addStringOption((o) => o.setName("message-id").setDescription("آيدي الرسالة").setRequired(true))
      .addStringOption((o) => o.setName("emoji").setDescription("الإيموجي").setRequired(true))
      .addRoleOption((o) => o.setName("role").setDescription("الرتبة").setRequired(true))
      .addChannelOption((o) => o.setName("channel").setDescription("روم الرسالة (الافتراضي الحالي)").addChannelTypes(ChannelType.GuildText)),
  )
  .addSubcommand((s) =>
    s
      .setName("remove")
      .setDescription("حذف ربط إيموجي")
      .addStringOption((o) => o.setName("message-id").setDescription("آيدي الرسالة").setRequired(true))
      .addStringOption((o) => o.setName("emoji").setDescription("الإيموجي").setRequired(true)),
  )
  .addSubcommand((s) => s.setName("list").setDescription("عرض الروابط"));

// backups (owner only)
make("backup", "نسخ البيانات واستعادتها (لمالك البوت)", P.Administrator)
  .addSubcommand((s) => s.setName("export").setDescription("تصدير نسخة احتياطية من كل البيانات"))
  .addSubcommand((s) =>
    s
      .setName("import")
      .setDescription("استعادة البيانات من ملف نسخة احتياطية")
      .addAttachmentOption((o) => o.setName("file").setDescription("ملف النسخة .json").setRequired(true)),
  );
