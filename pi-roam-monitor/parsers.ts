// Pure parsers for the monitor's raw inputs: powermetrics text, bl's JSON, df, netstat, vm_stat and sysctl's swapusage.
import type { DiskRow } from "./contract.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numberOrNull(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** What powermetrics' gpu_power sampler says: the GPU's active residency (%) and power (mW); null when absent. */
export type PowermetricsReading = { readonly gpuActivePercent: number | null; readonly gpuPowerMw: number | null };

/** Reads `GPU HW active residency:` and `GPU Power:` out of powermetrics' gpu_power output. */
export function parsePowermetrics(output: string): PowermetricsReading {
	const active = /GPU HW active residency:\s*([\d.]+)\s*%/.exec(output);
	const power = /GPU Power:\s*([\d.]+)\s*mW/.exec(output);
	return {
		gpuActivePercent: active === null ? null : numberOrNull(Number(active[1])),
		gpuPowerMw: power === null ? null : numberOrNull(Number(power[1])),
	};
}

/** Aliyun Token Plan's reading: this month's share used (0..100), when it resets (epoch ms), and whether quota data came. */
export type TokenPlanReading = {
	readonly percent: number | null;
	readonly resetAt: number | null;
	readonly hasQuotaData: boolean;
};

/**
 * Parses `bl usage token-plan --output json`. stdout may carry warnings before the JSON, so the object is cut from the
 * first `{` to the last `}`; a reply that is not JSON at all is null (a parse failure, not "no data").
 */
export function parseTokenPlan(output: string): TokenPlanReading | null {
	const start = output.indexOf("{");
	const end = output.lastIndexOf("}");
	if (start < 0 || end <= start) return null;
	let raw: unknown;
	try {
		raw = JSON.parse(output.slice(start, end + 1));
	} catch {
		return null;
	}
	if (!isRecord(raw)) return null;
	const share = numberOrNull(raw.per1MonthPercentage);
	return {
		percent: share === null ? null : share * 100,
		resetAt: numberOrNull(raw.per1MonthResetTime),
		hasQuotaData: raw.hasQuotaData === true,
	};
}

/** A mount the monitor shows: the root, the data volume, and real volumes under `/Volumes`. */
function isMeaningfulMount(filesystem: string, mount: string): boolean {
	if (mount === "/" || mount === "/System/Volumes/Data") return true;
	return mount.startsWith("/Volumes/") && filesystem.startsWith("/dev/");
}

/**
 * Parses `df -k`, keeping `/`, `/System/Volumes/Data` and `/Volumes/*` device volumes. A volume's usable size is its
 * used plus available blocks (APFS volumes share a container, so the total column counts the whole container); the
 * percentage is the one df prints.
 */
export function parseDf(output: string): DiskRow[] {
	const rows: DiskRow[] = [];
	for (const line of output.split(/\r?\n/)) {
		const match = /^(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)%\s+\S+\s+\S+\s+\S+\s+(.+)$/.exec(line);
		if (match === null) continue;
		const filesystem = match[1] ?? "";
		const mount = (match[6] ?? "").trim();
		if (!isMeaningfulMount(filesystem, mount)) continue;
		const usedBlocks = Number(match[3]);
		const availableBlocks = Number(match[4]);
		const capacity = Number(match[5]);
		const totalBlocks = usedBlocks + availableBlocks;
		if (!Number.isFinite(totalBlocks) || totalBlocks <= 0) continue;
		rows.push({
			mount,
			usedBytes: usedBlocks * 1024,
			totalBytes: totalBlocks * 1024,
			percent: Number.isFinite(capacity) ? capacity : (usedBlocks / totalBlocks) * 100,
		});
	}
	return rows;
}

/**
 * Sums Ibytes and Obytes over the interfaces in `netstat -ib`. One interface prints a row per address with the same
 * counters, so each interface counts once (its largest reading).
 */
export function parseNetstatTotals(output: string): { readonly rx: number; readonly tx: number } | null {
	const perInterface = new Map<string, { rx: number; tx: number }>();
	for (const line of output.split(/\r?\n/)) {
		const tokens = line.trim().split(/\s+/);
		if (tokens.length < 10) continue;
		const name = tokens[0];
		if (name === undefined || name === "Name") continue;
		const tail = tokens.slice(-7).map((token) => (token === "-" ? 0 : Number(token)));
		if (tail.some((value) => !Number.isFinite(value))) continue;
		const rx = tail[2] ?? 0;
		const tx = tail[5] ?? 0;
		const previous = perInterface.get(name);
		perInterface.set(name, {
			rx: Math.max(rx, previous?.rx ?? 0),
			tx: Math.max(tx, previous?.tx ?? 0),
		});
	}
	if (perInterface.size === 0) return null;
	let rx = 0;
	let tx = 0;
	for (const counters of perInterface.values()) {
		rx += counters.rx;
		tx += counters.tx;
	}
	return { rx, tx };
}

/**
 * The memory macOS counts as used: active, wired and compressor pages (the Activity Monitor reading; inactive and
 * speculative pages are reclaimable cache). Null when none of the three lines is there.
 */
export function parseVmStat(output: string): { readonly usedBytes: number; readonly pageSize: number } | null {
	const size = /page size of (\d+) bytes/.exec(output);
	const pageSize = size === null ? 4096 : Number(size[1]);
	const pages = (label: string): number | null => {
		const match = new RegExp(`^${label}:\\s+(\\d+)\\.?`, "m").exec(output);
		return match === null ? null : Number(match[1]);
	};
	const active = pages("Pages active");
	const wired = pages("Pages wired down");
	const compressor = pages("Pages occupied by compressor");
	if (active === null && wired === null && compressor === null) return null;
	const usedPages = (active ?? 0) + (wired ?? 0) + (compressor ?? 0);
	if (!Number.isFinite(pageSize) || pageSize <= 0) return null;
	return { usedBytes: usedPages * pageSize, pageSize };
}

const UNIT_BYTES: Readonly<Record<string, number>> = {
	K: 1024,
	M: 1024 ** 2,
	G: 1024 ** 3,
	T: 1024 ** 4,
};

/** Parses `sysctl vm.swapusage`: "total = 2048.00M  used = 1024.00M  free = 1024.00M". */
export function parseSwapUsage(output: string): { readonly usedBytes: number; readonly totalBytes: number } | null {
	const total = /total\s*=\s*([\d.]+)\s*([KMGT])/i.exec(output);
	const used = /used\s*=\s*([\d.]+)\s*([KMGT])/i.exec(output);
	if (total === null || used === null) return null;
	const totalUnit = UNIT_BYTES[(total[2] ?? "").toUpperCase()];
	const usedUnit = UNIT_BYTES[(used[2] ?? "").toUpperCase()];
	if (totalUnit === undefined || usedUnit === undefined) return null;
	return {
		totalBytes: Number(total[1]) * totalUnit,
		usedBytes: Number(used[1]) * usedUnit,
	};
}
