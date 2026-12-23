import assert from "node:assert/strict";
import test from "node:test";
import { SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { PullFeed, SessionPulls } from "../pr-contract.ts";
import { servePulls } from "../pr-server.ts";

// Exercise the actual registered admissions with synthetic identities, no session or database.
const admissions = new Map();
servePulls({ serve(type, _factory, options) { if (options) admissions.set(type, options.admit); } });
const worker = { kind: "worker", session: "worker-session" };
const person = { kind: "person", person: "reader", name: "Reader" };
const session = "other-session";

test("reports have no user-supplied session; the worker identity scopes the write", () => {
  const admit = admissions.get(PullFeed);
  assert.equal(admit({}, person).value.kind, "deny");
  assert.deepEqual(admit({ session }, worker).value, { kind: "allow", value: { session: worker.session } });
});

test("only the current reader, and only while they have Read", () => {
  const admit = admissions.get(SessionPulls);
  assert.equal(admit({ session }, worker).value.kind, "deny");
  let grant = null;
  const self = {
    get(type, params) {
      assert.equal(type, SessionAccess);
      assert.deepEqual(params, { session, callerKey: "person:reader" });
      return { answer: { get value() { return grant; } } };
    },
    derive([source], fn) { return { get value() { return fn([source.value]); } }; },
  };
  const result = admit({ session, callerKey: "person:other" }, person, self);
  assert.equal(result.value.kind, "deny");
  grant = { ticks: ["read"] };
  assert.equal(result.value.kind, "allow");
  grant = { ticks: [] };
  assert.equal(result.value.kind, "deny");
});
