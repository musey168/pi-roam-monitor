// The pane's small formatters: bytes, rates, durations, wall-clock times, resets, percents and milliwatts.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	formatBucketLabel,
	formatBytes,
	formatClock,
	formatCount,
	formatDayLabel,
	formatDecimalGB,
	formatDuration,
	formatLatency,
	formatMilliwatts,
	formatPercent,
	formatRate,
	formatReset,
	formatShortDateTime,
	formatTokens,
	formatWholePercent,
} from "../format.ts";

describe("formatBytes and formatRate", () => {
	it("steps at 1024 with at most one decimal", () => {
		assert.equal(formatBytes(0), "0 B");
		assert.equal(formatBytes(512), "512 B");
		assert.equal(formatBytes(1536), "1.5 KB");
		assert.equal(formatBytes(10 * 1024 ** 2), "10.0 MB");
		assert.equal(formatBytes(100 * 1024 ** 2), "100 MB");
		assert.equal(formatBytes(1.5 * 1024 ** 3), "1.5 GB");
		assert.equal(formatBytes(-5), "0 B");
	});

	it("adds the per-second unit", () => {
		assert.equal(formatRate(1536), "1.5 KB/s");
	});
});

describe("formatDuration", () => {
	it("says days and hours, hours and minutes, minutes and seconds, or seconds", () => {
		assert.equal(formatDuration(35), "35 秒");
		assert.equal(formatDuration(125), "2 分钟 5 秒");
		assert.equal(formatDuration(3661), "1 小时 1 分钟");
		assert.equal(formatDuration(90_061), "1 天 1 小时");
		assert.equal(formatDuration(-1), "—");
	});
});

describe("wall-clock formatters", () => {
	it("renders local time", () => {
		assert.equal(formatClock(new Date(2026, 11, 23, 14, 5, 9).getTime()), "14:05:09");
		assert.equal(formatReset(new Date(2027, 0, 23, 0, 0).getTime()), "2027年1月23日 00:00");
	});
});

describe("numbers", () => {
	it("formats a percentage with one decimal", () => {
		assert.equal(formatPercent(6.2), "6.2%");
		assert.equal(formatPercent(Number.NaN), "—");
	});

	it("formats milliwatts", () => {
		assert.equal(formatMilliwatts(1499.5), "1500 mW");
	});

	it("formats token counts as the console does", () => {
		assert.equal(formatTokens(4_684_042_000), "4684.04M");
		assert.equal(formatTokens(12_345), "12.3K");
		assert.equal(formatTokens(850), "850");
		assert.equal(formatTokens(0), "0");
		assert.equal(formatTokens(Number.NaN), "0");
	});

	it("formats whole percentages and day labels", () => {
		assert.equal(formatWholePercent(97.7), "98%");
		assert.equal(formatWholePercent(Number.NaN), "—");
		assert.equal(formatDayLabel("2026-12-22"), "12/22");
		assert.equal(formatDayLabel("weird"), "weird");
	});

	it("formats disk sizes in decimal gigabytes, latency and bucket labels", () => {
		assert.equal(formatDecimalGB(245_107_195_904), "245.11 GB");
		assert.equal(formatDecimalGB(0), "0.00 GB");
		assert.equal(formatLatency(4380), "4.38 秒");
		assert.equal(formatLatency(438), "438 ms");
		assert.equal(formatLatency(0), "—");
		assert.equal(formatCount(27_813), "27,813");
		assert.equal(formatCount(Number.NaN), "—");
		const noon = new Date(2026, 11, 25, 15, 20).getTime();
		assert.equal(formatBucketLabel(noon, "day"), "12/25");
		assert.equal(formatBucketLabel(noon, "hour"), "15:00");
		assert.equal(formatShortDateTime(noon), "12/25 15:00");
	});
});
