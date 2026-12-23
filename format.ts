// Small pure formatters for the monitor page: sizes, rates, durations, times and counts.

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

/** A span of milliseconds as `formatDuration` says it. */
export function formatDurationMs(ms: number | null): string {
	return ms === null ? "—" : formatDuration(ms / 1000);
}

function pad(value: number): string {
	return value < 10 ? `0${value}` : `${value}`;
}

/** Local wall-clock time of a day: "14:05:09". */
export function formatClock(ms: number): string {
	const date = new Date(ms);
	return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Local day and time: "12月23日 14:05". */
export function formatDayTime(ms: number): string {
	const date = new Date(ms);
	return `${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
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

/** A token count in short form: "1.2M", "34.5K", "980". */
export function formatTokens(value: number): string {
	if (!Number.isFinite(value) || value < 0) return "0";
	if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
	if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
	return `${Math.round(value)}`;
}

/** A wattage from milliwatts: "1280 mW". */
export function formatMilliwatts(mw: number): string {
	return `${Math.round(mw)} mW`;
}
