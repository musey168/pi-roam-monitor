// The disk breakdown's parsers: diskutil's container blocks and volume name, du's block counts, and the six categories.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildDiskCategories, parseApfsContainer, parseDiskutilVolumeName, parseDuBytes } from "../disk-breakdown.ts";

const APFS_LIST = `
APFS Containers (2 found)
|
+-- Container disk4 EXTERNAL
    ====================================================
    APFS Container Reference:     disk4
    Size (Capacity Ceiling):      100000000000 B (100.0 GB)
    Capacity In Use By Volumes:   50000000000 B (50.0 GB)
    Capacity Not Allocated:       50000000000 B (50.0 GB) (50.0% free)
    |
    +-> Volume disk4s1 EXT
    |   ---------------------------------------------------
    |   APFS Volume Disk (Role):   disk4s1 (NoSpecificRole)
    |   Name:                      External (Case-insensitive)
    |   Capacity Consumed:         50000000000 B (50.0 GB)
    |
+-- Container disk3 9EF3BF05
    ====================================================
    APFS Container Reference:     disk3
    Size (Capacity Ceiling):      245107195904 B (245.1 GB)
    Capacity In Use By Volumes:   181790986240 B (181.8 GB) (74.2% used)
    Capacity Not Allocated:       63316209664 B (63.3 GB) (25.8% free)
    |
    +-> Volume disk3s1 476E5070
    |   ---------------------------------------------------
    |   APFS Volume Disk (Role):   disk3s1 (System)
    |   Name:                      Macintosh HD (Case-insensitive)
    |   Capacity Consumed:         12267667456 B (12.3 GB)
    |
    +-> Volume disk3s2 00DF1EF0
    |   ---------------------------------------------------
    |   APFS Volume Disk (Role):   disk3s2 (Preboot)
    |   Name:                      Preboot (Case-insensitive)
    |   Capacity Consumed:         8142381056 B (8.1 GB)
    |
    +-> Volume disk3s3 DD9AAC61
    |   ---------------------------------------------------
    |   APFS Volume Disk (Role):   disk3s3 (Recovery)
    |   Name:                      Recovery (Case-insensitive)
    |   Capacity Consumed:         1237938176 B (1.2 GB)
    |
    +-> Volume disk3s5 83A62BFB
    |   ---------------------------------------------------
    |   APFS Volume Disk (Role):   disk3s5 (Data)
    |   Name:                      Data (Case-insensitive)
    |   Capacity Consumed:         155707092992 B (155.7 GB)
    |
    +-> Volume disk3s6 8389B64E
        ---------------------------------------------------
        APFS Volume Disk (Role):   disk3s6 (VM)
        Name:                      VM (Case-insensitive)
        Capacity Consumed:         4295376896 B (4.3 GB)
`;

describe("parseDiskutilVolumeName", () => {
	it("reads the volume name out of diskutil info", () => {
		assert.equal(
			parseDiskutilVolumeName(
				"   Device Identifier:         disk3s1s1\n   Volume Name:              Macintosh HD\n",
			),
			"Macintosh HD",
		);
		assert.equal(parseDiskutilVolumeName("no name line"), null);
	});
});

describe("parseApfsContainer", () => {
	it("picks the System container by its volume name and sums System/Preboot/Recovery as macOS", () => {
		const container = parseApfsContainer(APFS_LIST, "Macintosh HD");
		assert.deepEqual(container, {
			totalBytes: 245_107_195_904,
			usedBytes: 181_790_986_240,
			freeBytes: 63_316_209_664,
			macosBytes: 12_267_667_456 + 8_142_381_056 + 1_237_938_176,
		});
	});

	it("returns null when no System volume is listed", () => {
		assert.equal(parseApfsContainer("APFS Containers (0 found)", "Macintosh HD"), null);
	});
});

describe("parseDuBytes", () => {
	it("sums KiB blocks into bytes", () => {
		assert.equal(parseDuBytes("16938988\t/Applications\n512\t/Users/x/Applications\n"), (16938988 + 512) * 1024);
		assert.equal(parseDuBytes(""), 0);
	});
});

describe("buildDiskCategories", () => {
	it("keeps the Storage-pane order and puts the remaining used bytes into system data", () => {
		const categories = buildDiskCategories({
			usedBytes: 181_790_986_240,
			macosBytes: 21_647_986_688,
			documentsBytes: 56_257_056_768,
			applicationsBytes: 17_344_594_688,
			developerBytes: 6_907_604_992,
			trashBytes: 0,
		});
		assert.deepEqual(
			categories.map((category) => category.key),
			["documents", "applications", "developer", "trash", "systemData", "macos"],
		);
		const sum = categories.reduce((total, category) => total + category.bytes, 0);
		assert.equal(sum, 181_790_986_240);
		assert.ok((categories.find((category) => category.key === "systemData")?.bytes ?? 0) > 0);
	});

	it("clamps a negative remainder to 0", () => {
		const categories = buildDiskCategories({
			usedBytes: 100,
			macosBytes: 50,
			documentsBytes: 60,
			applicationsBytes: 0,
			developerBytes: 0,
			trashBytes: 0,
		});
		assert.equal(categories.find((category) => category.key === "systemData")?.bytes, 0);
	});
});
