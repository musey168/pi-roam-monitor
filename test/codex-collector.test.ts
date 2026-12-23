// Worktree discovery: repositories are keyed by their git common directory, listed once, and their rows deduplicated
// by real path.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WorktreeCollector, type WorktreeCollectorOptions } from "../codex-collector.ts";

describe("WorktreeCollector", () => {
	it("lists a repository once for all its worktree sessions and deduplicates rows by real path", async () => {
		const calls: string[][] = [];
		const output = [
			"worktree /repos/herdr-musey",
			"HEAD 1111111111111111111111111111111111111111",
			"branch refs/heads/main",
			"",
			"worktree /tmp/herdr-musey-link",
			"HEAD 2222222222222222222222222222222222222222",
			"detached",
			"",
			"worktree /tmp/herdr-musey-wt",
			"HEAD 3333333333333333333333333333333333333333",
			"branch refs/heads/feature",
			"",
		].join("\n");
		const run: NonNullable<WorktreeCollectorOptions["run"]> = async (_file, args) => {
			calls.push([...args]);
			if (args[2] === "rev-parse") return "/repos/herdr-musey/.git\n";
			if (args[2] === "worktree") return output;
			if (args[2] === "status") return "";
			throw new Error(`unexpected git arguments: ${args.join(" ")}`);
		};
		const resolvePath = async (path: string): Promise<string> =>
			path === "/tmp/herdr-musey-link" ? "/tmp/herdr-musey-wt" : path;
		const collector = new WorktreeCollector({ run, resolvePath });

		const rows = await collector.collect(
			[
				"/repos/herdr-musey",
				"/repos/herdr-musey/.treehouse/9/herdr-musey",
				"/repos/herdr-musey/.treehouse/10/herdr-musey",
			],
			1_000,
		);

		assert.deepEqual(rows, [
			{
				project: "herdr-musey",
				path: "/repos/herdr-musey",
				branch: "main",
				head: "1111111",
				dirty: 0,
			},
			{
				project: "herdr-musey",
				path: "/tmp/herdr-musey-wt",
				branch: "",
				head: "2222222",
				dirty: 0,
			},
		]);
		assert.equal(calls.filter((args) => args[2] === "worktree").length, 1);
		assert.equal(calls.filter((args) => args[2] === "status").length, 2);
		assert.equal(calls.filter((args) => args[2] === "rev-parse").length, 3);
	});
});
