// The parsers over real-shaped inputs: powermetrics text, bl's JSON, the Codex rollout lines, the Codex sqlite rows,
// df, netstat, vm_stat, sysctl's swapusage and git's worktree porcelain.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	applyRolloutEvent,
	countPorcelain,
	emptySessionAccumulator,
	parseDf,
	parseGoalsJson,
	parseNetstatTotals,
	parsePowermetrics,
	parseQueueCount,
	parseQueuePreviews,
	parseRolloutLine,
	parseSwapUsage,
	parseTokenPlan,
	parseVmStat,
	parseWorktrees,
	previewOfPayload,
	RUNNING_FRESH_MS,
	summarizeSession,
	worktreeRow,
} from "../parsers.ts";

describe("parsePowermetrics", () => {
	const output = [
		"Machine model: Mac14,2",
		"Epoch: 12345678",
		"GPU HW active residency:  12.50% (1680 MHz: 12.5%)",
		"GPU idle residency:  87.50%",
		"GPU Power: 1500 mW",
	].join("\n");

	it("reads the active residency and the power", () => {
		assert.deepEqual(parsePowermetrics(output), { gpuActivePercent: 12.5, gpuPowerMw: 1500 });
	});

	it("answers null for what the sampler did not print", () => {
		assert.deepEqual(parsePowermetrics("GPU Power: 250 mW"), { gpuActivePercent: null, gpuPowerMw: 250 });
		assert.deepEqual(parsePowermetrics("GPU HW active residency: 0.00%"), { gpuActivePercent: 0, gpuPowerMw: null });
		assert.deepEqual(parsePowermetrics(""), { gpuActivePercent: null, gpuPowerMw: null });
	});
});

describe("parseTokenPlan", () => {
	it("reads bl's reply, tolerating a warning before the JSON", () => {
		const output =
			'Warning: a newer bl exists\n{"per1MonthPercentage":0.0601,"per1MonthResetTime":1800633600000,"hasQuotaData":true}\n';
		const reading = parseTokenPlan(output);
		assert.ok(reading !== null);
		assert.ok(Math.abs((reading.percent ?? 0) - 6.01) < 1e-9);
		assert.equal(reading.resetAt, 1800633600000);
		assert.equal(reading.hasQuotaData, true);
	});

	it("reads hasQuotaData false and a missing percentage", () => {
		const reading = parseTokenPlan('{"per1MonthPercentage":0,"per1MonthResetTime":123,"hasQuotaData":false}');
		assert.deepEqual(reading, { percent: 0, resetAt: 123, hasQuotaData: false });
		assert.deepEqual(parseTokenPlan('{"hasQuotaData":true}'), { percent: null, resetAt: null, hasQuotaData: true });
	});

	it("is null when there is no JSON object to read", () => {
		assert.equal(parseTokenPlan(""), null);
		assert.equal(parseTokenPlan("command failed"), null);
		assert.equal(parseTokenPlan("[1,2,3]"), null);
		assert.equal(parseTokenPlan("{not json}"), null);
	});
});

describe("parseDf", () => {
	const output = [
		"Filesystem     1024-blocks      Used Available Capacity iused      ifree %iused  Mounted on",
		"/dev/disk3s1s1   239362496  11980144  21478572    36%  453019  214785720    0%   /",
		"devfs                  205       205         0   100%     712          0  100%   /dev",
		"/dev/disk3s6     239362496   5243128  21478572    20%       5  214785720    0%   /System/Volumes/VM",
		"/dev/disk3s5     239362496 191361980  21478572    90% 2974486  214785720    1%   /System/Volumes/Data",
		"map auto_home            0         0         0   100%       0          0     -   /System/Volumes/Data/home",
		"/dev/disk4s1        676556    568668    107888    85%   37471 4294929808    0%   /Volumes/Pi Roam",
		"//server/share       1000       100       900    10%       0          0  100%   /Volumes/Share",
	].join("\n");

	it("keeps /, the data volume and device volumes, not the system's other mounts", () => {
		const rows = parseDf(output);
		assert.deepEqual(
			rows.map((row) => row.mount),
			["/", "/System/Volumes/Data", "/Volumes/Pi Roam"],
		);
	});

	it("takes the total as used plus available blocks and df's own percentage", () => {
		const root = parseDf(output)[0];
		assert.ok(root !== undefined);
		assert.equal(root.usedBytes, 11980144 * 1024);
		assert.equal(root.totalBytes, (11980144 + 21478572) * 1024);
		assert.equal(root.percent, 36);
	});

	it("is empty for output with no rows", () => {
		assert.deepEqual(parseDf(""), []);
	});
});

describe("parseNetstatTotals", () => {
	const output = [
		"Name       Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll",
		"lo0        16384 <Link#1>                        1000     0      10000     2000     0      20000     0",
		"lo0        16384 127           localhost          1000     0      10000     2000     0      20000     0",
		"en0        1500  <Link#6>    aa:bb:cc:dd:ee:ff   3000     0     300000     4000     0     400000     0",
		"en0        1500  192.168.1.5 192.168.1.10        3000     0     300000     4000     0     400000     0",
	].join("\n");

	it("counts each interface once (its rows repeat the counters) and sums Ibytes / Obytes", () => {
		assert.deepEqual(parseNetstatTotals(output), { rx: 310000, tx: 420000 });
	});

	it("is null when there are no interface rows", () => {
		assert.equal(parseNetstatTotals("Name Mtu Network Address Ipkts Ierrs Ibytes Opkts Oerrs Obytes Coll"), null);
		assert.equal(parseNetstatTotals(""), null);
	});
});

describe("memory parsers", () => {
	it("parseVmStat adds active, wired and compressor pages at the page size it prints", () => {
		const output = [
			"Mach Virtual Memory Statistics: (page size of 16384 bytes)",
			"Pages free:                               98980.",
			"Pages active:                            101889.",
			"Pages inactive:                          101888.",
			"Pages wired down:                        147248.",
			"Pages occupied by compressor:            195365.",
		].join("\n");
		const vm = parseVmStat(output);
		assert.ok(vm !== null);
		assert.equal(vm.pageSize, 16384);
		assert.equal(vm.usedBytes, (101889 + 147248 + 195365) * 16384);
		assert.equal(parseVmStat("Pages free: 100."), null);
	});

	it("parseSwapUsage reads total and used with their units", () => {
		assert.deepEqual(parseSwapUsage("total = 2048.00M  used = 1024.50M  free = 1023.50M  (encrypted)"), {
			totalBytes: 2048 * 1024 ** 2,
			usedBytes: 1024.5 * 1024 ** 2,
		});
		assert.deepEqual(parseSwapUsage("total = 0K  used = 0K"), { totalBytes: 0, usedBytes: 0 });
		assert.deepEqual(parseSwapUsage("vm.swapusage: total = 2048.00G used = 1.00G"), {
			totalBytes: 2048 * 1024 ** 3,
			usedBytes: 1024 ** 3,
		});
		assert.equal(parseSwapUsage("total = 2P  used = 1P"), null, "a unit it does not know");
		assert.equal(parseSwapUsage("vm.swapusage: total = 0"), null);
	});
});

describe("git worktree porcelain", () => {
	const output = [
		"worktree /Users/me/project",
		"HEAD 0123456789abcdef0123456789abcdef01234567",
		"branch refs/heads/main",
		"",
		"worktree /Users/me/project-wt",
		"HEAD fedcba9876543210fedcba9876543210fedcba98",
		"detached",
		"",
		"worktree /Users/me/bare",
		"bare",
		"",
	].join("\n");

	it("reads each worktree's path, branch and short HEAD", () => {
		assert.deepEqual(parseWorktrees(output), [
			{ path: "/Users/me/project", branch: "main", head: "0123456" },
			{ path: "/Users/me/project-wt", branch: "", head: "fedcba9" },
			{ path: "/Users/me/bare", branch: "", head: "" },
		]);
	});

	it("countPorcelain counts listed paths, not blank lines", () => {
		assert.equal(countPorcelain(" M a.ts\n?? b.ts\n"), 2);
		assert.equal(countPorcelain(""), 0);
	});

	it("worktreeRow carries the project and the dirty count (null when it was not checked)", () => {
		const entry = { path: "/Users/me/project", branch: "main", head: "0123456" };
		assert.deepEqual(worktreeRow("/Users/me/project", entry, 3), {
			project: "/Users/me/project",
			path: "/Users/me/project",
			branch: "main",
			head: "0123456",
			dirty: 3,
		});
		assert.equal(worktreeRow("/Users/me/project", entry, null).dirty, null);
	});
});

describe("Codex sqlite rows", () => {
	it("parseGoalsJson keeps known statuses and drops rows without ids or with an unknown status", () => {
		const rows = [
			{
				thread_id: "t1",
				goal_id: "g1",
				objective: "做完监控页面",
				status: "active",
				token_budget: 20000,
				tokens_used: 5000,
				time_used_seconds: 120,
				created_at_ms: 1000,
				updated_at_ms: 2000,
			},
			{
				thread_id: "t2",
				goal_id: "g2",
				objective: "无预算",
				status: "blocked",
				token_budget: null,
				tokens_used: 0,
				time_used_seconds: 0,
				created_at_ms: 1000,
				updated_at_ms: 3000,
			},
			{ thread_id: "t3", goal_id: "g3", objective: "x", status: "mystery" },
			{ thread_id: "", goal_id: "", objective: "无 id", status: "paused" },
		];
		assert.deepEqual(parseGoalsJson(JSON.stringify(rows)), [
			{
				threadId: "t1",
				goalId: "g1",
				objective: "做完监控页面",
				status: "active",
				tokenBudget: 20000,
				tokensUsed: 5000,
				timeUsedSeconds: 120,
				createdAtMs: 1000,
				updatedAtMs: 2000,
			},
			{
				threadId: "t2",
				goalId: "g2",
				objective: "无预算",
				status: "blocked",
				tokenBudget: null,
				tokensUsed: 0,
				timeUsedSeconds: 0,
				createdAtMs: 1000,
				updatedAtMs: 3000,
			},
		]);
		assert.deepEqual(parseGoalsJson(""), []);
		assert.deepEqual(parseGoalsJson("not json"), []);
	});

	it("reads the queue's count and previews", () => {
		assert.equal(parseQueueCount('[{"n":2}]'), 2);
		assert.equal(parseQueueCount(""), 0);
		const previews = parseQueuePreviews(
			JSON.stringify([
				{
					payload_json: JSON.stringify({
						UserInput: { content: [{ type: "text", text: "第一件事\n  接着做" }] },
					}),
				},
				{ payload_json: "{}" },
				{ payload_json: JSON.stringify({ UserInput: { content: [{ type: "text", text: "x".repeat(100) }] } }) },
			]),
		);
		assert.equal(previews.length, 2);
		assert.equal(previews[0], "第一件事 接着做");
		assert.equal(previews[1], `${"x".repeat(80)}…`);
		assert.equal(previewOfPayload(JSON.stringify({ payload: [{ type: "text", text: "深藏的文字" }] })), "深藏的文字");
	});
});

describe("Codex rollout lines", () => {
	const meta = JSON.stringify({
		timestamp: "2026-12-23T03:50:46.644Z",
		type: "session_meta",
		payload: {
			session_id: "01a2a105-df73-74f0-9563-9878e0fd9fc7",
			cwd: "/Users/csb/project",
			originator: "codex_exec",
			cli_version: "0.179.0",
			model_provider: "magpie",
			timestamp: "2026-12-23T03:50:46.429Z",
		},
	});
	const tokenRecord = JSON.stringify({
		timestamp: "2026-12-23T03:50:48.565Z",
		type: "token_usage_record",
		payload: {
			model: "deepseek-v4.1-flash",
			usage: { input_tokens: 100, cached_input_tokens: 10, output_tokens: 20, total_tokens: 120 },
			thread_token_usage: {
				input_tokens: 18225,
				cached_input_tokens: 13312,
				output_tokens: 213,
				total_tokens: 18438,
			},
		},
	});
	const tokenCount = JSON.stringify({
		timestamp: "2026-12-23T03:50:49.000Z",
		type: "event_msg",
		payload: {
			type: "token_count",
			info: {
				total_token_usage: {
					input_tokens: 20000,
					cached_input_tokens: 14000,
					output_tokens: 300,
					total_tokens: 20300,
				},
			},
		},
	});
	const planCall = JSON.stringify({
		timestamp: "2026-12-23T03:51:00.000Z",
		type: "response_item",
		payload: {
			type: "function_call",
			name: "update_plan",
			arguments: JSON.stringify({
				plan: [
					{ step: "读源码", status: "completed" },
					{ step: "写测试", status: "in_progress" },
					{ step: "跑验收", status: "pending" },
				],
			}),
		},
	});
	const planItem = JSON.stringify({
		timestamp: "2026-12-23T03:51:01.000Z",
		type: "response_item",
		payload: {
			type: "function_call",
			name: "update_plan",
			arguments: JSON.stringify({ plan: { item: { step: "跑验收", status: "completed" } } }),
		},
	});
	const taskStarted = JSON.stringify({
		timestamp: "2026-12-23T03:52:00.000Z",
		type: "event_msg",
		payload: { type: "task_started", started_at: 1797990700 },
	});
	const taskComplete = JSON.stringify({
		timestamp: "2026-12-23T03:53:00.000Z",
		type: "event_msg",
		payload: {
			type: "task_complete",
			started_at: 1797990700,
			completed_at: 1797990705,
			duration_ms: 4821,
			error: { message: "rate limited" },
		},
	});
	const taskAborted = JSON.stringify({
		timestamp: "2026-12-23T03:54:00.000Z",
		type: "event_msg",
		payload: { type: "turn_aborted", started_at: 1797990710, completed_at: 1797990712 },
	});

	it("reads session_meta", () => {
		const event = parseRolloutLine(meta);
		assert.ok(event !== null);
		assert.equal(event.kind, "meta");
		if (event.kind !== "meta") return;
		assert.equal(event.sessionId, "01a2a105-df73-74f0-9563-9878e0fd9fc7");
		assert.equal(event.cwd, "/Users/csb/project");
		assert.equal(event.originator, "codex_exec");
		assert.equal(event.modelProvider, "magpie");
		assert.equal(event.cliVersion, "0.179.0");
		assert.equal(event.time, Date.parse("2026-12-23T03:50:46.644Z"));
	});

	it("reads the thread's cumulative tokens from token_usage_record (not the single turn's)", () => {
		const event = parseRolloutLine(tokenRecord);
		assert.deepEqual(event, {
			kind: "tokens",
			model: "deepseek-v4.1-flash",
			input: 18225,
			output: 213,
			cached: 13312,
			total: 18438,
		});
	});

	it("reads token_count's total_token_usage", () => {
		assert.deepEqual(parseRolloutLine(tokenCount), {
			kind: "tokens",
			model: "",
			input: 20000,
			output: 300,
			cached: 14000,
			total: 20300,
		});
	});

	it("reads update_plan's step list and a single step's update", () => {
		assert.deepEqual(parseRolloutLine(planCall), {
			kind: "plan",
			steps: [
				{ step: "读源码", status: "completed" },
				{ step: "写测试", status: "in_progress" },
				{ step: "跑验收", status: "pending" },
			],
		});
		assert.deepEqual(parseRolloutLine(planItem), { kind: "planItem", step: "跑验收", status: "completed" });
	});

	it("reads task_started, task_complete and turn_aborted with their seconds as milliseconds", () => {
		assert.deepEqual(parseRolloutLine(taskStarted), { kind: "taskStarted", at: 1797990700_000 });
		assert.deepEqual(parseRolloutLine(taskComplete), {
			kind: "taskComplete",
			at: 1797990705_000,
			durationMs: 4821,
			error: "rate limited",
		});
		assert.deepEqual(parseRolloutLine(taskAborted), { kind: "taskAborted", at: 1797990712_000, durationMs: 2000 });
	});

	it("is null for blank lines, bad JSON and events the dashboard does not read", () => {
		assert.equal(parseRolloutLine(""), null);
		assert.equal(parseRolloutLine("{oops"), null);
		assert.equal(parseRolloutLine('{"type":"response_item","payload":{"type":"message"}}'), null);
		assert.equal(parseRolloutLine('{"type":"event_msg","payload":{"type":"agent_message"}}'), null);
	});

	it("folds events into one session and calls a fresh running file running", () => {
		const acc = emptySessionAccumulator();
		for (const line of [meta, tokenRecord, planCall, planItem, taskStarted]) {
			const event = parseRolloutLine(line);
			assert.ok(event !== null);
			applyRolloutEvent(acc, event);
		}
		const now = 1797990899_000;
		const fresh = summarizeSession(acc, "fallback", now, now - 1000);
		assert.equal(fresh.sessionId, "01a2a105-df73-74f0-9563-9878e0fd9fc7");
		assert.equal(fresh.cwd, "/Users/csb/project");
		assert.equal(fresh.originator, "codex_exec");
		assert.equal(fresh.model, "deepseek-v4.1-flash");
		assert.equal(fresh.inputTokens, 18225);
		assert.equal(fresh.outputTokens, 213);
		assert.equal(fresh.cachedTokens, 13312);
		assert.equal(fresh.totalTokens, 18438);
		assert.equal(fresh.state, "running");
		assert.equal(fresh.durationMs, now - 1797990700_000);
		assert.equal(fresh.failed, false);
		assert.deepEqual(fresh.plan, [
			{ step: "读源码", status: "completed" },
			{ step: "写测试", status: "in_progress" },
			{ step: "跑验收", status: "completed" },
		]);

		// Same events, a file not touched since: a writer that died mid-task is "unknown", not running.
		const stale = summarizeSession(acc, "fallback", now, now - RUNNING_FRESH_MS - 1);
		assert.equal(stale.state, "unknown");
		assert.equal(stale.durationMs, null);
	});

	it("folds a failed completion and an abort", () => {
		const acc = emptySessionAccumulator();
		const started = parseRolloutLine(taskStarted);
		const complete = parseRolloutLine(taskComplete);
		assert.ok(started !== null && complete !== null);
		applyRolloutEvent(acc, started);
		applyRolloutEvent(acc, complete);
		const done = summarizeSession(acc, "fallback", 1797990899_000, 1797990899_000);
		assert.equal(done.state, "idle");
		assert.equal(done.failed, true);
		assert.equal(done.durationMs, 4821);

		const aborted = parseRolloutLine(taskAborted);
		assert.ok(aborted !== null);
		applyRolloutEvent(acc, aborted);
		const after = summarizeSession(acc, "fallback", 1797990899_000, 1797990899_000);
		assert.equal(after.state, "aborted");
		assert.equal(after.failed, false);
		assert.equal(after.durationMs, 2000);
	});
});
