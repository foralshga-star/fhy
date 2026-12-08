import { AttachmentBuilder, MessageFlags } from "discord.js";
import { exportStoreJson, getStore, importStoreJson, saveStore, storeStatus } from "./store.js";
import { isBotOwner, ownerIdsOf } from "./broadcast.js";
import { panel, send } from "./ui.js";

export const backupCommandNames = new Set(["backup"]);
const dailyMs = 20 * 60 * 60 * 1000;

function backupFile() {
  const name = `kizer-backup-${new Date().toISOString().slice(0, 10)}.json`;
  return new AttachmentBuilder(Buffer.from(exportStoreJson(), "utf8"), { name });
}

function summary() {
  const store = getStore();
  return [
    `السيرفرات المضبوطة: **${Object.keys(store.guildSettings).length}**`,
    `إعدادات التذاكر: **${Object.keys(store.ticketConfigs).length}**`,
    `إعدادات التقديم: **${Object.keys(store.applicationConfigs).length}**`,
    `التذاكر المفتوحة: **${Object.values(store.tickets).filter((ticket) => ticket.status === "open").length}**`,
  ].join("\n");
}

export async function handleBackupCommand(interaction, client) {
  if (!(await isBotOwner(client, interaction.user.id))) {
    return send(interaction, panel("error", "للمالك فقط", "نسخ البيانات الاحتياطية متاحة لمالك البوت فقط."), { ephemeral: true });
  }

  if (interaction.options.getSubcommand() === "export") {
    return interaction.reply({
      embeds: [panel("success", "نسخة احتياطية جاهزة", `${summary()}\n\nاحفظ الملف في مكان آمن. لا يحتوي على توكن البوت.`)],
      files: [backupFile()],
      flags: MessageFlags.Ephemeral,
    });
  }

  const attachment = interaction.options.getAttachment("file", true);
  if (!attachment.name?.endsWith(".json") || attachment.size > 8_000_000) {
    return send(interaction, panel("error", "ملف غير صالح", "ارفع ملف النسخة الاحتياطية بصيغة `.json` (أقل من 8 ميجا)."), { ephemeral: true });
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    const response = await fetch(attachment.url);
    if (!response.ok) throw new Error(`download failed (${response.status})`);
    await importStoreJson(await response.text());
  } catch (error) {
    console.error("Backup import failed:", error.message);
    return interaction.editReply({
      embeds: [panel("error", "تعذر الاستيراد", "الملف تالف أو ليس نسخة Kizer صحيحة. بياناتك الحالية لم تتغير.")],
    });
  }
  return interaction.editReply({
    embeds: [panel("success", "تمت استعادة البيانات", `${summary()}\n\nتم حفظ نسخة من البيانات السابقة قبل الاستبدال.`)],
  });
}

async function dmOwners(client, payload) {
  let delivered = false;
  for (const id of await ownerIdsOf(client)) {
    try {
      const user = await client.users.fetch(id);
      await user.send(payload);
      delivered = true;
    } catch {
      // DMs closed: nothing else to do
    }
  }
  return delivered;
}

export function startBackupJob(client) {
  if (storeStatus.createdFresh && client.guilds.cache.size > 0) {
    dmOwners(client, {
      embeds: [
        panel(
          "warning",
          "ما لقيت بيانات محفوظة",
          "بدأ البوت بذاكرة فاضية. إذا كنت تتوقع إعدادات سابقة، تأكد أن Volume مربوط على `/data` وأن `DATA_DIR=/data`، أو استعد آخر نسخة بالأمر `/backup import`.",
        ),
      ],
    }).catch(() => {});
  }
  if (storeStatus.corruptFile || storeStatus.recoveredFrom) {
    dmOwners(client, {
      embeds: [
        panel(
          "warning",
          "تمت استعادة البيانات تلقائياً",
          `كان ملف البيانات تالفاً، فاستعاد البوت آخر نسخة سليمة${storeStatus.recoveredFrom ? ` (\`${storeStatus.recoveredFrom}\`)` : ""}. الملف التالف محفوظ باسم \`${storeStatus.corruptFile ?? "-"}\`.`,
        ),
      ],
    }).catch(() => {});
  }

  const tick = async () => {
    try {
      const meta = getStore().meta;
      if (Date.now() - (meta.lastBackupSentAt ?? 0) < dailyMs) return;
      const delivered = await dmOwners(client, {
        content: "نسخة احتياطية يومية من بيانات Kizer. احتفظ بها لاستعادة الإعدادات بالأمر `/backup import`.",
        files: [backupFile()],
      });
      if (delivered) {
        meta.lastBackupSentAt = Date.now();
        await saveStore();
      }
    } catch (error) {
      console.error("Daily backup failed:", error.message);
    }
  };
  setTimeout(tick, 60_000).unref();
  setInterval(tick, 60 * 60 * 1000).unref();
}
