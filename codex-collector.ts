// The Codex sampler: the newest rollout sessions (read incrementally, only the lines the dashboard uses), the goals
// and queue databases (sqlite3, read-only) and the git worktrees of the projects recent sessions worked in. Every
// part keeps its last good value when its own read fails, and the failure is reported in `error`.
import { createReadStream, existsSync } from "node:fs";
import { readdir, realpath, stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { CodexSnapshot, CodexSummary, GoalRow, SessionRow, WorktreeRow } from "./contract.ts";
import {
	applyRolloutEvent,
	countPorcelain,
	emptySessionAccumulator,
	parseGoalsJson,
	parseQueueCount,
	parseQueuePreviews,
	parseRolloutLine,
	parseWorktrees,
	type SessionAccumulator,
	summarizeSession,
	worktreeRow,
} from "./parsers.ts";
import { run } from "./proc.ts";

/** How many of the newest rollout files the dashboard reads. */
export const MAX_SESSION_FILES = 100;
/** How often worktrees are asked again (git status is the slow part). */
const WORKTREE_TTL_MS = 30_000;
/** A launch folder stays a project (or not) for five minutes. */
const PROJECT_CACHE_TTL_MS = 300_000;
/** At most this many projects and worktrees are checked per refresh. */
const MAX_PROJECTS = 8;
const MAX_WORKTREES = 40;
/** Launch folders looked at for projects, newest session first. */
const MAX_CWD_SCAN = 40;

/** Lines a rollout file can carry that the dashboard reads; anything else is skipped before JSON.parse. */
const LINE_MARKERS = [
	'"type":"session_meta"',
	'"type":"token_usage_record"',
	'"type":"token_count"',
	'"name":"update_plan"',
	'"type":"task_started"',
	'"type":"task_complete"',
	'"type":"turn_aborted"',
];

const GOALS_SQL =
	"SELECT thread_id, goal_id, objective, status, token_budget, tokens_used, time_used_seconds, created_at_ms, updated_at_ms FROM thread_goals ORDER BY updated_at_ms DESC LIMIT 500";
const QUEUE_COUNT_SQL = "SELECT COUNT(*) AS n FROM queued_items";
const QUEUE_PREVIEW_SQL = "SELECT payload_json FROM queued_items ORDER BY created_at_ms DESC LIMIT 5";

/** One rollout file as read so far: the bytes folded in, a trailing partial line, and what they summed to. */
type FileState = {
	size: number;
	mtimeMs: number;
	offset: number;
	carry: string;
	sessionId: string;
	acc: SessionAccumulator;
};

type RolloutFile = { readonly path: string; readonly size: number; readonly mtimeMs: number };

type SnapshotPart = { readonly count: number; readonly previews: string[] };

function isInterestingLine(line: string): boolean {
	for (const marker of LINE_MARKERS) {
		if (line.includes(marker)) return true;
	}
	return false;
}

/** The session id a rollout's file name ends with, before `.jsonl`. */
export function sessionIdFromName(name: string): string {
	const match = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/.exec(name);
	return match?.[1] ?? name.replace(/\.jsonl$/, "");
}

function readFrom(path: string, start: number): Promise<string> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = [];
		const stream = createReadStream(path, { start });
		stream.on("data", (chunk: Buffer | string) => {
			chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
		});
		stream.on("error", () => reject(new Error(`无法读取 ${basename(path)}`)));
		stream.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
	});
}

/**
 * The database as sqlite3 opens it read-only: a WAL database with its `-wal` beside it is read as it is (the log's
 * latest commits are seen); without one, `immutable` reads the file as it lies. Plain `-readonly` on such a database
 * would have SQLite create a `-shm` beside it, a write into `~/.codex`.
 */
function sqliteFile(db: string): string {
	return existsSync(`${db}-wal`) ? db : `${pathToFileURL(db).href}?mode=ro&immutable=1`;
}

/** Every `rollout-*.jsonl` under `dir` with its stat, oldest directory walk in one call. */
async function listRollouts(dir: string): Promise<RolloutFile[]> {
	let entries: string[];
	try {
		entries = await readdir(dir, { recursive: true, encoding: "utf8" });
	} catch {
		return [];
	}
	const paths = entries.filter((entry) => {
		const name = basename(entry);
		return name.startsWith("rollout-") && name.endsWith(".jsonl");
	});
	const files: RolloutFile[] = [];
	const BATCH = 64;
	for (let start = 0; start < paths.length; start += BATCH) {
		const batch = paths.slice(start, start + BATCH);
		const stats = await Promise.all(batch.map((relative) => stat(join(dir, relative)).catch(() => null)));
		for (let index = 0; index < batch.length; index++) {
			const info = stats[index];
			const relative = batch[index];
			if (info === null || info === undefined || relative === undefined || !info.isFile()) continue;
			files.push({ path: join(dir, relative), size: info.size, mtimeMs: info.mtimeMs });
		}
	}
	return files;
}

/** Midnight this morning, local time. */
function todayStart(now: number): number {
	const date = new Date(now);
	return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function summarize(now: number, sessions: readonly SessionRow[], goals: readonly GoalRow[]): CodexSummary {
	const start = todayStart(now);
	let todaySessions = 0;
	let todayInputTokens = 0;
	let todayOutputTokens = 0;
	let todayCachedTokens = 0;
	let failedSessions = 0;
	let runningSessions = 0;
	for (const session of sessions) {
		if (session.lastActivity >= start) {
			todaySessions++;
			todayInputTokens += session.inputTokens;
			todayOutputTokens += session.outputTokens;
			todayCachedTokens += session.cachedTokens;
			if (session.failed) failedSessions++;
		}
		if (session.state === "running") runningSessions++;
	}
	const blockedGoals = goals.filter(
		(goal) => goal.status === "blocked" || goal.status === "usage_limited" || goal.status === "budget_limited",
	).length;
	return {
		todaySessions,
		todayInputTokens,
		todayOutputTokens,
		todayCachedTokens,
		blockedGoals,
		failedSessions,
		runningSessions,
	};
}

/** Message of an error a part of the sample threw. */
function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

type GitProject = { readonly commonDir: string; readonly cwd: string };
export type WorktreeCollectorOptions = {
	readonly run?: typeof run;
	readonly resolvePath?: (path: string) => Promise<string>;
};

async function realPath(path: string): Promise<string> {
	try {
		return await realpath(path);
	} catch {
		return resolve(path);
	}
}

/** Finds each repository once by its common git directory and lists that repository's worktrees once. */
export class WorktreeCollector {
	#projects = new Map<string, { readonly at: number; readonly project: GitProject | null }>();
	#run: typeof run;
	#resolvePath: (path: string) => Promise<string>;

	constructor(options: WorktreeCollectorOptions = {}) {
		this.#run = options.run ?? run;
		this.#resolvePath = options.resolvePath ?? realPath;
	}

	async collect(cwds: readonly string[], now: number): Promise<WorktreeRow[]> {
		const projects = new Map<string, GitProject>();
		for (const cwd of cwds) {
			const project = await this.#project(cwd, now);
			if (project !== null && !projects.has(project.commonDir)) {
				projects.set(project.commonDir, project);
				if (projects.size >= MAX_PROJECTS) break;
			}
		}

		const rows: WorktreeRow[] = [];
		const seenPaths = new Set<string>();
		for (const project of projects.values()) {
			const listing = await this.#run("git", ["-C", project.cwd, "worktree", "list", "--porcelain"], {
				timeoutMs: 5000,
			});
			const entries = parseWorktrees(listing);
			const main = entries[0];
			if (main === undefined) continue;
			const projectName = basename(await this.#resolvePath(main.path));
			const unique: { readonly entry: (typeof entries)[number]; readonly path: string }[] = [];
			for (const entry of entries) {
				if (rows.length + unique.length >= MAX_WORKTREES) break;
				const path = await this.#resolvePath(entry.path);
				if (seenPaths.has(path)) continue;
				seenPaths.add(path);
				unique.push({ entry, path });
			}
			const checked = await Promise.all(
				unique.map(async ({ entry, path }) => {
					let dirty: number | null = null;
					try {
						dirty = countPorcelain(
							await this.#run("git", ["-C", path, "status", "--porcelain"], { timeoutMs: 5000 }),
						);
					} catch {
						dirty = null;
					}
					return worktreeRow(projectName, { ...entry, path }, dirty);
				}),
			);
			rows.push(...checked);
			if (rows.length >= MAX_WORKTREES) break;
		}
		return rows;
	}

	async #project(cwd: string, now: number): Promise<GitProject | null> {
		const cached = this.#projects.get(cwd);
		if (cached !== undefined && now - cached.at < PROJECT_CACHE_TTL_MS) return cached.project;
		let project: GitProject | null = null;
		try {
			const output = (
				await this.#run("git", ["-C", cwd, "rev-parse", "--git-common-dir"], { timeoutMs: 3000 })
			).trim();
			if (output !== "") project = { commonDir: await this.#resolvePath(resolve(cwd, output)), cwd };
		} catch {
			project = null;
		}
		this.#projects.set(cwd, { at: now, project });
		return project;
	}
}

/** Reads Codex's sessions, goals, queue and worktrees on this Mac. */
export class CodexSampler {
	#home: string;
	#files = new Map<string, FileState>();
	#worktreeCollector = new WorktreeCollector();
	#worktrees: { at: number; rows: WorktreeRow[] } = { at: 0, rows: [] };
	#lastGoals: GoalRow[] = [];
	#lastQueue: SnapshotPart = { count: 0, previews: [] };
	#lastSessions: SessionRow[] = [];

	constructor(home: string) {
		this.#home = home;
	}

	/** One sample of everything Codex keeps; a failing part keeps its last value and adds its reason to `error`. */
	async sample(now = Date.now()): Promise<CodexSnapshot> {
		const problems: string[] = [];
		let sessions: SessionRow[];
		try {
			sessions = await this.#sessions(now);
			this.#lastSessions = sessions;
		} catch (error) {
			problems.push(`会话：${messageOf(error)}`);
			sessions = this.#lastSessions;
		}
		let goals: GoalRow[];
		try {
			goals = await this.#goals();
			this.#lastGoals = goals;
		} catch (error) {
			problems.push(`目标：${messageOf(error)}`);
			goals = this.#lastGoals;
		}
		let queue: SnapshotPart;
		try {
			queue = await this.#queue();
			this.#lastQueue = queue;
		} catch (error) {
			problems.push(`队列：${messageOf(error)}`);
			queue = this.#lastQueue;
		}
		let worktrees: WorktreeRow[];
		try {
			worktrees = await this.#worktreesOf(now, sessions);
		} catch (error) {
			problems.push(`工作树：${messageOf(error)}`);
			worktrees = this.#worktrees.rows;
		}
		return {
			updatedAt: now,
			error: problems.length === 0 ? null : problems.join("；"),
			summary: summarize(now, sessions, goals),
			goals,
			queue,
			sessions,
			worktrees,
		};
	}

	async #sessions(now: number): Promise<SessionRow[]> {
		const files = await listRollouts(join(this.#home, "sessions"));
		const recent = files.sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, MAX_SESSION_FILES);
		const kept = new Set(recent.map((file) => file.path));
		for (const path of [...this.#files.keys()]) {
			if (!kept.has(path)) this.#files.delete(path);
		}
		const rows: SessionRow[] = [];
		for (const file of recent) {
			const state = await this.#updateFile(this.#files.get(file.path), file.path, file.size, file.mtimeMs);
			this.#files.set(file.path, state);
			rows.push(summarizeSession(state.acc, state.sessionId, now, file.mtimeMs));
		}
		return rows.sort((a, b) => b.lastActivity - a.lastActivity);
	}

	async #updateFile(previous: FileState | undefined, path: string, size: number, mtimeMs: number): Promise<FileState> {
		const replaced =
			previous === undefined ||
			size < previous.offset ||
			mtimeMs < previous.mtimeMs ||
			(size === previous.offset && mtimeMs !== previous.mtimeMs);
		const state: FileState = replaced
			? {
					size,
					mtimeMs,
					offset: 0,
					carry: "",
					sessionId: sessionIdFromName(basename(path)),
					acc: emptySessionAccumulator(),
				}
			: previous;
		if (size > state.offset) {
			const chunk = await readFrom(path, state.offset);
			const lines = (state.carry + chunk).split("\n");
			state.carry = lines.pop() ?? "";
			for (const line of lines) {
				if (!isInterestingLine(line)) continue;
				const event = parseRolloutLine(line);
				if (event === null) continue;
				if (event.kind === "meta" && event.sessionId !== "") state.sessionId = event.sessionId;
				applyRolloutEvent(state.acc, event);
			}
			state.offset = size;
		}
		state.size = size;
		state.mtimeMs = mtimeMs;
		return state;
	}

	async #goals(): Promise<GoalRow[]> {
		const db = sqliteFile(join(this.#home, "goals_1.sqlite"));
		const output = await run("sqlite3", ["-readonly", "-json", db, GOALS_SQL], { timeoutMs: 4000 });
		return parseGoalsJson(output);
	}

	async #queue(): Promise<SnapshotPart> {
		const db = sqliteFile(join(this.#home, "queue_1.sqlite"));
		const [countOut, previewOut] = await Promise.all([
			run("sqlite3", ["-readonly", "-json", db, QUEUE_COUNT_SQL], { timeoutMs: 4000 }),
			run("sqlite3", ["-readonly", "-json", db, QUEUE_PREVIEW_SQL], { timeoutMs: 4000 }),
		]);
		return { count: parseQueueCount(countOut), previews: parseQueuePreviews(previewOut) };
	}

	async #worktreesOf(now: number, sessions: readonly SessionRow[]): Promise<WorktreeRow[]> {
		if (now - this.#worktrees.at < WORKTREE_TTL_MS) return this.#worktrees.rows;
		const cwds: string[] = [];
		for (const session of sessions) {
			if (session.cwd !== "" && !cwds.includes(session.cwd)) cwds.push(session.cwd);
			if (cwds.length >= MAX_CWD_SCAN) break;
		}
		const rows = await this.#worktreeCollector.collect(cwds, now);
		this.#worktrees = { at: now, rows };
		return rows;
	}
}
