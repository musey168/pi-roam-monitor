// The snapshots before a sampler has ever succeeded: placeholders the page shows as "正在采集…".
import type { LocalSnapshot, TokenPlanSnapshot, UsageStatsSnapshot } from "./contract.ts";

/** No local sample yet. */
export const EMPTY_LOCAL: LocalSnapshot = {
	updatedAt: 0,
	error: null,
	hostname: "",
	osVersion: "",
	uptimeSeconds: null,
	lanIps: [],
	cpuCores: 0,
	cpuPercent: null,
	memUsedBytes: 0,
	memTotalBytes: 0,
	memPercent: 0,
	swapUsedBytes: null,
	swapTotalBytes: null,
	disks: [],
	netRxBps: null,
	netTxBps: null,
	gpuActivePercent: null,
	gpuPowerMw: null,
	health: "ok",
	cpuHistory: [],
	memHistory: [],
};

/** No Token Plan reading yet. */
export const EMPTY_TOKEN_PLAN: TokenPlanSnapshot = {
	updatedAt: 0,
	error: null,
	percent: null,
	resetAt: null,
	hasQuotaData: null,
};

/** No usage statistics yet. */
export const EMPTY_USAGE: UsageStatsSnapshot = {
	updatedAt: 0,
	error: null,
	totalTokens: 0,
	inputTokens: 0,
	cachedTokens: 0,
	outputTokens: 0,
	cacheHitPercent: null,
	days: [],
	toolHours: [],
	toolTotal: 0,
};
