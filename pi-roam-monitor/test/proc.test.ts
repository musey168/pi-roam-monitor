// A failed sample's reason: `bl`'s JSON error comes before the Node warnings stderr carries in front of it.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isExpiredConsoleSession, stderrDetail, withConsoleRenewal } from "../proc.ts";

const NODE_WARNING = [
	"(node:71289) [UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental, expect them to change at any time.",
	"(Use `node --trace-warnings ...` to show where the warning was created)",
].join("\n");

describe("stderrDetail", () => {
	it("reads bl's JSON error message and hint past Node's experimental warning", () => {
		const stderr = [
			NODE_WARNING,
			'{"error":{"code":3,"message":"Console session is not logged in or has expired.","hint":"Run `bl auth login --oauth`."}}',
		].join("\n");
		assert.equal(
			stderrDetail(stderr),
			"Console session is not logged in or has expired.（Run `bl auth login --oauth`.）",
		);
	});

	it("keeps a JSON error message without a hint as is", () => {
		const stderr = '{"error":{"code":3,"message":"No console access token found."}}';
		assert.equal(stderrDetail(stderr), "No console access token found.");
	});

	it("skips Node warnings and bl's JSON warnings when no error object is there", () => {
		const stderr = [
			NODE_WARNING,
			'{"warning":{"message":"Update available: 2.25.0 → 2.27.0.","code":"UPDATE_AVAILABLE"}}',
			"bl: something else went wrong",
		].join("\n");
		assert.equal(stderrDetail(stderr), "bl: something else went wrong");
	});

	it("falls back to the first plain stderr line when there is no JSON error", () => {
		assert.equal(stderrDetail(`${NODE_WARNING}\nusage: bl usage token-plan\n`), "usage: bl usage token-plan");
	});

	it("is null when stderr holds only warnings or nothing", () => {
		assert.equal(stderrDetail(""), null);
		assert.equal(stderrDetail(`${NODE_WARNING}\n{"warning":{"message":"Update available"}}\n`), null);
	});
});

const EXPIRED = "Console session is not logged in or has expired.（请重新执行命令，下次请求前将尝试续期控制台会话。）";

describe("isExpiredConsoleSession", () => {
	it("recognises bl's expired Console session error, with or without its hint", () => {
		assert.equal(isExpiredConsoleSession("Console session is not logged in or has expired."), true);
		assert.equal(isExpiredConsoleSession(EXPIRED), true);
	});
	it("does not take other failures for it", () => {
		assert.equal(isExpiredConsoleSession("No console access token found."), false);
		assert.equal(isExpiredConsoleSession("bl 超时（20000 ms）"), false);
	});
});

describe("withConsoleRenewal", () => {
	it("runs the sample once more when the Console session expired; the next bl call renews it", async () => {
		let calls = 0;
		const reading = await withConsoleRenewal(async () => {
			calls += 1;
			if (calls === 1) throw new Error(EXPIRED);
			return "renewed";
		});
		assert.equal(reading, "renewed");
		assert.equal(calls, 2);
	});

	it("does not retry any other failure", async () => {
		let calls = 0;
		await assert.rejects(
			withConsoleRenewal(async () => {
				calls += 1;
				throw new Error("Unable to parse bl's output");
			}),
			/Unable to parse/,
		);
		assert.equal(calls, 1);
	});

	it("throws the retry's own failure when renewal failed too", async () => {
		let calls = 0;
		await assert.rejects(
			withConsoleRenewal(async () => {
				calls += 1;
				throw new Error(EXPIRED);
			}),
			/Console session is not logged in/,
		);
		assert.equal(calls, 2);
	});
});
