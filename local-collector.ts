// This Mac's sampler: hostname, macOS version, uptime, LAN addresses, CPU (two readings about a second apart), load,
// memory, swap, disks, network rate (two netstat readings), GPU (powermetrics under passwordless sudo) and the last
// hour of CPU and memory.
import * as os from "node:os";
import { type Context, sleep } from "@earendil-works/pi-roam/v1";
import type { LocalSnapshot } from "./contract.ts";
import { localHealth } from "./health.ts";
import { parseDf, parseNetstatTotals, parsePowermetrics, parseSwapUsage, parseVmStat } from "./parsers.ts";
import { run } from "./proc.ts";

/** The gap between the two CPU and network readings. */
const SAMPLE_GAP_MS = 1000;
/** One hour at ten seconds a point. */
export const HISTORY_POINTS = 360;
/** powermetrics reads the GPU in about a second; a slower one is given up as no data. */
const GPU_TIMEOUT_MS = 3000;

type CpuTimes = { readonly idle: number; readonly total: number };

function cpuTimes(): CpuTimes {
	let idle = 0;
	let total = 0;
	for (const cpu of os.cpus()) {
		const times = cpu.times;
		idle += times.idle;
		total += times.user + times.nice + times.sys + times.idle + times.irq;
	}
	return { idle, total };
}

/** CPU use (0..100) from two readings; null when the counters did not move. */
function cpuUsage(before: CpuTimes, after: CpuTimes): number | null {
	const total = after.total - before.total;
	if (total <= 0) return null;
	const idle = after.idle - before.idle;
	return clampPercent((1 - idle / total) * 100);
}

function clampPercent(value: number): number {
	if (!Number.isFinite(value)) return 0;
	return Math.min(100, Math.max(0, value));
}

function round(value: number, digits: number): number {
	const factor = 10 ** digits;
	return Math.round(value * factor) / factor;
}

function lanIps(): string[] {
	const addresses: string[] = [];
	for (const entries of Object.values(os.networkInterfaces())) {
		if (entries === undefined) continue;
		for (const entry of entries) {
			if (entry.internal || entry.family !== "IPv4") continue;
			addresses.push(entry.address);
		}
	}
	return [...new Set(addresses)];
}

function uptimeSeconds(): number | null {
	try {
		return os.uptime();
	} catch {
		return null;
	}
}

function loadAverages(): readonly [number | null, number | null, number | null] {
	try {
		const [one, five, fifteen] = os.loadavg();
		return [one ?? null, five ?? null, fifteen ?? null];
	} catch {
		return [null, null, null];
	}
}

async function netstatTotals(): Promise<{ readonly rx: number; readonly tx: number } | null> {
	try {
		return parseNetstatTotals(await run("/usr/sbin/netstat", ["-ibn"], { timeoutMs: 3000 }));
	} catch {
		return null;
	}
}

async function osVersion(): Promise<string> {
	try {
		return (await run("/usr/bin/sw_vers", ["-productVersion"], { timeoutMs: 2000 })).trim();
	} catch {
		return "";
	}
}

async function memoryUsed(total: number): Promise<number> {
	try {
		const vm = parseVmStat(await run("/usr/bin/vm_stat", [], { timeoutMs: 2000 }));
		if (vm !== null) return Math.min(vm.usedBytes, total);
	} catch {
		// vm_stat is missing or refused: fall back to os.freemem().
	}
	return Math.max(0, total - os.freemem());
}

async function swapReading(): Promise<{ readonly usedBytes: number; readonly totalBytes: number } | null> {
	try {
		return parseSwapUsage(await run("/usr/sbin/sysctl", ["-n", "vm.swapusage"], { timeoutMs: 2000 }));
	} catch {
		return null;
	}
}

async function diskRows(): Promise<LocalSnapshot["disks"]> {
	try {
		return parseDf(await run("/bin/df", ["-k"], { timeoutMs: 3000 }));
	} catch {
		return [];
	}
}

async function gpuReading(): Promise<{ readonly gpuActivePercent: number | null; readonly gpuPowerMw: number | null }> {
	try {
		const output = await run(
			"/usr/bin/sudo",
			["-n", "/usr/bin/powermetrics", "-n", "1", "-i", "500", "--samplers", "gpu_power"],
			{ timeoutMs: GPU_TIMEOUT_MS },
		);
		return parsePowermetrics(output);
	} catch {
		// No passwordless sudo or no GPU sampler on this Mac: the panel shows "无数据".
		return { gpuActivePercent: null, gpuPowerMw: null };
	}
}

/** Samples this Mac, keeping the last hour of CPU and memory for the page's trend line. */
export class LocalSampler {
	#cpuHistory: number[] = [];
	#memHistory: number[] = [];

	/**
	 * Takes one snapshot: two CPU and netstat readings about a second apart, the other probes beside them. The CPU
	 * history grows by one point when the reading is there; anything past 360 points falls off the front.
	 */
	async sample(ctx: Context): Promise<LocalSnapshot> {
		const firstCpu = cpuTimes();
		const firstAt = Date.now();
		const firstNet = await netstatTotals();
		const others = Promise.all([osVersion(), memoryUsed(os.totalmem()), swapReading(), diskRows(), gpuReading()]);
		await sleep(SAMPLE_GAP_MS, ctx);
		const secondCpu = cpuTimes();
		const secondAt = Date.now();
		const secondNet = await netstatTotals();
		const [version, memUsedBytes, swap, disks, gpu] = await others;

		const cpuPercent = cpuUsage(firstCpu, secondCpu);
		const totalMem = os.totalmem();
		const memPercent = totalMem > 0 ? clampPercent((memUsedBytes / totalMem) * 100) : 0;
		const [load1, load5, load15] = loadAverages();
		const elapsed = (secondAt - firstAt) / 1000;
		let netRxBps: number | null = null;
		let netTxBps: number | null = null;
		if (firstNet !== null && secondNet !== null && elapsed > 0) {
			netRxBps = Math.max(0, (secondNet.rx - firstNet.rx) / elapsed);
			netTxBps = Math.max(0, (secondNet.tx - firstNet.tx) / elapsed);
		}
		if (cpuPercent !== null) {
			this.#cpuHistory = [...this.#cpuHistory, round(cpuPercent, 1)].slice(-HISTORY_POINTS);
		}
		this.#memHistory = [...this.#memHistory, round(memPercent, 1)].slice(-HISTORY_POINTS);
		return {
			updatedAt: Date.now(),
			error: null,
			hostname: os.hostname(),
			osVersion: version,
			uptimeSeconds: uptimeSeconds(),
			lanIps: lanIps(),
			cpuCores: os.cpus().length,
			cpuPercent: cpuPercent === null ? null : round(cpuPercent, 1),
			load1,
			load5,
			load15,
			memUsedBytes,
			memTotalBytes: totalMem,
			memPercent: round(memPercent, 1),
			swapUsedBytes: swap?.usedBytes ?? null,
			swapTotalBytes: swap?.totalBytes ?? null,
			disks,
			netRxBps,
			netTxBps,
			gpuActivePercent: gpu.gpuActivePercent,
			gpuPowerMw: gpu.gpuPowerMw,
			health: localHealth({ cpuPercent, memPercent, diskPercents: disks.map((disk) => disk.percent) }),
			cpuHistory: [...this.#cpuHistory],
			memHistory: [...this.#memHistory],
		};
	}
}
