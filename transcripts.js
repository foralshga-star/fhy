import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import { fileURLToPath } from "node:url";
import { EmbedBuilder } from "discord.js";

// خط عربي مرفق مع المشروع حتى لا نعتمد على خطوط السيرفر
for (const weight of ["Regular", "Bold"]) {
  const file = fileURLToPath(new URL(`../fonts/IBMPlexSansArabic-${weight}.ttf`, import.meta.url));
  if (!GlobalFonts.registerFromPath(file, "Kizer Arabic")) console.warn(`Could not load font: ${file}`);
}

const width = 1400;
const pageLimit = 2500;
const margin = 72;
const textWidth = width - margin * 2;
const allowedAttachmentHosts = new Set([
  "cdn.discordapp.com",
  "media.discordapp.net",
  "attachments.discordapp.net",
]);

function safeText(value) {
  return String(value ?? "")
    .replace(/<@!?(\d+)>/g, "<عضو:$1>")
    .replace(/<@&(\d+)>/g, "<رتبة:$1>")
    .replace(/<#(\d+)>/g, "<روم:$1>")
    .replace(/@everyone/gi, "@ everyone")
    .replace(/@here/gi, "@ here");
}

function wrapText(context, text, maxWidth) {
  const lines = [];
  for (const paragraph of String(text || "—").split("\n")) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push("");
      continue;
    }

    let line = "";
    for (const word of words) {
      if (context.measureText(word).width > maxWidth) {
        if (line) {
          lines.push(line);
          line = "";
        }
        let fragment = "";
        for (const character of word) {
          const candidate = fragment + character;
          if (fragment && context.measureText(candidate).width > maxWidth) {
            lines.push(fragment);
            fragment = character;
          } else {
            fragment = candidate;
          }
        }
        if (fragment) lines.push(fragment);
        continue;
      }
      const candidate = line ? `${line} ${word}` : word;
      if (line && context.measureText(candidate).width > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);
  }
  return lines.length ? lines : ["—"];
}

async function fetchImage(attachment) {
  try {
    const url = new URL(attachment.url);
    if (url.protocol !== "https:" || !allowedAttachmentHosts.has(url.hostname)) return null;
    if (!attachment.contentType?.startsWith("image/")) return null;
    if (attachment.size > 4 * 1024 * 1024) return null;

    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const imageBytes = Buffer.from(await response.arrayBuffer());
    if (imageBytes.length > 4 * 1024 * 1024) return null;
    return await loadImage(imageBytes);
  } catch {
    return null;
  }
}

function imageSize(image, maximumWidth = 900, maximumHeight = 500) {
  const ratio = Math.min(maximumWidth / image.width, maximumHeight / image.height, 1);
  return { width: Math.round(image.width * ratio), height: Math.round(image.height * ratio) };
}

async function buildMessageSegments(message) {
  const fontProbe = createCanvas(10, 10).getContext("2d");
  fontProbe.font = "27px Kizer Arabic, sans-serif";
  const body = safeText(message.content);
  const embedLines = message.embeds.flatMap((embed) =>
    [embed.title, embed.description, ...embed.fields.map((field) => `${field.name}: ${field.value}`)]
      .filter(Boolean)
      .map(safeText),
  );
  const text = [body, ...embedLines].filter(Boolean).join("\n");
  const lines = wrapText(fontProbe, text || "رسالة بدون نص", textWidth - 54);
  const attachments = [...message.attachments.values()];
  const images = [];
  const attachmentLines = [];
  for (const attachment of attachments) {
    const image = await fetchImage(attachment);
    if (image) {
      images.push({ image, name: attachment.name || "صورة مرفقة" });
    } else {
      attachmentLines.push(`مرفق: ${safeText(attachment.name || "ملف")} — ${attachment.url}`);
    }
  }

  const authorName = safeText(message.member?.displayName || message.author?.globalName || message.author?.username || "عضو");
  const timestamp = new Intl.DateTimeFormat("ar", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(message.createdAt);

  const imageGroups = [];
  for (let index = 0; index < images.length; index += 2) {
    imageGroups.push(images.slice(index, index + 2));
  }
  if (!imageGroups.length) imageGroups.push([]);
  const attachmentGroups = [];
  for (let index = 0; index < attachmentLines.length; index += 8) {
    attachmentGroups.push(attachmentLines.slice(index, index + 8));
  }
  const segmentCount = Math.max(imageGroups.length, attachmentGroups.length, 1);

  return Array.from({ length: segmentCount }, (_, index) => ({
    authorName: index ? `${authorName} (متابعة)` : authorName,
    timestamp,
    lines: index === 0 ? lines : [],
    attachmentLines: attachmentGroups[index] || [],
    images: imageGroups[index] || [],
    continuation: index > 0,
  }));
}

function segmentHeight(segment) {
  const bodyHeight = Math.max(segment.lines.length, 1) * 40;
  const attachmentHeight = segment.attachmentLines.length * 30;
  const imageHeight = segment.images.reduce((height, item) => {
    const size = imageSize(item.image);
    return height + size.height + 58;
  }, 0);
  return 106 + bodyHeight + attachmentHeight + imageHeight + 20;
}

function drawRoundedRect(context, x, y, rectWidth, rectHeight, radius) {
  context.beginPath();
  context.roundRect(x, y, rectWidth, rectHeight, radius);
  context.fill();
}

function renderPage(segments, pageNumber, totalPages, channelName) {
  const measuredHeight =
    210 + segments.reduce((height, segment) => height + segmentHeight(segment) + 20, 0) + 100;
  const canvas = createCanvas(width, Math.min(pageLimit, Math.max(700, measuredHeight)));
  const context = canvas.getContext("2d");
  context.direction = "rtl";
  context.textAlign = "right";
  context.fillStyle = "#202127";
  context.fillRect(0, 0, canvas.width, canvas.height);

  context.fillStyle = "#7772ff";
  drawRoundedRect(context, margin, 42, 9, 110, 4);
  context.fillStyle = "#f4f4f6";
  context.font = "bold 42px Kizer Arabic, sans-serif";
  context.fillText("Kizer Support | سجل المحادثة", width - margin, 88);
  context.fillStyle = "#b9bac4";
  context.font = "23px Kizer Arabic, sans-serif";
  context.fillText(`#${safeText(channelName)}   صفحة ${pageNumber} من ${totalPages}`, width - margin, 134);

  let y = 190;
  for (const segment of segments) {
    const height = segmentHeight(segment);
    context.fillStyle = "#2e3038";
    drawRoundedRect(context, margin, y, textWidth, height, 18);
    context.fillStyle = "#7772ff";
    drawRoundedRect(context, width - margin - 7, y + 20, 7, height - 40, 3);

    const rightEdge = width - margin - 34;
    context.fillStyle = "#fafafd";
    context.font = "bold 25px Kizer Arabic, sans-serif";
    context.fillText(segment.authorName, rightEdge, y + 43);
    context.fillStyle = "#aeb0bb";
    context.font = "18px Kizer Arabic, sans-serif";
    context.textAlign = "left";
    context.fillText(segment.timestamp, margin + 34, y + 43);
    context.textAlign = "right";

    let lineY = y + 86;
    context.fillStyle = "#ececf0";
    context.font = "27px Kizer Arabic, sans-serif";
    for (const line of segment.lines) {
      context.fillText(line, rightEdge, lineY);
      lineY += 40;
    }

    context.fillStyle = "#c3c4cc";
    context.font = "18px Kizer Arabic, sans-serif";
    for (const line of segment.attachmentLines) {
      for (const wrapped of wrapText(context, line, textWidth - 64)) {
        context.fillText(wrapped, rightEdge, lineY);
        lineY += 28;
      }
    }

    for (const item of segment.images) {
      const size = imageSize(item.image);
      context.fillStyle = "#24252b";
      drawRoundedRect(context, rightEdge - size.width, lineY, size.width, size.height, 12);
      context.save();
      context.beginPath();
      context.roundRect(rightEdge - size.width, lineY, size.width, size.height, 12);
      context.clip();
      context.drawImage(item.image, rightEdge - size.width, lineY, size.width, size.height);
      context.restore();
      context.fillStyle = "#c9c9d1";
      context.font = "16px Kizer Arabic, sans-serif";
      context.fillText(item.name, rightEdge, lineY + size.height + 25);
      lineY += size.height + 48;
    }
    y += height + 20;
  }

  context.textAlign = "center";
  context.fillStyle = "#9294a0";
  context.font = "17px Kizer Arabic, sans-serif";
  context.fillText("Kizer Support Bot", width / 2, canvas.height - 32);
  return canvas.toBuffer("image/png");
}

export async function makeTranscriptPages(channel) {
  const messages = [];
  let before;
  while (true) {
    const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
    if (!batch.size) break;
    messages.push(...batch.values());
    before = batch.last().id;
    if (batch.size < 100) break;
  }
  messages.sort((first, second) => first.createdTimestamp - second.createdTimestamp);

  const segments = [];
  for (const message of messages) {
    segments.push(...(await buildMessageSegments(message)));
  }
  if (!segments.length) {
    segments.push({
      authorName: "Kizer Support",
      timestamp: new Date().toISOString(),
      lines: ["لا توجد رسائل محفوظة في هذه التذكرة."],
      attachmentLines: [],
      images: [],
    });
  }

  const pages = [];
  let current = [];
  let currentHeight = 210;
  for (const segment of segments) {
    const height = segmentHeight(segment) + 20;
    if (current.length && currentHeight + height + 100 > pageLimit) {
      pages.push(current);
      current = [];
      currentHeight = 210;
    }
    current.push(segment);
    currentHeight += height;
  }
  if (current.length) pages.push(current);

  return pages.map((page, index) => ({
    buffer: renderPage(page, index + 1, pages.length, channel.name),
    index: index + 1,
    total: pages.length,
  }));
}

export async function sendTranscriptPages(logChannel, pages, ticket, closedBy) {
  for (const page of pages) {
    const filename = `kizer-ticket-${ticket.number}-page-${page.index}.png`;
    const embed = new EmbedBuilder()
      .setColor(0x625ff2)
      .setTitle(`صور محادثة التذكرة ${ticket.number}`)
      .setDescription(
        `صاحب التذكرة: <@${ticket.ownerId}>\nأغلقها: <@${closedBy.id}>\nصفحة ${page.index} من ${page.total}`,
      )
      .setImage(`attachment://${filename}`)
      .setTimestamp();
    await logChannel.send({
      embeds: [embed],
      files: [{ attachment: page.buffer, name: filename }],
      allowedMentions: { parse: [] },
    });
  }
}
