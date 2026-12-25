// The startup disk's storage breakdown, macOS Storage-pane style: total/used/free from `diskutil apfs list` (the whole
// container), the macOS system volumes from its role sizes, and the user-facing categories measured with `du`;
// system data is what remains of the used space.
import { execFile } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { DiskCategory } from "./contract.ts";

const DISKUTIL = "/usr/sbin/diskutil";
const DU = "/usr/bin/du";
const DISKUTIL_TIMEOUT_MS = 20_000;
const DU_TIMEOUT_MS = 180_000;

/** What `diskutil apfs list` says about the container of the system volume. */
export type ApfsContainerReading = {
	readonly totalBytes: number;
	readonly usedBytes: number;
	readonly freeBytes: number;
	/** System + Preboot + Recovery volumes: the macOS category. */
	readonly macosBytes: number;
};

/** The volume name out of `diskutil info /`: "Macintosh HD". */
export function parseDiskutilVolumeName(text: string): string | null {
	const match = /^\s*Volume Name:\s*(.+?)\s*$/m.exec(text);
	return match === null ? null : match[1];
}

function bytesAfter(text: string, pattern: RegExp): number | null {
	const match = pattern.exec(text);
	if (match === null) return null;
	const value = Number(match[1]);
	return Number.isFinite(value) ? value : null;
}

/**
 * Reads the container block holding the System volume out of `diskutil apfs list` (multiple containers may be
 * listed): capacity ceiling, in-use, not-allocated, and System/Preboot/Recovery sizes.
 */
export function parseApfsContainer(text: string, volumeName?: string): ApfsContainerReading | null {
	const blocks = text.split(/\n(?=\+-- Container )/);
	const withSystem = blocks.filter((block) => /APFS Volume Disk \(Role\):\s+\S+\s+\(System\)/.test(block));
	const block =
		(volumeName === undefined ? undefined : withSystem.find((candidate) => candidate.includes(volumeName))) ??
		withSystem[0];
	if (block === undefined) return null;
	const totalBytes = bytesAfter(block, /Size \(Capacity Ceiling\):\s+(\d+)\s+B/);
	const usedBytes = bytesAfter(block, /Capacity In Use By Volumes:\s+(\d+)\s+B/);
	const freeBytes = bytesAfter(block, /Capacity Not Allocated:\s+(\d+)\s+B/);
	if (totalBytes === null || usedBytes === null || freeBytes === null) return null;
	let macosBytes = 0;
	const volumes = /APFS Volume Disk \(Role\):\s+\S+\s+\((\w+)\)[\s\S]*?Capacity Consumed:\s+(\d+)\s+B/g;
	for (const match of block.matchAll(volumes)) {
		const role = match[1];
		const bytes = Number(match[2]);
		if ((role === "System" || role === "Preboot" || role === "Recovery") && Number.isFinite(bytes)) {
			macosBytes += bytes;
		}
	}
	return { totalBytes, usedBytes, freeBytes, macosBytes };
}

/** Sums `du -sk`'s output (first column is KiB) into bytes. */
export function parseDuBytes(output: string): number {
	let blocks = 0;
	for (const line of output.split(/\r?\n/)) {
		const token = line.trim().split(/\s+/)[0];
		const value = Number(token);
		if (token !== undefined && token !== "" && Number.isFinite(value)) blocks += value;
	}
	return blocks * 1024;
}

/** The six storage categories in macOS's order; system data is the remainder of the used space. */
export function buildDiskCategories(input: {
	readonly usedBytes: number;
	readonly macosBytes: number;
	readonly documentsBytes: number;
	readonly applicationsBytes: number;
	readonly developerBytes: number;
	readonly trashBytes: number;
}): DiskCategory[] {
	const systemData = Math.max(
		0,
		input.usedBytes -
			input.macosBytes -
			input.documentsBytes -
			input.applicationsBytes -
			input.developerBytes -
			input.trashBytes,
	);
	return [
		{ key: "documents", bytes: input.documentsBytes },
		{ key: "applications", bytes: input.applicationsBytes },
		{ key: "developer", bytes: input.developerBytes },
		{ key: "trash", bytes: input.trashBytes },
		{ key: "systemData", bytes: systemData },
		{ key: "macos", bytes: input.macosBytes },
	];
}

/** What the disk panel shows; the server snapshots it with `updatedAt` and `error`. */
export type DiskBreakdownReading = {
	readonly name: string;
	readonly totalBytes: number;
	readonly usedBytes: number;
	readonly freeBytes: number;
	readonly categories: DiskCategory[];
};

function execText(file: string, args: readonly string[], timeoutMs: number, tolerateExit = false): Promise<string> {
	return new Promise((resolve, reject) => {
		execFile(
			file,
			[...args],
			{ timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, encoding: "utf8" },
			(error, stdout, stderr) => {
				if (error !== null && (error as { readonly killed?: boolean }).killed === true) {
					reject(new Error(`${file.split("/").pop() ?? file} 超时（${timeoutMs} ms）`));
					return;
				}
				if (error !== null && !tolerateExit && stdout.trim() === "") {
					reject(new Error(stderr.trim() !== "" ? stderr.trim() : error.message));
					return;
				}
				resolve(stdout);
			},
		);
	});
}

async function duBytes(paths: readonly string[]): Promise<number> {
	const existing = paths.filter((path) => existsSync(path));
	if (existing.length === 0) return 0;
	// du exits non-zero on a directory macOS protects (the Trash without Full Disk Access); keep what it measured.
	return parseDuBytes(await execText(DU, ["-sk", ...existing], DU_TIMEOUT_MS, true));
}

/** Measures the startup disk's categories: one `du` pass for home, the apps, developer and trash directories. */
export async function collectDiskBreakdown(): Promise<DiskBreakdownReading> {
	const [info, apfs] = await Promise.all([
		execText(DISKUTIL, ["info", "/"], DISKUTIL_TIMEOUT_MS),
		execText(DISKUTIL, ["apfs", "list"], DISKUTIL_TIMEOUT_MS),
	]);
	const name = parseDiskutilVolumeName(info) ?? "Macintosh HD";
	const container = parseApfsContainer(apfs, name);
	if (container === null) throw new Error("无法解析启动磁盘的容量（diskutil apfs list）");
	const home = homedir();
	const applicationsPaths = ["/Applications", join(home, "Applications")];
	const documentsPaths: string[] = [];
	try {
		for (const entry of readdirSync(home)) {
			if (entry === "Library" || entry === "Applications" || entry === ".Trash") continue;
			documentsPaths.push(join(home, entry));
		}
	} catch {
		// An unreadable home folder leaves documents empty; system data keeps the rest.
	}
	const [documentsBytes, applicationsBytes, developerBytes, trashBytes] = await Promise.all([
		duBytes(documentsPaths),
		duBytes(applicationsPaths),
		duBytes([join(home, "Library", "Developer")]),
		duBytes([join(home, ".Trash")]),
	]);
	return {
		name,
		totalBytes: container.totalBytes,
		usedBytes: container.usedBytes,
		freeBytes: container.freeBytes,
		categories: buildDiskCategories({
			usedBytes: container.usedBytes,
			macosBytes: container.macosBytes,
			documentsBytes,
			applicationsBytes,
			developerBytes,
			trashBytes,
		}),
	};
}
