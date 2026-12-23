// Pure parsers for the monitor's raw inputs: powermetrics text, bl's JSON, df, netstat, vm_stat, sysctl's swapusage,
// git worktree porcelain, the Codex sqlite JSON rows and Codex rollout JSONL lines.
import type { DiskRow, GoalRow, GoalStatus, PlanStep, SessionRow, SessionState, WorktreeRow } from "./contract.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
	return typeof value === "string" ? value : null;
}

function numberOrNull(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function numberOr(value: unknown, fallback: number): number {
	return numberOrNull(value) ?? fallback;
}

function jsonArray(text: string): unknown[] {
	const trimmed = text.trim();
	if (trimmed === "") return [];
	try {
		const parsed: unknown = JSON.parse(trimmed);
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
}

/** What powermetrics' gpu_power sampler says: the GPU's active residency (%) and power (mW); null when absent. */
export type PowermetricsReading = { readonly gpuActivePercent: number | null; readonly gpuPowerMw: number | null };

/** Reads `GPU HW active residency:` and `GPU Power:` out of powermetrics' gpu_power output. */
export function parsePowermetrics(output: string): PowermetricsReading {
	const active = /GPU HW active residency:\s*([\d.]+)\s*%/.exec(output);
	const power = /GPU Power:\s*([\d.]+)\s*mW/.exec(output);
	return {
		gpuActivePercent: active === null ? null : numberOrNull(Number(active[1])),
		gpuPowerMw: power === null ? null : numberOrNull(Number(power[1])),
	};
}

/** Aliyun Token Plan's reading: this month's share used (0..100), when it resets (epoch ms), and whether quota data came. */
export type TokenPlanReading = {
	readonly percent: number | null;
	readonly resetAt: number | null;
	readonly hasQuotaData: boolean;
};

/**
 * Parses `bl usage token-plan --output json`. stdout may carry warnings before the JSON, so the object is cut from the
 * first `{` to the last `}`; a reply that is not JSON at all is null (a parse failure, not "no data").
 */
export function parseTokenPlan(output: string): TokenPlanReading | null {
	const start = output.indexOf("{");
	const end = output.lastIndexOf("}");
	if (start < 0 || end <= start) return null;
	let raw: unknown;
	try {
		raw = JSON.parse(output.slice(start, end + 1));
	} catch {
		return null;
	}
	if (!isRecord(raw)) return null;
	const share = numberOrNull(raw.per1MonthPercentage);
	return {
		percent: share === null ? null : share * 100,
		resetAt: numberOrNull(raw.per1MonthResetTime),
		hasQuotaData: raw.hasQuotaData === true,
	};
}

/** A mount the monitor shows: the root, the data volume, and real volumes under `/Volumes`. */
function isMeaningfulMount(filesystem: string, mount: string): boolean {
	if (mount === "/" || mount === "/System/Volumes/Data") return true;
	return mount.startsWith("/Volumes/") && filesystem.startsWith("/dev/");
}

/**
 * Parses `df -k`, keeping `/`, `/System/Volumes/Data` and `/Volumes/*` device volumes. A volume's usable size is its
 * used plus available blocks (APFS volumes share a container, so the total column counts the whole container); the
 * percentage is the one df prints.
 */
export function parseDf(output: string): DiskRow[] {
	const rows: DiskRow[] = [];
	for (const line of output.split(/\r?\n/)) {
		const match = /^(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)%\s+\S+\s+\S+\s+\S+\s+(.+)$/.exec(line);
		if (match === null) continue;
		const filesystem = match[1] ?? "";
		const mount = (match[6] ?? "").trim();
		if (!isMeaningfulMount(filesystem, mount)) continue;
		const usedBlocks = Number(match[3]);
		const availableBlocks = Number(match[4]);
		const capacity = Number(match[5]);
		const totalBlocks = usedBlocks + availableBlocks;
		if (!Number.isFinite(totalBlocks) || totalBlocks <= 0) continue;
		rows.push({
			mount,
			usedBytes: usedBlocks * 1024,
			totalBytes: totalBlocks * 1024,
			percent: Number.isFinite(capacity) ? capacity : (usedBlocks / totalBlocks) * 100,
		});
	}
	return rows;
}

/**
 * Sums Ibytes and Obytes over the interfaces in `netstat -ib`. One interface prints a row per address with the same
 * counters, so each interface counts once (its largest reading).
 */
export function parseNetstatTotals(output: string): { readonly rx: number; readonly tx: number } | null {
	const perInterface = new Map<string, { rx: number; tx: number }>();
	for (const line of output.split(/\r?\n/)) {
		const tokens = line.trim().split(/\s+/);
		if (tokens.length < 10) continue;
		const name = tokens[0];
		if (name === undefined || name === "Name") continue;
		const tail = tokens.slice(-7).map((token) => (token === "-" ? 0 : Number(token)));
		if (tail.some((value) => !Number.isFinite(value))) continue;
		const rx = tail[2] ?? 0;
		const tx = tail[5] ?? 0;
		const previous = perInterface.get(name);
		perInterface.set(name, {
			rx: Math.max(rx, previous?.rx ?? 0),
			tx: Math.max(tx, previous?.tx ?? 0),
		});
	}
	if (perInterface.size === 0) return null;
	let rx = 0;
	let tx = 0;
	for (const counters of perInterface.values()) {
		rx += counters.rx;
		tx += counters.tx;
	}
	return { rx, tx };
}

/**
 * The memory macOS counts as used: active, wired and compressor pages (the Activity Monitor reading; inactive and
 * speculative pages are reclaimable cache). Null when none of the three lines is there.
 */
export function parseVmStat(output: string): { readonly usedBytes: number; readonly pageSize: number } | null {
	const size = /page size of (\d+) bytes/.exec(output);
	const pageSize = size === null ? 4096 : Number(size[1]);
	const pages = (label: string): number | null => {
		const match = new RegExp(`^${label}:\\s+(\\d+)\\.?`, "m").exec(output);
		return match === null ? null : Number(match[1]);
	};
	const active = pages("Pages active");
	const wired = pages("Pages wired down");
	const compressor = pages("Pages occupied by compressor");
	if (active === null && wired === null && compressor === null) return null;
	const usedPages = (active ?? 0) + (wired ?? 0) + (compressor ?? 0);
	if (!Number.isFinite(pageSize) || pageSize <= 0) return null;
	return { usedBytes: usedPages * pageSize, pageSize };
}

const UNIT_BYTES: Readonly<Record<string, number>> = {
	K: 1024,
	M: 1024 ** 2,
	G: 1024 ** 3,
	T: 1024 ** 4,
};

/** Parses `sysctl vm.swapusage`: "total = 2048.00M  used = 1024.00M  free = 1024.00M". */
export function parseSwapUsage(output: string): { readonly usedBytes: number; readonly totalBytes: number } | null {
	const total = /total\s*=\s*([\d.]+)\s*([KMGT])/i.exec(output);
	const used = /used\s*=\s*([\d.]+)\s*([KMGT])/i.exec(output);
	if (total === null || used === null) return null;
	const totalUnit = UNIT_BYTES[(total[2] ?? "").toUpperCase()];
	const usedUnit = UNIT_BYTES[(used[2] ?? "").toUpperCase()];
	if (totalUnit === undefined || usedUnit === undefined) return null;
	return {
		totalBytes: Number(total[1]) * totalUnit,
		usedBytes: Number(used[1]) * usedUnit,
	};
}

/** One worktree as `git worktree list --porcelain` names it. */
export type WorktreeEntry = { readonly path: string; readonly branch: string; readonly head: string };

/** Parses `git worktree list --porcelain`; a detached worktree has no branch (`""`), and HEAD is seven characters. */
export function parseWorktrees(output: string): WorktreeEntry[] {
	const entries: WorktreeEntry[] = [];
	let path: string | null = null;
	let branch = "";
	let head = "";
	const flush = () => {
		if (path !== null) entries.push({ path, branch, head: head.slice(0, 7) });
		path = null;
		branch = "";
		head = "";
	};
	for (const line of output.split(/\r?\n/)) {
		if (line.trim() === "") {
			flush();
			continue;
		}
		if (line.startsWith("worktree ")) {
			if (path !== null) flush();
			path = line.slice("worktree ".length);
		} else if (line.startsWith("branch ")) {
			const ref = line.slice("branch ".length);
			branch = ref.startsWith("refs/heads/") ? ref.slice("refs/heads/".length) : ref;
		} else if (line.startsWith("HEAD ")) {
			head = line.slice("HEAD ".length);
		}
	}
	flush();
	return entries;
}

/** How many paths `git status --porcelain` lists (blank lines are not changes). */
export function countPorcelain(output: string): number {
	return output.split(/\r?\n/).filter((line) => line.trim() !== "").length;
}

const GOAL_STATUSES: ReadonlySet<string> = new Set([
	"active",
	"paused",
	"blocked",
	"usage_limited",
	"budget_limited",
	"complete",
]);

/** Parses `sqlite3 -json` rows of `thread_goals`; rows with an unknown status or no ids are left out. */
export function parseGoalsJson(output: string): GoalRow[] {
	const goals: GoalRow[] = [];
	for (const raw of jsonArray(output)) {
		if (!isRecord(raw)) continue;
		const status = text(raw.status);
		if (status === null || !GOAL_STATUSES.has(status)) continue;
		const threadId = text(raw.thread_id) ?? "";
		const goalId = text(raw.goal_id) ?? "";
		if (threadId === "" && goalId === "") continue;
		goals.push({
			threadId,
			goalId,
			objective: text(raw.objective) ?? "",
			status: status as GoalStatus,
			tokenBudget: numberOrNull(raw.token_budget),
			tokensUsed: numberOr(raw.tokens_used, 0),
			timeUsedSeconds: numberOr(raw.time_used_seconds, 0),
			createdAtMs: numberOr(raw.created_at_ms, 0),
			updatedAtMs: numberOr(raw.updated_at_ms, 0),
		});
	}
	return goals;
}

/** The count from `SELECT COUNT(*) AS n FROM queued_items`. */
export function parseQueueCount(output: string): number {
	const first = jsonArray(output)[0];
	if (!isRecord(first)) return 0;
	return numberOr(first.n ?? first.count, 0);
}

/** The previews of the first queued items: the text a person typed, flattened and shortened. */
export function parseQueuePreviews(output: string): string[] {
	const previews: string[] = [];
	for (const raw of jsonArray(output)) {
		if (!isRecord(raw)) continue;
		const payload = text(raw.payload_json);
		if (payload === null) continue;
		const preview = previewOfPayload(payload);
		if (preview !== "") previews.push(preview);
	}
	return previews;
}

/** The first text in a queued item's `payload_json` (a `UserInput`), flattened and at most 80 characters. */
export function previewOfPayload(payloadJson: string): string {
	let text: string;
	try {
		const raw: unknown = JSON.parse(payloadJson);
		const found = firstText(raw);
		if (found === null) return "";
		text = found;
	} catch {
		text = payloadJson;
	}
	const flat = text.replace(/\s+/g, " ").trim();
	return flat.length > 80 ? `${flat.slice(0, 80)}…` : flat;
}

function firstText(value: unknown): string | null {
	if (Array.isArray(value)) {
		for (const item of value) {
			const found = firstText(item);
			if (found !== null) return found;
		}
		return null;
	}
	if (!isRecord(value)) return null;
	if (value.type === "text" && typeof value.text === "string" && value.text.trim() !== "") return value.text;
	for (const key of ["UserInput", "content", "payload"]) {
		if (key in value) {
			const found = firstText(value[key]);
			if (found !== null) return found;
		}
	}
	return null;
}

/** One event a rollout line can carry that the dashboard reads. */
export type RolloutEvent =
	| {
			readonly kind: "meta";
			readonly sessionId: string;
			readonly cwd: string;
			readonly originator: string;
			readonly modelProvider: string;
			readonly cliVersion: string;
			readonly time: number;
	  }
	| {
			readonly kind: "tokens";
			readonly model: string;
			readonly input: number;
			readonly output: number;
			readonly cached: number;
			readonly total: number;
	  }
	| { readonly kind: "plan"; readonly steps: readonly PlanStep[] }
	| { readonly kind: "planItem"; readonly step: string; readonly status: string }
	| { readonly kind: "taskStarted"; readonly at: number }
	| {
			readonly kind: "taskComplete";
			readonly at: number;
			readonly durationMs: number | null;
			readonly error: string | null;
	  }
	| { readonly kind: "taskAborted"; readonly at: number; readonly durationMs: number | null };

function isoTimestamp(value: unknown): number {
	if (typeof value !== "string") return 0;
	const parsed = Date.parse(value);
	return Number.isFinite(parsed) ? parsed : 0;
}

function epochMs(value: unknown): number | null {
	const seconds = numberOrNull(value);
	return seconds === null ? null : seconds < 1e12 ? seconds * 1000 : seconds;
}

function tokenEvent(usage: Record<string, unknown>, model: string): RolloutEvent {
	const input = numberOr(usage.input_tokens, 0);
	const output = numberOr(usage.output_tokens, 0);
	const total = numberOr(usage.total_tokens, 0) || input + output;
	return {
		kind: "tokens",
		model,
		input,
		output,
		cached: numberOr(usage.cached_input_tokens, 0),
		total,
	};
}

function planEvent(raw: unknown): RolloutEvent | null {
	let args: unknown = raw;
	if (typeof raw === "string") {
		try {
			args = JSON.parse(raw);
		} catch {
			return null;
		}
	}
	if (!isRecord(args)) return null;
	const plan = args.plan;
	if (Array.isArray(plan)) {
		const steps: PlanStep[] = [];
		for (const item of plan) {
			if (!isRecord(item) || typeof item.step !== "string") continue;
			steps.push({ step: item.step, status: typeof item.status === "string" ? item.status : "pending" });
		}
		return { kind: "plan", steps };
	}
	if (isRecord(plan) && isRecord(plan.item) && typeof plan.item.step === "string") {
		return {
			kind: "planItem",
			step: plan.item.step,
			status: typeof plan.item.status === "string" ? plan.item.status : "pending",
		};
	}
	return null;
}

/** Reads one rollout JSONL line into the event the dashboard uses; anything else is null. */
export function parseRolloutLine(line: string): RolloutEvent | null {
	if (line.trim() === "") return null;
	let raw: unknown;
	try {
		raw = JSON.parse(line);
	} catch {
		return null;
	}
	if (!isRecord(raw)) return null;
	const payload = raw.payload;
	if (!isRecord(payload)) return null;
	const time = isoTimestamp(raw.timestamp);
	if (raw.type === "session_meta") {
		return {
			kind: "meta",
			sessionId: text(payload.session_id) ?? text(payload.id) ?? "",
			cwd: text(payload.cwd) ?? "",
			originator: text(payload.originator) ?? "",
			modelProvider: text(payload.model_provider) ?? "",
			cliVersion: text(payload.cli_version) ?? "",
			time,
		};
	}
	if (raw.type === "token_usage_record") {
		const usage = isRecord(payload.thread_token_usage)
			? payload.thread_token_usage
			: isRecord(payload.usage)
				? payload.usage
				: null;
		return usage === null ? null : tokenEvent(usage, text(payload.model) ?? "");
	}
	if (raw.type === "response_item") {
		if (payload.name === "update_plan") {
			return planEvent(payload.type === "custom_tool_call" ? payload.input : payload.arguments);
		}
		return null;
	}
	if (raw.type !== "event_msg") return null;
	const type = payload.type;
	if (type === "token_count") {
		const info = payload.info;
		if (!isRecord(info) || !isRecord(info.total_token_usage)) return null;
		return tokenEvent(info.total_token_usage, "");
	}
	if (type === "task_started") {
		return { kind: "taskStarted", at: epochMs(payload.started_at) ?? time };
	}
	if (type === "task_complete") {
		const startedAt = epochMs(payload.started_at);
		const completedAt = epochMs(payload.completed_at);
		const durationMs =
			numberOrNull(payload.duration_ms) ??
			(startedAt !== null && completedAt !== null ? Math.max(0, completedAt - startedAt) : null);
		return {
			kind: "taskComplete",
			at: completedAt ?? time,
			durationMs,
			error: payload.error === undefined || payload.error === null ? null : errorText(payload.error),
		};
	}
	if (type === "turn_aborted") {
		const startedAt = epochMs(payload.started_at);
		const completedAt = epochMs(payload.completed_at);
		const durationMs =
			numberOrNull(payload.duration_ms) ??
			(startedAt !== null && completedAt !== null ? Math.max(0, completedAt - startedAt) : null);
		return { kind: "taskAborted", at: completedAt ?? time, durationMs };
	}
	return null;
}

function errorText(error: unknown): string {
	if (typeof error === "string") return error === "" ? "error" : error;
	if (isRecord(error)) {
		const message = text(error.message);
		if (message !== null && message !== "") return message;
		if (typeof error.code === "string") return error.code;
	}
	return "error";
}

/** A rollout file folded so far: its meta, last token total, plan and latest turn. */
export type SessionAccumulator = {
	meta: Extract<RolloutEvent, { kind: "meta" }> | null;
	tokens: Extract<RolloutEvent, { kind: "tokens" }> | null;
	plan: PlanStep[];
	state: SessionState;
	startedAt: number | null;
	durationMs: number | null;
	failed: boolean;
};

/** A rollout file before any line was read. */
export function emptySessionAccumulator(): SessionAccumulator {
	return { meta: null, tokens: null, plan: [], state: "unknown", startedAt: null, durationMs: null, failed: false };
}

/** Folds one event into a session's accumulator. */
export function applyRolloutEvent(acc: SessionAccumulator, event: RolloutEvent): void {
	switch (event.kind) {
		case "meta":
			acc.meta = event;
			break;
		case "tokens":
			acc.tokens = { ...event, model: event.model === "" ? (acc.tokens?.model ?? "") : event.model };
			break;
		case "plan":
			acc.plan = event.steps.map((step) => ({ step: step.step, status: step.status }));
			break;
		case "planItem": {
			const index = acc.plan.findIndex((step) => step.step === event.step);
			if (index >= 0) acc.plan[index] = { step: event.step, status: event.status };
			else acc.plan.push({ step: event.step, status: event.status });
			break;
		}
		case "taskStarted":
			acc.state = "running";
			acc.startedAt = event.at;
			acc.durationMs = null;
			acc.failed = false;
			break;
		case "taskComplete":
			acc.state = "idle";
			acc.startedAt = null;
			acc.durationMs = event.durationMs;
			acc.failed = event.error !== null;
			break;
		case "taskAborted":
			acc.state = "aborted";
			acc.startedAt = null;
			acc.durationMs = event.durationMs;
			acc.failed = false;
			break;
	}
}

/** A session with no task event for this long is no longer called running (its writer may have been killed). */
export const RUNNING_FRESH_MS = 10 * 60_000;

/**
 * One session as the page shows it. A file whose last task event said running counts as running while its mtime is
 * fresh; an older one is unknown (its process went away without a task_complete).
 */
export function summarizeSession(
	acc: SessionAccumulator,
	fallbackId: string,
	now: number,
	mtimeMs: number,
): SessionRow {
	let state: SessionState = acc.state;
	let durationMs = acc.durationMs;
	if (state === "running") {
		if (now - mtimeMs <= RUNNING_FRESH_MS) {
			durationMs = acc.startedAt === null ? null : Math.max(0, now - acc.startedAt);
		} else {
			state = "unknown";
			durationMs = null;
		}
	}
	const meta = acc.meta;
	return {
		sessionId: meta !== null && meta.sessionId !== "" ? meta.sessionId : fallbackId,
		time: meta !== null && meta.time > 0 ? meta.time : mtimeMs,
		lastActivity: mtimeMs,
		cwd: meta?.cwd ?? "",
		originator: meta?.originator ?? "",
		model: acc.tokens?.model ?? "",
		inputTokens: acc.tokens?.input ?? 0,
		outputTokens: acc.tokens?.output ?? 0,
		cachedTokens: acc.tokens?.cached ?? 0,
		totalTokens: acc.tokens?.total ?? 0,
		state,
		durationMs,
		failed: acc.failed,
		plan: acc.plan.map((step) => ({ step: step.step, status: step.status })),
	};
}

/** A worktree row with its project's folder; dirty is the count `git status --porcelain` printed, null when it failed. */
export function worktreeRow(project: string, entry: WorktreeEntry, dirty: number | null): WorktreeRow {
	return { project, path: entry.path, branch: entry.branch, head: entry.head, dirty };
}
