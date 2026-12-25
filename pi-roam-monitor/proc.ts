// Running a local program for a sample: a timeout, stdout as text, and a short reason when it fails.
import { execFile } from "node:child_process";
import { basename } from "node:path";

/** How a sample's command runs. */
export type RunOptions = {
	readonly timeoutMs?: number;
	readonly env?: NodeJS.ProcessEnv;
	readonly maxBuffer?: number;
};

/** Node's own runtime warning lines: `(node:123) [CODE] Warning: …` and the `(Use … --trace-warnings …)` hint. */
function isNodeWarning(line: string): boolean {
	return /^\(node:\d+\)\s/.test(line) || line.startsWith("(Use `node ");
}

/**
 * Whether a failed `bl` call failed because Aliyun's Console session expired. `bl` renews it from the OAuth session
 * on the next call (its own hint: run the command again), so the caller can retry once instead of reporting stale.
 */
export function isExpiredConsoleSession(message: string): boolean {
	return /Console session is not logged in or has expired/i.test(message);
}

/**
 * Runs `sample`; when it fails because the Console session expired, runs it once more right away: the next `bl`
 * call renews the session from the OAuth session and succeeds. Any other failure (or a second failure) is thrown.
 */
export async function withConsoleRenewal<T>(sample: () => Promise<T>): Promise<T> {
	try {
		return await sample();
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		if (!isExpiredConsoleSession(message)) throw error;
		return await sample();
	}
}

/** A JSON object on its own line, as `bl` prints errors and warnings; null when the line is not one. */
function jsonRecord(line: string): Record<string, unknown> | null {
	if (!line.startsWith("{")) return null;
	try {
		const parsed: unknown = JSON.parse(line);
		return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: null;
	} catch {
		return null;
	}
}

/**
 * The reason a failed command prints: `bl`'s JSON error (`{"error":{"message":…,"hint":…}}`) is preferred, since
 * Node's runtime warnings (`[UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental`) sit in front of it on stderr and
 * would otherwise be mistaken for the error; then the first other line that is not a warning.
 */
export function stderrDetail(stderr: string): string | null {
	const lines = stderr
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line !== "");
	let jsonError: string | null = null;
	const rest: string[] = [];
	for (const line of lines) {
		const record = jsonRecord(line);
		if (record !== null) {
			const error = record.error;
			if (jsonError === null && typeof error === "object" && error !== null && !Array.isArray(error)) {
				const { message, hint } = error as { message?: unknown; hint?: unknown };
				if (typeof message === "string" && message !== "") {
					jsonError = typeof hint === "string" && hint !== "" ? `${message}（${hint}）` : message;
				}
			}
			continue;
		}
		if (!isNodeWarning(line)) rest.push(line);
	}
	return jsonError ?? rest[0] ?? null;
}

/**
 * Runs `file` with `args` (no shell) and answers stdout. A non-zero exit rejects with the reason on stderr when there
 * is one; a stored output past `maxBuffer` or a timeout rejects with a short reason.
 */
export function run(file: string, args: readonly string[], options: RunOptions = {}): Promise<string> {
	const timeout = options.timeoutMs ?? 5000;
	return new Promise((resolve, reject) => {
		execFile(
			file,
			[...args],
			{
				timeout,
				maxBuffer: options.maxBuffer ?? 8 * 1024 * 1024,
				env: options.env,
				encoding: "utf8",
			},
			(error, stdout, stderr) => {
				if (error === null) {
					resolve(stdout);
					return;
				}
				if (error.killed) {
					reject(new Error(`${basename(file)} 超时（${timeout} ms）`));
					return;
				}
				reject(new Error(stderrDetail(stderr) ?? error.message));
			},
		);
	});
}
