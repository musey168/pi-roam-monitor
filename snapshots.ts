// The snapshots before a sampler has ever succeeded: placeholders the page shows as "正在采集…".
import type { CodexSnapshot, LocalSnapshot, TokenPlanSnapshot } from "./contract.ts";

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
	load1: null,
	load5: null,
	load15: null,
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

/** No Codex sample yet. */
export const EMPTY_CODEX: CodexSnapshot = {
	updatedAt: 0,
	error: null,
	summary: {
		todaySessions: 0,
		todayInputTokens: 0,
		todayOutputTokens: 0,
		todayCachedTokens: 0,
		blockedGoals: 0,
		failedSessions: 0,
		runningSessions: 0,
	},
	goals: [],
	queue: { count: 0, previews: [] },
	sessions: [],
	worktrees: [],
};

/** No Token Plan reading yet. */
export const EMPTY_TOKEN_PLAN: TokenPlanSnapshot = {
	updatedAt: 0,
	error: null,
	percent: null,
	resetAt: null,
	hasQuotaData: null,
};
