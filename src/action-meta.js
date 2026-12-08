import { PermissionFlagsBits as P } from "discord.js";

// Shared by the slash-command builders and the moderation code.
export const actionMeta = {
  ban: { label: "حظر عضو", perm: P.BanMembers },
  unban: { label: "فك الحظر", perm: P.BanMembers },
  kick: { label: "طرد عضو", perm: P.KickMembers },
  timeout: { label: "تايم أوت", perm: P.ModerateMembers },
  untimeout: { label: "فك التايم أوت", perm: P.ModerateMembers },
  warn: { label: "تحذير عضو", perm: P.ModerateMembers },
  warnings: { label: "عرض التحذيرات", perm: P.ModerateMembers },
  "clear-warnings": { label: "مسح التحذيرات", perm: P.ModerateMembers },
  clear: { label: "مسح رسائل", perm: P.ManageMessages },
  lock: { label: "قفل الروم", perm: P.ManageChannels },
  unlock: { label: "فتح الروم", perm: P.ManageChannels },
  slowmode: { label: "الوضع البطيء", perm: P.ManageChannels },
  "role-add": { label: "إعطاء رتبة", perm: P.ManageRoles },
  "role-remove": { label: "سحب رتبة", perm: P.ManageRoles },
  nickname: { label: "تغيير اللقب", perm: P.ManageNicknames },
  userinfo: { label: "معلومات عضو", perm: null },
  serverinfo: { label: "معلومات السيرفر", perm: null },
};
