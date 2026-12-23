import test from "node:test";
import assert from "node:assert/strict";
import { describePull } from "../pr-gh.ts";

const path = "owner/repo/pull/17";
function fixture(stdout, exitCode = 0) {
  return { home: "/home", env: { async exec(args, options, ctx) {
    assert.deepEqual(args, ["gh", "pr", "view", `https://github.com/${path}`, "--json", "title,state,isDraft"]);
    assert.equal(options.cwd, "/home");
    options.onOutput("diagnostics", ctx, { stream: "stderr" });
    for (const text of [stdout.slice(0, 8), stdout.slice(8)]) options.onOutput(text, ctx, { stream: "stdout" });
    return { ok: true, value: { exitCode } };
  } } };
}
test("read-only argv lookup returns only a bounded title and state, including draft PRs", async () => {
  for (const state of ["OPEN", "MERGED", "CLOSED", "DRAFT"]) {
    const response = JSON.stringify({ title: "Example", other: 22, state: state === "DRAFT" ? "OPEN" : state, isDraft: state === "DRAFT" });
    assert.deepEqual(await describePull(fixture(response), path, {}), { title: "Example", state });
  }
});

test("unavailable, invalid or malformed responses fall back to a link", async () => {
  for (const response of ["", "{}", "x".repeat(9000), '{"state":"PRIVATE","title":"name"}']) {
    assert.equal(await describePull(fixture(response), path, {}), null);
  }
  assert.equal(await describePull(fixture('{"state":"OPEN","title":"name"}', 1), path, {}), null);
  assert.equal(await describePull({}, "not a path", {}), null);
});
