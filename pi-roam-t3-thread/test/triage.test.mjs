import assert from "node:assert/strict";
import { test } from "node:test";
import { badge, classify, hour, indefinite, later, localInput, monday } from "../triage.ts";

const now = 500;
const base = { seen: 0, touched: 200, disposition: "active", until: 0, pinned: false, working: false, failed: false, asking: false };
const asleep = { disposition: "snoozed", until: 501 };
const done = { disposition: "settled", seen: 200 };
const result = (flags, group, clear = false) => assert.deepEqual(classify({ ...base, ...flags }, now), { group, clear });

test("ordinary completions, busy agents and actionable questions", () => {
  result({}, "inbox");
  result({ failed: true }, "inbox");
  result({ working: true }, "working");
  result({ working: true, asking: true }, "inbox");
  result({ pinned: true, working: true }, "pinned");
});

test("snooze survives an answer and a new run; exact deadline is inclusive", () => {
  result({ ...asleep, touched: 480 }, "snoozed");
  result({ ...asleep, working: true }, "snoozed");
  result({ ...asleep, until: now }, "inbox", true);
  result({ ...asleep, until: 1, working: true }, "working", true);
  result({ ...asleep, until: indefinite }, "snoozed");
});

test("a failure or request interrupts a snooze, including indefinite snoozes", () => {
  result({ ...asleep, failed: true }, "inbox", true);
  result({ ...asleep, until: indefinite, asking: true, working: true }, "inbox", true);
  result({ ...asleep, pinned: true, failed: true }, "pinned", true);
});

test("settling acknowledges the current activity, not any later one", () => {
  result(done, "settled");
  result({ ...done, failed: true }, "settled");
  result({ ...done, touched: 201 }, "inbox", true);
  result({ ...done, working: true }, "working", true);
  result({ ...done, asking: true }, "inbox", true);
});

test("calendar presets use local 09:00 and always choose the next Monday", () => {
  const mon = new Date(2026, 11, 21, 7, 22, 45).getTime();
  assert.equal(localInput(mon + hour), "2026-12-21T08:22");
  assert.equal(localInput(monday(mon)), "2026-12-28T09:00");
  assert.equal(localInput(monday(later(mon, 6))), "2026-12-28T09:00");
  assert.equal(localInput(later(mon, 14)), "2027-01-04T07:22");
  assert.equal(localInput(later(mon, 1, 0)), "2026-12-22T00:00");
});

test("badges preserve multi-codepoint emoji, flags and non-Latin project names", () => {
  assert.deepEqual(badge(" 👩🏽‍💻  App"), { icon: "👩🏽‍💻", label: "App" });
  assert.deepEqual(badge("🇨🇳项目"), { icon: "🇨🇳", label: "项目" });
  assert.deepEqual(badge("测试"), { icon: "", label: "测试" });
  assert.deepEqual(badge(""), { icon: "", label: "" });
});
