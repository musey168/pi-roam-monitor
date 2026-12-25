// The monitor plugin's contract: the two snapshots its server collects (this Mac, Aliyun Token Plan) and the one
// remote object that serves them to the page's session side pane.
import { arr, bool, int, nullable, num, obj, oneOf, Server, type Static, str } from "@earendil-works/pi-roam/v1";
import { monitorPlugin } from "./plugin.ts";

/** How a reading stands: fine, past a warning line, or past a critical one. */
export const HealthLevel = oneOf("ok", "warn", "critical");
/** See `HealthLevel`. */
export type HealthLevel = Static<typeof HealthLevel>;

/** One mounted filesystem's use (`df -k`). */
export const DiskRow = obj({ mount: str(), usedBytes: num(), totalBytes: num(), percent: num() });
/** See `DiskRow`. */
export type DiskRow = Static<typeof DiskRow>;

/**
 * This Mac as the local sampler last saw it. A failed sample keeps every value and only sets `error` (with
 * `updatedAt` still the last good sample's time).
 */
export const LocalSnapshot = obj({
	updatedAt: int(),
	error: nullable(str()),
	hostname: str(),
	osVersion: str(),
	uptimeSeconds: nullable(num()),
	lanIps: arr(str()),
	cpuCores: int(),
	cpuPercent: nullable(num()),
	memUsedBytes: num(),
	memTotalBytes: num(),
	memPercent: num(),
	swapUsedBytes: nullable(num()),
	swapTotalBytes: nullable(num()),
	disks: arr(DiskRow),
	netRxBps: nullable(num()),
	netTxBps: nullable(num()),
	gpuActivePercent: nullable(num()),
	gpuPowerMw: nullable(num()),
	health: HealthLevel,
	cpuHistory: arr(num()),
	memHistory: arr(num()),
});
/** See `LocalSnapshot`. */
export type LocalSnapshot = Static<typeof LocalSnapshot>;

/** Aliyun Token Plan's use this month, as `bl usage token-plan` last reported it. */
export const TokenPlanSnapshot = obj({
	updatedAt: int(),
	error: nullable(str()),
	percent: nullable(num()),
	resetAt: nullable(num()),
	hasQuotaData: nullable(bool()),
});
/** See `TokenPlanSnapshot`. */
export type TokenPlanSnapshot = Static<typeof TokenPlanSnapshot>;

/** The tool kinds Aliyun's token-plan usage reports, in the console's order. */
export const TOOL_CODES = [
	"code_interpreter_count",
	"i2i_search_count",
	"t2i_search_count",
	"web_extractor_count",
	"web_search_count",
] as const;
/** One of `TOOL_CODES`. */
export type ToolCode = (typeof TOOL_CODES)[number];

/** One local day's Token Plan model usage, split as the console's bar chart stacks it. */
export const TokenUsageDay = obj({
	date: str(),
	cachedTokens: num(),
	uncachedTokens: num(),
	outputTokens: num(),
	totalTokens: num(),
});
/** See `TokenUsageDay`. */
export type TokenUsageDay = Static<typeof TokenUsageDay>;

/** One tool kind's calls in one hour. */
export const ToolUsageCount = obj({ tool: str(), count: num() });
/** See `ToolUsageCount`. */
export type ToolUsageCount = Static<typeof ToolUsageCount>;

/** One hour's tool calls, by kind. */
export const ToolUsageHour = obj({ hour: str(), total: num(), counts: arr(ToolUsageCount) });
/** See `ToolUsageHour`. */
export type ToolUsageHour = Static<typeof ToolUsageHour>;

/**
 * Aliyun Token Plan's usage statistics for the pane: model usage over the last 7 days (totals, cache hits, daily
 * buckets) and tool calls over the last 5 hours, from the console gateway with the login `bl` keeps.
 */
export const UsageStatsSnapshot = obj({
	updatedAt: int(),
	error: nullable(str()),
	totalTokens: num(),
	inputTokens: num(),
	cachedTokens: num(),
	outputTokens: num(),
	cacheHitPercent: nullable(num()),
	days: arr(TokenUsageDay),
	toolHours: arr(ToolUsageHour),
	toolTotal: num(),
});
/** See `UsageStatsSnapshot`. */
export type UsageStatsSnapshot = Static<typeof UsageStatsSnapshot>;

/**
 * The monitor's live object: the two snapshots, each sampler writing its own and keeping its last good value on a
 * failure.
 */
export const Monitor = monitorPlugin.remote("monitor", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { local: LocalSnapshot, tokenPlan: TokenPlanSnapshot, usage: UsageStatsSnapshot },
});
