// The console gateway's answers, the usage query windows and the buckets the pane draws, over real-shaped payloads.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	buildTokenBuckets,
	buildToolHours,
	normalizeUsageQuery,
	parseModelMonitor,
	parseModelStatistic,
	parseSubscription,
	parseTokenPlanModels,
	readGatewayResult,
	toolUsageWindow,
	usageWindow,
} from "../usage.ts";

const local = (y: number, m: number, d: number, h = 0, minute = 0): number =>
	new Date(y, m - 1, d, h, minute).getTime();

describe("readGatewayResult", () => {
	it("reads the payload out of a success envelope", () => {
		const result = readGatewayResult({
			code: "200",
			data: {
				DataV2: { ret: ["SUCCESS::接口调用成功"], data: { data: { usages: [] }, success: true } },
				success: true,
			},
		});
		assert.equal(result.ok, true);
		if (result.ok) assert.deepEqual(result.payload, { usages: [] });
	});

	it("marks a NotLogined envelope as expired", () => {
		const result = readGatewayResult({
			code: "200",
			data: {
				success: false,
				errorCode: "BailianGateway.Login.NotLogined",
				errorMsg: "BailianGateway.Login.NotLogined",
			},
		});
		assert.deepEqual(result, { ok: false, expired: true, message: "BailianGateway.Login.NotLogined" });
	});

	it("reports any other failure without calling it expired, and malformed answers too", () => {
		const failed = readGatewayResult({ data: { success: false, errorCode: "Some.Other", errorMsg: "额度不足" } });
		assert.deepEqual(failed, { ok: false, expired: false, message: "额度不足" });
		assert.equal(readGatewayResult("nope").ok, false);
		const missing = readGatewayResult({
			data: { success: true, DataV2: { data: { success: false, errorMsg: "x" } } },
		});
		assert.deepEqual(missing, { ok: false, expired: false, message: "x" });
	});
});

describe("parseModelStatistic", () => {
	it("reads the token kinds and the call statistics, missing keys as 0", () => {
		const totals = parseModelStatistic({
			usages: [
				{ key: "total_tokens", value: 4_684_772_160 },
				{ key: "input_tokens", value: 4_666_186_034 },
				{ key: "cached_tokens", value: 4_559_299_264 },
				{ key: "output_tokens", value: "18586126" },
				{ key: "image_tokens", value: 21_652_975 },
			],
			callCount: 27_813,
			callSuccessCount: 27_812,
			callFailedCount: 1,
			avgCallDuration: 4380,
		});
		assert.equal(totals.totalTokens, 4_684_772_160);
		assert.equal(totals.inputTokens, 4_666_186_034);
		assert.equal(totals.cachedTokens, 4_559_299_264);
		assert.equal(totals.outputTokens, 18_586_126);
		assert.equal(totals.imageTokens, 21_652_975);
		assert.equal(totals.callCount, 27_813);
		assert.equal(totals.callSuccessCount, 27_812);
		assert.equal(totals.callFailedCount, 1);
		assert.equal(totals.avgCallDurationMs, 4380);
	});

	it("is all zeros for an empty payload", () => {
		assert.deepEqual(parseModelStatistic({}), {
			totalTokens: 0,
			inputTokens: 0,
			cachedTokens: 0,
			outputTokens: 0,
			imageTokens: 0,
			callCount: 0,
			callSuccessCount: 0,
			callFailedCount: 0,
			avgCallDurationMs: 0,
		});
	});
});

describe("parseModelMonitor", () => {
	it("groups points by usage_type and drops malformed entries", () => {
		const series = parseModelMonitor({
			originData: [
				{
					labels: { usage_type: "total_tokens" },
					points: [{ timestamp: 1000, value: 5 }, { timestamp: "2000", value: "6" }, { timestamp: 3000 }],
				},
				{ labels: { unit: "tokens" }, points: [] },
				"junk",
			],
		});
		assert.deepEqual(series.total_tokens, [
			{ timestamp: 1000, value: 5 },
			{ timestamp: 2000, value: 6 },
		]);
	});
});

describe("parseSubscription and parseTokenPlanModels", () => {
	it("reads the subscription fields, null without a plan code", () => {
		assert.deepEqual(
			parseSubscription({
				specCode: "pro",
				status: "VALID",
				endTime: 1800633600000,
				remainingDays: 28,
				autoRenewFlag: false,
			}),
			{ plan: "pro", status: "VALID", expiresAt: 1800633600000, remainingDays: 28, autoRenew: false },
		);
		assert.equal(parseSubscription({}), null);
	});

	it("reads model ids and their localized display names", () => {
		const models = parseTokenPlanModels({
			list: [
				{ modelId: "auto", name: '{"en-US":"Auto","zh-CN":"自动"}' },
				{ modelId: "qwen4-max", name: '{"en-US":"Qwen4-Max"}' },
				{ modelId: "plain", name: "Plain" },
				{ modelId: "raw", name: "not json" },
				{ modelId: "" },
			],
		});
		assert.deepEqual(models, [
			{ id: "auto", name: "自动" },
			{ id: "qwen4-max", name: "Qwen4-Max" },
			{ id: "plain", name: "Plain" },
			{ id: "raw", name: "not json" },
		]);
	});
});

describe("normalizeUsageQuery", () => {
	it("drops invalid dates and blank or duplicate models", () => {
		const query = normalizeUsageQuery({
			range: "custom",
			customStart: "2026-12-20",
			customEnd: "2026-02-30",
			granularity: "hour",
			models: ["qwen4-max", " ", "qwen4-max", "qwen3.8-plus"],
		});
		assert.deepEqual(query, {
			range: "custom",
			customStart: "2026-12-20",
			customEnd: "",
			granularity: "hour",
			models: ["qwen4-max", "qwen3.8-plus"],
		});
	});
});

describe("usageWindow", () => {
	const now = local(2026, 12, 25, 15);

	it("covers the last 7 days including today, by day", () => {
		const window = usageWindow({ range: "7d", customStart: "", customEnd: "", granularity: "day", models: [] }, now);
		assert.equal(window.start, local(2026, 12, 19));
		assert.equal(window.end, local(2026, 12, 26));
		assert.equal(window.stepMs, 86_400_000);
	});

	it("covers the last 30 days and the calendar month", () => {
		const last30 = usageWindow({ range: "30d", customStart: "", customEnd: "", granularity: "day", models: [] }, now);
		assert.equal(last30.start, local(2026, 11, 26));
		assert.equal(last30.end, local(2026, 12, 26));
		const month = usageWindow(
			{ range: "month", customStart: "", customEnd: "", granularity: "day", models: [] },
			now,
		);
		assert.equal(month.start, local(2026, 12, 1));
		assert.equal(month.end, local(2026, 12, 26));
	});

	it("uses custom dates inclusively, swapping them when reversed, and hour steps", () => {
		const window = usageWindow(
			{ range: "custom", customStart: "2026-12-23", customEnd: "2026-12-20", granularity: "hour", models: [] },
			now,
		);
		assert.equal(window.start, local(2026, 12, 20));
		assert.equal(window.end, local(2026, 12, 24));
		assert.equal(window.stepMs, 3_600_000);
	});
});

describe("toolUsageWindow", () => {
	it("is the last five local hours, the current hour included", () => {
		const window = toolUsageWindow(local(2026, 12, 25, 15, 40));
		assert.equal(window.start, local(2026, 12, 25, 11));
		assert.equal(window.end, local(2026, 12, 25, 16));
		assert.equal(window.stepMs, 3_600_000);
	});
});

describe("buildTokenBuckets", () => {
	it("labels a bucket by its start, one step before the point's end timestamp", () => {
		const end22 = local(2026, 12, 23); // the point at midnight the 23rd sums the 22nd
		const end23 = local(2026, 12, 24);
		const buckets = buildTokenBuckets(
			{
				total_tokens: [
					{ timestamp: end22, value: 1_021_981_436 },
					{ timestamp: end23, value: 2_291_159_848 },
				],
				input_tokens: [
					{ timestamp: end22, value: 1_018_062_734 },
					{ timestamp: end23, value: 2_284_352_834 },
				],
				cached_tokens: [
					{ timestamp: end22, value: 997_613_184 },
					{ timestamp: end23, value: 2_235_421_760 },
				],
				output_tokens: [
					{ timestamp: end22, value: 3_918_702 },
					{ timestamp: end23, value: 6_807_014 },
				],
			},
			86_400_000,
		);
		assert.deepEqual(buckets, [
			{
				at: local(2026, 12, 22),
				cachedTokens: 997_613_184,
				uncachedTokens: 20_449_550,
				outputTokens: 3_918_702,
				totalTokens: 1_021_981_436,
			},
			{
				at: local(2026, 12, 23),
				cachedTokens: 2_235_421_760,
				uncachedTokens: 48_931_074,
				outputTokens: 6_807_014,
				totalTokens: 2_291_159_848,
			},
		]);
	});

	it("clamps uncached input at 0 and is empty without token series", () => {
		const end = local(2026, 12, 23);
		const buckets = buildTokenBuckets(
			{ input_tokens: [{ timestamp: end, value: 10 }], cached_tokens: [{ timestamp: end, value: 12 }] },
			86_400_000,
		);
		assert.equal(buckets[0]?.uncachedTokens, 0);
		assert.equal(buckets[0]?.totalTokens, 10);
		assert.deepEqual(buildTokenBuckets({}, 86_400_000), []);
	});
});

describe("buildToolHours", () => {
	it("labels each hour by its bucket start and totals all tool kinds", () => {
		const end13 = local(2026, 12, 25, 13); // sums 12:00..13:00
		const end14 = local(2026, 12, 25, 14);
		const { hours, total } = buildToolHours(
			{
				web_extractor_count: [
					{ timestamp: end13, value: 1 },
					{ timestamp: end14, value: 0 },
				],
				web_search_count: [
					{ timestamp: end13, value: 0 },
					{ timestamp: end14, value: 27 },
				],
			},
			3_600_000,
		);
		assert.equal(hours.length, 2);
		assert.equal(hours[0]?.hour, "12:00");
		assert.equal(hours[0]?.total, 1);
		assert.equal(hours[1]?.hour, "13:00");
		assert.equal(hours[1]?.total, 27);
		assert.equal(hours[1]?.counts.find((entry) => entry.tool === "web_search_count")?.count, 27);
		assert.equal(total, 28);
	});

	it("is empty without tool series", () => {
		assert.deepEqual(buildToolHours({}, 3_600_000), { hours: [], total: 0 });
	});
});
