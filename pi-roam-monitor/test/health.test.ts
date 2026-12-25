// Thresholds and health: strict warning and critical lines, the worst of a machine's readings, the top bar's level
// (a failing source lifts it to at least a warning), and the keep-last-value rule.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	DISK_CRITICAL,
	DISK_WARN,
	levelFor,
	localHealth,
	overallHealth,
	QUOTA_CRITICAL,
	QUOTA_WARN,
	tokenPlanHealth,
	USAGE_CRITICAL,
	USAGE_WARN,
	withError,
	worst,
} from "../health.ts";

describe("levelFor", () => {
	it("is strict on both lines: the line itself is still fine", () => {
		assert.equal(levelFor(USAGE_WARN, USAGE_WARN, USAGE_CRITICAL), "ok");
		assert.equal(levelFor(USAGE_WARN + 0.1, USAGE_WARN, USAGE_CRITICAL), "warn");
		assert.equal(levelFor(USAGE_CRITICAL, USAGE_WARN, USAGE_CRITICAL), "warn");
		assert.equal(levelFor(USAGE_CRITICAL + 0.1, USAGE_WARN, USAGE_CRITICAL), "critical");
		assert.equal(levelFor(DISK_WARN, DISK_WARN, DISK_CRITICAL), "ok");
		assert.equal(levelFor(91, DISK_WARN, DISK_CRITICAL), "warn");
		assert.equal(levelFor(96, DISK_WARN, DISK_CRITICAL), "critical");
		assert.equal(levelFor(QUOTA_WARN, QUOTA_WARN, QUOTA_CRITICAL), "ok");
		assert.equal(levelFor(QUOTA_WARN + 1, QUOTA_WARN, QUOTA_CRITICAL), "warn");
		assert.equal(levelFor(QUOTA_CRITICAL + 1, QUOTA_WARN, QUOTA_CRITICAL), "critical");
	});

	it("treats a non-finite reading as fine", () => {
		assert.equal(levelFor(Number.NaN, USAGE_WARN, USAGE_CRITICAL), "ok");
		assert.equal(levelFor(Number.POSITIVE_INFINITY, USAGE_WARN, USAGE_CRITICAL), "ok");
	});
});

it("worst takes the more severe level", () => {
	assert.equal(worst("ok", "warn"), "warn");
	assert.equal(worst("warn", "ok"), "warn");
	assert.equal(worst("warn", "critical"), "critical");
	assert.equal(worst("critical", "critical"), "critical");
	assert.equal(worst("ok", "ok"), "ok");
});

describe("localHealth", () => {
	it("is the worst of CPU, memory and every disk", () => {
		assert.equal(localHealth({ cpuPercent: 10, memPercent: 20, diskPercents: [30] }), "ok");
		assert.equal(localHealth({ cpuPercent: 86, memPercent: 20, diskPercents: [30] }), "warn");
		assert.equal(localHealth({ cpuPercent: 10, memPercent: 96, diskPercents: [30] }), "critical");
		assert.equal(localHealth({ cpuPercent: 10, memPercent: 20, diskPercents: [30, 91] }), "warn");
		// A disk warns at 90 (above the CPU/memory line of 85).
		assert.equal(localHealth({ cpuPercent: 10, memPercent: 20, diskPercents: [89] }), "ok");
		assert.equal(localHealth({ cpuPercent: 10, memPercent: 20, diskPercents: [91] }), "warn");
		assert.equal(localHealth({ cpuPercent: 10, memPercent: 20, diskPercents: [96] }), "critical");
	});

	it("takes a missing CPU reading as fine", () => {
		assert.equal(localHealth({ cpuPercent: null, memPercent: 20, diskPercents: [] }), "ok");
	});
});

it("tokenPlanHealth maps the month's share on the 85/95 lines", () => {
	assert.equal(tokenPlanHealth(null), "ok");
	assert.equal(tokenPlanHealth(85), "ok");
	assert.equal(tokenPlanHealth(85.1), "warn");
	assert.equal(tokenPlanHealth(95), "warn");
	assert.equal(tokenPlanHealth(95.1), "critical");
});

describe("overallHealth", () => {
	const clean = {
		localHealth: "ok" as const,
		localError: null,
		tokenPlanError: null,
		usageError: null as string | null,
		tokenPlanPercent: 10,
	};

	it("is the worst of the machine and the Token Plan", () => {
		assert.equal(overallHealth(clean), "ok");
		assert.equal(overallHealth({ ...clean, localHealth: "warn" }), "warn");
		assert.equal(overallHealth({ ...clean, localHealth: "critical" }), "critical");
		assert.equal(overallHealth({ ...clean, tokenPlanPercent: 96 }), "critical");
		assert.equal(overallHealth({ ...clean, tokenPlanPercent: 86 }), "warn");
	});

	it("lifts to a warning when any source carries an error", () => {
		assert.equal(overallHealth({ ...clean, localError: "磁盘：失败" }), "warn");
		assert.equal(overallHealth({ ...clean, tokenPlanError: "bl 失败" }), "warn");
		assert.equal(overallHealth({ ...clean, usageError: "阿里云控制台超时" }), "warn");
		// An error never lowers a critical reading.
		assert.equal(overallHealth({ ...clean, localHealth: "critical", tokenPlanError: "失败" }), "critical");
	});
});

it("withError keeps every value and the last success time", () => {
	const last: { updatedAt: number; error: string | null; percent: number; name: string } = {
		updatedAt: 1234,
		error: null,
		percent: 42,
		name: "本机",
	};
	const stale = withError(last, "bl 超时");
	assert.deepEqual(stale, { updatedAt: 1234, error: "bl 超时", percent: 42, name: "本机" });
	assert.equal(last.error, null, "the previous snapshot is not mutated");
	assert.equal(stale.updatedAt, last.updatedAt);
	assert.equal(stale.percent, 42);
});
