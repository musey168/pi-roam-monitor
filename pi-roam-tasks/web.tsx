// Page facet for musey.tasks: a clean Chinese task list — side pane, header pill, ⌘K command and tool card.
// Forked from powerpack.tasks (MIT) with a quiet custom UI; the agent-facing tool stays `task_list`.
import { defineFacet, idOf, Translations, Workspace } from "@earendil-works/pi-roam/v1";
import {
	command,
	TaskAltIcon,
	type ThingViewProps,
	thingPage,
	useAction,
	useCommand,
	useHeld,
	useMakeIn,
	useMessages,
	useThing,
	useThings,
} from "@earendil-works/pi-roam/v1/web";
import {
	type SessionPartProps,
	SessionParts,
	type SideCommandsProps,
	type SidePartProps,
	sidePart,
	toolCard,
	useSessionSide,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import {
	summarizeTasks,
	type TaskItem,
	type TaskListId,
	TaskListKind,
	TaskListView,
	type TaskPriority,
	type TaskStatus,
} from "./contract.ts";
import { TasksPane } from "./contract.web.ts";
import { messages } from "./messages.ts";
import { tasksPlugin } from "./plugin.ts";
import s from "./tasks.module.css";

const READ_LIST = ["list"] as const;
type HeldList = ThingViewProps<typeof TaskListKind, typeof READ_LIST>["held"];

const OPEN_TASKS_COMMAND = {
	id: tasksPlugin.id("open-tasks"),
	title: messages.message("openCommand"),
	icon: TaskAltIcon,
};

function nextStatus(status: TaskStatus): TaskStatus {
	if (status === "pending") return "in_progress";
	if (status === "in_progress") return "completed";
	return "pending";
}

function nextPriority(priority: TaskPriority): TaskPriority {
	if (priority === "high") return "medium";
	if (priority === "medium") return "low";
	return "high";
}

function statusLabelKey(status: TaskStatus) {
	switch (status) {
		case "pending":
			return "statusPending" as const;
		case "in_progress":
			return "statusInProgress" as const;
		case "completed":
			return "statusCompleted" as const;
		case "blocked":
			return "statusBlocked" as const;
		case "cancelled":
			return "statusCancelled" as const;
	}
}

function priorityLabelKey(priority: TaskPriority) {
	switch (priority) {
		case "high":
			return "priorityHigh" as const;
		case "medium":
			return "priorityMedium" as const;
		case "low":
			return "priorityLow" as const;
	}
}

function StatusMark({ status }: { readonly status: TaskStatus }) {
	if (status === "completed") {
		return (
			<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
				<circle cx="9" cy="9" r="8" fill="currentColor" />
				<path d="M5.4 9.2l2.3 2.3 4.6-5" stroke="var(--tasks-check, #fff)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none" />
			</svg>
		);
	}
	if (status === "in_progress") {
		return (
			<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
				<circle cx="9" cy="9" r="7.2" fill="none" stroke="currentColor" stroke-width="1.6" opacity="0.35" />
				<path d="M9 1.8a7.2 7.2 0 0 1 0 14.4z" fill="currentColor" />
			</svg>
		);
	}
	if (status === "blocked") {
		return (
			<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
				<circle cx="9" cy="9" r="7.2" fill="none" stroke="currentColor" stroke-width="1.6" />
				<path d="M5.8 9h6.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
			</svg>
		);
	}
	if (status === "cancelled") {
		return (
			<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
				<circle cx="9" cy="9" r="7.2" fill="none" stroke="currentColor" stroke-width="1.6" opacity="0.6" />
				<path d="M6.2 6.2l5.6 5.6M11.8 6.2l-5.6 5.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity="0.8" />
			</svg>
		);
	}
	return (
		<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
			<circle cx="9" cy="9" r="7.2" fill="none" stroke="currentColor" stroke-width="1.6" />
		</svg>
	);
}

function TaskRow({ item, write }: { readonly item: TaskItem; readonly write: HeldList["can"]["write"] }) {
	const action = useAction(write);
	const { t } = useMessages(messages);
	const done = item.status === "completed" || item.status === "cancelled";

	return (
		<li className={s.item} data-task-item={item.id} data-task-status={item.status} data-priority={item.priority}>
			{write !== undefined ? (
				<button
					type="button"
					className={`${s.status} ${s[item.status] ?? ""}`}
					aria-label={t(statusLabelKey(item.status))}
					title={t(statusLabelKey(item.status))}
					disabled={action.pending}
					onClick={() =>
						action.run((ctx) => write.setStatus({ itemId: item.id, status: nextStatus(item.status) }, ctx))
					}
				>
					<StatusMark status={item.status} />
				</button>
			) : (
				<span className={`${s.status} ${s[item.status] ?? ""}`}>
					<StatusMark status={item.status} />
				</span>
			)}
			<div className={s.body}>
				<span className={`${s.content} ${done ? s.doneText : ""}`}>{item.content}</span>
				{item.note !== undefined && item.note !== "" && <span className={s.note}>{item.note}</span>}
			</div>
			{item.status === "blocked" && <span className={s.blockedTag}>{t("statusBlocked")}</span>}
			{write !== undefined && (
				<div className={s.tools}>
					<button
						type="button"
						className={`${s.prio} ${s[`prio_${item.priority}`] ?? ""}`}
						aria-label={t(priorityLabelKey(item.priority))}
						title={`${t(priorityLabelKey(item.priority))}（点击切换）`}
						disabled={action.pending}
						onClick={() =>
							action.run((ctx) => write.setPriority({ itemId: item.id, priority: nextPriority(item.priority) }, ctx))
						}
					>
						<span className={s.prioDot} />
						{t(priorityLabelKey(item.priority))}
					</button>
					<button
						type="button"
						className={s.remove}
						aria-label={t("remove")}
						title={t("remove")}
						disabled={action.pending}
						onClick={() => action.run((ctx) => write.removeItem({ itemId: item.id }, ctx))}
					>
						<svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
							<path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
						</svg>
					</button>
				</div>
			)}
			{action.error && <p className={s.error}>{action.error}</p>}
		</li>
	);
}

function TaskListBody({ held }: { readonly held: HeldList }) {
	const { list } = held.data;
	const write = held.can.write;
	const addAction = useAction(write);
	const clearAction = useAction(write);
	const [draft, setDraft] = useState("");
	const [hideDone, setHideDone] = useState(false);
	const { t } = useMessages(messages);

	const summary = summarizeTasks(list.items);
	const visible = hideDone
		? list.items.filter((item) => item.status !== "completed" && item.status !== "cancelled")
		: list.items;

	const submitAdd = async (event?: { preventDefault?: () => void }) => {
		event?.preventDefault?.();
		if (write === undefined || draft.trim() === "") return;
		const res = await addAction.run((ctx) => write.addItem({ content: draft.trim() }, ctx));
		if (res.kind === "done") setDraft("");
	};

	return (
		<div className={s.pane} data-task-list-view>
			<div className={s.head}>
				<span className={s.count}>{t("headerBadge", summary.completed, summary.total)}</span>
				<span className={s.spacer} />
				<button type="button" className={s.link} onClick={() => setHideDone((v) => !v)}>
					{hideDone ? t("showDone") : t("hideDone")}
				</button>
				{write !== undefined && list.items.length > 0 && (
					<button
						type="button"
						className={s.link}
						disabled={clearAction.pending}
						onClick={() => clearAction.run((ctx) => write.clear({}, ctx))}
					>
						{t("clearList")}
					</button>
				)}
			</div>

			{list.explanation !== undefined && <p className={s.note}>{list.explanation}</p>}

			{write !== undefined && (
				<form className={s.addRow} onSubmit={submitAdd}>
					<input
						className={s.input}
						value={draft}
						onChange={(e) => setDraft(e.target.value)}
						placeholder={t("addPlaceholder")}
						aria-label={t("addPlaceholder")}
					/>
					<button type="submit" className={s.addBtn} disabled={draft.trim() === "" || addAction.pending}>
						{t("addButton")}
					</button>
				</form>
			)}

			{addAction.error && <p className={s.error}>{addAction.error}</p>}
			{clearAction.error && <p className={s.error}>{clearAction.error}</p>}

			{visible.length === 0 ? (
				<p className={s.empty}>{t("emptyList")}</p>
			) : (
				<ul className={s.list}>
					{visible.map((item) => (
						<TaskRow item={item} key={item.id} write={write} />
					))}
				</ul>
			)}
		</div>
	);
}

function TaskListScreen({ held }: ThingViewProps<typeof TaskListKind, typeof READ_LIST>) {
	return <TaskListBody held={held} />;
}

const SESSION_LIST_FILTER = { kind: TaskListKind, from: "here" } as const;
const WORKSPACE_MAKES = ["makes"] as const;

function useSessionTaskList(session: SidePartProps<undefined>["session"]) {
	return useThings(session, SESSION_LIST_FILTER);
}

function TasksSidePane({ session }: SidePartProps<undefined>) {
	const things = useSessionTaskList(session);
	const workspace = useHeld(Workspace, { workspace: session }, WORKSPACE_MAKES);
	const makeIn = useMakeIn();
	const createAction = useAction();
	const { t } = useMessages(messages);

	switch (things.kind) {
		case "loading":
			return null;
		case "unavailable":
			return <p className={s.empty}>任务面板不可用</p>;
		case "failed":
			return <p className={s.error}>{things.error}</p>;
		case "ready": {
			const row = things.rows.at(-1);
			const listId = row === undefined ? undefined : idOf(TaskListKind, row);
			if (listId === undefined) {
				const canCreate = workspace.kind === "ready" && workspace.held.data.makes.includes(TaskListKind.name);
				return (
					<div className={s.pane} data-tasks-pane-empty>
						<p className={s.empty}>{t("emptySession")}</p>
						{canCreate && (
							<button
								type="button"
								className={s.addBtn}
								disabled={createAction.pending}
								onClick={() =>
									createAction.run((ctx) => makeIn(session, TaskListKind, { name: "任务", input: {} }, ctx))
								}
							>
								{t("createList")}
							</button>
						)}
						{createAction.error && <p className={s.error}>{createAction.error}</p>}
					</div>
				);
			}
			return <TasksPaneBody session={session} thing={listId} />;
		}
	}
}

function TasksPaneBody({
	session,
	thing,
}: {
	readonly session: SidePartProps<undefined>["session"];
	readonly thing: TaskListId;
}) {
	const hold = useThing(TaskListKind, session, thing, READ_LIST);
	switch (hold.kind) {
		case "loading":
			return null;
		case "unavailable":
			return <p className={s.empty}>任务面板不可用</p>;
		case "failed":
			return <p className={s.error}>{hold.error}</p>;
		case "ready":
			return <TaskListBody held={hold.held} />;
	}
}

function TasksHeaderPill({ session }: SessionPartProps) {
	const things = useSessionTaskList(session);
	if (things.kind !== "ready") return null;
	const row = things.rows.at(-1);
	const listId = row === undefined ? undefined : idOf(TaskListKind, row);
	if (listId === undefined) return null;
	return <TasksHeaderCount session={session} thing={listId} />;
}

function TasksHeaderCount({
	session,
	thing,
}: {
	readonly session: SessionPartProps["session"];
	readonly thing: TaskListId;
}) {
	const hold = useThing(TaskListKind, session, thing, READ_LIST);
	const side = useSessionSide();
	const { t } = useMessages(messages);
	if (hold.kind !== "ready") return null;
	const summary = summarizeTasks(hold.held.data.list.items);
	if (summary.total === 0) return null;
	return (
		<button
			type="button"
			className={s.pill}
			data-tasks-header-pill
			onClick={() => side?.open(TasksPane, undefined)}
		>
			{t("headerBadge", summary.completed, summary.total)}
		</button>
	);
}

function TasksCommands({ open }: SideCommandsProps<undefined>) {
	useCommand(OPEN_TASKS_COMMAND, () => {
		open(undefined);
	});
	return null;
}

export default defineFacet((_host, self) => {
	command(self, OPEN_TASKS_COMMAND);

	thingPage(self, TaskListKind, {
		title: messages.message("kindTitle"),
		icon: TaskAltIcon,
		views: [
			{
				id: TaskListView,
				title: messages.message("viewTitle"),
				area: "main",
				component: TaskListScreen,
				read: READ_LIST,
			},
		],
	});

	self.contribute(SessionParts, [
		{ slot: "header", part: "musey.tasks.header", component: TasksHeaderPill },
		sidePart({
			token: TasksPane,
			title: messages.message("paneTitle"),
			icon: TaskAltIcon,
			component: TasksSidePane,
			commands: TasksCommands,
			placement: "beside",
			opens: "menu",
			keepMounted: false,
		}),
	]);

	toolCard(self, "task_list", {
		describe: (call) => ({
			kind: "tool",
			verb:
				call.args.kind === "object" && call.args.value.tasks === undefined
					? messages.message("cardRead")
					: messages.message("cardUpdated"),
		}),
		summary: (count, place) => ({ message: messages.message("cardSummary", count, place), count }),
	});

	self.contribute(Translations, messages.translations);
});
