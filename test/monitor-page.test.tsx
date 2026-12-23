// The monitor page on page stand-ins (`/v1/testing/page`): the three sections draw from the Monitor's three snapshots
// with no real system data, the top bar reads the worst level, and a live change of a snapshot redraws the page.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
	type PageStandIns,
	pageStandIns,
	type StandIn,
	type StandInValue,
	standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import { homePath, PageView, usePageView } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { type CodexSnapshot, type LocalSnapshot, Monitor, MonitorApp, type TokenPlanSnapshot } from "../contract.ts";
import monitorWeb from "../web.tsx";

/** The page: what its address shows, drawn by the page host. */
function Page() {
	return <PageView current page={usePageView()} />;
}

const NOW = new Date(2026, 11, 23, 14, 5, 9).getTime();
const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

function localFixture(): LocalSnapshot {
	return {
		updatedAt: NOW,
		error: null,
		hostname: "test-mac",
		osVersion: "26.2",
		uptimeSeconds: 90_061,
		lanIps: ["192.168.1.50"],
		cpuCores: 10,
		cpuPercent: 42.5,
		load1: 1.25,
		load5: 0.5,
		load15: 0.25,
		memUsedBytes: 6 * GIB,
		memTotalBytes: 16 * GIB,
		memPercent: 37.5,
		swapUsedBytes: 1 * GIB,
		swapTotalBytes: 2 * GIB,
		disks: [{ mount: "/", usedBytes: 100 * GIB, totalBytes: 200 * GIB, percent: 50 }],
		netRxBps: 1.5 * MIB,
		netTxBps: 256 * 1024,
		gpuActivePercent: 12.5,
		gpuPowerMw: 1500,
		health: "ok",
		cpuHistory: [10, 20, 30],
		memHistory: [40, 50, 60],
	};
}

function codexFixture(): CodexSnapshot {
	return {
		updatedAt: NOW,
		error: null,
		summary: {
			todaySessions: 3,
			todayInputTokens: 12_000,
			todayOutputTokens: 3_000,
			todayCachedTokens: 2_000,
			blockedGoals: 1,
			failedSessions: 1,
			runningSessions: 2,
		},
		goals: [
			{
				threadId: "t1",
				goalId: "g1",
				objective: "整理监控数据",
				status: "active",
				tokenBudget: 20_000,
				tokensUsed: 5_000,
				timeUsedSeconds: 120,
				createdAtMs: NOW,
				updatedAtMs: NOW,
			},
			{
				threadId: "t2",
				goalId: "g2",
				objective: "发布新版本",
				status: "blocked",
				tokenBudget: null,
				tokensUsed: 800,
				timeUsedSeconds: 3_600,
				createdAtMs: NOW,
				updatedAtMs: NOW,
			},
			{
				threadId: "t3",
				goalId: "g3",
				objective: "写测试",
				status: "complete",
				tokenBudget: 10_000,
				tokensUsed: 10_000,
				timeUsedSeconds: 600,
				createdAtMs: NOW,
				updatedAtMs: NOW,
			},
		],
		queue: { count: 2, previews: ["第一条待办", "第二条待办"] },
		sessions: [
			{
				sessionId: "s1",
				time: NOW,
				lastActivity: NOW,
				cwd: "/Users/test/project",
				originator: "codex-tui",
				model: "test-model",
				inputTokens: 1_000,
				outputTokens: 200,
				cachedTokens: 300,
				totalTokens: 1_200,
				state: "running",
				durationMs: 5_000,
				failed: false,
				plan: [
					{ step: "第一步", status: "completed" },
					{ step: "第二步", status: "in_progress" },
				],
			},
			{
				sessionId: "s2",
				time: NOW - 100_000,
				lastActivity: NOW - 100_000,
				cwd: "/Users/test/other",
				originator: "codex_exec",
				model: "",
				inputTokens: 0,
				outputTokens: 0,
				cachedTokens: 0,
				totalTokens: 0,
				state: "idle",
				durationMs: null,
				failed: true,
				plan: [],
			},
		],
		worktrees: [
			{ project: "project", path: "/Users/test/project", branch: "main", head: "abc1234", dirty: 0 },
			{ project: "project", path: "/Users/test/project-wt", branch: "", head: "def5678", dirty: 3 },
		],
	};
}

function tokenPlanFixture(): TokenPlanSnapshot {
	return { updatedAt: NOW, error: null, percent: 6.2, resetAt: NOW, hasQuotaData: true };
}

let page: PageStandIns;
let local: StandInValue<LocalSnapshot>;
let codex: StandInValue<CodexSnapshot>;
let tokenPlan: StandInValue<TokenPlanSnapshot>;

beforeEach(async () => {
	local = standInValue(localFixture());
	codex = standInValue(codexFixture());
	tokenPlan = standInValue(tokenPlanFixture());
	const monitor: StandIn = {
		serve: (host) => {
			host.serve(
				Monitor,
				(_params, _principal, _admitted, self) => ({
					local: local.watch(self),
					codex: codex.watch(self),
					tokenPlan: tokenPlan.watch(self),
				}),
				{ admit: () => constant(allow({})) },
			);
		},
	};
	page = await pageStandIns(
		{
			facets: [{ name: "musey.monitor", facet: monitorWeb }],
			serve: [monitor],
			builtIns: ["things"],
			address: homePath([], MonitorApp),
		},
		context,
	);
	page.render(<Page />);
});
afterEach(() => page.close(context));

it("draws the health bar and all three sections from the three snapshots", async () => {
	await page.screen.findByText("本机");
	await page.screen.findByText("Codex 作业与任务");
	await page.screen.findByText("阿里云 Token Plan");

	const health = document.querySelector("[data-overall-health]");
	assert.equal(health?.getAttribute("data-overall-health"), "ok");
	assert.ok(document.body.textContent?.includes("正常"));

	const text = document.body.textContent ?? "";
	assert.ok(text.includes("test-mac"));
	assert.ok(text.includes("26.2"));
	assert.ok(text.includes("1 天 1 小时"));
	assert.ok(text.includes("10 核 · 使用率 42.5%"));
	assert.ok(text.includes("6.0 GB / 16.0 GB · 37.5%"));
	assert.ok(text.includes("1.25 / 0.50 / 0.25"));
	assert.ok(text.includes("下行 1.5 MB/s · 上行 256 KB/s"));
	assert.ok(text.includes("活跃 12.5% · 功耗 1500 mW"));
	assert.equal(document.querySelectorAll("[data-monitor-trend] polyline").length, 2);

	await page.screen.findByText("整理监控数据");
	assert.ok(text.includes("5.0K / 20.0K"));
	assert.ok(text.includes("800（无预算）"));
	const blocked = document.querySelector('[data-goal-status="blocked"]');
	assert.ok(blocked !== null);
	assert.ok(blocked.className.split(" ").includes("goalAbnormal"));
	assert.ok(text.includes("2 条"));
	assert.ok(text.includes("第一条待办"));

	const running = document.querySelector('[data-session-state="running"]');
	assert.ok(running !== null);
	assert.ok(running.textContent?.includes("/Users/test/project"));
	assert.ok(running.textContent?.includes("运行中"));
	assert.ok(running.textContent?.includes("耗时 5 秒"));
	assert.ok(running.textContent?.includes("计划 1/2"));
	const failed = document.querySelector('[data-session-state="idle"]');
	assert.ok(failed !== null);
	assert.ok(failed.textContent?.includes("失败"));

	assert.ok(text.includes("/Users/test/project-wt"));
	assert.ok(text.includes("3 个改动"));
	assert.ok(text.includes("游离 HEAD"));
	assert.ok([...document.querySelectorAll("div")].some((element) => element.textContent === "project"));
	assert.ok(text.includes("6.2%"));
	assert.equal(document.querySelector("[data-token-plan-percent]")?.getAttribute("data-token-plan-percent"), "6.2");
	assert.equal(document.querySelectorAll("[data-monitor-section]").length, 3);
	assert.deepEqual(page.errors, []);
});

it("follows live changes: a critical reading and a failed sample reach the top bar and the panel", async () => {
	local.set({ ...localFixture(), cpuPercent: 96, health: "critical", error: "采样失败" });
	await waitFor(() => {
		assert.equal(document.querySelector("[data-overall-health]")?.getAttribute("data-overall-health"), "critical");
	});
	const text = document.body.textContent ?? "";
	assert.ok(text.includes("严重"));
	assert.ok(text.includes("数据过期：采样失败"));

	tokenPlan.set({ ...tokenPlanFixture(), percent: 96.5 });
	await waitFor(() => {
		assert.ok(document.body.textContent?.includes("96.5%"));
	});
	assert.deepEqual(page.errors, []);
});

it("uses Pi's zh-Hans catalog without translation fallback errors", async () => {
	await page.close(context);
	page = await pageStandIns(
		{
			facets: [{ name: "musey.monitor", facet: monitorWeb }],
			serve: [
				{
					serve: (host) => {
						host.serve(
							Monitor,
							(_params, _principal, _admitted, self) => ({
								local: local.watch(self),
								codex: codex.watch(self),
								tokenPlan: tokenPlan.watch(self),
							}),
							{ admit: () => constant(allow({})) },
						);
					},
				},
			],
			builtIns: ["things"],
			address: homePath([], MonitorApp),
			language: "zh-Hans",
		},
		context,
	);
	page.render(<Page />);
	await page.screen.findByText("本机");
	assert.ok(document.body.textContent?.includes("工作树"));
	assert.ok(document.body.textContent?.includes("Codex 作业与任务"));
	assert.deepEqual(page.errors, []);
});

describe("without a Monitor served", () => {
	it("shows the sampling line and reports nothing", async () => {
		const bare = await pageStandIns(
			{
				facets: [{ name: "musey.monitor", facet: monitorWeb }],
				builtIns: ["things"],
				address: homePath([], MonitorApp),
			},
			context,
		);
		bare.render(<Page />);
		await bare.screen.findByText("正在采集…");
		assert.deepEqual(bare.errors, []);
		await bare.close(context);
	});
});
