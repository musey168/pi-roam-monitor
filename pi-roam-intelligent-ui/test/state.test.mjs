import { test } from "node:test";
import assert from "node:assert/strict";
import { replace, select, summary } from "../state.ts";
import { compile } from "../card.ts";
import { downloads, revenue } from "./examples.mjs";

test("shared controls retain compatible values on replace; reset uses revised defaults", () => {
  const state = replace(revenue);
  state.values = select(state, 1, { id: "price", value: 9.99 });
  state.values = select(state, 1, { id: "n", value: 180 });
  const next = replace({ ...revenue, body: revenue.body.map(n => n.id === "n" ? { ...n, max: 150 } : n) }, state);
  assert.deepEqual(next.values, { price: 9.99, n: 100, fee: 1 });
  assert.equal(select(next, 2).price, 4.99);
  assert.throws(() => select(next, 1));
  for (const [id,value] of [["n",151], ["n",127], ["fee",2], ["missing",1], ["__proto__",1], ["price",NaN]]) {
    assert.throws(() => select(next, 2, { id, value }));
  }
});

test("segmented selection carries its label; changed options invalidate old index", () => {
  const state = replace(downloads);
  state.values = select(state, 1, { id: "region", value: 1 });
  assert.match(summary(compile(downloads), state.values, true), /日本/);
  const next = replace({ ...downloads, body: downloads.body.map(n => n.id === "region" ? { ...n, options: ["A","B"] } : n) }, state);
  assert.equal(next.values.region, 0);
});
