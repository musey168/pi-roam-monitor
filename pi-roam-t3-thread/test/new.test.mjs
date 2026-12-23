import test from "node:test";
import assert from "node:assert/strict";
import { creationEvidence, direct } from "../new-policy.ts";

function locate(changes = {}) {
  return {
    kind: "ready", placement: "people", through: null,
    row: {
      party: { kind: "person", person: "me" }, rowHere: true, owner: false,
      from: null, by: { kind: "system", as: "maker" }, ...changes,
    },
  };
}

test("only a local system maker role identifies an ordinary user's session", () => {
  assert.equal(creationEvidence(locate(), "me"), "mine");
  for (const changes of [
    { from: "project" }, { rowHere: false }, { party: { kind: "agent", session: "other" } },
    { by: { kind: "person", person: "owner" } }, { party: { kind: "person", person: "another" } },
  ]) assert.equal(creationEvidence(locate(changes), "me"), "skip");
  assert.equal(creationEvidence({ kind: "denied" }, "me"), "skip");
  assert.equal(creationEvidence({ ...locate(), through: "friends" }, "me"), "skip");
});

test("global owner access is not creation evidence; local roles need a fixed-agent check", () => {
  const owner = { owner: true, from: "global", by: { kind: "system", as: "owner" } };
  assert.equal(creationEvidence(locate({ ...owner, rowHere: false }), "me"), "skip");
  assert.equal(creationEvidence(locate(owner), "me"), "check-agent");
  assert.equal(direct(locate(owner).row, "me"), true);
  assert.equal(direct(locate(owner).row, "other"), false);
  assert.equal(direct(locate({ ...owner, rowHere: false }).row, "me"), false);
});
