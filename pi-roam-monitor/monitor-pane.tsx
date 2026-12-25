// The monitor pane: the session side entry showing this Mac (with its storage breakdown) and the Aliyun Token Plan
// (quota, subscription, usage statistics and tools) as one compact column for a narrow sidebar. Data comes from the
// server's live `Monitor` object, so the pane follows each sample without its own timers, and the server samples only
// while the pane holds it.
import { Heading, Meter, type MeterSemantic } from "@earendil-works/elanor-react";
import {
	CloudIcon,
	ComputerIcon,
	ErrorLine,
	MonitoringIcon,
	NotAvailable,
	RefreshIcon,
	useAction,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useState } from "react";
import type {
	DiskCategoryKey,
	DiskSnapshot,
	HealthLevel,
	LocalSnapshot,
	TokenPlanSnapshot,
	ToolCode,
	UsageBucket,
	UsageQuery,
	UsageRange,
	UsageStatsSnapshot,
} from "./contract.ts";
import { Monitor, TOOL_CODES } from "./contract.ts";
import {
	formatBucketLabel,
	formatBytes,
	formatClock,
	formatDecimalGB,
	formatDuration,
	formatLatency,
	formatMilliwatts,
	formatPercent,
	formatReset,
	formatShortDateTime,
	formatTokens,
	formatWholePercent,
} from "./format.ts";
import { levelFor, overallHealth, tokenPlanHealth, USAGE_CRITICAL, USAGE_WARN } from "./health.ts";
import { messages } from "./messages.ts";
import styles from "./monitor.module.css";
import { defaultCustomDates } from "./usage.ts";

/** What the pane reads of `Monitor`: its four snapshots. */
const READ = ["local", "disk", "tokenPlan", "usage"] as const;

type ChartType = "bar" | "line";

/** The monitor pane: this Mac, its disk breakdown and the Aliyun Token Plan, or why they cannot be held yet. */
export function MonitorPaneView() {
	const { t } = useMessages(messages);
	const hold = useHeld(Monitor, {}, READ);
	const action = useAction(hold.kind === "ready" ? hold.held : undefined);
	switch (hold.kind) {
		case "loading":
			return <p className={styles.faded}>{t("sampling")}</p>;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={hold.error} />;
		case "ready": {
			const held = hold.held;
			const { local, disk, tokenPlan, usage } = held.data;
			const refresh = () => {
				void action.overlap((ctx) => held.plain.refresh({}, ctx));
			};
			const setUsageQuery = (query: UsageQuery) => {
				void action.overlap((ctx) => held.plain.setUsageQuery(query, ctx));
			};
			return (
				<div className={styles.pane} data-monitor-pane="">
					<HealthBar local={local} tokenPlan={tokenPlan} usage={usage} />
					<LocalBlock local={local} disk={disk} />
					<TokenPlanBlock
						actionError={action.error}
						onQuery={setUsageQuery}
						onRefresh={refresh}
						pending={action.pending === true}
						plan={tokenPlan}
						usage={usage}
					/>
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
	if (usage.updatedAt > 0) times.push(t("time", t("usageTitle"), formatClock(usage.updatedAt)));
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

/** One block's frame: its icon, title, when it was last sampled and an optional action (the refresh button). */
function Block({
	section,
	icon,
	title,
	updatedAt,
	action,
	children,
}: {
	readonly section: string;
	readonly icon: ReactNode;
	readonly title: string;
	readonly updatedAt: number;
	readonly action?: ReactNode;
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
				<span className={styles.blockHeadEnd}>
					{updatedAt > 0 ? (
						<span className={styles.blockTime}>{t("updatedAt", formatClock(updatedAt))}</span>
					) : null}
					{action}
				</span>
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

/** A labelled value in a small grid (token breakdown, call statistics, subscription details). */
function Stat({ label, value }: { readonly label: string; readonly value: string }) {
	return (
		<div className={styles.stat}>
			<span className={styles.statValue}>{value}</span>
			<span className={styles.statLabel}>{label}</span>
		</div>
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

function LocalBlock({ local, disk }: { readonly local: LocalSnapshot; readonly disk: DiskSnapshot }) {
	const { t } = useMessages(messages);
	const waiting = local.updatedAt === 0 && local.error === null;
	const cpuLevel = local.cpuPercent === null ? "ok" : levelFor(local.cpuPercent, USAGE_WARN, USAGE_CRITICAL);
	const memLevel = levelFor(local.memPercent, USAGE_WARN, USAGE_CRITICAL);
	const gpuParts: string[] = [];
	if (local.gpuActivePercent !== null) gpuParts.push(t("gpuActive", formatPercent(local.gpuActivePercent)));
	if (local.gpuPowerMw !== null) gpuParts.push(t("gpuPower", formatMilliwatts(local.gpuPowerMw)));
	const gpuText = gpuParts.length === 0 ? t("gpuNone") : gpuParts.join(" · ");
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
						<Row label={t("gpu")} value={gpuText} />
					</div>
					<DiskUsage disk={disk} />
				</>
			)}
		</Block>
	);
}

type DiskMessageKey =
	| "diskDocuments"
	| "diskApplications"
	| "diskDeveloper"
	| "diskTrash"
	| "diskSystemData"
	| "diskMacos";

function diskCategoryLabel(t: (key: DiskMessageKey) => string, key: DiskCategoryKey): string {
	switch (key) {
		case "documents":
			return t("diskDocuments");
		case "applications":
			return t("diskApplications");
		case "developer":
			return t("diskDeveloper");
		case "trash":
			return t("diskTrash");
		case "systemData":
			return t("diskSystemData");
		default:
			return t("diskMacos");
	}
}

function diskTone(key: DiskCategoryKey): string {
	switch (key) {
		case "documents":
			return styles.diskDocuments;
		case "applications":
			return styles.diskApplications;
		case "developer":
			return styles.diskDeveloper;
		case "trash":
			return styles.diskTrash;
		case "systemData":
			return styles.diskSystemData;
		default:
			return styles.diskMacos;
	}
}

/** The startup disk as macOS's Storage pane draws it: used/total text, a segmented bar and its legend. */
function DiskUsage({ disk }: { readonly disk: DiskSnapshot }) {
	const { t } = useMessages(messages);
	const waiting = disk.updatedAt === 0 && disk.error === null;
	if (waiting) return <p className={styles.faded}>{t("sampling")}</p>;
	if (disk.totalBytes <= 0) {
		return (
			<div className={styles.diskPanel} data-disk-panel="">
				<StaleNote error={disk.error} updatedAt={disk.updatedAt} />
				<p className={styles.faded}>{t("dash")}</p>
			</div>
		);
	}
	const width = (bytes: number): string => `${Math.max(0, (bytes / disk.totalBytes) * 100)}%`;
	const freeWidth = (disk.freeBytes / disk.totalBytes) * 100;
	return (
		<div className={styles.diskPanel} data-disk-panel="">
			<StaleNote error={disk.error} updatedAt={disk.updatedAt} />
			<div className={styles.diskHead}>
				<span className={styles.diskName}>{disk.name}</span>
				<span className={styles.diskUsed}>
					{t("diskUsedOfTotal", formatDecimalGB(disk.usedBytes), formatDecimalGB(disk.totalBytes))}
				</span>
			</div>
			<div
				aria-label={t("diskUsedOfTotal", formatDecimalGB(disk.usedBytes), formatDecimalGB(disk.totalBytes))}
				className={styles.diskBar}
				role="img"
			>
				{disk.categories.map((category) =>
					category.bytes > 0 ? (
						<span
							className={`${styles.diskSeg} ${diskTone(category.key)}`}
							key={category.key}
							style={{ width: width(category.bytes) }}
							title={`${diskCategoryLabel(t, category.key)} ${formatDecimalGB(category.bytes)}`}
						/>
					) : null,
				)}
				{disk.freeBytes > 0 ? (
					<span
						className={styles.diskFree}
						style={{ width: width(disk.freeBytes) }}
						title={`${t("diskFree")} ${formatDecimalGB(disk.freeBytes)}`}
					>
						{freeWidth >= 12 ? formatDecimalGB(disk.freeBytes) : ""}
					</span>
				) : null}
			</div>
			<div className={styles.diskLegend}>
				{disk.categories.map((category) => (
					<span key={category.key}>
						<i className={`${styles.diskDot} ${diskTone(category.key)}`} />
						{diskCategoryLabel(t, category.key)}
					</span>
				))}
			</div>
		</div>
	);
}

function Segmented<T extends string>({
	label,
	value,
	options,
	onChange,
}: {
	readonly label: string;
	readonly value: T;
	readonly options: readonly { readonly value: T; readonly label: string }[];
	readonly onChange: (value: T) => void;
}) {
	return (
		<fieldset aria-label={label} className={styles.segments}>
			{options.map((option) => (
				<button
					aria-pressed={option.value === value}
					className={`${styles.segment} ${option.value === value ? styles.segmentOn : ""}`}
					key={option.value}
					onClick={() => onChange(option.value)}
					type="button"
				>
					{option.label}
				</button>
			))}
		</fieldset>
	);
}

function TokenPlanBlock({
	plan,
	usage,
	pending,
	actionError,
	onRefresh,
	onQuery,
}: {
	readonly plan: TokenPlanSnapshot;
	readonly usage: UsageStatsSnapshot;
	readonly pending: boolean;
	readonly actionError: string | undefined;
	readonly onRefresh: () => void;
	readonly onQuery: (query: UsageQuery) => void;
}) {
	const { t } = useMessages(messages);
	const [chartType, setChartType] = useState<ChartType>("bar");
	const [stacked, setStacked] = useState(true);
	const [customStart, setCustomStart] = useState(usage.query.customStart);
	const [customEnd, setCustomEnd] = useState(usage.query.customEnd);
	useEffect(() => {
		setCustomStart(usage.query.customStart);
		setCustomEnd(usage.query.customEnd);
	}, [usage.query.customStart, usage.query.customEnd]);

	const query = usage.query;
	const waitingPlan = plan.updatedAt === 0 && plan.error === null;
	const waitingUsage = usage.updatedAt === 0 && usage.error === null;
	const level = tokenPlanHealth(plan.percent);
	const updatedAt = Math.max(plan.updatedAt, usage.updatedAt);
	const selectRange = (range: UsageRange) => {
		let next: UsageQuery = { ...query, range };
		if (range === "custom" && (query.customStart === "" || query.customEnd === "")) {
			const dates = defaultCustomDates(Date.now());
			setCustomStart(dates.customStart);
			setCustomEnd(dates.customEnd);
			next = { ...next, customStart: dates.customStart, customEnd: dates.customEnd };
		}
		onQuery(next);
	};
	const changeCustom = (start: string, end: string) => {
		setCustomStart(start);
		setCustomEnd(end);
		if (start !== "" && end !== "") onQuery({ ...query, range: "custom", customStart: start, customEnd: end });
	};
	const refreshButton = (
		<button
			aria-label={pending ? t("refreshing") : t("refresh")}
			className={`${styles.refreshButton} ${pending ? styles.refreshing : ""}`}
			disabled={pending}
			onClick={onRefresh}
			title={pending ? t("refreshing") : t("refresh")}
			type="button"
		>
			<RefreshIcon />
		</button>
	);
	const subscription = usage.subscription;
	return (
		<Block
			action={refreshButton}
			icon={<CloudIcon />}
			section="tokenPlan"
			title={t("tokenPlanTitle")}
			updatedAt={updatedAt}
		>
			{waitingPlan ? (
				<p className={styles.faded}>{t("sampling")}</p>
			) : (
				<>
					<StaleNote error={plan.error} updatedAt={plan.updatedAt} />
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
					</div>
				</>
			)}

			<div className={styles.divider} />
			<div className={styles.subhead}>{t("subscription")}</div>
			<StaleNote error={usage.error} updatedAt={usage.updatedAt} />
			{subscription !== null ? (
				<div className={styles.statGrid} data-subscription="">
					<Stat label={t("planLevel")} value={planName(subscription.plan)} />
					<Stat
						label={t("expiresAt")}
						value={subscription.expiresAt > 0 ? formatReset(subscription.expiresAt) : t("dash")}
					/>
					<Stat label={t("remainingDays")} value={t("remainingDaysValue", subscription.remainingDays)} />
					<Stat label={t("autoRenew")} value={subscription.autoRenew ? t("autoRenewYes") : t("autoRenewNo")} />
				</div>
			) : null}

			<div className={styles.divider} />
			<div className={styles.subhead}>{t("usageTitle")}</div>
			<div className={styles.controls}>
				<div className={styles.controlRow}>
					<span className={styles.controlLabel}>{t("timeRange")}</span>
					<Segmented
						label={t("timeRange")}
						onChange={selectRange}
						options={[
							{ value: "7d", label: t("range7d") },
							{ value: "30d", label: t("range30d") },
							{ value: "month", label: t("rangeMonth") },
							{ value: "custom", label: t("rangeCustom") },
						]}
						value={query.range}
					/>
				</div>
				{query.range === "custom" ? (
					<div className={styles.controlRow}>
						<label className={styles.dateField}>
							<span className={styles.controlLabel}>{t("customStart")}</span>
							<input
								aria-label={t("customStart")}
								className={styles.dateInput}
								onChange={(event) => changeCustom(event.target.value, customEnd)}
								type="date"
								value={customStart}
							/>
						</label>
						<label className={styles.dateField}>
							<span className={styles.controlLabel}>{t("customEnd")}</span>
							<input
								aria-label={t("customEnd")}
								className={styles.dateInput}
								onChange={(event) => changeCustom(customStart, event.target.value)}
								type="date"
								value={customEnd}
							/>
						</label>
					</div>
				) : null}
				<div className={styles.controlRow}>
					<span className={styles.controlLabel}>{t("granularityLabel")}</span>
					<Segmented
						label={t("granularityLabel")}
						onChange={(granularity) => onQuery({ ...query, granularity })}
						options={[
							{ value: "day", label: t("granularityDay") },
							{ value: "hour", label: t("granularityHour") },
						]}
						value={query.granularity}
					/>
					<span className={styles.controlLabel}>{t("chartTypeLabel")}</span>
					<Segmented
						label={t("chartTypeLabel")}
						onChange={setChartType}
						options={[
							{ value: "bar", label: t("chartBar") },
							{ value: "line", label: t("chartLine") },
						]}
						value={chartType}
					/>
				</div>
				{chartType === "bar" ? (
					<div className={styles.controlRow}>
						<span className={styles.controlLabel}>{t("stackedLabel")}</span>
						<Segmented
							label={t("stackedLabel")}
							onChange={(value) => setStacked(value === "stacked")}
							options={[
								{ value: "stacked", label: t("stackedOn") },
								{ value: "grouped", label: t("stackedOff") },
							]}
							value={stacked ? "stacked" : "grouped"}
						/>
					</div>
				) : null}
				<div className={styles.controlRow}>
					<span className={styles.controlLabel}>{t("modelFilter")}</span>
					<select
						aria-label={t("modelFilter")}
						className={styles.modelSelect}
						onChange={(event) =>
							onQuery({ ...query, models: event.target.value === "" ? [] : [event.target.value] })
						}
						value={query.models[0] ?? ""}
					>
						<option value="">{t("allModels")}</option>
						{usage.models.map((model) => (
							<option key={model.id} value={model.id}>
								{model.name}
							</option>
						))}
					</select>
				</div>
			</div>
			{actionError === undefined ? null : <ErrorLine text={actionError} />}

			{waitingUsage ? (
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
					<div className={styles.statGrid} data-token-breakdown="">
						<Stat label={t("inputTokens")} value={formatTokens(usage.inputTokens)} />
						<Stat label={t("outputTokens")} value={formatTokens(usage.outputTokens)} />
						<Stat label={t("cachedTokens")} value={formatTokens(usage.cachedTokens)} />
						<Stat
							label={t("uncachedTokens")}
							value={formatTokens(Math.max(0, usage.inputTokens - usage.cachedTokens))}
						/>
						<Stat label={t("imageTokens")} value={formatTokens(usage.imageTokens)} />
					</div>

					<TokenChart
						buckets={usage.buckets}
						chartType={chartType}
						granularity={query.granularity}
						stacked={stacked}
					/>

					<div className={styles.subhead}>{t("callStats")}</div>
					<div className={styles.statGrid} data-call-stats="">
						<Stat label={t("callCount")} value={String(usage.callCount)} />
						<Stat
							label={t("callSuccessRate")}
							value={
								usage.callSuccessPercent === null ? t("dash") : formatWholePercent(usage.callSuccessPercent)
							}
						/>
						<Stat label={t("callFailedCount")} value={String(usage.callFailedCount)} />
						<Stat label={t("avgCallDuration")} value={formatLatency(usage.avgCallDurationMs)} />
					</div>

					<ToolUsageBars hours={usage.toolHours} total={usage.toolTotal} />
				</>
			)}
		</Block>
	);
}

function planName(plan: string): string {
	return plan === "" ? "—" : plan.charAt(0).toUpperCase() + plan.slice(1);
}

/** One token series drawn by the chart. */
type TokenSeries = {
	readonly key: "cached" | "uncached" | "output";
	readonly label: string;
	readonly barClass: string;
	readonly lineClass: string;
	readonly value: (bucket: UsageBucket) => number;
};

function TokenChart({
	buckets,
	granularity,
	chartType,
	stacked,
}: {
	readonly buckets: UsageStatsSnapshot["buckets"];
	readonly granularity: "day" | "hour";
	readonly chartType: ChartType;
	readonly stacked: boolean;
}) {
	const { t } = useMessages(messages);
	const series: readonly TokenSeries[] = [
		{
			key: "cached",
			label: t("legendCached"),
			barClass: styles.segCached,
			lineClass: styles.lineCached,
			value: (b) => b.cachedTokens,
		},
		{
			key: "uncached",
			label: t("legendUncached"),
			barClass: styles.segUncached,
			lineClass: styles.lineUncached,
			value: (b) => b.uncachedTokens,
		},
		{
			key: "output",
			label: t("legendOutput"),
			barClass: styles.segOutput,
			lineClass: styles.lineOutput,
			value: (b) => b.outputTokens,
		},
	];
	if (buckets.length === 0) {
		return (
			<div className={styles.usageChart} data-usage-chart="">
				<div className={styles.trendHead}>
					<span className={styles.subhead}>{t("chartTitle")}</span>
				</div>
				<p className={styles.faded}>{t("usageEmpty")}</p>
			</div>
		);
	}
	const multiDay =
		granularity === "hour" && (buckets[buckets.length - 1]?.at ?? 0) - (buckets[0]?.at ?? 0) >= 86_400_000;
	const axisLabel = (at: number): string => (multiDay ? formatShortDateTime(at) : formatBucketLabel(at, granularity));
	const fullLabel = (at: number): string =>
		granularity === "hour" ? formatShortDateTime(at) : formatBucketLabel(at, "day");
	const bucketTitle = (bucket: UsageBucket): string =>
		`${fullLabel(bucket.at)} · ${t("totalTokens")} ${formatTokens(bucket.totalTokens)}（${t("legendCached")} ${formatTokens(bucket.cachedTokens)} · ${t("legendUncached")} ${formatTokens(bucket.uncachedTokens)} · ${t("legendOutput")} ${formatTokens(bucket.outputTokens)}）`;
	const axis = axisIndexes(buckets.length);
	return (
		<div className={styles.usageChart} data-usage-chart="">
			<div className={styles.trendHead}>
				<span className={styles.subhead}>{t("chartTitle")}</span>
				<span className={styles.legend}>
					{series.map((item) => (
						<span key={item.key}>
							<i className={`${styles.usageSwatch} ${item.barClass}`} />
							{item.label}
						</span>
					))}
				</span>
			</div>
			{chartType === "bar" ? (
				<TokenBarChart buckets={buckets} series={series} stacked={stacked} bucketTitle={bucketTitle} />
			) : (
				<TokenLineChart buckets={buckets} series={series} bucketTitle={bucketTitle} />
			)}
			<div className={styles.usageAxis} aria-hidden="true">
				{axis.map((index) => {
					const bucket = buckets[index];
					if (bucket === undefined) return null;
					return <span key={index}>{axisLabel(bucket.at)}</span>;
				})}
			</div>
		</div>
	);
}

function TokenBarChart({
	buckets,
	series,
	stacked,
	bucketTitle,
}: {
	readonly buckets: readonly UsageBucket[];
	readonly series: readonly TokenSeries[];
	readonly stacked: boolean;
	readonly bucketTitle: (bucket: UsageBucket) => string;
}) {
	const bucketTotals = buckets.map((bucket) => series.reduce((sum, item) => sum + item.value(bucket), 0));
	const max = stacked
		? bucketTotals.reduce((highest, value) => Math.max(highest, value), 0)
		: buckets.reduce((highest, bucket) => Math.max(highest, ...series.map((item) => item.value(bucket))), 0);
	const height = (value: number): string => (max > 0 ? `${(value / max) * 100}%` : "0%");
	const dense = buckets.length > 24;
	return (
		<div className={`${styles.usageBars} ${dense ? styles.usageBarsDense : ""}`} role="img">
			{buckets.map((bucket) => (
				<div
					className={styles.usageBarCol}
					data-usage-bucket={bucket.at}
					key={bucket.at}
					title={bucketTitle(bucket)}
				>
					{stacked ? (
						<div className={styles.usageStack}>
							{series.map((item) => {
								const value = item.value(bucket);
								return value > 0 ? (
									<span
										className={`${styles.usageSeg} ${item.barClass}`}
										key={item.key}
										style={{ height: height(value) }}
									/>
								) : null;
							})}
						</div>
					) : (
						<div className={styles.usageGroup}>
							{series.map((item) => {
								const value = item.value(bucket);
								return value > 0 ? (
									<span
										className={`${styles.usageGroupBar} ${item.barClass}`}
										key={item.key}
										style={{ height: height(value) }}
									/>
								) : (
									<span className={styles.usageGroupBar} key={item.key} />
								);
							})}
						</div>
					)}
				</div>
			))}
		</div>
	);
}

function TokenLineChart({
	buckets,
	series,
	bucketTitle,
}: {
	readonly buckets: readonly UsageBucket[];
	readonly series: readonly TokenSeries[];
	readonly bucketTitle: (bucket: UsageBucket) => string;
}) {
	const max = buckets.reduce((highest, bucket) => Math.max(highest, ...series.map((item) => item.value(bucket))), 0);
	const width = 360;
	const height = 58;
	const x = (index: number): number => (buckets.length <= 1 ? 0 : (index / (buckets.length - 1)) * width);
	const y = (value: number): number => (max > 0 ? height - (value / max) * (height - 2) - 1 : height);
	const points = (item: TokenSeries): string =>
		buckets.map((bucket, index) => `${x(index).toFixed(1)},${y(item.value(bucket)).toFixed(1)}`).join(" ");
	const showPoints = buckets.length <= 48;
	return (
		<svg
			aria-label="Token"
			className={styles.lineChart}
			preserveAspectRatio="none"
			role="img"
			viewBox={`0 0 ${width} ${height}`}
		>
			{series.map((item) => (
				<polyline className={item.lineClass} key={item.key} points={points(item)} />
			))}
			{showPoints
				? buckets.map((bucket, index) =>
						series.map((item) => (
							<circle
								className={item.lineClass}
								cx={x(index)}
								cy={y(item.value(bucket))}
								key={`${bucket.at}-${item.key}`}
								r={2}
							>
								<title>{bucketTitle(bucket)}</title>
							</circle>
						)),
					)
				: null}
		</svg>
	);
}

/** Axis labels at the first, last and between them: at most four, evenly spaced. */
function axisIndexes(count: number): number[] {
	if (count <= 1) return count === 1 ? [0] : [];
	const wanted = 4;
	const indices = new Set<number>([0, count - 1]);
	for (let step = 1; step < wanted - 1; step++) {
		indices.add(Math.round((step * (count - 1)) / (wanted - 1)));
	}
	return [...indices].sort((a, b) => a - b);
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

type ToolMessageKey =
	| "toolCodeInterpreter"
	| "toolImageSearch"
	| "toolTextSearch"
	| "toolWebExtractor"
	| "toolWebSearch";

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
