// The monitor on the server: one remote object (`Monitor`) holding the two snapshots. Each sampler runs its own loop
// while the object is live (the page holds it), writes its own writable, and keeps its last good value when a sample
// fails. The samplers live for the life of the facet so the local trend survives a page closing and reopening.
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
	type Admission,
	type AdmitSelf,
	allow,
	type Context,
	constant,
	defineFacet,
	deny,
	type PiRoamPrincipal,
	sleep,
	type Watchable,
	type Writable,
} from "@earendil-works/pi-roam/v1";
import type { LocalSnapshot, TokenPlanSnapshot } from "./contract.ts";
import { Monitor } from "./contract.ts";
import { withError } from "./health.ts";
import { LocalSampler } from "./local-collector.ts";
import { messages } from "./messages.ts";
import { parseTokenPlan } from "./parsers.ts";
import { isExpiredConsoleSession, run, withConsoleRenewal } from "./proc.ts";
import { EMPTY_LOCAL, EMPTY_TOKEN_PLAN } from "./snapshots.ts";

/** How often each source is sampled while the monitor is held. */
export const LOCAL_INTERVAL_MS = 10_000;
export const TOKEN_PLAN_INTERVAL_MS = 300_000;

/** `bl` answers in about a second; a slow network gets a little longer before the sample is reported failed. */
const BL_TIMEOUT_MS = 20_000;

const PERSON: Admission<Record<never, never>> = allow({});
const NOT_A_PERSON = deny("monitor: only a person can watch this Mac", messages.message("noPerson"));

/** Admits any person: the monitor shows this Mac's readings to whoever is signed in to it. */
function admitPerson(_params: object, principal: PiRoamPrincipal, _self: AdmitSelf): Watchable<Admission<object>> {
	return constant(principal.kind === "person" ? PERSON : NOT_A_PERSON);
}

type Command = { readonly file: string; readonly args: string[]; readonly env: NodeJS.ProcessEnv };

/** Newest nvm Node first, so a Node without `bl` is skipped in favour of the one that has it. */
function compareVersions(a: string, b: string): number {
	return a.localeCompare(b, undefined, { numeric: true });
}

/**
 * The `bl` command: an nvm's `bl` run by the Node beside it (the service's PATH may have neither), else `bl` from
 * PATH. The version's bin folder is put first on PATH so a shebang's `env node` finds the same Node.
 */
function blCommand(): Command {
	const args = ["usage", "token-plan", "--output", "json"];
	const versionsDir = join(homedir(), ".nvm", "versions", "node");
	try {
		const versions = readdirSync(versionsDir).sort(compareVersions).reverse();
		for (const version of versions) {
			const binDir = join(versionsDir, version, "bin");
			const bl = join(binDir, "bl");
			if (!existsSync(bl)) continue;
			const env = { ...process.env, PATH: `${binDir}:${process.env.PATH ?? ""}` };
			const node = join(binDir, "node");
			return existsSync(node) ? { file: node, args: [bl, ...args], env } : { file: bl, args, env };
		}
	} catch {
		// No nvm directory: fall through to PATH.
	}
	return { file: "bl", args, env: process.env };
}

/** One Token Plan reading from `bl`; a reply without JSON is an error, not "no quota data". */
async function sampleTokenPlanOnce(): Promise<TokenPlanSnapshot> {
	const command = blCommand();
	const output = await run(command.file, command.args, { timeoutMs: BL_TIMEOUT_MS, env: command.env });
	const reading = parseTokenPlan(output);
	if (reading === null) throw new Error("无法解析 bl 的输出");
	return {
		updatedAt: Date.now(),
		error: null,
		percent: reading.percent,
		resetAt: reading.resetAt,
		hasQuotaData: reading.hasQuotaData,
	};
}

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/**
 * One Token Plan reading. Aliyun's Console session token lasts a day; the first `bl` call after it expired fails
 * with "Console session is not logged in or has expired." and `bl` renews it from the OAuth session on its next
 * call (its hint: run the command again). So retry once right away rather than waiting a whole poll interval and
 * leaving the pane marked stale for five minutes every day.
 */
async function sampleTokenPlan(): Promise<TokenPlanSnapshot> {
	try {
		return await withConsoleRenewal(sampleTokenPlanOnce);
	} catch (error) {
		const message = messageOf(error);
		if (!isExpiredConsoleSession(message)) throw error;
		throw new Error(`阿里云控制台会话已过期，自动续期失败：${message}`);
	}
}

/**
 * Samples `write` every `intervalMs` until `ctx` aborts. A failed sample keeps the last snapshot and records why; the
 * loop never lets an error escape (onLive would restart it on a backoff instead of waiting its interval).
 */
async function sampleForever<T extends { readonly error: string | null; readonly updatedAt: number }>(
	ctx: Context,
	intervalMs: number,
	write: Writable<T>,
	sample: () => Promise<T>,
): Promise<void> {
	for (;;) {
		const startedAt = Date.now();
		try {
			write.set(await sample());
		} catch (error) {
			if (ctx.abortSignal?.aborted === true) return;
			write.set(withError(write.value, messageOf(error)));
		}
		try {
			await sleep(Math.max(0, intervalMs - (Date.now() - startedAt)), ctx);
		} catch {
			return;
		}
	}
}

export default defineFacet((host) => {
	const localSampler = new LocalSampler();

	host.serve(
		Monitor,
		(_params, _principal, _admitted, self) => {
			const local = self.writable<LocalSnapshot>(EMPTY_LOCAL);
			const tokenPlan = self.writable<TokenPlanSnapshot>(EMPTY_TOKEN_PLAN);
			self.onLive((ctx) => sampleForever(ctx, LOCAL_INTERVAL_MS, local, () => localSampler.sample(ctx)));
			self.onLive((ctx) => sampleForever(ctx, TOKEN_PLAN_INTERVAL_MS, tokenPlan, sampleTokenPlan));
			return {
				local: self.derive([local], ([value]) => value),
				tokenPlan: self.derive([tokenPlan], ([value]) => value),
			};
		},
		{ admit: admitPerson },
	);
});
