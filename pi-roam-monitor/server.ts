// The monitor on the server: one remote object (`Monitor`) holding the snapshots (this Mac, its disk breakdown, the
// Token Plan quota and its usage statistics). Each sampler runs its own loop while the object is live (the page holds
// it), writes its own writable, and keeps its last good value when a sample fails. The samplers live for the life of
// the facet so the local trend survives a page closing and reopening.
import { existsSync, readdirSync, readFileSync } from "node:fs";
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
import type { DiskSnapshot, LocalSnapshot, TokenPlanSnapshot, UsageQuery, UsageStatsSnapshot } from "./contract.ts";
import { Monitor } from "./contract.ts";
import { collectDiskBreakdown, type DiskBreakdownReading } from "./disk-breakdown.ts";
import { withError } from "./health.ts";
import { LocalSampler } from "./local-collector.ts";
import { messages } from "./messages.ts";
import { parseTokenPlan } from "./parsers.ts";
import { isExpiredConsoleSession, run, withConsoleRenewal } from "./proc.ts";
import { DEFAULT_USAGE_QUERY, EMPTY_DISK, EMPTY_LOCAL, EMPTY_TOKEN_PLAN, EMPTY_USAGE } from "./snapshots.ts";
import {
	buildTokenBuckets,
	buildToolHours,
	normalizeUsageQuery,
	parseModelMonitor,
	parseModelStatistic,
	parseSubscription,
	parseTokenPlanModels,
	readGatewayResult,
	toolUsageWindow,
	usageWindow,
} from "./usage.ts";

/** How often each source is sampled while the monitor is held. */
export const LOCAL_INTERVAL_MS = 10_000;
export const TOKEN_PLAN_INTERVAL_MS = 300_000;
/** The disk breakdown runs `du` over the home folder, so it is sampled slowly and cached between opens. */
export const DISK_INTERVAL_MS = 900_000;

/** `bl` answers in about a second; a slow network gets a little longer before the sample is reported failed. */
const BL_TIMEOUT_MS = 20_000;

/** Aliyun's console gateway answers quickly; a slow network gets this long before the sample is reported failed. */
const GATEWAY_TIMEOUT_MS = 15_000;

/** The console gateway APIs the quota's usage statistics come from (the console page's own calls). */
const MODEL_STATISTIC_API = "zeldaEasy.bailian-telemetry.platform-model.getModelStatistic";
const MODEL_MONITOR_API = "zeldaEasy.bailian-telemetry.platform-model.getModelMonitorDataWithOss";
const SUBSCRIPTION_API = "zeldaHttp.apikeyMgr./tokenplan/personal/api/v2/subscription";
const TOKEN_PLAN_MODELS_API = "zeldaHttp.dashscopeModel./zelda/api/v1/modelCenter/listTokenPlanModels";

/** The call-statistics fields `getModelStatistic` needs named together to compute them. */
const STATISTIC_FIELDS = [
	"callCount",
	"callSuccessCount",
	"callFailedCount",
	"call4xxErrorCount",
	"call5xxErrorCount",
	"avgCallDuration",
	"avgFirstTokenDuration",
	"resourceCount",
];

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

/** The console login `bl` keeps: which gateway to ask, the region and site, and the console token to send. */
type BlConsoleSession = {
	readonly token: string;
	readonly gateway: string;
	readonly region: string;
	readonly site: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Reads the console token `bl` saved for the active profile (`~/.bailian/config.json` → its OAuth session file's
 * `consoleTokens`, keyed by `[region, site, switchAgent, gateway]`). Read-only, like `bl`'s own use of it.
 */
function readBlConsoleSession(): BlConsoleSession {
	const dir = join(homedir(), ".bailian");
	let config: unknown;
	try {
		config = JSON.parse(readFileSync(join(dir, "config.json"), "utf8"));
	} catch {
		throw new Error(
			"找不到阿里云配置（~/.bailian/config.json）；请安装 bl 并运行 bl auth login --oauth --config token-plan",
		);
	}
	const root = isRecord(config) ? config : {};
	const profileName = typeof root.active_config === "string" ? root.active_config : "token-plan";
	const profile = isRecord(root[profileName]) ? root[profileName] : null;
	const oauth = profile !== null && isRecord(profile.aliyun_oauth) ? profile.aliyun_oauth : null;
	if (oauth === null || typeof oauth.session_ref !== "string" || typeof oauth.console_gateway !== "string") {
		throw new Error("阿里云配置里没有控制台登录；请运行 bl auth login --oauth --config token-plan");
	}
	const region =
		typeof oauth.console_region === "string"
			? oauth.console_region
			: typeof profile?.console_region === "string"
				? profile.console_region
				: "cn-beijing";
	const site =
		typeof oauth.console_site === "string"
			? oauth.console_site
			: typeof profile?.console_site === "string"
				? profile.console_site
				: "domestic";
	const gateway = oauth.console_gateway;
	let session: unknown;
	try {
		const file = JSON.parse(readFileSync(join(dir, "oauth", `${oauth.session_ref}.json`), "utf8"));
		session = isRecord(file) ? file.session : null;
	} catch {
		throw new Error("找不到阿里云登录会话；请运行 bl auth login --oauth --config token-plan");
	}
	const tokens = isRecord(session) && isRecord(session.consoleTokens) ? session.consoleTokens : {};
	let token: string | null = null;
	for (const [key, value] of Object.entries(tokens)) {
		if (!isRecord(value) || typeof value.token !== "string") continue;
		try {
			const parsed: unknown = JSON.parse(key);
			if (Array.isArray(parsed) && parsed[0] === region && parsed[1] === site && parsed[3] === gateway) {
				token = value.token;
				break;
			}
		} catch {
			// A key that is not JSON is not this gateway's entry.
		}
	}
	if (token === null) {
		throw new Error("阿里云控制台还没有登录；请运行 bl auth login --oauth --config token-plan");
	}
	return { token, gateway, region, site };
}

/** The console login was rejected: `bl` renews it on its next call, so the caller renews through `bl` and retries. */
class ConsoleSessionExpiredError extends Error {}

/**
 * Calls one console gateway RPC as the console page does: form-encoded `params` with the `V2` ONE_CONSOLE
 * cornerstone, the token as a bearer, and the gateway's `BroadScopeAspnGateway` action over `sfm_bailian`.
 */
async function consoleRpc(
	session: BlConsoleSession,
	api: string,
	data: Record<string, unknown>,
): Promise<Record<string, unknown>> {
	const params = JSON.stringify({
		Api: api,
		V: "1.0",
		Data: {
			...data,
			cornerstoneParam: {
				protocol: "V2",
				console: "ONE_CONSOLE",
				productCode: "p_efm",
				switchUserType: 3,
				consoleSite: "BAILIAN_ALIYUN",
			},
		},
	});
	const url = `${session.gateway}/cli/api.json?action=BroadScopeAspnGateway&product=sfm_bailian&api=${encodeURIComponent(api)}`;
	const body = new URLSearchParams({ params, region: session.region });
	let response: Response;
	try {
		response = await fetch(url, {
			method: "POST",
			headers: {
				Accept: "*/*",
				"Content-Type": "application/x-www-form-urlencoded",
				Authorization: `Bearer ${session.token}`,
			},
			body,
			signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
		});
	} catch (error) {
		const name = error instanceof Error ? error.name : "";
		if (name === "TimeoutError") throw new Error(`阿里云控制台超时（${GATEWAY_TIMEOUT_MS} ms）`);
		throw new Error(`连不上阿里云控制台：${messageOf(error)}`);
	}
	let json: unknown;
	try {
		json = JSON.parse(await response.text());
	} catch {
		throw new Error(`阿里云控制台返回了无法解析的内容（HTTP ${response.status}）`);
	}
	const result = readGatewayResult(json);
	if (!result.ok) {
		if (result.expired) throw new ConsoleSessionExpiredError(result.message);
		throw new Error(result.message);
	}
	return result.payload;
}

/** Everything one usage-statistics sample calls, in parallel, for `query`. */
async function fetchUsageStats(session: BlConsoleSession, query: UsageQuery): Promise<UsageStatsSnapshot> {
	const now = Date.now();
	const window = usageWindow(query, now);
	const tools = toolUsageWindow(now);
	const metricFilters = [{ aggMethod: "sum", metricName: "model_usage" }];
	const modelFilter = query.models.length > 0 ? { models: query.models } : {};
	const [statJson, seriesJson, toolJson, subscriptionJson, modelsJson] = await Promise.all([
		consoleRpc(session, MODEL_STATISTIC_API, {
			reqDTO: {
				productMode: "TokenPlanPersonal",
				usageMetricFilters: metricFilters,
				statisticFields: STATISTIC_FIELDS,
				startTime: window.start,
				endTime: window.end,
				...modelFilter,
			},
		}),
		consoleRpc(session, MODEL_MONITOR_API, {
			reqDTO: {
				productMode: "TokenPlanPersonal",
				startTime: window.start,
				endTime: window.end,
				step: window.stepMs / 1000,
				metricFilters,
				...modelFilter,
			},
		}),
		consoleRpc(session, MODEL_MONITOR_API, {
			reqDTO: {
				productMode: "TokenPlanPersonal",
				startTime: tools.start,
				endTime: tools.end,
				step: tools.stepMs / 1000,
				metricFilters,
				...modelFilter,
			},
		}),
		consoleRpc(session, SUBSCRIPTION_API, { queryInstanceInfoRequest: {} }),
		consoleRpc(session, TOKEN_PLAN_MODELS_API, {
			input: { pageNo: 1, pageSize: 100, edition: "PERSONAL" },
		}),
	]);
	const totals = parseModelStatistic(statJson);
	const toolReading = buildToolHours(parseModelMonitor(toolJson), tools.stepMs);
	return {
		updatedAt: Date.now(),
		error: null,
		query,
		totalTokens: totals.totalTokens,
		inputTokens: totals.inputTokens,
		cachedTokens: totals.cachedTokens,
		outputTokens: totals.outputTokens,
		imageTokens: totals.imageTokens,
		cacheHitPercent: totals.inputTokens > 0 ? (totals.cachedTokens / totals.inputTokens) * 100 : null,
		callCount: totals.callCount,
		callSuccessCount: totals.callSuccessCount,
		callFailedCount: totals.callFailedCount,
		callSuccessPercent: totals.callCount > 0 ? (totals.callSuccessCount / totals.callCount) * 100 : null,
		avgCallDurationMs: totals.avgCallDurationMs,
		buckets: buildTokenBuckets(parseModelMonitor(seriesJson), window.stepMs),
		models: parseTokenPlanModels(modelsJson),
		subscription: parseSubscription(subscriptionJson),
		toolHours: toolReading.hours,
		toolTotal: toolReading.total,
	};
}

/**
 * One usage-statistics sample. When the console gateway says the login is not logged in (its session token expires
 * daily), renew it through `bl` (its next call exchanges a fresh console token) and retry once.
 */
async function sampleUsageStats(query: UsageQuery): Promise<UsageStatsSnapshot> {
	try {
		try {
			return await fetchUsageStats(readBlConsoleSession(), query);
		} catch (error) {
			if (!(error instanceof ConsoleSessionExpiredError)) throw error;
			await withConsoleRenewal(sampleTokenPlanOnce);
			return await fetchUsageStats(readBlConsoleSession(), query);
		}
	} catch (error) {
		if (error instanceof ConsoleSessionExpiredError) {
			throw new Error("阿里云控制台会话已过期，自动续期失败；请运行 bl auth login --oauth --config token-plan");
		}
		throw error;
	}
}

/** The last disk breakdown, reused while fresh so reopening the pane does not rerun `du` over the home folder. */
let diskCache: { readonly at: number; readonly reading: DiskBreakdownReading } | null = null;

async function sampleDisk(): Promise<DiskSnapshot> {
	const now = Date.now();
	if (diskCache !== null && now - diskCache.at < DISK_INTERVAL_MS) {
		return { updatedAt: diskCache.at, error: null, ...diskCache.reading };
	}
	const reading = await collectDiskBreakdown();
	const at = Date.now();
	diskCache = { at, reading };
	return { updatedAt: at, error: null, ...reading };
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

/**
 * The usage sampler's loop: like `sampleForever`, but reads the query writable at each turn and drops a result whose
 * query has changed meanwhile (the method that changed it samples for the new query itself).
 */
async function sampleUsageForever(
	ctx: Context,
	write: Writable<UsageStatsSnapshot>,
	query: Writable<UsageQuery>,
): Promise<void> {
	for (;;) {
		const startedAt = Date.now();
		const current = query.value;
		try {
			const next = await sampleUsageStats(current);
			if (query.value === current) write.set(next);
		} catch (error) {
			if (ctx.abortSignal?.aborted === true) return;
			if (query.value === current) write.set(withError(write.value, messageOf(error)));
		}
		try {
			await sleep(Math.max(0, TOKEN_PLAN_INTERVAL_MS - (Date.now() - startedAt)), ctx);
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
			const disk = self.writable<DiskSnapshot>(EMPTY_DISK);
			const tokenPlan = self.writable<TokenPlanSnapshot>(EMPTY_TOKEN_PLAN);
			const usage = self.writable<UsageStatsSnapshot>(EMPTY_USAGE);
			const usageQuery = self.writable<UsageQuery>(DEFAULT_USAGE_QUERY);
			self.onLive((ctx) => sampleForever(ctx, LOCAL_INTERVAL_MS, local, () => localSampler.sample(ctx)));
			self.onLive((ctx) => sampleForever(ctx, DISK_INTERVAL_MS, disk, sampleDisk));
			self.onLive((ctx) => sampleForever(ctx, TOKEN_PLAN_INTERVAL_MS, tokenPlan, sampleTokenPlan));
			self.onLive((ctx) => sampleUsageForever(ctx, usage, usageQuery));

			const storeUsageError = (error: unknown): void => {
				usage.set(withError(usage.value, messageOf(error)));
			};
			const setUsageQuery = async (nextQuery: UsageQuery, ctx: Context): Promise<null> => {
				const normalized = normalizeUsageQuery(nextQuery);
				usageQuery.set(normalized);
				usage.set({ ...usage.value, query: normalized });
				try {
					const next = await sampleUsageStats(normalized);
					if (ctx.abortSignal?.aborted !== true) usage.set(next);
				} catch (error) {
					if (ctx.abortSignal?.aborted !== true) storeUsageError(error);
				}
				return null;
			};
			const refresh = async (_empty: Record<never, never>, ctx: Context): Promise<null> => {
				const [planResult, usageResult] = await Promise.allSettled([
					sampleTokenPlan(),
					sampleUsageStats(usageQuery.value),
				]);
				if (ctx.abortSignal?.aborted === true) return null;
				if (planResult.status === "fulfilled") tokenPlan.set(planResult.value);
				else tokenPlan.set(withError(tokenPlan.value, messageOf(planResult.reason)));
				if (usageResult.status === "fulfilled") usage.set(usageResult.value);
				else storeUsageError(usageResult.reason);
				return null;
			};
			return {
				local: self.derive([local], ([value]) => value),
				disk: self.derive([disk], ([value]) => value),
				tokenPlan: self.derive([tokenPlan], ([value]) => value),
				usage: self.derive([usage], ([value]) => value),
				setUsageQuery,
				refresh,
			};
		},
		{ admit: admitPerson },
	);
});
