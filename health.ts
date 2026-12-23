// Thresholds and health: how a percentage reads (fine, warning, critical), a machine's overall level, and the rule
// that a failed sample keeps its last values.
import type { HealthLevel } from "./contract.ts";

/** CPU and memory: warning above 85%, critical above 95%. */
export const USAGE_WARN = 85;
export const USAGE_CRITICAL = 95;
/** A disk: warning above 90%, critical above 95%. */
export const DISK_WARN = 90;
export const DISK_CRITICAL = 95;
/** Aliyun Token Plan: warning above 85%, critical above 95%. */
export const QUOTA_WARN = 85;
export const QUOTA_CRITICAL = 95;

const RANK: Readonly<Record<HealthLevel, number>> = { ok: 0, warn: 1, critical: 2 };

/** `value` against a warning and a critical line: both are strict (85 itself is still fine). */
export function levelFor(value: number, warn: number, critical: number): HealthLevel {
	if (!Number.isFinite(value)) return "ok";
	if (value > critical) return "critical";
	if (value > warn) return "warn";
	return "ok";
}

/** The worse of two levels. */
export function worst(a: HealthLevel, b: HealthLevel): HealthLevel {
	return RANK[a] >= RANK[b] ? a : b;
}

/** This Mac's level: the worst of CPU, memory and every disk shown. */
export function localHealth(input: {
	readonly cpuPercent: number | null;
	readonly memPercent: number | null;
	readonly diskPercents: readonly number[];
}): HealthLevel {
	let level: HealthLevel = "ok";
	if (input.cpuPercent !== null) level = worst(level, levelFor(input.cpuPercent, USAGE_WARN, USAGE_CRITICAL));
	if (input.memPercent !== null) level = worst(level, levelFor(input.memPercent, USAGE_WARN, USAGE_CRITICAL));
	for (const percent of input.diskPercents) {
		level = worst(level, levelFor(percent, DISK_WARN, DISK_CRITICAL));
	}
	return level;
}

/** The Token Plan's level; no reading yet (null) is fine. */
export function tokenPlanHealth(percent: number | null): HealthLevel {
	return percent === null ? "ok" : levelFor(percent, QUOTA_WARN, QUOTA_CRITICAL);
}

/**
 * The page's top bar: the worst of the machine's level and the Token Plan's; any of the three sources carrying an
 * error lifts it to at least a warning (its old values are shown marked stale).
 */
export function overallHealth(input: {
	readonly localHealth: HealthLevel;
	readonly localError: string | null;
	readonly codexError: string | null;
	readonly tokenPlanError: string | null;
	readonly tokenPlanPercent: number | null;
}): HealthLevel {
	let level = worst(input.localHealth, tokenPlanHealth(input.tokenPlanPercent));
	if (input.localError !== null || input.codexError !== null || input.tokenPlanError !== null) {
		level = worst(level, "warn");
	}
	return level;
}

/** A failed sample: the snapshot keeps every value it had and only records why it is now stale. */
export function withError<T extends { readonly error: string | null; readonly updatedAt: number }>(
	last: T,
	error: string,
): T {
	return { ...last, error } as T;
}
