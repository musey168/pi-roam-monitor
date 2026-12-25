// The monitor pane on page stand-ins (`/v1/testing/page`): the side entry's content draws from the Monitor's four
// snapshots with no real system data, the top bar reads the worst level, controls send queries, and a live change of a
// snapshot redraws it.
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
import { Apps, MonitoringIcon, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { type SessionPart, SessionParts } from "@earendil-works/pi-roam/v1/web/transcript";
import { waitFor } from "@testing-library/dom";
import {
	type DiskSnapshot,
	type LocalSnapshot,
	Monitor,
	type TokenPlanSnapshot,
	type UsageQuery,
	type UsageStatsSnapshot,
} from "../contract.ts";
import { MonitorPaneView } from "../monitor-pane.tsx";
import monitorWeb from "../web.tsx";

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

function diskFixture(): DiskSnapshot {
	return {
		updatedAt: NOW,
		error: null,
		name: "Macintosh HD",
		totalBytes: 245_107_195_904,
		usedBytes: 181_790_986_240,
		freeBytes: 63_316_209_664,
		categories: [
			{ key: "documents", bytes: 56_257_056_768 },
			{ key: "applications", bytes: 17_344_594_688 },
			{ key: "developer", bytes: 6_907_604_992 },
			{ key: "trash", bytes: 0 },
			{ key: "systemData", bytes: 79_632_743_104 },
			{ key: "macos", bytes: 21_647_986_688 },
		],
	};
}

function tokenPlanFixture(): TokenPlanSnapshot {
	return {
		updatedAt: NOW,
		error: null,
		percent: 6.2,
		resetAt: new Date(2027, 0, 23, 0, 0).getTime(),
		hasQuotaData: true,
	};
}

function defaultQuery(): UsageQuery {
	return { range: "7d", customStart: "", customEnd: "", granularity: "day", models: [] };
}

function usageFixture(): UsageStatsSnapshot {
	return {
		updatedAt: NOW,
		error: null,
		query: defaultQuery(),
		totalTokens: 4_684_042_000,
		inputTokens: 4_665_495_140,
		cachedTokens: 4_558_720_000,
		outputTokens: 18_586_126,
		imageTokens: 21_652_975,
		cacheHitPercent: 97.7,
		callCount: 1000,
		callSuccessCount: 973,
		callFailedCount: 27,
		callSuccessPercent: 97.3,
		avgCallDurationMs: 4380,
		buckets: [
			{
				at: new Date(2026, 11, 22).getTime(),
				cachedTokens: 997_613_184,
				uncachedTokens: 20_449_550,
				outputTokens: 3_918_702,
				totalTokens: 1_021_981_436,
			},
			{
				at: new Date(2026, 11, 23).getTime(),
				cachedTokens: 2_235_421_760,
				uncachedTokens: 49_336_000,
				outputTokens: 6_807_014,
				totalTokens: 2_291_159_848,
			},
		],
		models: [
			{ id: "auto", name: "自动" },
			{ id: "qwen4-max", name: "Qwen4-Max" },
		],
		subscription: {
			plan: "pro",
			status: "VALID",
			expiresAt: new Date(2027, 0, 23, 0, 0).getTime(),
			remainingDays: 28,
			autoRenew: false,
		},
		toolHours: [
			{
				hour: "14:00",
				total: 27,
				counts: [
					{ tool: "code_interpreter_count", count: 0 },
					{ tool: "i2i_search_count", count: 0 },
					{ tool: "t2i_search_count", count: 0 },
					{ tool: "web_extractor_count", count: 3 },
					{ tool: "web_search_count", count: 24 },
				],
			},
			{
				hour: "15:00",
				total: 1,
				counts: [
					{ tool: "code_interpreter_count", count: 0 },
					{ tool: "i2i_search_count", count: 0 },
					{ tool: "t2i_search_count", count: 0 },
					{ tool: "web_extractor_count", count: 1 },
					{ tool: "web_search_count", count: 0 },
				],
			},
		],
		toolTotal: 28,
	};
}

let page: PageStandIns;
let local: StandInValue<LocalSnapshot>;
let disk: StandInValue<DiskSnapshot>;
let tokenPlan: StandInValue<TokenPlanSnapshot>;
let usage: StandInValue<UsageStatsSnapshot>;
let queries: UsageQuery[];
let refreshes: number;

function monitorStandIn(): StandIn {
	return {
		serve: (host) => {
			host.serve(
				Monitor,
				(_params, _principal, _admitted, self) => ({
					local: local.watch(self),
					disk: disk.watch(self),
					tokenPlan: tokenPlan.watch(self),
					usage: usage.watch(self),
					setUsageQuery: async (query: UsageQuery) => {
						queries.push(query);
						usage.set({ ...usage.value, query });
						return null;
					},
					refresh: async () => {
						refreshes += 1;
						return null;
					},
				}),
				{ admit: () => constant(allow({})) },
			);
		},
	};
}

beforeEach(async () => {
	local = standInValue(localFixture());
	disk = standInValue(diskFixture());
	tokenPlan = standInValue(tokenPlanFixture());
	usage = standInValue(usageFixture());
	queries = [];
	refreshes = 0;
	page = await pageStandIns(
		{
			facets: [{ name: "musey.monitor", facet: monitorWeb }],
			serve: [monitorStandIn()],
			builtIns: ["things", "transcript", "preferences"],
		},
		context,
	);
	page.render(<MonitorPaneView />);
});
afterEach(() => page.close(context));

it("contributes the pane as a SessionParts side entry and registers no app", async () => {
	let parts: readonly SessionPart[] | undefined;
	let appIds: readonly string[] | undefined;
	function Probe() {
		parts = useRegistry(SessionParts);
		const apps = useRegistry(Apps);
		appIds = apps === undefined ? undefined : [...apps.byId.keys()];
		return null;
	}
	await page.close(context);
	page = await pageStandIns(
		{
			facets: [{ name: "musey.monitor", facet: monitorWeb }],
			serve: [monitorStandIn()],
			builtIns: ["things", "transcript", "preferences"],
		},
		context,
	);
	page.render(<Probe />);
	await waitFor(() => assert.ok(parts !== undefined && appIds !== undefined));
	const side = parts?.find((part) => part.slot === "side" && part.part === "musey.monitor.pane");
	assert.ok(side !== undefined && side.slot === "side");
	if (side !== undefined && side.slot === "side") {
		assert.equal(side.icon, MonitoringIcon);
		assert.equal(side.placement, "beside");
		assert.equal(side.opens, "menu");
		assert.equal(side.keepMounted, false);
	}
	assert.equal(appIds?.includes("musey.monitor.app"), false);
	assert.deepEqual(page.errors, []);
});

it("draws the local block, the storage breakdown, and the merged Token Plan block", async () => {
	await page.screen.findByText("本机");
	await page.screen.findByText("阿里云 Token Plan");

	const health = document.querySelector("[data-overall-health]");
	assert.equal(health?.getAttribute("data-overall-health"), "ok");
	const text = document.body.textContent ?? "";
	assert.ok(text.includes("正常"));
	assert.ok(text.includes("本机 14:05:09"));
	assert.ok(text.includes("Token Plan 14:05:09"));
	assert.ok(text.includes("用量统计 14:05:09"));

	// The local block keeps hostname/OS/uptime, CPU, memory and GPU; LAN IP, swap, network and the trend are gone.
	assert.ok(text.includes("test-mac"));
	assert.ok(text.includes("26.2"));
	assert.ok(text.includes("1 天 1 小时"));
	assert.ok(text.includes("42.5% · 10 核"));
	assert.ok(text.includes("6.0 GB / 16.0 GB · 37.5%"));
	assert.ok(text.includes("活跃 12.5% · 功耗 1500 mW"));
	assert.equal(text.includes("192.168.1.50"), false);
	assert.equal(text.includes("交换分区"), false);
	assert.equal(text.includes("下行 1.5 MB/s"), false);
	assert.equal(document.querySelectorAll("polyline").length, 0);

	// The storage breakdown follows the macOS Storage pane: name, used/total, categories and free.
	assert.ok(text.includes("Macintosh HD"));
	assert.ok(text.includes("已使用 181.79 GB/245.11 GB"));
	assert.ok(text.includes("63.32 GB"));
	for (const category of ["文稿", "应用程序", "开发者", "废纸篓", "系统数据", "macOS"]) {
		assert.ok(text.includes(category), category);
	}
	assert.ok(document.querySelector("[data-disk-panel]") !== null);

	// The quota keeps its percentage and reset time; the quota-data row is gone.
	assert.ok(text.includes("6.2%"));
	assert.equal(document.querySelector("[data-token-plan-percent]")?.getAttribute("data-token-plan-percent"), "6.2");
	assert.ok(text.includes("2027年1月23日 00:00"));
	assert.equal(text.includes("配额数据"), false);

	// Subscription details.
	const subscription = document.querySelector("[data-subscription]");
	assert.ok(subscription?.textContent?.includes("Pro"));
	assert.ok(subscription?.textContent?.includes("28 天"));
	assert.ok(subscription?.textContent?.includes("否"));

	// Usage totals, breakdown, call statistics and the restored tool-usage block.
	assert.ok(text.includes("4684.04M"));
	assert.ok(text.includes("98%"));
	assert.ok(text.includes("缓存/总输入 token：4558.72M / 4665.50M"));
	const breakdown = document.querySelector("[data-token-breakdown]");
	for (const label of ["输入 Token", "输出 Token", "缓存输入 Token", "未缓存输入 Token", "图片 Token"]) {
		assert.ok(breakdown?.textContent?.includes(label), label);
	}
	const calls = document.querySelector("[data-call-stats]");
	assert.ok(calls?.textContent?.includes("1000"));
	assert.ok(calls?.textContent?.includes("97%"));
	assert.ok(calls?.textContent?.includes("27"));
	assert.ok(calls?.textContent?.includes("4.38 秒"));
	assert.equal(document.querySelectorAll("[data-usage-bucket]").length, 2);
	assert.ok(document.querySelector("[data-usage-bucket]")?.getAttribute("title")?.includes("12/22"));
	assert.ok(document.querySelector("[data-usage-bucket]")?.getAttribute("title")?.includes("1021.98M"));
	assert.ok(text.includes("28 次"));
	assert.equal(document.querySelectorAll("[data-usage-hour]").length, 2);
	assert.equal(document.querySelectorAll("[data-monitor-section]").length, 2);
	assert.deepEqual(page.errors, []);
});

it("switches the chart type and stacked mode, sends queries and refreshes", async () => {
	await page.screen.findByText("阿里云 Token Plan");
	await page.user.click(page.screen.getByRole("button", { name: "折线图" }));
	await waitFor(() => assert.equal(document.querySelectorAll("[data-usage-chart] polyline").length, 3));
	assert.equal(document.querySelectorAll("[data-usage-bucket]").length, 0);

	await page.user.click(page.screen.getByRole("button", { name: "柱状图" }));
	await waitFor(() => assert.equal(document.querySelectorAll("[data-usage-bucket]").length, 2));
	await page.user.click(page.screen.getByRole("button", { name: "分组" }));
	await waitFor(() => assert.ok(document.querySelectorAll("[data-usage-bucket] [style]").length >= 2));

	await page.user.click(page.screen.getByRole("button", { name: "近 30 天" }));
	await waitFor(() => assert.equal(queries.length, 1));
	assert.equal(queries[0]?.range, "30d");
	await page.user.click(page.screen.getByRole("button", { name: "按小时" }));
	await waitFor(() => assert.equal(queries.length, 2));
	assert.equal(queries[1]?.granularity, "hour");

	await page.user.click(page.screen.getByRole("button", { name: "刷新" }));
	await waitFor(() => assert.equal(refreshes, 1));
	assert.deepEqual(page.errors, []);
});

it("follows live changes: a critical reading and failed samples reach the top bar and blocks", async () => {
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

	usage.set({ ...usageFixture(), error: "阿里云控制台超时（15000 ms）", buckets: [] });
	await waitFor(() => {
		assert.ok(document.body.textContent?.includes("数据过期：阿里云控制台超时"));
	});
	assert.deepEqual(page.errors, []);
});

it("uses Pi's zh-Hans catalog without translation fallback errors", async () => {
	await page.close(context);
	page = await pageStandIns(
		{
			facets: [{ name: "musey.monitor", facet: monitorWeb }],
			serve: [monitorStandIn()],
			builtIns: ["things", "transcript", "preferences"],
			language: "zh-Hans",
		},
		context,
	);
	page.render(<MonitorPaneView />);
	await page.screen.findByText("本机");
	assert.ok(document.body.textContent?.includes("阿里云 Token Plan"));
	assert.ok(document.body.textContent?.includes("整体状态"));
	assert.deepEqual(page.errors, []);
});

describe("without a Monitor served", () => {
	it("shows the sampling line and reports nothing", async () => {
		const bare = await pageStandIns(
			{
				facets: [{ name: "musey.monitor", facet: monitorWeb }],
				builtIns: ["things", "transcript", "preferences"],
			},
			context,
		);
		bare.render(<MonitorPaneView />);
		await bare.screen.findByText("正在采集…");
		assert.deepEqual(bare.errors, []);
		await bare.close(context);
	});
});
