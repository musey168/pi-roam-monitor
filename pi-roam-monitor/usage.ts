// Aliyun Token Plan usage statistics: reading the console gateway's envelopes and shaping its series into the daily
// token buckets the pane draws. Pure functions over parsed JSON and epoch milliseconds, so tests run without Aliyun.
import type { TokenUsageDay } from "./contract.ts";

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

/** The token totals `getModelStatistic` gives for a period. */
export type ModelUsageTotals = {
	readonly totalTokens: number;
	readonly inputTokens: number;
	readonly cachedTokens: number;
	readonly outputTokens: number;
};

/** Reads `getModelStatistic`'s payload (`usages: [{ key, value }]`); absent keys read as 0. */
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

function pad2(value: number): string {
	return value < 10 ? `0${value}` : `${value}`;
}

/** The local calendar day of a bucket's start: "2026-12-22". */
export function localDayLabel(ms: number): string {
	const date = new Date(ms);
	return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function seriesValue(series: Readonly<Record<string, readonly UsagePoint[]>>, type: string): Map<number, number> {
	return new Map((series[type] ?? []).map((point) => [point.timestamp, point.value]));
}

/**
 * Daily token buckets from the monitor series. A point's `timestamp` is the end of its bucket (the API sums the
 * day before it), so the day label is the local date one step before `timestamp`. Uncached input is input minus the
 * cached part, clamped at 0.
 */
export function buildTokenDays(
	series: Readonly<Record<string, readonly UsagePoint[]>>,
	stepMs: number,
): TokenUsageDay[] {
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
			date: localDayLabel(timestamp - stepMs),
			cachedTokens,
			uncachedTokens: Math.max(0, inputTokens - cachedTokens),
			outputTokens,
			totalTokens,
		};
	});
}
