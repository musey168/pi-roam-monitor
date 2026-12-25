// Aliyun Token Plan usage statistics: reading the console gateway's envelopes and shaping its series into the
// day/hour buckets the pane draws. Pure functions over parsed JSON, queries and epoch milliseconds, so tests run
// without Aliyun.
import {
	type SubscriptionInfo,
	TOOL_CODES,
	type ToolCode,
	type ToolUsageCount,
	type ToolUsageHour,
	type UsageBucket,
	type UsageModel,
	type UsageQuery,
} from "./contract.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (typeof value === "string" && value.trim() !== "") {
		const parsed = Number(value);
		if (Number.isFinite(parsed)) return parsed;
	}
	return null;
}

/** What one console gateway answer carries: its payload, or why it failed (a login that expired included). */
export type GatewayResult =
	| { readonly ok: true; readonly payload: Record<string, unknown> }
	| { readonly ok: false; readonly expired: boolean; readonly message: string };

const NOT_LOGGED_IN = /(?:^|\.)NotLogined$/i;

/**
 * Reads a console gateway envelope:
 * `{ data: { success: false, errorCode: "BailianGateway.Login.NotLogined", … } }` for an expired (or absent) console
 * login, or `{ data: { DataV2: { data: { success: true, data: { …payload } } } } }` for an answer.
 */
export function readGatewayResult(json: unknown): GatewayResult {
	if (!isRecord(json)) return { ok: false, expired: false, message: "阿里云控制台返回了无法识别的内容" };
	const envelope = isRecord(json.data) ? json.data : null;
	if (envelope === null) return { ok: false, expired: false, message: "阿里云控制台返回中没有 data" };
	const errorCode = typeof envelope.errorCode === "string" ? envelope.errorCode : "";
	const errorMsg = typeof envelope.errorMsg === "string" ? envelope.errorMsg : "";
	if (envelope.success === false) {
		const expired = NOT_LOGGED_IN.test(errorCode) || NOT_LOGGED_IN.test(errorMsg);
		return {
			ok: false,
			expired,
			message: errorMsg !== "" ? errorMsg : errorCode !== "" ? errorCode : "阿里云控制台拒绝了请求",
		};
	}
	const dataV2 = isRecord(envelope.DataV2) ? envelope.DataV2 : null;
	const inner = dataV2 !== null && isRecord(dataV2.data) ? dataV2.data : null;
	if (inner === null) {
		return { ok: false, expired: false, message: errorMsg !== "" ? errorMsg : "阿里云控制台返回中没有 DataV2.data" };
	}
	if (inner.success === false) {
		const code = typeof inner.errorCode === "string" ? inner.errorCode : "";
		const message = typeof inner.errorMsg === "string" && inner.errorMsg !== "" ? inner.errorMsg : code;
		return {
			ok: false,
			expired: NOT_LOGGED_IN.test(code),
			message: message !== "" ? message : "阿里云控制台返回了失败",
		};
	}
	const payload = inner.data;
	if (!isRecord(payload)) return { ok: false, expired: false, message: "阿里云控制台返回中没有数据" };
	return { ok: true, payload };
}

/** The totals `getModelStatistic` gives for a period: token kinds and call statistics. */
export type ModelUsageTotals = {
	readonly totalTokens: number;
	readonly inputTokens: number;
	readonly cachedTokens: number;
	readonly outputTokens: number;
	readonly imageTokens: number;
	readonly callCount: number;
	readonly callSuccessCount: number;
	readonly callFailedCount: number;
	readonly avgCallDurationMs: number;
};

/** Reads `getModelStatistic`'s payload (`usages: [{ key, value }]` plus the requested call counts); absent is 0. */
export function parseModelStatistic(payload: Record<string, unknown>): ModelUsageTotals {
	const byKey = new Map<string, number>();
	for (const entry of Array.isArray(payload.usages) ? payload.usages : []) {
		if (!isRecord(entry)) continue;
		const key = entry.key;
		const value = finiteNumber(entry.value);
		if (typeof key === "string" && value !== null) byKey.set(key, value);
	}
	const value = (key: string): number => byKey.get(key) ?? 0;
	return {
		totalTokens: value("total_tokens"),
		inputTokens: value("input_tokens"),
		cachedTokens: value("cached_tokens"),
		outputTokens: value("output_tokens"),
		imageTokens: value("image_tokens"),
		callCount: finiteNumber(payload.callCount) ?? 0,
		callSuccessCount: finiteNumber(payload.callSuccessCount) ?? 0,
		callFailedCount: finiteNumber(payload.callFailedCount) ?? 0,
		avgCallDurationMs: finiteNumber(payload.avgCallDuration) ?? 0,
	};
}

/** One point of a `getModelMonitorDataWithOss` series: `timestamp` is the bucket's end, `value` its sum. */
export type UsagePoint = { readonly timestamp: number; readonly value: number };

/** Reads `getModelMonitorDataWithOss`'s payload into series by `usage_type` (`total_tokens`, `output_tokens`…). */
export function parseModelMonitor(payload: Record<string, unknown>): Record<string, readonly UsagePoint[]> {
	const series: Record<string, UsagePoint[]> = {};
	for (const item of Array.isArray(payload.originData) ? payload.originData : []) {
		if (!isRecord(item) || !isRecord(item.labels) || !Array.isArray(item.points)) continue;
		const type = item.labels.usage_type;
		if (typeof type !== "string" || type === "") continue;
		const points: UsagePoint[] = [];
		for (const point of item.points) {
			if (!isRecord(point)) continue;
			const timestamp = finiteNumber(point.timestamp);
			const value = finiteNumber(point.value);
			if (timestamp !== null && value !== null) points.push({ timestamp, value });
		}
		series[type] = points;
	}
	return series;
}

/** Reads the subscription answer: plan code, status, expiry, remaining days and auto-renew. */
export function parseSubscription(payload: Record<string, unknown>): SubscriptionInfo | null {
	const plan = typeof payload.specCode === "string" ? payload.specCode : "";
	if (plan === "") return null;
	return {
		plan,
		status: typeof payload.status === "string" ? payload.status : "",
		expiresAt: finiteNumber(payload.endTime) ?? 0,
		remainingDays: finiteNumber(payload.remainingDays) ?? 0,
		autoRenew: payload.autoRenewFlag === true,
	};
}

/** A model's display name: its i18n JSON (`{"zh-CN":…,"en-US":…}`), else the raw string, else its id. */
function modelDisplayName(raw: unknown, fallback: string): string {
	if (typeof raw === "string" && raw.trim() !== "") {
		try {
			const parsed: unknown = JSON.parse(raw);
			if (isRecord(parsed)) {
				for (const key of ["zh-CN", "zh", "en-US", "en"]) {
					const name = parsed[key];
					if (typeof name === "string" && name.trim() !== "") return name;
				}
			}
		} catch {
			return raw.trim();
		}
		return raw.trim();
	}
	return fallback;
}

/** Reads `listTokenPlanModels`'s payload (`list: [{ modelId, name }]`) into the model choices. */
export function parseTokenPlanModels(payload: Record<string, unknown>): UsageModel[] {
	const models: UsageModel[] = [];
	const seen = new Set<string>();
	for (const item of Array.isArray(payload.list) ? payload.list : []) {
		if (!isRecord(item)) continue;
		const id = typeof item.modelId === "string" ? item.modelId : "";
		if (id === "" || seen.has(id)) continue;
		seen.add(id);
		models.push({ id, name: modelDisplayName(item.name, id) });
	}
	return models;
}

/** A "YYYY-MM-DD" local date at midnight, or null when the text is not a real calendar date. */
export function parseLocalDate(text: string): Date | null {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
	if (match === null) return null;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const date = new Date(year, month - 1, day);
	if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
	date.setHours(0, 0, 0, 0);
	return date;
}

function addLocalDays(date: Date, days: number): Date {
	const shifted = new Date(date);
	shifted.setDate(shifted.getDate() + days);
	return shifted;
}

function localDateString(date: Date): string {
	const pad = (value: number): string => (value < 10 ? `0${value}` : `${value}`);
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Cleans a query from the page: valid dates only, deduplicated model ids, no blanks. */
export function normalizeUsageQuery(query: UsageQuery): UsageQuery {
	const customStart = parseLocalDate(query.customStart) === null ? "" : query.customStart;
	const customEnd = parseLocalDate(query.customEnd) === null ? "" : query.customEnd;
	const models: string[] = [];
	for (const model of query.models) {
		const id = model.trim();
		if (id !== "" && !models.includes(id) && models.length < 100) models.push(id);
	}
	return {
		range: query.range,
		customStart: query.range === "custom" ? customStart : query.customStart,
		customEnd: query.range === "custom" ? customEnd : query.customEnd,
		granularity: query.granularity,
		models,
	};
}

/** The local-day/default date strings for a custom range: the last 7 days up to today. */
export function defaultCustomDates(now: number): { readonly customStart: string; readonly customEnd: string } {
	const today = new Date(now);
	today.setHours(0, 0, 0, 0);
	return {
		customStart: localDateString(addLocalDays(today, -6)),
		customEnd: localDateString(today),
	};
}

/** The local time window and bucket step a query asks the gateway for. */
export function usageWindow(
	query: UsageQuery,
	now: number,
): { readonly start: number; readonly end: number; readonly stepMs: number } {
	const today = new Date(now);
	today.setHours(0, 0, 0, 0);
	let start: Date;
	let end: Date;
	switch (query.range) {
		case "30d":
			start = addLocalDays(today, -29);
			end = addLocalDays(today, 1);
			break;
		case "month":
			start = new Date(today.getFullYear(), today.getMonth(), 1);
			end = addLocalDays(today, 1);
			break;
		case "custom": {
			const from = parseLocalDate(query.customStart) ?? addLocalDays(today, -6);
			const to = parseLocalDate(query.customEnd) ?? today;
			const [first, last] = from.getTime() <= to.getTime() ? [from, to] : [to, from];
			start = new Date(first);
			start.setHours(0, 0, 0, 0);
			end = addLocalDays(new Date(last), 1);
			end.setHours(0, 0, 0, 0);
			break;
		}
		default:
			start = addLocalDays(today, -6);
			end = addLocalDays(today, 1);
	}
	return {
		start: start.getTime(),
		end: end.getTime(),
		stepMs: query.granularity === "hour" ? 3_600_000 : 86_400_000,
	};
}

/** The last 5 local hours' window (the current hour included) for the tool-usage chart. */
export function toolUsageWindow(now: number): {
	readonly start: number;
	readonly end: number;
	readonly stepMs: number;
} {
	const hour = new Date(now);
	hour.setMinutes(0, 0, 0);
	return { start: hour.getTime() - 4 * 3_600_000, end: hour.getTime() + 3_600_000, stepMs: 3_600_000 };
}

function seriesValue(series: Readonly<Record<string, readonly UsagePoint[]>>, type: string): Map<number, number> {
	return new Map((series[type] ?? []).map((point) => [point.timestamp, point.value]));
}

/**
 * Token buckets from the monitor series. A point's `timestamp` is the end of its bucket (the API sums the window
 * ending there), so the bucket starts one step earlier. Uncached input is input minus the cached part, clamped at 0.
 */
export function buildTokenBuckets(
	series: Readonly<Record<string, readonly UsagePoint[]>>,
	stepMs: number,
): UsageBucket[] {
	const totalSeries = seriesValue(series, "total_tokens");
	const inputSeries = seriesValue(series, "input_tokens");
	const cachedSeries = seriesValue(series, "cached_tokens");
	const outputSeries = seriesValue(series, "output_tokens");
	const timestamps = [
		...new Set([...totalSeries.keys(), ...inputSeries.keys(), ...cachedSeries.keys(), ...outputSeries.keys()]),
	].sort((a, b) => a - b);
	return timestamps.map((timestamp) => {
		const inputTokens = inputSeries.get(timestamp) ?? 0;
		const cachedTokens = cachedSeries.get(timestamp) ?? 0;
		const outputTokens = outputSeries.get(timestamp) ?? 0;
		const totalTokens = totalSeries.get(timestamp) ?? inputTokens + outputTokens;
		return {
			at: timestamp - stepMs,
			cachedTokens,
			uncachedTokens: Math.max(0, inputTokens - cachedTokens),
			outputTokens,
			totalTokens,
		};
	});
}

/** Hourly tool-call buckets from the monitor series: each hour's total and the per-kind counts. */
export function buildToolHours(
	series: Readonly<Record<string, readonly UsagePoint[]>>,
	stepMs: number,
): { readonly hours: ToolUsageHour[]; readonly total: number } {
	const byTool = new Map<ToolCode, Map<number, number>>(TOOL_CODES.map((code) => [code, seriesValue(series, code)]));
	const timestampSet = new Set<number>();
	for (const points of byTool.values()) {
		for (const timestamp of points.keys()) timestampSet.add(timestamp);
	}
	const timestamps = [...timestampSet].sort((a, b) => a - b);
	let total = 0;
	const hours = timestamps.map((timestamp) => {
		const counts: ToolUsageCount[] = TOOL_CODES.map((tool) => ({
			tool,
			count: byTool.get(tool)?.get(timestamp) ?? 0,
		}));
		const hourTotal = counts.reduce((sum, entry) => sum + entry.count, 0);
		total += hourTotal;
		const date = new Date(timestamp - stepMs);
		const pad = (value: number): string => (value < 10 ? `0${value}` : `${value}`);
		return { hour: `${pad(date.getHours())}:00`, total: hourTotal, counts };
	});
	return { hours, total };
}
