import { SideNavigation } from "@earendil-works/elanor-react";
import { bool, sessionOf, type ArchivedRow, type Context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  plugin, CheckIcon, ChevronRightIcon, ComputerIcon, ErrorLine, UndoIcon, useAction, useArchived,
  useMessages, usePageSlot, useTargetNames, useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { RailRowView, type RailModel, type RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { useMemo, type ReactNode } from "react";
import { screen, useThreads, type Entry, type Change } from "./data.ts";
import { messages } from "./messages.ts";
import { Pulls } from "./pr.tsx";
import { Snooze } from "./snooze.tsx";
import { badge, indefinite, type Group } from "./triage.ts";
import s from "./rail.module.css";

const page = plugin("xingkaixin.t3-thread");
const startsClosed = page.pageSlot<boolean>("starts-closed", { initial: true, stored: { version: 1, schema: bool() } });
const startsOpen = page.pageSlot<boolean>("starts-open", { initial: false, stored: { version: 1, schema: bool() } });

type ThreadData = ReturnType<typeof useThreads>;
type Page = ThreadData["feeds"]["inbox"] | ReturnType<typeof useArchived>;

export function Threads({ model }: { model: RailModel }) {
  const { t } = useMessages(messages);
  const { root } = model;
  const { groups, feeds, errors, change } = useThreads(root);
  const archive = useArchived(root, { screen });
  const archived = archive.kind === "ready" ? archive.rows.filter(row => row.kind === SessionWorkspace.name) : [];
  const parents = Object.values(groups).flatMap(entries => entries.map(({ row }) => row.parent));
  const names = useTargetNames({ workspaces: [...new Set(parents)] }).workspaces;
  if (feeds.inbox.kind === "unavailable") return <p className={s.note}>{t("unavailable")}</p>;

  function list(group: Group) {
    const items = groups[group];
    const page = feeds[group];
    if ((group === "pinned" || group === "working") && !items.length && page.kind !== "failed" && !(page.kind === "ready" && page.moreAfter)) return null;
    return <Section root={root} group={group} count={items.length} page={page}>
      {items.map(entry => <Thread key={entry.row.row} entry={entry} model={model} change={change}
        project={names.get(entry.row.parent)?.name || t("root")} />)}
    </Section>;
  }
  return <>
    {[...errors].map(error => error && <ErrorLine key={error} text={error} />)}
    {list("pinned")}
    {list("inbox")}
    <div className={s.bottom}>
      {list("working")}
      {list("snoozed")}
      {list("settled")}
      <Section root={root} group="archived" count={archived.length} page={archive}>
        {archived.map(row => <Restore key={row.workspace} row={row} />)}
      </Section>
    </div>
  </>;
}

function Section({ root, group, count, page, children }: {
  root: WorkspaceId; group: Group | "archived"; count: number; page: Page; children: ReactNode;
}) {
  const { t } = useMessages(messages);
  const [collapsed, setCollapsed] = usePageSlot(group === "pinned" || group === "working" ? startsOpen : startsClosed, `${root}:${group}`);
  const action = useAction();
  const more = page.kind === "ready" && page.moreAfter;
  const open = group === "inbox" || !collapsed;
  return <section data-t3-group={group}>
    {group !== "inbox" && <button className={s.heading} aria-expanded={open} onClick={() => setCollapsed(!collapsed)}>
      {t(group)}<span>{count || more ? `${count}${more ? "+" : ""}` : ""}</span><ChevronRightIcon />
    </button>}
    {open && <>
      {count > 0 && <SideNavigation.Root aria-label={t(group)}><SideNavigation.List>{children}</SideNavigation.List></SideNavigation.Root>}
      {group !== "inbox" && !count && !more && page.kind === "ready" && <div className={s.note}>{t("empty")}</div>}
      {more && <button className={s.more} disabled={action.pending} onClick={() => void action.run(page.more)}>{t("more")}</button>}
      <ErrorLine text={page.kind === "failed" ? page.error : action.error} />
    </>}
  </section>;
}

function Thread({ entry, model, project, change }: {
  entry: Entry; model: RailModel; project: string; change: ThreadData["change"];
}) {
  const { row, facts, group } = entry;
  const { t, locale } = useMessages(messages);
  const action = useAction();
  const link = useMemo<RailRow>(() => ({
    kind: "workspace", workspace: row.row, workspaceKind: row.kind, name: row.name, access: undefined,
    path: [row.parent, row.row], presence: {
      kind: "present", touchedAt: row.touchedAt, summary: row.summary, attention: row.attention, marks: row.marks,
    },
  }), [row]);
  const session = sessionOf(row.row);
  const location = useConversationLocation(session, undefined);
  const devices = useMachines(row.row);
  const machine = location.kind === "ready" && location.chosen && devices.kind === "ready"
    ? devices.rows.find(device => device.machine === location.chosen?.machine) : undefined;
  const { icon, label } = badge(project);
  const sleep = group === "snoozed";
  const done = group === "settled";
  function send(command: Change) {
    if (change) void action.run(ctx => change(entry, command, ctx));
  }
  return <SideNavigation.Item>
    <div className={s.thread} data-t3-session={row.row}>
      <RailRowView row={link} model={model} />
      <div className={s.details}>
        {machine && <span title={machine.name} className={s.machine}>{badge(machine.name).icon || <ComputerIcon />}</span>}
        <span className={s.project} title={project}>
          {icon || <b>{Array.from(label).slice(0, 2).join("").toUpperCase()}</b>}<span>{label}</span>
        </span>
        {facts.asking && <strong>{t("asking")}</strong>}
        {sleep && <time>{facts.until === indefinite ? t("forever") : new Date(facts.until).toLocaleString(locale, { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" })}</time>}
        <Pulls session={session} machine={machine?.access === "use" ? machine.machine : undefined} />
        {change && !facts.asking && <div className={s.actions}>
          {sleep || done ? <button className={s.quick} onClick={() => send("reset")}><UndoIcon />{t(sleep ? "wake" : "undo")}</button> : <>
            {!facts.failed && <Snooze choose={send} />}
            {!facts.working && <button className={s.quick} onClick={() => send("settle")}><CheckIcon />{t("settle")}</button>}
          </>}
        </div>}
      </div>
    </div>
    <ErrorLine text={action.error} />
  </SideNavigation.Item>;
}

function Restore({ row }: { row: ArchivedRow }) {
  const { t } = useMessages(messages);
  const place = useWorkspace(row.parent, []);
  const held = place.kind === "ready" ? place.held : undefined;
  const move = held?.can.move;
  const action = useAction(held);
  const restore = (ctx: Context) => move?.archiveWorkspace({ workspace: row.workspace, archived: false }, ctx);
  return <SideNavigation.Item>
    <div className={s.archive}>
      <span title={row.name}>{row.name}</span>
      {move && <button className={s.quick} disabled={action.pending} onClick={() => void action.run(restore)}>{t("restore")}</button>}
    </div>
    <ErrorLine text={action.error} />
  </SideNavigation.Item>;
}
