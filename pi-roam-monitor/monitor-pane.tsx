// The monitor pane: the session side entry showing this Mac and the Aliyun Token Plan as one compact column for a
// narrow sidebar. Data comes from the server's live `Monitor` object, so the pane follows each sample without its own
// timers, and the server samples only while the pane holds it.
import { Heading, Meter, type MeterSemantic } from "@earendil-works/elanor-react";
import {
	CloudIcon,
	ComputerIcon,
	ErrorLine,
	MonitoringIcon,
	NotAvailable,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import type { HealthLevel, LocalSnapshot, TokenPlanSnapshot, ToolCode, UsageStatsSnapshot } from "./contract.ts";
import { Monitor, TOOL_CODES } from "./contract.ts";
import {
	formatBytes,
	formatClock,
	formatDayLabel,
	formatDuration,
	formatMilliwatts,
	formatPercent,
	formatRate,
	formatReset,
	formatTokens,
	formatWholePercent,
} from "./format.ts";
import {
	DISK_CRITICAL,
	DISK_WARN,
	levelFor,
	overallHealth,
	tokenPlanHealth,
	USAGE_CRITICAL,
	USAGE_WARN,
} from "./health.ts";
import { messages } from "./messages.ts";
import styles from "./monitor.module.css";

/** What the pane reads of `Monitor`: its three snapshots. */
const READ = ["local", "tokenPlan", "usage"] as const;

/** The monitor pane: this Mac and the Aliyun Token Plan, or why they cannot be held yet. */
export function MonitorPaneView() {
	const { t } = useMessages(messages);
	const hold = useHeld(Monitor, {}, READ);
	switch (hold.kind) {
		case "loading":
			return <p className={styles.faded}>{t("sampling")}</p>;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={hold.error} />;
		case "ready": {
			const { local, tokenPlan, usage } = hold.held.data;
			return (
				<div className={styles.pane} data-monitor-pane="">
					<HealthBar local={local} tokenPlan={tokenPlan} usage={usage} />
					<LocalBlock local={local} />
					<TokenPlanBlock plan={tokenPlan} />
					<UsageStatsBlock usage={usage} />
				</div>
			);
		}
	}
}

/** The top bar: the worst level of the sources, with when each was last sampled. */
function HealthBar({
	local,
	tokenPlan,
	usage,
}: {
	readonly local: LocalSnapshot;
	readonly tokenPlan: TokenPlanSnapshot;
	readonly usage: UsageStatsSnapshot;
}) {
	const { t } = useMessages(messages);
	const level = overallHealth({
		localHealth: local.health,
		localError: local.error,
		tokenPlanError: tokenPlan.error,
		usageError: usage.error,
		tokenPlanPercent: tokenPlan.percent,
	});
	const times: string[] = [];
	if (local.updatedAt > 0) times.push(t("time", t("localTitle"), formatClock(local.updatedAt)));
	if (tokenPlan.updatedAt > 0) times.push(t("time", t("tokenPlanShort"), formatClock(tokenPlan.updatedAt)));
	if (usage.updatedAt > 0) times.push(t("time", t("usageShort"), formatClock(usage.updatedAt)));
	const waiting = local.updatedAt === 0 && tokenPlan.updatedAt === 0 && usage.updatedAt === 0;
	return (
		<header className={`${styles.healthBar} ${healthTone(level)}`} data-overall-health={level}>
			<span className={styles.healthHead}>
				<MonitoringIcon />
				<span className={styles.healthLabel}>{t("overallHealth")}</span>
				<span className={styles.healthBadge} data-monitor-health={level}>
					{waiting ? t("sampling") : t(healthWord(level))}
				</span>
			</span>
			<span className={styles.healthTimes}>{times.join(" · ")}</span>
		</header>
	);
}

/** One block's frame: its icon, title, and when it was last sampled. */
function Block({
	section,
	icon,
	title,
	updatedAt,
	children,
}: {
	readonly section: string;
	readonly icon: ReactNode;
	readonly title: string;
	readonly updatedAt: number;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	return (
		<section className={styles.block} data-monitor-section={section}>
			<header className={styles.blockHead}>
				<span className={styles.blockIcon}>{icon}</span>
				<Heading className={styles.blockTitle} level={2} size={5}>
					{title}
				</Heading>
				<span className={styles.blockTime}>{updatedAt > 0 ? t("updatedAt", formatClock(updatedAt)) : null}</span>
			</header>
			{children}
		</section>
	);
}

/** A failed sample's line: the reason, and when the values shown were last good. */
function StaleNote({ error, updatedAt }: { readonly error: string | null; readonly updatedAt: number }) {
	const { t } = useMessages(messages);
	if (error === null) return null;
	return (
		<p className={styles.stale} data-monitor-stale="">
			{updatedAt > 0 ? t("staleSince", error, formatClock(updatedAt)) : t("staleError", error)}
		</p>
	);
}

/** A label and its value, one key-value row. */
function Row({ label, value }: { readonly label: string; readonly value: string }) {
	return (
		<div className={styles.row}>
			<span className={styles.rowLabel}>{label}</span>
			<span className={styles.rowValue}>{value}</span>
		</div>
	);
}

/** A small fact: its label and value in one compact line. */
function Fact({ label, value }: { readonly label: string; readonly value: string }) {
	return (
		<span className={styles.fact}>
			<span className={styles.factLabel}>{label}</span>
			<span className={styles.factValue}>{value}</span>
		</span>
	);
}

/** A labelled bar: the value beside the label and a 0..100 meter under them. */
function Measure({
	label,
	value,
	percent,
	semantic,
}: {
	readonly label: string;
	readonly value: string;
	readonly percent: number | null;
	readonly semantic: MeterSemantic;
}) {
	return (
		<div className={styles.measure}>
			<div className={styles.measureHead}>
				<span className={styles.measureLabel}>{label}</span>
				<span className={styles.measureValue}>{value}</span>
			</div>
			<Meter.Root aria-label={label} max={100} semantic={semantic} value={percent ?? 0}>
				<Meter.Track>
					<Meter.Indicator />
				</Meter.Track>
			</Meter.Root>
		</div>
	);
}

function LocalBlock({ local }: { readonly local: LocalSnapshot }) {
	const { t } = useMessages(messages);
	const waiting = local.updatedAt === 0 && local.error === null;
	const cpuLevel = local.cpuPercent === null ? "ok" : levelFor(local.cpuPercent, USAGE_WARN, USAGE_CRITICAL);
	const memLevel = levelFor(local.memPercent, USAGE_WARN, USAGE_CRITICAL);
	const netDown = local.netRxBps === null ? t("dash") : formatRate(local.netRxBps);
	const netUp = local.netTxBps === null ? t("dash") : formatRate(local.netTxBps);
	const gpuParts: string[] = [];
	if (local.gpuActivePercent !== null) gpuParts.push(t("gpuActive", formatPercent(local.gpuActivePercent)));
	if (local.gpuPowerMw !== null) gpuParts.push(t("gpuPower", formatMilliwatts(local.gpuPowerMw)));
	const gpuText = gpuParts.length === 0 ? t("gpuNone") : gpuParts.join(" · ");
	const swapText =
		local.swapUsedBytes === null || local.swapTotalBytes === null
			? t("dash")
			: t("ofTotal", formatBytes(local.swapUsedBytes), formatBytes(local.swapTotalBytes));
	const cpuText = `${local.cpuPercent === null ? t("dash") : formatPercent(local.cpuPercent)} · ${t("cpuCores", local.cpuCores)}`;
	const memText = `${t("ofTotal", formatBytes(local.memUsedBytes), formatBytes(local.memTotalBytes))} · ${formatPercent(local.memPercent)}`;
	return (
		<Block icon={<ComputerIcon />} section="local" title={t("localTitle")} updatedAt={local.updatedAt}>
			<StaleNote error={local.error} updatedAt={local.updatedAt} />
			{waiting ? (
				<p className={styles.faded}>{t("sampling")}</p>
			) : (
				<>
					<div className={styles.facts}>
						<Fact label={t("hostname")} value={local.hostname === "" ? t("dash") : local.hostname} />
						<Fact label={t("osVersion")} value={local.osVersion === "" ? t("dash") : local.osVersion} />
						<Fact
							label={t("uptime")}
							value={local.uptimeSeconds === null ? t("dash") : formatDuration(local.uptimeSeconds)}
						/>
						<Fact
							label={t("lanIps")}
							value={local.lanIps.length === 0 ? t("lanIpsNone") : local.lanIps.join("、")}
						/>
					</div>
					<div className={styles.measures}>
						<Measure label={t("cpu")} percent={local.cpuPercent} semantic={meterTone(cpuLevel)} value={cpuText} />
						<Measure
							label={t("memory")}
							percent={local.memPercent}
							semantic={meterTone(memLevel)}
							value={memText}
						/>
					</div>
					<div className={styles.rows}>
						<Row label={t("swap")} value={swapText} />
						<Row label={t("network")} value={`${t("netDown")} ${netDown} · ${t("netUp")} ${netUp}`} />
						<Row label={t("gpu")} value={gpuText} />
					</div>
					<Disks disks={local.disks} />
					<Trend cpu={local.cpuHistory} mem={local.memHistory} />
				</>
			)}
		</Block>
	);
}

function Disks({ disks }: { readonly disks: LocalSnapshot["disks"] }) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.disks}>
			<div className={styles.subhead}>{t("disks")}</div>
			{disks.length === 0 ? (
				<p className={styles.faded}>{t("dash")}</p>
			) : (
				<div className={styles.diskList}>
					{disks.map((disk) => (
						<div className={styles.disk} data-disk-mount={disk.mount} key={disk.mount}>
							<span className={styles.diskMount} title={disk.mount}>
								{disk.mount}
							</span>
							<Meter.Root
								aria-label={`${t("disks")} ${disk.mount}`}
								className={styles.diskMeter}
								max={100}
								semantic={meterTone(levelFor(disk.percent, DISK_WARN, DISK_CRITICAL))}
								value={disk.percent}
							>
								<Meter.Track>
									<Meter.Indicator />
								</Meter.Track>
							</Meter.Root>
							<span className={styles.diskPercent}>{formatPercent(disk.percent)}</span>
						</div>
					))}
				</div>
			)}
		</div>
	);
}

function Trend({ cpu, mem }: { readonly cpu: readonly number[]; readonly mem: readonly number[] }) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.trend} data-monitor-trend="">
			<div className={styles.trendHead}>
				<span className={styles.subhead}>{t("trend")}</span>
				<span className={styles.legend}>
					<span>
						<i className={styles.cpuSwatch} />
						{t("cpuLegend")}
					</span>
					<span>
						<i className={styles.memSwatch} />
						{t("memLegend")}
					</span>
				</span>
			</div>
			<svg
				aria-label={t("trend")}
				className={styles.chart}
				preserveAspectRatio="none"
				role="img"
				viewBox="0 0 360 60"
			>
				<polyline className={styles.cpuLine} points={pointsOf(cpu)} />
				<polyline className={styles.memLine} points={pointsOf(mem)} />
			</svg>
		</div>
	);
}

/** A 0..100 series as SVG polyline points across a 360×60 box; fewer than two points draw nothing. */
function pointsOf(values: readonly number[]): string {
	if (values.length < 2) return "";
	return values
		.map((value, index) => {
			const x = (index / (values.length - 1)) * 360;
			const y = 60 - (Math.min(100, Math.max(0, value)) / 100) * 60;
			return `${x.toFixed(1)},${y.toFixed(1)}`;
		})
		.join(" ");
}

function TokenPlanBlock({ plan }: { readonly plan: TokenPlanSnapshot }) {
	const { t } = useMessages(messages);
	const waiting = plan.updatedAt === 0 && plan.error === null;
	const level = tokenPlanHealth(plan.percent);
	return (
		<Block icon={<CloudIcon />} section="tokenPlan" title={t("tokenPlanTitle")} updatedAt={plan.updatedAt}>
			<StaleNote error={plan.error} updatedAt={plan.updatedAt} />
			{waiting ? (
				<p className={styles.faded}>{t("sampling")}</p>
			) : (
				<>
					<div className={styles.quota} data-token-plan-percent={plan.percent ?? ""}>
						<span className={styles.quotaValue}>
							{plan.percent === null ? t("dash") : formatPercent(plan.percent)}
						</span>
						<span className={styles.quotaLabel}>{t("monthUsed")}</span>
					</div>
					<Meter.Root aria-label={t("monthUsed")} max={100} semantic={meterTone(level)} value={plan.percent ?? 0}>
						<Meter.Track>
							<Meter.Indicator />
						</Meter.Track>
					</Meter.Root>
					<div className={styles.rows}>
						<Row
							label={t("resetTime")}
							value={plan.resetAt === null ? t("resetNone") : formatReset(plan.resetAt)}
						/>
						<Row
							label={t("quotaData")}
							value={plan.hasQuotaData === null ? t("dash") : plan.hasQuotaData ? t("quotaYes") : t("quotaNo")}
						/>
					</div>
				</>
			)}
		</Block>
	);
}

function UsageStatsBlock({ usage }: { readonly usage: UsageStatsSnapshot }) {
	const { t } = useMessages(messages);
	const waiting = usage.updatedAt === 0 && usage.error === null;
	return (
		<Block icon={<CloudIcon />} section="usageStats" title={t("usageTitle")} updatedAt={usage.updatedAt}>
			<StaleNote error={usage.error} updatedAt={usage.updatedAt} />
			{waiting ? (
				<p className={styles.faded}>{t("sampling")}</p>
			) : (
				<>
					<div className={styles.usageTotals} data-usage-totals="">
						<div className={styles.usageMetric}>
							<span className={styles.usageMetricValue}>{formatTokens(usage.totalTokens)}</span>
							<span className={styles.usageMetricLabel}>{t("totalTokens")}</span>
						</div>
						<div className={styles.usageMetric}>
							<span className={styles.usageMetricValue}>
								{usage.cacheHitPercent === null ? t("dash") : formatWholePercent(usage.cacheHitPercent)}
							</span>
							<span className={styles.usageMetricLabel}>{t("cacheHitRate")}</span>
							{usage.inputTokens > 0 ? (
								<span className={styles.usageMetricSub}>
									{t("cacheHitDetail", formatTokens(usage.cachedTokens), formatTokens(usage.inputTokens))}
								</span>
							) : null}
						</div>
					</div>
					<TokenUsageBars days={usage.days} />
					<ToolUsageBars hours={usage.toolHours} total={usage.toolTotal} />
				</>
			)}
		</Block>
	);
}

/** The last 7 days of tokens as stacked bars: cached input at the bottom, then uncached input, then output. */
function TokenUsageBars({ days }: { readonly days: UsageStatsSnapshot["days"] }) {
	const { t } = useMessages(messages);
	if (days.length === 0) {
		return (
			<div className={styles.usageChart} data-usage-days="">
				<span className={styles.subhead}>{t("dailyUsage")}</span>
				<p className={styles.faded}>{t("usageEmpty")}</p>
			</div>
		);
	}
	const max = days.reduce((highest, day) => Math.max(highest, day.totalTokens), 0);
	const height = (value: number): string => (max > 0 ? `${(value / max) * 100}%` : "0%");
	return (
		<div className={styles.usageChart} data-usage-days="">
			<div className={styles.trendHead}>
				<span className={styles.subhead}>{t("dailyUsage")}</span>
				<span className={styles.legend}>
					<span>
						<i className={`${styles.usageSwatch} ${styles.segCached}`} />
						{t("cachedLegend")}
					</span>
					<span>
						<i className={`${styles.usageSwatch} ${styles.segUncached}`} />
						{t("uncachedLegend")}
					</span>
					<span>
						<i className={`${styles.usageSwatch} ${styles.segOutput}`} />
						{t("outputLegend")}
					</span>
				</span>
			</div>
			<div aria-label={t("dailyUsage")} className={styles.usageBars} role="img">
				{days.map((day) => (
					<div
						className={styles.usageBarCol}
						data-usage-day={day.date}
						key={day.date}
						title={`${formatDayLabel(day.date)} · ${formatTokens(day.totalTokens)}（${t("cachedLegend")} ${formatTokens(day.cachedTokens)} · ${t("uncachedLegend")} ${formatTokens(day.uncachedTokens)} · ${t("outputLegend")} ${formatTokens(day.outputTokens)}）`}
					>
						<div className={styles.usageStack}>
							{day.cachedTokens > 0 ? (
								<span
									className={`${styles.usageSeg} ${styles.segCached}`}
									style={{ height: height(day.cachedTokens) }}
								/>
							) : null}
							{day.uncachedTokens > 0 ? (
								<span
									className={`${styles.usageSeg} ${styles.segUncached}`}
									style={{ height: height(day.uncachedTokens) }}
								/>
							) : null}
							{day.outputTokens > 0 ? (
								<span
									className={`${styles.usageSeg} ${styles.segOutput}`}
									style={{ height: height(day.outputTokens) }}
								/>
							) : null}
						</div>
						<span className={styles.usageBarLabel}>{formatDayLabel(day.date)}</span>
					</div>
				))}
			</div>
		</div>
	);
}

/** The last 5 hours of tool calls: a stacked bar per hour and each kind's share in the legend. */
function ToolUsageBars({ hours, total }: { readonly hours: UsageStatsSnapshot["toolHours"]; readonly total: number }) {
	const { t } = useMessages(messages);
	const max = hours.reduce((highest, hour) => Math.max(highest, hour.total), 0);
	const height = (value: number): string => (max > 0 ? `${(value / max) * 100}%` : "0%");
	return (
		<div className={styles.usageChart} data-usage-tools="">
			<div className={styles.trendHead}>
				<span className={styles.subhead}>{t("toolUsageTitle")}</span>
				<span className={styles.usageTotal}>{t("toolTotal", `${total}`)}</span>
			</div>
			{hours.length === 0 ? (
				<p className={styles.faded}>{t("usageEmpty")}</p>
			) : (
				<>
					<div aria-label={t("toolUsageTitle")} className={styles.usageBars} role="img">
						{hours.map((hour) => (
							<div
								className={styles.usageBarCol}
								data-usage-hour={hour.hour}
								key={hour.hour}
								title={`${hour.hour} · ${t("toolTotal", `${hour.total}`)}`}
							>
								<div className={styles.usageStack}>
									{hour.counts.map((entry) =>
										entry.count > 0 ? (
											<span
												className={`${styles.usageSeg} ${toolTone(entry.tool)}`}
												key={entry.tool}
												style={{ height: height(entry.count) }}
												title={`${toolLabel(t, entry.tool)} ${entry.count}`}
											/>
										) : null,
									)}
								</div>
								<span className={styles.usageBarLabel}>{hour.hour}</span>
							</div>
						))}
					</div>
					<div className={styles.legend}>
						{TOOL_CODES.map((tool) => (
							<span key={tool}>
								<i className={`${styles.usageSwatch} ${toolTone(tool)}`} />
								{toolLabel(t, tool)}
							</span>
						))}
					</div>
				</>
			)}
		</div>
	);
}

function toolLabel(t: (key: ToolMessageKey) => string, tool: string): string {
	switch (tool as ToolCode) {
		case "code_interpreter_count":
			return t("toolCodeInterpreter");
		case "i2i_search_count":
			return t("toolImageSearch");
		case "t2i_search_count":
			return t("toolTextSearch");
		case "web_extractor_count":
			return t("toolWebExtractor");
		case "web_search_count":
			return t("toolWebSearch");
		default:
			return tool;
	}
}

type ToolMessageKey =
	| "toolCodeInterpreter"
	| "toolImageSearch"
	| "toolTextSearch"
	| "toolWebExtractor"
	| "toolWebSearch";

function toolTone(tool: string): string {
	switch (tool as ToolCode) {
		case "code_interpreter_count":
			return styles.segTool0;
		case "i2i_search_count":
			return styles.segTool1;
		case "t2i_search_count":
			return styles.segTool2;
		case "web_extractor_count":
			return styles.segTool3;
		case "web_search_count":
			return styles.segTool4;
		default:
			return styles.segTool0;
	}
}

function healthWord(level: HealthLevel): "healthOk" | "healthWarn" | "healthCritical" {
	return level === "ok" ? "healthOk" : level === "warn" ? "healthWarn" : "healthCritical";
}

function healthTone(level: HealthLevel): string {
	return level === "ok" ? styles.healthOk : level === "warn" ? styles.healthWarn : styles.healthCritical;
}

function meterTone(level: HealthLevel): MeterSemantic {
	return level === "critical" ? "negative" : level === "warn" ? "warning" : "neutral";
}
