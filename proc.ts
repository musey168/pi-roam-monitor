// Running a local program for a sample: a timeout, stdout as text, and a short reason when it fails.
import { execFile } from "node:child_process";
import { basename } from "node:path";

/** How a sample's command runs. */
export type RunOptions = {
	readonly timeoutMs?: number;
	readonly env?: NodeJS.ProcessEnv;
	readonly maxBuffer?: number;
};

/**
 * Runs `file` with `args` (no shell) and answers stdout. A non-zero exit rejects with the first stderr line when there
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
				const detail = stderr
					.split(/\r?\n/)
					.map((line) => line.trim())
					.find((line) => line !== "");
				reject(new Error(detail ?? error.message));
			},
		);
	});
}
