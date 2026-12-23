import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx, MyMarks, SelectionList, until } from "@earendil-works/pi-roam/v1";
import { TEST_MODEL_PROVIDER, owner, testHarness, testServer, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText } from "@earendil-works/pi-roam/v1/worker";
import { SessionPulls } from "../pr-contract.ts";
import { disposition, lists, seen } from "../plugin.ts";

const root = fileURLToPath(new URL("../", import.meta.url));

test("real worker reports canonical links; personal marks move the row and a new answer resurfaces it", async () => {
  const server = await testServer({ plugins: [root, TEST_MODEL_PROVIDER] }, ctx);
  let h;
  try {
    h = await testHarness(server, { plugins: [root] }, ctx);
    const store = await thingsStore(server.host, ctx);
    const client = await server.client(await owner(server, ctx), ctx);
    await client.root(async c => {
      const session = h.session;
      const pr = await c.get(SessionPulls, { session });
      const marks = await c.get(MyMarks, {});
      const list = async key => (await c.get(SelectionList, { screen: "test.threads", selection: lists[key].name, workspace: store.pi }, { follow: ["list"] })).list;
      const inbox = await list("inbox");
      const settled = await list("settled");
      const changed = await list("changed");
      const find = rows => rows.rows.find(row => row.row === session);
      const write = (mark, value) => marks.set({ workspace: session, row: session, mark: mark.name, value }, c);
      assert.ok(find(inbox.value));
      await write(seen, find(inbox.value).touchedAt);
      await write(disposition, "settled");
      await until(settled, rows => !!find(rows), c);
      assert.equal(find(inbox.value), undefined);
      assert.equal(find(changed.value), undefined);
      h.respond([fauxAssistantMessage([fauxText("Answer")])]);
      assert.equal((await h.ask("Check https://github.com/example/project/pull/17?query=something", ctx)).status, "done");
      // testHarness uses a fixture for session settings, not the production row-facts publisher.
      const { row, kind, touchedAt } = find(settled.value);
      await store.setFacts({ row, kind, touchedAt: touchedAt + 1 }, ctx);
      await until(changed, rows => !!find(rows), c);
      await until(pr.paths, paths => paths.length > 0, c);
      assert.deepEqual(pr.paths.value, ["example/project/pull/17"]);
      await write(disposition, "active");
      await until(inbox, rows => !!find(rows), c);
      const working = await list("working");
      await store.setFacts({ row, kind, attention: "working" }, ctx);
      await until(working, rows => !!find(rows), c);
      await store.setFacts({ row, kind, attention: "failed" }, ctx);
      await until(inbox, rows => find(rows)?.attention === "failed", c);
    }, ctx);
  } finally {
    try { await h?.close(ctx); } finally { await server.close(ctx); }
  }
});
