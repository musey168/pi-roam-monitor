// The parsers over real-shaped inputs: powermetrics text, bl's JSON, df, netstat, vm_stat and sysctl's swapusage.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	parseDf,
	parseNetstatTotals,
	parsePowermetrics,
	parseSwapUsage,
	parseTokenPlan,
	parseVmStat,
} from "../parsers.ts";

describe("parsePowermetrics", () => {
	const output = [
		"Machine model: Mac14,2",
		"Epoch: 12345678",
		"GPU HW active residency:  12.50% (1680 MHz: 12.5%)",
		"GPU idle residency:  87.50%",
		"GPU Power: 1500 mW",
	].join("\n");

	it("reads the active residency and the power", () => {
		assert.deepEqual(parsePowermetrics(output), { gpuActivePercent: 12.5, gpuPowerMw: 1500 });
	});

	it("answers null for what the sampler did not print", () => {
		assert.deepEqual(parsePowermetrics("GPU Power: 250 mW"), { gpuActivePercent: null, gpuPowerMw: 250 });
		assert.deepEqual(parsePowermetrics("GPU HW active residency: 0.00%"), { gpuActivePercent: 0, gpuPowerMw: null });
		assert.deepEqual(parsePowermetrics(""), { gpuActivePercent: null, gpuPowerMw: null });
	});
});

describe("parseTokenPlan", () => {
	it("reads bl's reply, tolerating a warning before the JSON", () => {
		const output =
			'Warning: a newer bl exists\n{"per1MonthPercentage":0.0601,"per1MonthResetTime":1800633600000,"hasQuotaData":true}\n';
		const reading = parseTokenPlan(output);
		assert.ok(reading !== null);
		assert.ok(Math.abs((reading.percent ?? 0) - 6.01) < 1e-9);
		assert.equal(reading.resetAt, 1800633600000);
		assert.equal(reading.hasQuotaData, true);
	});

	it("reads hasQuotaData false and a missing percentage", () => {
		const reading = parseTokenPlan('{"per1MonthPercentage":0,"per1MonthResetTime":123,"hasQuotaData":false}');
		assert.deepEqual(reading, { percent: 0, resetAt: 123, hasQuotaData: false });
		assert.deepEqual(parseTokenPlan('{"hasQuotaData":true}'), { percent: null, resetAt: null, hasQuotaData: true });
	});

	it("is null when there is no JSON object to read", () => {
		assert.equal(parseTokenPlan(""), null);
		assert.equal(parseTokenPlan("command failed"), null);
		assert.equal(parseTokenPlan("[1,2,3]"), null);
		assert.equal(parseTokenPlan("{not json}"), null);
	});
});

describe("parseDf", () => {
	const output = [
		"Filesystem     1024-blocks      Used Available Capacity iused      ifree %iused  Mounted on",
		"/dev/disk3s1s1   239362496  11980144  21478572    36%  453019  214785720    0%   /",
		"devfs                  205       205         0   100%     712          0  100%   /dev",
		"/dev/disk3s6     239362496   5243128  21478572    20%       5  214785720    0%   /System/Volumes/VM",
		"/dev/disk3s5     239362496 191361980  21478572    90% 2974486  214785720    1%   /System/Volumes/Data",
		"map auto_home            0         0         0   100%       0          0     -   /System/Volumes/Data/home",
		"/dev/disk4s1        676556    568668    107888    85%   37471 4294929808    0%   /Volumes/Pi Roam",
		"//server/share       1000       100       900    10%       0          0  100%   /Volumes/Share",
	].join("\n");

	it("keeps /, the data volume and device volumes, not the system's other mounts", () => {
		const rows = parseDf(output);
		assert.deepEqual(
			rows.map((row) => row.mount),
			["/", "/System/Volumes/Data", "/Volumes/Pi Roam"],
		);
	});

	it("takes the total as used plus available blocks and df's own percentage", () => {
		const root = parseDf(output)[0];
		assert.ok(root !== undefined);
		assert.equal(root.usedBytes, 11980144 * 1024);
		assert.equal(root.totalBytes, (11980144 + 21478572) * 1024);
		assert.equal(root.percent, 36);
	});

	it("is empty for output with no rows", () => {
		assert.deepEqual(parseDf(""), []);
	});
});

describe("parseNetstatTotals", () => {
	const output = [
		"Name       Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll",
		"lo0        16384 <Link#1>                        1000     0      10000     2000     0      20000     0",
		"lo0        16384 127           localhost          1000     0      10000     2000     0      20000     0",
		"en0        1500  <Link#6>    aa:bb:cc:dd:ee:ff   3000     0     300000     4000     0     400000     0",
		"en0        1500  192.168.1.5 192.168.1.10        3000     0     300000     4000     0     400000     0",
	].join("\n");

	it("counts each interface once (its rows repeat the counters) and sums Ibytes / Obytes", () => {
		assert.deepEqual(parseNetstatTotals(output), { rx: 310000, tx: 420000 });
	});

	it("is null when there are no interface rows", () => {
		assert.equal(parseNetstatTotals("Name Mtu Network Address Ipkts Ierrs Ibytes Opkts Oerrs Obytes Coll"), null);
		assert.equal(parseNetstatTotals(""), null);
	});
});

describe("memory parsers", () => {
	it("parseVmStat adds active, wired and compressor pages at the page size it prints", () => {
		const output = [
			"Mach Virtual Memory Statistics: (page size of 16384 bytes)",
			"Pages free:                               98980.",
			"Pages active:                            101889.",
			"Pages inactive:                          101888.",
			"Pages wired down:                        147248.",
			"Pages occupied by compressor:            195365.",
		].join("\n");
		const vm = parseVmStat(output);
		assert.ok(vm !== null);
		assert.equal(vm.pageSize, 16384);
		assert.equal(vm.usedBytes, (101889 + 147248 + 195365) * 16384);
		assert.equal(parseVmStat("Pages free: 100."), null);
	});

	it("parseSwapUsage reads total and used with their units", () => {
		assert.deepEqual(parseSwapUsage("total = 2048.00M  used = 1024.50M  free = 1023.50M  (encrypted)"), {
			totalBytes: 2048 * 1024 ** 2,
			usedBytes: 1024.5 * 1024 ** 2,
		});
		assert.deepEqual(parseSwapUsage("total = 0K  used = 0K"), { totalBytes: 0, usedBytes: 0 });
		assert.deepEqual(parseSwapUsage("vm.swapusage: total = 2048.00G used = 1.00G"), {
			totalBytes: 2048 * 1024 ** 3,
			usedBytes: 1024 ** 3,
		});
		assert.equal(parseSwapUsage("total = 2P  used = 1P"), null, "a unit it does not know");
		assert.equal(parseSwapUsage("vm.swapusage: total = 0"), null);
	});
});
