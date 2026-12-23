import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { TEST_MODEL_PROVIDER, testHarness, testServer } from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { revenue, explain, ramp } from "./examples.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

test("live cards survive restart, validate revisions and patches, and stay scoped to one session", async () => {
  const server = await testServer({ plugins: [root, TEST_MODEL_PROVIDER] }, ctx);
  let h;
  try {
    h = await testHarness(server, { plugins: [root] }, ctx);
    async function ask(args, tool = "intelligent_ui", session = h) {
      session.respond([
        fauxAssistantMessage([fauxToolCall(tool, args)], { stopReason: "toolUse" }),
        fauxAssistantMessage([fauxText("Done.")]),
      ]);
      assert.equal((await session.ask("Calculate.", ctx)).status, "done");
      return session.results().at(-1).text;
    }
    const shown = await ask(revenue);
    assert.match(shown, /Shown inline/);
    const { card } = JSON.parse(shown.slice(shown.indexOf("{")));
    const state = args => ask({ card, ...args }, "intelligent_ui_state");
    assert.equal(JSON.parse(await state({})).values.price, 4.99);
    const changed = { ...revenue, title: "Revised" };
    assert.equal(JSON.parse(await state({ revision: 1, replace: changed })).revision, 2);
    assert.match(await state({ revision: 1, replace: revenue }), /revision/);
    await h.restart(ctx);
    assert.deepEqual(JSON.parse(await state({})).spec, changed);
    await state({ revision: 2, replace: ramp });
    assert.equal(JSON.parse(await state({ revision: 3, patch: explain })).revision, 4);
    assert.match(await state({ revision: 4, patch: [{ op: "remove", key: "length" }] }), /Unknown control/);
    const after = JSON.parse(await state({}));
    assert.equal(after.revision, 4);
    assert.equal(after.spec.body.length, 5);
    const second = await ask(revenue);
    const secondCard = JSON.parse(second.slice(second.indexOf("{"))).card;
    assert.notEqual(secondCard, card);
    assert.equal(JSON.parse(await state({ card: secondCard })).revision, 1);
    assert.deepEqual(JSON.parse(await state({})), after);

    const other = await testHarness(server, { plugins: [root] }, ctx);
    try {
      assert.match(await ask({ card }, "intelligent_ui_state", other), /Unknown card in this session/);
    } finally {
      await other.close(ctx);
    }
    assert.match(h.sections().get("intelligent_ui"), /intelligent_ui/);
    assert.match(await ask({ title: "Bad", body: [{ type: "metric", label: "Price", value: "missing" }] }),
      /Unknown control: missing/);
  } finally {
    try { await h?.close(ctx); } finally { await server.close(ctx); }
  }
});
