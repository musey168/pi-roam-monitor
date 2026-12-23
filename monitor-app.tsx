// The monitor page: the top health bar and the three sections (this Mac, Aliyun Token Plan, Codex work). Data comes
// from the server's live `Monitor` object, so the page follows each sample without its own timers.
import { Heading, Meter, type MeterSemantic, Stack } from "@earendil-works/elanor-react";
import type { MessagesOf } from "@earendil-works/pi-roam/v1";
import {
	CloudIcon,
	CodeIcon,
	ComputerIcon,
	ErrorLine,
	MonitoringIcon,
	NotAvailable,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import {
	type CodexSnapshot,
	type GoalRow,
	type GoalStatus,
	type HealthLevel,
	type LocalSnapshot,
	Monitor,
	type SessionRow,
	type TokenPlanSnapshot,
	type WorktreeRow,
} from "./contract.ts";
import {
	formatBytes,
	formatClock,
	formatDayTime,
	formatDuration,
	formatDurationMs,
	formatMilliwatts,
	formatPercent,
	formatRate,
	formatReset,
	formatTokens,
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

/** What the page reads of `Monitor`: all three snapshots. */
const READ = ["local", "codex", "tokenPlan"] as const;

type Word = keyof MessagesOf<typeof messages>;

/** The monitor app: the three snapshots, or why they cannot be held yet. */
export function MonitorAppView() {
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
			const { local, codex, tokenPlan } = hold.held.data;
			return (
				<div className={styles.page} data-monitor-page="">
					<HealthBar codex={codex} local={local} tokenPlan={tokenPlan} />
					<div className={styles.columns}>
						<LocalSection local={local} />
						<TokenPlanSection plan={tokenPlan} />
						<CodexSection codex={codex} />
					</div>
				</div>
			);
		}
	}
}

/** The top bar: the worst level of the three sources, with when each was last sampled. */
function HealthBar({
	local,
	codex,
	tokenPlan,
}: {
	readonly local: LocalSnapshot;
	readonly codex: CodexSnapshot;
	readonly tokenPlan: TokenPlanSnapshot;
}) {
	const { t } = useMessages(messages);
	const level = overallHealth({
		localHealth: local.health,
		localError: local.error,
		codexError: codex.error,
		tokenPlanError: tokenPlan.error,
		tokenPlanPercent: tokenPlan.percent,
	});
	const times: string[] = [];
	if (local.updatedAt > 0) times.push(`${t("localTitle")} ${formatClock(local.updatedAt)}`);
	if (codex.updatedAt > 0) times.push(`${t("codexTitle")} ${formatClock(codex.updatedAt)}`);
	if (tokenPlan.updatedAt > 0) times.push(`${t("tokenPlanTitle")} ${formatClock(tokenPlan.updatedAt)}`);
	const waiting = local.updatedAt === 0 && codex.updatedAt === 0 && tokenPlan.updatedAt === 0;
	return (
		<header className={`${styles.healthBar} ${healthTone(level)}`} data-overall-health={level}>
			<MonitoringIcon />
			<span className={styles.healthLabel}>{t("overallHealth")}</span>
			<span className={styles.healthBadge} data-monitor-health={level}>
				{waiting ? t("sampling") : t(healthWord(level))}
			</span>
			<span className={styles.healthTimes}>{times.join(" · ")}</span>
		</header>
	);
}

/** One section's frame: its icon, title and last sample time. */
function Panel({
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
		<section className={styles.panel} data-monitor-section={section}>
			<header className={styles.panelHead}>
				<span className={styles.panelIcon}>{icon}</span>
				<Heading className={styles.panelTitle} level={2} size={5}>
					{title}
				</Heading>
				<span className={styles.panelTime}>{updatedAt > 0 ? t("updatedAt", formatClock(updatedAt)) : null}</span>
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
				<span>{label}</span>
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

function LocalSection({ local }: { readonly local: LocalSnapshot }) {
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
	const loadText = [local.load1, local.load5, local.load15]
		.map((value) => (value === null ? t("dash") : value.toFixed(2)))
		.join(" / ");
	const swapText =
		local.swapUsedBytes === null || local.swapTotalBytes === null
			? t("dash")
			: t("swapUsed", formatBytes(local.swapUsedBytes), formatBytes(local.swapTotalBytes));
	return (
		<Panel icon={<ComputerIcon />} section="local" title={t("localTitle")} updatedAt={local.updatedAt}>
			<StaleNote error={local.error} updatedAt={local.updatedAt} />
			{waiting ? (
				<p className={styles.faded}>{t("sampling")}</p>
			) : (
				<Stack direction="column" gap="medium">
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
						<Measure
							label={t("cpu")}
							percent={local.cpuPercent}
							semantic={meterTone(cpuLevel)}
							value={`${t("cpuCores", local.cpuCores)} · ${t("cpuUsage")} ${
								local.cpuPercent === null ? t("dash") : formatPercent(local.cpuPercent)
							}`}
						/>
						<Measure
							label={t("memory")}
							percent={local.memPercent}
							semantic={meterTone(memLevel)}
							value={`${t("diskUsed", formatBytes(local.memUsedBytes), formatBytes(local.memTotalBytes))} · ${formatPercent(local.memPercent)}`}
						/>
					</div>
					<div className={styles.rows}>
						<Row label={t("load")} value={loadText} />
						<Row label={t("swap")} value={swapText} />
						<Row label={t("network")} value={`${t("netDown")} ${netDown} · ${t("netUp")} ${netUp}`} />
						<Row label={t("gpu")} value={gpuText} />
					</div>
					<div>
						<div className={styles.subhead}>{t("disks")}</div>
						{local.disks.length === 0 ? (
							<p className={styles.faded}>{t("dash")}</p>
						) : (
							<div className={styles.measures}>
								{local.disks.map((disk) => (
									<Measure
										key={disk.mount}
										label={disk.mount}
										percent={disk.percent}
										semantic={meterTone(levelFor(disk.percent, DISK_WARN, DISK_CRITICAL))}
										value={`${t("diskUsed", formatBytes(disk.usedBytes), formatBytes(disk.totalBytes))} · ${formatPercent(disk.percent)}`}
									/>
								))}
							</div>
						)}
					</div>
					<Trend cpu={local.cpuHistory} mem={local.memHistory} />
				</Stack>
			)}
		</Panel>
	);
}

function Fact({ label, value }: { readonly label: string; readonly value: string }) {
	return (
		<div className={styles.fact}>
			<span className={styles.factLabel}>{label}</span>
			<span className={styles.factValue}>{value}</span>
		</div>
	);
}

function Trend({ cpu, mem }: { readonly cpu: readonly number[]; readonly mem: readonly number[] }) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.trend} data-monitor-trend="">
			<div className={styles.subhead}>{t("trend")}</div>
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
			<div className={styles.legend}>
				<span>
					<i className={styles.cpuSwatch} />
					{t("cpuLegend")}
				</span>
				<span>
					<i className={styles.memSwatch} />
					{t("memLegend")}
				</span>
			</div>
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

function CodexSection({ codex }: { readonly codex: CodexSnapshot }) {
	const { t } = useMessages(messages);
	const waiting = codex.updatedAt === 0 && codex.error === null;
	const { summary } = codex;
	const abnormal = summary.failedSessions + summary.blockedGoals;
	return (
		<Panel icon={<CodeIcon />} section="codex" title={t("codexTitle")} updatedAt={codex.updatedAt}>
			<StaleNote error={codex.error} updatedAt={codex.updatedAt} />
			{waiting ? (
				<p className={styles.faded}>{t("sampling")}</p>
			) : (
				<Stack direction="column" gap="large">
					<div className={styles.stats}>
						<Stat label={t("todaySessions")} value={String(summary.todaySessions)} />
						<Stat
							label={t("todayTokens")}
							note={t(
								"todayTokensNote",
								formatTokens(summary.todayInputTokens),
								formatTokens(summary.todayOutputTokens),
								formatTokens(summary.todayCachedTokens),
							)}
							value={formatTokens(summary.todayInputTokens + summary.todayOutputTokens)}
						/>
						<Stat
							label={t("abnormal")}
							note={t("abnormalNote", summary.failedSessions, summary.blockedGoals)}
							tone={abnormal > 0 ? styles.statBad : undefined}
							value={String(abnormal)}
						/>
						<Stat label={t("running")} value={String(summary.runningSessions)} />
					</div>
					<GoalBoard goals={codex.goals} />
					<QueueBlock queue={codex.queue} />
					<SessionTable sessions={codex.sessions} />
					<WorktreeList worktrees={codex.worktrees} />
				</Stack>
			)}
		</Panel>
	);
}

function Stat({
	label,
	value,
	note,
	tone,
}: {
	readonly label: string;
	readonly value: string;
	readonly note?: string;
	readonly tone?: string;
}) {
	return (
		<div className={styles.stat}>
			<span className={styles.statLabel}>{label}</span>
			<span className={`${styles.statValue} ${tone ?? ""}`}>{value}</span>
			{note === undefined ? null : <span className={styles.statNote}>{note}</span>}
		</div>
	);
}

const GOAL_COLUMNS: readonly {
	readonly status: GoalStatus;
	readonly label: Word;
}[] = [
	{ status: "active", label: "goalStatusActive" },
	{ status: "paused", label: "goalStatusPaused" },
	{ status: "blocked", label: "goalStatusBlocked" },
	{ status: "usage_limited", label: "goalStatusUsageLimited" },
	{ status: "budget_limited", label: "goalStatusBudgetLimited" },
	{ status: "complete", label: "goalStatusComplete" },
];

const ABNORMAL_GOALS: ReadonlySet<GoalStatus> = new Set(["blocked", "usage_limited", "budget_limited"]);

function GoalBoard({ goals }: { readonly goals: readonly GoalRow[] }) {
	const { t } = useMessages(messages);
	if (goals.length === 0) {
		return (
			<div>
				<div className={styles.subhead}>{t("goals")}</div>
				<p className={styles.faded}>{t("goalsEmpty")}</p>
			</div>
		);
	}
	const columns = GOAL_COLUMNS.map((column) => ({
		...column,
		rows: goals.filter((goal) => goal.status === column.status),
	})).filter((column) => column.rows.length > 0);
	return (
		<div>
			<div className={styles.subhead}>{t("goals")}</div>
			<div className={styles.goalColumns}>
				{columns.map((column) => {
					const abnormal = ABNORMAL_GOALS.has(column.status);
					return (
						<div
							className={`${styles.goalColumn} ${abnormal ? styles.goalColumnAbnormal : ""}`}
							data-goal-column={column.status}
							key={column.status}
						>
							<div className={styles.goalColumnHead}>
								<span>{t(column.label)}</span>
								<span className={styles.count}>{column.rows.length}</span>
							</div>
							{column.rows.map((goal) => (
								<article
									className={`${styles.goal} ${abnormal ? styles.goalAbnormal : ""}`}
									data-goal-status={goal.status}
									key={`${goal.threadId}:${goal.goalId}`}
								>
									<p className={styles.goalObjective}>{goal.objective}</p>
									<p className={styles.goalMeta}>
										{t(
											"goalTokens",
											formatTokens(goal.tokensUsed),
											goal.tokenBudget === null ? null : formatTokens(goal.tokenBudget),
										)}
									</p>
									<p className={styles.goalMeta}>
										{t("goalTime", formatDuration(goal.timeUsedSeconds))}
										{" · "}
										{t("goalUpdated", formatDayTime(goal.updatedAtMs))}
									</p>
								</article>
							))}
						</div>
					);
				})}
			</div>
		</div>
	);
}

function QueueBlock({ queue }: { readonly queue: CodexSnapshot["queue"] }) {
	const { t } = useMessages(messages);
	return (
		<div>
			<div className={styles.subhead}>
				{t("queue")} <span className={styles.count}>{t("queueCount", queue.count)}</span>
			</div>
			{queue.count === 0 ? (
				<p className={styles.faded}>{t("queueEmpty")}</p>
			) : queue.previews.length === 0 ? null : (
				<ul className={styles.queueList}>
					{queue.previews.map((preview, index) => (
						<li key={`${index}:${preview}`}>{preview}</li>
					))}
				</ul>
			)}
		</div>
	);
}

function SessionTable({ sessions }: { readonly sessions: readonly SessionRow[] }) {
	const { t } = useMessages(messages);
	return (
		<div>
			<div className={styles.subhead}>
				{t("sessions")} <span className={styles.count}>{t("sessionCount", sessions.length)}</span>
			</div>
			{sessions.length === 0 ? (
				<p className={styles.faded}>{t("dash")}</p>
			) : (
				<div className={styles.tableWrap}>
					<table className={styles.table}>
						<thead>
							<tr>
								<th>{t("colTime")}</th>
								<th>{t("colCwd")}</th>
								<th>{t("colSource")}</th>
								<th>{t("colModel")}</th>
								<th className={styles.num}>{t("colTokens")}</th>
								<th>{t("colState")}</th>
							</tr>
						</thead>
						<tbody>
							{sessions.map((session) => (
								<SessionRowView key={session.sessionId} session={session} />
							))}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}

function SessionRowView({ session }: { readonly session: SessionRow }) {
	const { t } = useMessages(messages);
	const word = sessionStateWord(session);
	const tone = session.failed ? styles.stateBad : session.state === "running" ? styles.stateRunning : "";
	const done = session.plan.filter((step) => step.status === "completed").length;
	return (
		<tr data-session-state={session.state}>
			<td>{formatDayTime(session.lastActivity)}</td>
			<td className={styles.cwd} title={session.cwd}>
				{session.cwd === "" ? t("dash") : session.cwd}
			</td>
			<td>{session.originator === "" ? t("dash") : session.originator}</td>
			<td>{session.model === "" ? t("dash") : session.model}</td>
			<td className={styles.num}>{formatTokens(session.totalTokens)}</td>
			<td>
				<span className={`${styles.state} ${tone}`}>{t(word)}</span>
				{session.durationMs !== null ? (
					<span className={styles.plan}>{t("sessionDuration", formatDurationMs(session.durationMs))}</span>
				) : null}
				{session.plan.length > 0 ? (
					<span className={styles.plan}>{t("planProgress", done, session.plan.length)}</span>
				) : null}
			</td>
		</tr>
	);
}

function sessionStateWord(
	session: SessionRow,
): "running" | "sessionIdle" | "sessionAborted" | "sessionUnknown" | "sessionFailed" {
	if (session.failed) return "sessionFailed";
	switch (session.state) {
		case "running":
			return "running";
		case "idle":
			return "sessionIdle";
		case "aborted":
			return "sessionAborted";
		case "unknown":
			return "sessionUnknown";
	}
}

function WorktreeList({ worktrees }: { readonly worktrees: readonly WorktreeRow[] }) {
	const { t } = useMessages(messages);
	if (worktrees.length === 0) {
		return (
			<div>
				<div className={styles.subhead}>{t("worktrees")}</div>
				<p className={styles.faded}>{t("worktreesEmpty")}</p>
			</div>
		);
	}
	const byProject = new Map<string, WorktreeRow[]>();
	for (const row of worktrees) {
		const list = byProject.get(row.project) ?? [];
		list.push(row);
		byProject.set(row.project, list);
	}
	return (
		<div>
			<div className={styles.subhead}>{t("worktrees")}</div>
			{[...byProject].map(([project, rows]) => (
				<div className={styles.project} key={project}>
					<div className={styles.projectName}>{project}</div>
					<ul className={styles.worktreeList}>
						{rows.map((row) => {
							const dirty =
								row.dirty === null
									? t("worktreeUnknown")
									: row.dirty === 0
										? t("worktreeClean")
										: t("worktreeDirty", row.dirty);
							return (
								<li className={styles.worktree} data-worktree-dirty={row.dirty ?? "unknown"} key={row.path}>
									<code className={styles.worktreePath}>{row.path}</code>
									<span className={styles.worktreeMeta}>
										{row.branch === "" ? t("worktreeDetached") : row.branch}
										{" · "}
										{row.head === "" ? t("dash") : row.head}
									</span>
									<span
										className={`${styles.worktreeState} ${row.dirty !== null && row.dirty > 0 ? styles.stateWarn : ""}`}
									>
										{dirty}
									</span>
								</li>
							);
						})}
					</ul>
				</div>
			))}
		</div>
	);
}

function TokenPlanSection({ plan }: { readonly plan: TokenPlanSnapshot }) {
	const { t } = useMessages(messages);
	const waiting = plan.updatedAt === 0 && plan.error === null;
	const level = tokenPlanHealth(plan.percent);
	const percentText = plan.percent === null ? t("dash") : formatPercent(plan.percent);
	return (
		<Panel icon={<CloudIcon />} section="tokenPlan" title={t("tokenPlanTitle")} updatedAt={plan.updatedAt}>
			<StaleNote error={plan.error} updatedAt={plan.updatedAt} />
			{waiting ? (
				<p className={styles.faded}>{t("sampling")}</p>
			) : (
				<Stack direction="column" gap="medium">
					<div className={styles.quota} data-token-plan-percent={plan.percent ?? ""}>
						<span className={styles.quotaValue}>{percentText}</span>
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
				</Stack>
			)}
		</Panel>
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
