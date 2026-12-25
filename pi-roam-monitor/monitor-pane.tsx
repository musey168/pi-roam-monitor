// The monitor pane: the session side entry showing this Mac (with its storage breakdown) and the Aliyun Token Plan
// (quota and a glanceable usage summary) as one compact column for a narrow sidebar. Data comes from the server's live
// `Monitor` object, so the pane follows each sample without its own timers, and the server samples only while the pane
// holds it.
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
import type { ReactNode } from "react";
import type {
	DiskCategoryKey,
	DiskSnapshot,
	HealthLevel,
	LocalSnapshot,
	TokenPlanSnapshot,
	ToolCode,
	UsageBucket,
	UsageStatsSnapshot,
} from "./contract.ts";
import { Monitor, TOOL_CODES } from "./contract.ts";
import {
	formatBucketLabel,
	formatBytes,
	formatClock,
	formatCount,
	formatDecimalGB,
	formatDuration,
	formatLatency,
	formatMilliwatts,
	formatPercent,
	formatReset,
	formatTokens,
	formatWholePercent,
} from "./format.ts";
import { levelFor, overallHealth, tokenPlanHealth, USAGE_CRITICAL, USAGE_WARN } from "./health.ts";
import { messages } from "./messages.ts";
import styles from "./monitor.module.css";

/** What the pane reads of `Monitor`: its four snapshots. */
const READ = ["local", "disk", "tokenPlan", "usage"] as const;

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
			return (
				<div className={styles.pane} data-monitor-pane="">
					<HealthBar local={local} tokenPlan={tokenPlan} usage={usage} />
					<LocalBlock local={local} disk={disk} />
					<TokenPlanBlock
						actionError={action.error}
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

function TokenPlanBlock({
	plan,
	usage,
	pending,
	actionError,
	onRefresh,
}: {
	readonly plan: TokenPlanSnapshot;
	readonly usage: UsageStatsSnapshot;
	readonly pending: boolean;
	readonly actionError: string | undefined;
	readonly onRefresh: () => void;
}) {
	const { t } = useMessages(messages);
	const waitingPlan = plan.updatedAt === 0 && plan.error === null;
	const waitingUsage = usage.updatedAt === 0 && usage.error === null;
	const level = tokenPlanHealth(plan.percent);
	const updatedAt = Math.max(plan.updatedAt, usage.updatedAt);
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
	return (
		<Block
			action={refreshButton}
			icon={<CloudIcon />}
			section="tokenPlan"
			title={t("tokenPlanTitle")}
			updatedAt={updatedAt}
		>
			{actionError === undefined ? null : <ErrorLine text={actionError} />}
			<StaleNote error={plan.error} updatedAt={plan.updatedAt} />
			{waitingPlan ? (
				<p className={styles.faded}>{t("sampling")}</p>
			) : (
				<>
					<div className={styles.quotaRow}>
						<div className={styles.quota} data-token-plan-percent={plan.percent ?? ""}>
							<span className={styles.quotaValue}>
								{plan.percent === null ? t("dash") : formatPercent(plan.percent)}
							</span>
							<span className={styles.quotaLabel}>{t("monthUsed")}</span>
						</div>
						<span className={styles.quotaReset}>
							{t("resetTime")} {plan.resetAt === null ? t("resetNone") : formatReset(plan.resetAt)}
						</span>
					</div>
					<Meter.Root aria-label={t("monthUsed")} max={100} semantic={meterTone(level)} value={plan.percent ?? 0}>
						<Meter.Track>
							<Meter.Indicator />
						</Meter.Track>
					</Meter.Root>
				</>
			)}

			<div className={styles.divider} />
			<div className={styles.usageHead}>
				<span className={styles.subhead}>{t("usageTitle")}</span>
				<span className={styles.usagePeriod}>{t("usageRange")}</span>
			</div>
			<StaleNote error={usage.error} updatedAt={usage.updatedAt} />
			{waitingUsage ? (
				<p className={styles.faded}>{t("sampling")}</p>
			) : (
				<>
					<div className={styles.usageHero} data-usage-totals="">
						<div className={styles.heroMain}>
							<span className={styles.heroValue}>{formatTokens(usage.totalTokens)}</span>
							<span className={styles.heroLabel}>{t("totalTokens")}</span>
						</div>
						<div className={styles.heroSide}>
							<span className={styles.heroSideValue}>
								{usage.cacheHitPercent === null ? t("dash") : formatWholePercent(usage.cacheHitPercent)}
							</span>
							<span className={styles.heroSideLabel}>{t("cacheHitRate")}</span>
						</div>
					</div>
					{usage.inputTokens > 0 ? (
						<p className={styles.usageNote}>
							{t("cacheHitDetail", formatTokens(usage.cachedTokens), formatTokens(usage.inputTokens))}
						</p>
					) : null}

					<DailyUsageChart buckets={usage.buckets} />

					<div className={styles.tokenStrip} data-token-breakdown="">
						<div className={styles.stripCell}>
							<span className={styles.stripValue}>{formatTokens(usage.inputTokens)}</span>
							<span className={styles.stripLabel}>{t("shortInput")}</span>
						</div>
						<div className={styles.stripCell}>
							<span className={styles.stripValue}>{formatTokens(usage.outputTokens)}</span>
							<span className={styles.stripLabel}>{t("shortOutput")}</span>
						</div>
						<div className={styles.stripCell}>
							<span className={styles.stripValue}>{formatTokens(usage.cachedTokens)}</span>
							<span className={styles.stripLabel}>{t("shortCached")}</span>
						</div>
						<div className={styles.stripCell}>
							<span className={styles.stripValue}>
								{formatTokens(Math.max(0, usage.inputTokens - usage.cachedTokens))}
							</span>
							<span className={styles.stripLabel}>{t("shortUncached")}</span>
						</div>
						<div className={styles.stripCell}>
							<span className={styles.stripValue}>{formatTokens(usage.imageTokens)}</span>
							<span className={styles.stripLabel}>{t("shortImage")}</span>
						</div>
					</div>

					<div className={styles.callLine} data-call-stats="">
						<span>
							<b>{formatCount(usage.callCount)}</b> {t("callCount")}
						</span>
						<span>
							<b>
								{usage.callSuccessPercent === null ? t("dash") : formatWholePercent(usage.callSuccessPercent)}
							</b>{" "}
							{t("callSuccessRate")}
						</span>
						{usage.callFailedCount > 0 ? (
							<span>
								<b>{formatCount(usage.callFailedCount)}</b> {t("callFailedCount")}
							</span>
						) : null}
						<span>
							<b>{formatLatency(usage.avgCallDurationMs)}</b> {t("avgCallDuration")}
						</span>
					</div>

					<ToolUsageBars hours={usage.toolHours} total={usage.toolTotal} />
				</>
			)}
		</Block>
	);
}

/** The last 7 days of tokens: one slim stacked bar per day, quiet labels and a three-item legend. */
function DailyUsageChart({ buckets }: { readonly buckets: readonly UsageBucket[] }) {
	const { t } = useMessages(messages);
	if (buckets.length === 0) return <p className={styles.faded}>{t("usageEmpty")}</p>;
	const totals = buckets.map((bucket) => bucket.cachedTokens + bucket.uncachedTokens + bucket.outputTokens);
	const max = totals.reduce((highest, value) => Math.max(highest, value), 0);
	const height = (value: number): string => (max > 0 ? `${(value / max) * 100}%` : "0%");
	return (
		<div className={styles.dailyChart} data-usage-chart="">
			<div aria-label={t("usageTitle")} className={styles.dailyBars} role="img">
				{buckets.map((bucket) => {
					const sum = bucket.cachedTokens + bucket.uncachedTokens + bucket.outputTokens;
					const title = `${formatBucketLabel(bucket.at, "day")} · ${formatTokens(bucket.totalTokens)}（${t("legendCached")} ${formatTokens(bucket.cachedTokens)} · ${t("legendUncached")} ${formatTokens(bucket.uncachedTokens)} · ${t("legendOutput")} ${formatTokens(bucket.outputTokens)}）`;
					return (
						<div className={styles.dayColumn} data-usage-bucket={bucket.at} key={bucket.at} title={title}>
							<div className={styles.dayTrack}>
								{sum > 0 ? (
									<div className={styles.dayBar} style={{ height: height(sum) }}>
										{bucket.cachedTokens > 0 ? (
											<span
												className={`${styles.daySeg} ${styles.segCached}`}
												style={{ flexGrow: bucket.cachedTokens }}
											/>
										) : null}
										{bucket.uncachedTokens > 0 ? (
											<span
												className={`${styles.daySeg} ${styles.segUncached}`}
												style={{ flexGrow: bucket.uncachedTokens }}
											/>
										) : null}
										{bucket.outputTokens > 0 ? (
											<span
												className={`${styles.daySeg} ${styles.segOutput}`}
												style={{ flexGrow: bucket.outputTokens }}
											/>
										) : null}
									</div>
								) : (
									<span className={styles.dayEmpty} />
								)}
							</div>
							<span className={styles.dayLabel}>{formatBucketLabel(bucket.at, "day")}</span>
						</div>
					);
				})}
			</div>
			<div className={styles.chartLegend}>
				<span>
					<i className={`${styles.swatch} ${styles.segCached}`} />
					{t("legendCached")}
				</span>
				<span>
					<i className={`${styles.swatch} ${styles.segUncached}`} />
					{t("legendUncached")}
				</span>
				<span>
					<i className={`${styles.swatch} ${styles.segOutput}`} />
					{t("legendOutput")}
				</span>
			</div>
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

/** The last 5 hours of tool calls: tiny stacked bars, the total, and only the tool kinds actually used in the legend. */
function ToolUsageBars({ hours, total }: { readonly hours: UsageStatsSnapshot["toolHours"]; readonly total: number }) {
	const { t } = useMessages(messages);
	const max = hours.reduce((highest, hour) => Math.max(highest, hour.total), 0);
	const byTool = new Map<string, number>();
	for (const hour of hours) {
		for (const entry of hour.counts) byTool.set(entry.tool, (byTool.get(entry.tool) ?? 0) + entry.count);
	}
	const used = TOOL_CODES.filter((code) => (byTool.get(code) ?? 0) > 0);
	const height = (value: number): string => (max > 0 ? `${(value / max) * 100}%` : "0%");
	return (
		<div className={styles.toolPanel} data-usage-tools="">
			<div className={styles.toolHead}>
				<span className={styles.subhead}>{t("toolTitle")}</span>
				<span className={styles.toolTotal}>{t("toolTotal", formatCount(total))}</span>
			</div>
			{hours.length === 0 ? (
				<p className={styles.faded}>{t("usageEmpty")}</p>
			) : (
				<>
					<div aria-label={t("toolTitle")} className={styles.toolBars} role="img">
						{hours.map((hour) => (
							<div
								className={styles.toolColumn}
								data-usage-hour={hour.hour}
								key={hour.hour}
								title={`${hour.hour} · ${t("toolTotal", formatCount(hour.total))}`}
							>
								<div className={styles.toolTrack}>
									{hour.total > 0 ? (
										<div className={styles.toolBar} style={{ height: height(hour.total) }}>
											{hour.counts.map((entry) =>
												entry.count > 0 ? (
													<span
														className={`${styles.daySeg} ${toolTone(entry.tool)}`}
														key={entry.tool}
														style={{ flexGrow: entry.count }}
													/>
												) : null,
											)}
										</div>
									) : (
										<span className={styles.dayEmpty} />
									)}
								</div>
								<span className={styles.toolHour}>{hour.hour.slice(0, 2)}</span>
							</div>
						))}
					</div>
					{used.length > 0 ? (
						<div className={styles.chartLegend}>
							{used.map((code) => (
								<span key={code}>
									<i className={`${styles.swatch} ${toolTone(code)}`} />
									{toolLabel(t, code)} {formatCount(byTool.get(code) ?? 0)}
								</span>
							))}
						</div>
					) : null}
				</>
			)}
		</div>
	);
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
