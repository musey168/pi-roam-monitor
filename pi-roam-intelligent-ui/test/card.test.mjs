import { test } from "node:test";
import assert from "node:assert/strict";
import { compile, display } from "../card.ts";
import { formula } from "../expression.ts";
import { decision, downloads, revenue } from "./examples.mjs";

test("one set of inputs drives both monthly chart and metrics", () => {
  const card = compile(JSON.parse(JSON.stringify(revenue)));
  const [, grid, chart] = card.body;
  const [month, year] = grid.body;
  assert.equal(month.value(card.initial).toFixed(2), "424.15");
  assert.equal(chart.values[11](card.initial).toFixed(2), "5089.80");
  const changed = new Map(card.initial).set("fee", 0).set("n", 200);
  assert.equal(month.value(changed), 998);
  assert.equal(year.value(changed), 77844);
  assert.equal(chart.values[11](changed), 11976);
  assert.equal(card.initial.get("n"), 100);
});

test("segments select blocks; checklist controls count as numbers", () => {
  const card = compile(downloads);
  assert.equal(card.initial.get(card.body[1].when.id), card.body[1].when.equals);
  assert.equal(card.body[2].when.equals, 1);
  const tasks = compile(decision);
  assert.equal(tasks.body[2].value(new Map(tasks.initial).set("test", 1)), 1);
});

test("arithmetic, forward references, null results and formatting", () => {
  const values = new Map([["x", 3]]);
  assert.equal(formula("1+round(2.4*x) * -(1-3) / 2", new Set())(values), 8);
  assert.equal(formula("16 / 4 / 2 - 3 - 1", new Set())(values), -2);
  const metric = compile(revenue).body[1].body[0];
  assert.equal(display(formula("1 / 0", new Set())(values), metric), "—");
  assert.equal(display(4, metric), "$" + (4).toLocaleString(undefined, { minimumFractionDigits: 2 }));
});

test("reject unsafe syntax, malformed numbers and undeclared references", () => {
  for (const value of ["x", "constructor", "a.b", "x()","Math.round(3)", "1;alert(1)", "1e2", "2+","()", "1 2", "3 ** 4", "1".repeat(181), {}, NaN]) {
    assert.throws(() => compile({ title: "A", body: [{ type: "metric", label: "A", value }] }));
  }
});

test("malformed, oversized or ambiguous cards do not render", () => {
  const slider = revenue.body[3];
  const text = { type: "text", text: "a" };
  let deep = text;
  for (let i = 0; i < 6; i++) deep = { type: "stack", body: [deep] };
  for (const body of [
    [], [deep], Array(49).fill(text), Array(40).fill({ type: "text", text: "a".repeat(1000) }),
    [slider, slider], [{ ...slider, step: 0 }], [{ ...slider, value: 11 }], [{ ...slider, id: "__proto__" }],
    [{ ...slider, step: 0.00000001 }], [{ ...slider, digits: 50 }], [{ type: "script" }],
    [{ type: "table", headers: ["a","b"], rows: [[1]] }], [{ type: "line", label:"A", labels:["x","y"], values:[3] }],
    [{ type: "segmented", id:"a", label:"A", options:["a","b"], value:2 }], [{ ...text, when:["unknown",1] }],
  ]) assert.throws(() => compile({ title: "A", body }));
});
