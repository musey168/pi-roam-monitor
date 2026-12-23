import { test } from "node:test";
import assert from "node:assert/strict";
import { compile } from "../card.ts";
import { formula } from "../expression.ts";
import { replace, select } from "../state.ts";
import { patch } from "../patch.ts";
import { ramp, explain } from "./examples.mjs";

test("append, edit and remove keep the live slider; diagrams and plots bind numbers", () => {
  const start = replace(ramp);
  start.values = select(start, 1, { id: "length", value: 8 });
  const full = replace(patch(start.spec, explain), start);
  const body = compile(JSON.parse(full.spec)).body;
  const values = new Map(Object.entries(full.values));
  assert.equal(body[2].shapes[3].coords[0](values), 132);
  assert.equal(body[3].follow(values), 60);
  assert.equal(body[3].values[60](values), body[1].value(values));
  const result = patch(full.spec, [
    { op: "set", key: "force", fields: { label: "推力" } },
    { op: "remove", key: "note" },
  ]);
  assert.equal(result.body.length, 4);
  assert.equal(result.body[1].label, "推力");
  assert.equal(replace(result, full).values.length, 8);
  assert.equal(formula("sqrt(9)+abs(-1)+sin(0)+cos(0)", new Set())(values), 5);
});

test("target a nested layout, reject invalid patches atomically", () => {
  const source = JSON.stringify({ title: "A", body: [{ type: "row", key: "row", body: ramp.body }] });
  const append = { ...explain[0], key: "row" };
  assert.equal(patch(source, [append]).body[0].body.length, 3);
  for (const op of [
    { op: "remove", key: "length" }, { op: "set", key: "unknown", fields: { label: "BAD" } },
    { op: "set", key: "force", fields: { constructor: "unsafe" } },
    { op: "append", block: { type: "diagram", label: "Bad", shapes: [{kind: "script",coords:[1,2]}] } },
    { op: "append", block: { type: "plot", label: "Bad", expr: "fetch(x)", min: 0, max: 1 } },
    { op: "append", block: { type: "text", key: "force", text: "another" } },
  ]) assert.throws(() => patch(source, [append, op]));
  assert.equal(JSON.parse(source).body[0].body.length, 2);
});
