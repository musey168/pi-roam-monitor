// The monitor plugin's contract: the snapshots its server collects (this Mac, its disk breakdown, Aliyun Token Plan
// quota and usage) and the one remote object that serves them to the page's session side pane.
import {
	arr,
	bool,
	int,
	method,
	nullable,
	num,
	obj,
	oneOf,
	Server,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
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

/** The storage categories macOS's Storage pane shows, in its order. */
export const DiskCategoryKey = oneOf("documents", "applications", "developer", "trash", "systemData", "macos");
/** See `DiskCategoryKey`. */
export type DiskCategoryKey = Static<typeof DiskCategoryKey>;

/** One storage category's bytes. */
export const DiskCategory = obj({ key: DiskCategoryKey, bytes: num() });
/** See `DiskCategory`. */
export type DiskCategory = Static<typeof DiskCategory>;

/**
 * The startup disk's storage breakdown: its volume name, total/used/free bytes and the categories drawn in the bar
 * (documents, applications, developer, trash, system data, macOS). Sampled slowly, since it measures directories.
 */
export const DiskSnapshot = obj({
	updatedAt: int(),
	error: nullable(str()),
	name: str(),
	totalBytes: num(),
	usedBytes: num(),
	freeBytes: num(),
	categories: arr(DiskCategory),
});
/** See `DiskSnapshot`. */
export type DiskSnapshot = Static<typeof DiskSnapshot>;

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

/** The usage time ranges the pane offers. */
export const UsageRange = oneOf("7d", "30d", "month", "custom");
/** See `UsageRange`. */
export type UsageRange = Static<typeof UsageRange>;

/** The chart's bucket size. */
export const UsageGranularity = oneOf("day", "hour");
/** See `UsageGranularity`. */
export type UsageGranularity = Static<typeof UsageGranularity>;

/** What the usage statistics are queried for: time range (custom dates "YYYY-MM-DD" local), bucket size and models. */
export const UsageQuery = obj({
	range: UsageRange,
	customStart: str(),
	customEnd: str(),
	granularity: UsageGranularity,
	models: arr(str(), { max: 100 }),
});
/** See `UsageQuery`. */
export type UsageQuery = Static<typeof UsageQuery>;

/** The Token Plan subscription's standing. */
export const SubscriptionInfo = obj({
	plan: str(),
	status: str(),
	expiresAt: num(),
	remainingDays: num(),
	autoRenew: bool(),
});
/** See `SubscriptionInfo`. */
export type SubscriptionInfo = Static<typeof SubscriptionInfo>;

/** One model the Token Plan offers: its id and display name. */
export const UsageModel = obj({ id: str(), name: str() });
/** See `UsageModel`. */
export type UsageModel = Static<typeof UsageModel>;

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

/** One tool kind's calls in one hour. */
export const ToolUsageCount = obj({ tool: str(), count: num() });
/** See `ToolUsageCount`. */
export type ToolUsageCount = Static<typeof ToolUsageCount>;

/** One hour's tool calls, by kind. */
export const ToolUsageHour = obj({ hour: str(), total: num(), counts: arr(ToolUsageCount) });
/** See `ToolUsageHour`. */
export type ToolUsageHour = Static<typeof ToolUsageHour>;

/** One time bucket's token use, split as the chart stacks it. `at` is the bucket's start in epoch milliseconds. */
export const UsageBucket = obj({
	at: int(),
	cachedTokens: num(),
	uncachedTokens: num(),
	outputTokens: num(),
	totalTokens: num(),
});
/** See `UsageBucket`. */
export type UsageBucket = Static<typeof UsageBucket>;

/**
 * Aliyun Token Plan's usage statistics for the pane: the query it was sampled for, token totals and breakdown, call
 * statistics, subscription details, the model list and the time buckets, from the console gateway with `bl`'s login.
 */
export const UsageStatsSnapshot = obj({
	updatedAt: int(),
	error: nullable(str()),
	query: UsageQuery,
	totalTokens: num(),
	inputTokens: num(),
	cachedTokens: num(),
	outputTokens: num(),
	imageTokens: num(),
	cacheHitPercent: nullable(num()),
	callCount: num(),
	callSuccessCount: num(),
	callFailedCount: num(),
	callSuccessPercent: nullable(num()),
	avgCallDurationMs: num(),
	buckets: arr(UsageBucket),
	models: arr(UsageModel),
	subscription: nullable(SubscriptionInfo),
	toolHours: arr(ToolUsageHour),
	toolTotal: num(),
});
/** See `UsageStatsSnapshot`. */
export type UsageStatsSnapshot = Static<typeof UsageStatsSnapshot>;

/**
 * The monitor's live object: the snapshots, each sampler writing its own and keeping its last good value on a
 * failure; `setUsageQuery` re-samples usage for the chosen query and `refresh` re-samples quota and usage now.
 */
export const Monitor = monitorPlugin.remote("monitor", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { local: LocalSnapshot, disk: DiskSnapshot, tokenPlan: TokenPlanSnapshot, usage: UsageStatsSnapshot },
	methods: {
		setUsageQuery: method(UsageQuery),
		refresh: method(obj({})),
	},
});
