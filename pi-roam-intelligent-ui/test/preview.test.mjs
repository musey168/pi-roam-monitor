import assert from "node:assert/strict";
import { test } from "node:test";
import { completed, preview } from "../preview.ts";
import { ramp, explain } from "./examples.mjs";

const spec = JSON.stringify(ramp);
const stream = (patch, fields = {}) => completed({ card: "ui-1", revision: 1, patch, ...fields }, "ui-1", 1);

test("stream only completed appends from the right card and revision, bound to the live controls", () => {
  assert.equal(stream([explain[0]]), undefined);
  assert.equal(stream(explain, { card: "ui-2" }), undefined);
  assert.equal(stream(explain, { revision: 2 }), undefined);
  assert.equal(stream(explain, { replace: ramp }), undefined);
  const first = preview(spec, stream([explain[0], { op: "app" }]));
  assert.deepEqual(first.map(b => b.type), ["diagram"]);
  const next = preview(spec, stream(explain));
  assert.deepEqual(next.map(b => b.type), ["diagram", "line"]);
  assert.equal(next[1].follow(new Map([["length", 8]])), 60);
  assert.equal(JSON.parse(spec).body.length, 2);
});

test("partial or unsafe content cannot update the card or expose a new input", () => {
  for (const first of [null, {op:"set"}, {op:"remove"}, {...explain[0], key:"group"}]) {
    assert.equal(stream([first, {}]), undefined);
  }
  for (const block of [{type:"toggle",id:"visible",label:"New"}, {type:"script"}, {type:"metric",label:"Bad",value:"unknown"}]) {
    assert.deepEqual(preview(spec, stream([{op:"append",block},{}])), []);
  }
});
