// The console gateway's answers and the day/hour buckets the usage block draws, over real-shaped payloads.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildTokenDays, parseModelMonitor, parseModelStatistic, readGatewayResult } from "../usage.ts";

const local = (y: number, m: number, d: number, h = 0): number => new Date(y, m - 1, d, h).getTime();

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
		assert.deepEqual(result, {
			ok: false,
			expired: true,
			message: "BailianGateway.Login.NotLogined",
		});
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
	it("reads the token kinds from usages, missing keys as 0", () => {
		const totals = parseModelStatistic({
			usages: [
				{ key: "total_tokens", value: 4_684_772_160 },
				{ key: "input_tokens", value: 4_666_186_034 },
				{ key: "cached_tokens", value: 4_559_299_264 },
				{ key: "output_tokens", value: "18586126" },
				{ key: "web_search_count", value: 155 },
			],
		});
		assert.equal(totals.totalTokens, 4_684_772_160);
		assert.equal(totals.inputTokens, 4_666_186_034);
		assert.equal(totals.cachedTokens, 4_559_299_264);
		assert.equal(totals.outputTokens, 18_586_126);
	});

	it("is all zeros for an empty payload", () => {
		const totals = parseModelStatistic({});
		assert.deepEqual(totals, { totalTokens: 0, inputTokens: 0, cachedTokens: 0, outputTokens: 0 });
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

describe("buildTokenDays", () => {
	it("labels a bucket by the local day before its end timestamp and splits uncached input", () => {
		const end22 = local(2026, 12, 23); // the point at midnight the 23rd sums the 22nd
		const end23 = local(2026, 12, 24);
		const days = buildTokenDays(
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
		assert.deepEqual(days, [
			{
				date: "2026-12-22",
				cachedTokens: 997_613_184,
				uncachedTokens: 20_449_550,
				outputTokens: 3_918_702,
				totalTokens: 1_021_981_436,
			},
			{
				date: "2026-12-23",
				cachedTokens: 2_235_421_760,
				uncachedTokens: 48_931_074,
				outputTokens: 6_807_014,
				totalTokens: 2_291_159_848,
			},
		]);
	});

	it("clamps uncached input at 0 and is empty without token series", () => {
		const end = local(2026, 12, 23);
		const days = buildTokenDays(
			{ input_tokens: [{ timestamp: end, value: 10 }], cached_tokens: [{ timestamp: end, value: 12 }] },
			86_400_000,
		);
		assert.equal(days[0]?.uncachedTokens, 0);
		assert.equal(days[0]?.totalTokens, 10);
		assert.deepEqual(buildTokenDays({}, 86_400_000), []);
	});
});
