import test from "node:test";
import assert from "node:assert/strict";
import { commandJson } from "../src/commands.js";
import { cleanChannelPart } from "../src/utils.js";
import { makeTranscriptPages } from "../src/transcripts.js";
import { buildBroadcastEmbed, buildBroadcastMenu } from "../src/broadcast.js";
import {
  buildPanelBuilderStartComponents,
  buildPanelChannelComponents,
  buildPanelThumbnailComponents,
  buildPanelTypePickerComponents,
  buildTicketOpeningEmbed,
  buildTicketControls,
  buildTicketPanelButtonComponents,
  buildTicketPanelComponents,
} from "../src/tickets.js";
import {
  buildApplicationPanelComponents,
  reviewComponents,
} from "../src/applications.js";

test("slash command names are valid and the requested flows are registered", () => {
  const commands = commandJson();
  const names = commands.map((command) => command.name);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.every((name) => /^[a-z0-9-]{1,32}$/.test(name)));
  assert.equal(commands.find((command) => command.name === "kizer-help").description, "عرض أوامر التذاكر والتقديم");
  for (const required of [
    "ticket-setup",
    "ticket-panel",
    "ticket-close",
    "ticket-claim",
    "ticket-rename",
    "ticket-add",
    "ticket-remove",
    "application-setup",
    "application-panel",
    "application-submit",
    "application-cancel",
    "kizer-help",
  ]) {
    assert.ok(names.includes(required), `missing /${required}`);
  }
  assert.ok(!names.includes("ticket-reopen"), "closed tickets are deleted instead of reopened");
  const ticketPanel = commands.find((command) => command.name === "ticket-panel");
  const ticketSetup = commands.find((command) => command.name === "ticket-setup");
  const applicationPanel = commands.find((command) => command.name === "application-panel");
  assert.ok(ticketPanel.options.some((option) => option.name === "type-10"));
  assert.ok(applicationPanel.options.some((option) => option.name === "form-10"));
  for (const optionName of ["channel", "title", "description", "style"]) {
    assert.ok(!ticketPanel.options.find((option) => option.name === optionName).required);
  }
  for (const optionName of [
    "name",
    "category",
    "staff-role",
    "log-channel",
    "embed-title",
    "embed-description",
    "author-text",
    "field-title",
    "field-value",
    "footer-text",
    "opened-message",
    "controls-placeholder",
    "claim-label",
    "staff-label",
    "close-label",
    "notify-label",
    "rename-label",
    "add-label",
    "remove-label",
    "reset-label",
  ]) {
    assert.ok(!ticketSetup.options.find((option) => option.name === optionName).required);
  }
  assert.ok(ticketSetup.options.length <= 25);
});

test("ticket opening embed uses per-type editable text and template values", () => {
  const embed = buildTicketOpeningEmbed(
    {
      name: "الدعم الفني",
      embedTitle: "طلب {{ticket_type}} رقم {{ticket_number}}",
      embedDescription: "أهلاً {{user}}",
      authorText: "",
      fieldTitle: "المستخدم",
      fieldValue: "{{user}}",
      footerText: "القناة {{channel}}",
    },
    { userId: "user-123", number: 4, channel: "channel-456" },
  ).toJSON();

  assert.equal(embed.title, "طلب الدعم الفني رقم 4");
  assert.equal(embed.description, "أهلاً <@user-123>");
  assert.equal(embed.author, undefined);
  assert.deepEqual(embed.fields, [{ name: "المستخدم", value: "<@user-123>" }]);
  assert.equal(embed.footer.text, "القناة <#channel-456>");
});

test("ticket action menus use per-type editable labels", () => {
  const openMenu = buildTicketControls({
    id: "ticket-labels",
    status: "open",
    controlCopy: {
      controlsPlaceholder: "إجراءات الدعم",
      claimLabel: "ابدأ المتابعة",
      resetLabel: "إلغاء التحديد",
    },
  })[0].toJSON().components[0];

  assert.equal(openMenu.placeholder, "إجراءات الدعم");
  assert.equal(openMenu.options[0].label, "ابدأ المتابعة");
  assert.equal(openMenu.options.at(-1).label, "إلغاء التحديد");
});

test("ticket and application menus contain multiple choices and an inline reset choice", () => {
  const ticketConfigs = [
    { number: 1, name: "الدعم الفني" },
    { number: 2, name: "المتجر" },
  ];
  const applicationConfigs = [
    { number: 1, name: "إدارة" },
    { number: 2, name: "الدعم" },
  ];
  const ticketMenu = buildTicketPanelComponents(ticketConfigs)[0].toJSON().components[0];
  const ticketActions = buildTicketControls({ id: "ticket-test", status: "open" })[0].toJSON().components[0];
  const applicationMenu = buildApplicationPanelComponents(applicationConfigs)[0].toJSON().components[0];
  const reviewMenu = reviewComponents("application-test")[0].toJSON().components[0];

  assert.deepEqual(ticketMenu.options.map((option) => option.value), ["1", "2", "reset"]);
  assert.ok(ticketActions.options.some((option) => option.value === "reset"));
  assert.deepEqual(applicationMenu.options.map((option) => option.value), ["1", "2", "reset"]);
  assert.deepEqual(reviewMenu.options.map((option) => option.value), ["accept", "reject", "reset"]);
  for (const menu of [ticketMenu, ticketActions, applicationMenu, reviewMenu]) {
    assert.equal(menu.type, 3, "new panels and action menus use dropdowns, not buttons");
  }
});

test("ticket panel builder has staged image, channel, type, and public button controls", () => {
  const configs = [
    { number: 1, name: "الدعم الفني" },
    { number: 2, name: "المتجر" },
  ];
  const startButton = buildPanelBuilderStartComponents()[0].toJSON().components[0];
  const thumbnailMenu = buildPanelThumbnailComponents("draft-test")[0].toJSON().components[0];
  const channelMenu = buildPanelChannelComponents("draft-test")[0].toJSON().components[0];
  const typesMenu = buildPanelTypePickerComponents(configs, "ticket:panel-types:draft-test", true)[0]
    .toJSON().components[0];
  const publicButton = buildTicketPanelButtonComponents([1, 2], "ابدأ طلبك")[0].toJSON().components[0];

  assert.equal(startButton.type, 2);
  assert.equal(startButton.label, "بانل التذكرة");
  assert.deepEqual(thumbnailMenu.options.map((option) => option.value), ["user", "server", "bot", "none"]);
  assert.equal(channelMenu.type, 8);
  assert.deepEqual(typesMenu.options.map((option) => option.value), ["1", "2"]);
  assert.equal(typesMenu.max_values, 2);
  assert.equal(publicButton.custom_id, "ticket:panel-open:1.2");
  assert.equal(publicButton.label, "ابدأ طلبك");
});

test("ticket channel names are safe and non-empty", () => {
  assert.equal(cleanChannelPart("Ticket 1: My Account"), "ticket-1-my-account");
  assert.equal(cleanChannelPart("###"), "ticket");
  assert.ok(cleanChannelPart("مساعدة-العميل").length <= 70);
});

test("transcript pagination renders readable PNG image pages", async () => {
  const items = Array.from({ length: 38 }, (_, index) => {
    const createdAt = new Date(Date.UTC(2026, 11, 4, 12, index));
    return {
      id: `message-${index}`,
      createdAt,
      createdTimestamp: createdAt.getTime(),
      content: `رسالة اختبار ${index + 1} ${"تفاصيل الطلب ".repeat(28)}`,
      embeds: [],
      attachments: new Map(),
      author: { username: `member-${index % 4}`, globalName: null },
      member: null,
    };
  });
  const channel = {
    name: "ticket-test",
    messages: {
      async fetch() {
        return {
          size: items.length,
          last: () => items.at(-1),
          values: () => items.values(),
        };
      },
    },
  };

  const pages = await makeTranscriptPages(channel);
  assert.ok(pages.length > 1);
  for (const page of pages) {
    assert.equal(page.buffer.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.ok(page.buffer.length > 1000);
    assert.equal(page.total, pages.length);
  }
});

test("broadcast embed is sent in the bot's name and the menu opens the composer", () => {
  const botUser = { username: "Kizer", displayAvatarURL: () => "https://cdn.discordapp.com/avatar.png" };
  const embed = buildBroadcastEmbed(botUser, "إعلان", "نص الرسالة").toJSON();
  assert.equal(embed.author.name, "Kizer");
  assert.equal(embed.title, "إعلان");
  assert.equal(embed.thumbnail.url, "https://cdn.discordapp.com/avatar.png");
  const menu = buildBroadcastMenu()[0].toJSON().components[0];
  assert.equal(menu.custom_id, "broadcast:menu");
  assert.equal(menu.options[0].value, "compose");
});

test("bundled fonts cover Arabic and Latin so images never show empty boxes", async () => {
  const { GlobalFonts } = await import("@napi-rs/canvas");
  await import("../src/fonts.js");
  const families = GlobalFonts.families.map((entry) => entry.family);
  assert.ok(families.includes("Kizer Latin"));
  assert.ok(families.includes("Kizer Arabic"));
});
