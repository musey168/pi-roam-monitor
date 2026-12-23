// The page's small formatters: bytes, rates, durations, wall-clock times, resets, percents and token counts.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	formatBytes,
	formatClock,
	formatDayTime,
	formatDuration,
	formatDurationMs,
	formatMilliwatts,
	formatPercent,
	formatRate,
	formatReset,
	formatTokens,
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
		assert.equal(formatDurationMs(1500), "1 秒");
		assert.equal(formatDurationMs(null), "—");
	});
});

describe("wall-clock formatters", () => {
	it("renders local time", () => {
		assert.equal(formatClock(new Date(2026, 11, 23, 14, 5, 9).getTime()), "14:05:09");
		assert.equal(formatDayTime(new Date(2026, 11, 23, 14, 5).getTime()), "12月23日 14:05");
		assert.equal(formatReset(new Date(2027, 0, 23, 0, 0).getTime()), "2027年1月23日 00:00");
	});
});

describe("numbers", () => {
	it("formats a percentage with one decimal", () => {
		assert.equal(formatPercent(6.2), "6.2%");
		assert.equal(formatPercent(Number.NaN), "—");
	});

	it("shortens token counts", () => {
		assert.equal(formatTokens(980), "980");
		assert.equal(formatTokens(34_500), "34.5K");
		assert.equal(formatTokens(1_200_000), "1.2M");
		assert.equal(formatTokens(-1), "0");
	});

	it("formats milliwatts", () => {
		assert.equal(formatMilliwatts(1499.5), "1500 mW");
	});
});
