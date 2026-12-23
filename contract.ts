// The monitor plugin's contract: the three snapshots its server collects (this Mac, Codex work, Aliyun Token Plan),
// the one remote object that serves them to the page, and the app that shows them.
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
	load1: nullable(num()),
	load5: nullable(num()),
	load15: nullable(num()),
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

/** A goal's status, as `thread_goals.status` stores it. */
export const GoalStatus = oneOf("active", "paused", "blocked", "usage_limited", "budget_limited", "complete");
/** See `GoalStatus`. */
export type GoalStatus = Static<typeof GoalStatus>;

/** One Codex goal (`thread_goals`). */
export const GoalRow = obj({
	threadId: str(),
	goalId: str(),
	objective: str(),
	status: GoalStatus,
	tokenBudget: nullable(num()),
	tokensUsed: num(),
	timeUsedSeconds: num(),
	createdAtMs: num(),
	updatedAtMs: num(),
});
/** See `GoalRow`. */
export type GoalRow = Static<typeof GoalRow>;

/** One step of a session's plan (`update_plan`). */
export const PlanStep = obj({ step: str(), status: str() });
/** See `PlanStep`. */
export type PlanStep = Static<typeof PlanStep>;

/** How a session's latest turn stands, judged from its events and file time. */
export const SessionState = oneOf("running", "idle", "aborted", "unknown");
/** See `SessionState`. */
export type SessionState = Static<typeof SessionState>;

/** One recent Codex session summary (a rollout file's meta, last token total, plan and turn state). */
export const SessionRow = obj({
	sessionId: str(),
	time: num(),
	lastActivity: num(),
	cwd: str(),
	originator: str(),
	model: str(),
	inputTokens: num(),
	outputTokens: num(),
	cachedTokens: num(),
	totalTokens: num(),
	state: SessionState,
	durationMs: nullable(num()),
	failed: bool(),
	plan: arr(PlanStep),
});
/** See `SessionRow`. */
export type SessionRow = Static<typeof SessionRow>;

/** One git worktree of a project a recent session worked in; `project` is the main repository folder's name. */
export const WorktreeRow = obj({
	project: str(),
	path: str(),
	branch: str(),
	head: str(),
	dirty: nullable(int()),
});
/** See `WorktreeRow`. */
export type WorktreeRow = Static<typeof WorktreeRow>;

/** Today's totals, as the Codex sampler counted them. */
export const CodexSummary = obj({
	todaySessions: int(),
	todayInputTokens: num(),
	todayOutputTokens: num(),
	todayCachedTokens: num(),
	blockedGoals: int(),
	failedSessions: int(),
	runningSessions: int(),
});
/** See `CodexSummary`. */
export type CodexSummary = Static<typeof CodexSummary>;

/** Codex work on this Mac as the Codex sampler last saw it. */
export const CodexSnapshot = obj({
	updatedAt: int(),
	error: nullable(str()),
	summary: CodexSummary,
	goals: arr(GoalRow),
	queue: obj({ count: int(), previews: arr(str()) }),
	sessions: arr(SessionRow),
	worktrees: arr(WorktreeRow),
});
/** See `CodexSnapshot`. */
export type CodexSnapshot = Static<typeof CodexSnapshot>;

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

/**
 * The monitor's live object: the three snapshots, each sampler writing its own and keeping its last good value on a
 * failure.
 */
export const Monitor = monitorPlugin.remote("monitor", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { local: LocalSnapshot, codex: CodexSnapshot, tokenPlan: TokenPlanSnapshot },
});

/** The monitor app (`musey.monitor.app`): the one page the plugin opens in Pi Roam. */
export const MonitorApp = monitorPlugin.app("app");
