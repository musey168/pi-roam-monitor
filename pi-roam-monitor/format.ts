// Small pure formatters for the monitor pane: sizes, rates, durations, times and numbers.

const UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

/** Bytes with one unit step at 1024: "1.2 GB", "512 MB", "0 B". */
export function formatBytes(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
	let value = bytes;
	let unit = 0;
	while (value >= 1024 && unit < UNITS.length - 1) {
		value /= 1024;
		unit++;
	}
	const digits = unit === 0 ? 0 : value >= 100 ? 0 : 1;
	return `${value.toFixed(digits)} ${UNITS[unit]}`;
}

/** A byte rate: "1.2 MB/s". */
export function formatRate(bytesPerSecond: number): string {
	return `${formatBytes(bytesPerSecond)}/s`;
}

/** A span of seconds as people say it: "3 天 4 小时", "12 分钟 5 秒", "35 秒". */
export function formatDuration(totalSeconds: number): string {
	if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "—";
	const seconds = Math.floor(totalSeconds);
	const days = Math.floor(seconds / 86_400);
	const hours = Math.floor((seconds % 86_400) / 3_600);
	const minutes = Math.floor((seconds % 3_600) / 60);
	const rest = seconds % 60;
	if (days > 0) return `${days} 天 ${hours} 小时`;
	if (hours > 0) return `${hours} 小时 ${minutes} 分钟`;
	if (minutes > 0) return `${minutes} 分钟 ${rest} 秒`;
	return `${rest} 秒`;
}

function pad(value: number): string {
	return value < 10 ? `0${value}` : `${value}`;
}

/** Local wall-clock time of a day: "14:05:09". */
export function formatClock(ms: number): string {
	const date = new Date(ms);
	return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** A reset time in local words: "2027年1月23日 00:00". */
export function formatReset(ms: number): string {
	const date = new Date(ms);
	return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** A percentage with one decimal place at most: "6.2%". */
export function formatPercent(value: number): string {
	if (!Number.isFinite(value)) return "—";
	return `${value.toFixed(1)}%`;
}

/** A whole percentage: "98%". */
export function formatWholePercent(value: number): string {
	if (!Number.isFinite(value)) return "—";
	return `${Math.round(value)}%`;
}

/** A token count as the Aliyun console writes big ones: "4684.04M", "12.3K", "850". */
export function formatTokens(value: number): string {
	if (!Number.isFinite(value) || value <= 0) return "0";
	if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
	if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
	return `${Math.round(value)}`;
}

/** A local calendar day "2026-12-22" as "12/22"; anything else as it came. */
export function formatDayLabel(date: string): string {
	const parts = date.split("-");
	if (parts.length !== 3) return date;
	return `${Number(parts[1])}/${Number(parts[2])}`;
}

/** A disk size in decimal gigabytes with two decimals, as macOS's Storage pane shows it: "181.98 GB". */
export function formatDecimalGB(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return "0.00 GB";
	return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
}

/** An average duration: "4.38 秒", "438 ms", or "—" when there is no reading. */
export function formatLatency(ms: number): string {
	if (!Number.isFinite(ms) || ms <= 0) return "—";
	if (ms >= 1000) return `${(ms / 1000).toFixed(2)} 秒`;
	return `${Math.round(ms)} ms`;
}

/** A chart bucket's local label: "12/22" for a day, "15:00" for an hour. */
export function formatBucketLabel(at: number, granularity: "day" | "hour"): string {
	const date = new Date(at);
	if (granularity === "hour") return `${pad(date.getHours())}:00`;
	return `${date.getMonth() + 1}/${date.getDate()}`;
}

/** A count with thousands separators: "27,813". */
export function formatCount(value: number): string {
	if (!Number.isFinite(value)) return "—";
	return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** A local date and hour: "12/25 15:00". */
export function formatShortDateTime(ms: number): string {
	const date = new Date(ms);
	return `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:00`;
}

/** A wattage from milliwatts: "1280 mW". */
export function formatMilliwatts(mw: number): string {
	return `${Math.round(mw)} mW`;
}
