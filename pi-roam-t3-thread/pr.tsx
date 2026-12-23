import { bool, type SessionId } from "@earendil-works/pi-roam/v1";
import { plugin, Popover, useAction, useHeld, useMessages, usePageSlot, usePopup } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { Details } from "./pr-gh.ts";
import { messages } from "./messages.ts";
import { SessionPulls } from "./pr-contract.ts";
import styles from "./pr.module.css";

export const showDetails = plugin("xingkaixin.t3-thread").pageSlot<boolean>("github", {
  initial: false, stored: { version: 1, schema: bool() },
});

function PullIcon() {
  return (
    <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="3" cy="3" r="1.75" />
      <circle cx="13" cy="13" r="1.75" />
      <path d="M3 5v9m10-3V7a4 4 0 0 0-4-4H7m2.5-2L7 3l2.5 2.5" />
    </svg>
  );
}

function PullLink({ path, label, compact, info }: { path: string; label: string; compact?: boolean; info: Details | undefined }) {
  const [repo, number] = path.split("/pull/");
  const name = `${label}: ${repo} #${number}${info ? ` · ${info.state} · ${info.title}` : ""}`;
  return (
    <a className={compact ? styles.badge : styles.item} title={name} data-state={info?.state} aria-label={name}
      href={`https://github.com/${path}`} target="_blank" rel="noopener noreferrer"
      onClick={event => event.stopPropagation()}>
      <PullIcon />
      <span>#{number}</span>
      {!compact && <span className={styles.repo}>{info?.title || repo}</span>}
    </a>
  );
}

export function Pulls({ session, machine }: { session: SessionId; machine: MachineId | undefined }) {
  const [enabled] = usePageSlot(showDetails);
  const hold = useHeld(SessionPulls, { session }, ["paths", "revision"]);
  const ref = hold.kind === "ready" ? hold.held : undefined;
  const { overlap } = useAction(ref);
  const [details, setDetails] = useState(new Map<string, Details>());
  // Metadata is never stored or broadcast. Stop polling on unmount, revocation or tab hide.
  useEffect(() => {
    setDetails(new Map());
    if (!enabled || !machine || !ref || !ref.data.paths.length) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const known = new Map<string, Details>();
    async function refresh() {
      if (cancelled || !ref || !machine) return;
      for (const path of ref.data.paths) {
        if (cancelled || document.hidden) break;
        const state = known.get(path)?.state;
        if (state === "MERGED" || state === "CLOSED") continue;
        const result = await overlap(ctx => ref.plain.describe({ machine, path }, ctx));
        if (cancelled) return;
        if (result.kind === "done" && result.value) known.set(path, result.value);
        else known.delete(path);
        setDetails(new Map(known));
      }
      if (!cancelled) timer = setTimeout(refresh, 300_000);
    }
    void refresh();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [enabled, machine, ref, ref?.data.revision, overlap]);
  const { locale } = useMessages(messages);
  const popup = usePopup();
  if (hold.kind !== "ready") return null;
  const paths = hold.held.data.paths;
  if (!paths.length) return null;
  const zh = locale?.startsWith("zh");
  const traditional = zh && /Hant|TW|HK|MO/.test(locale ?? "");
  const label = traditional ? "GitHub 合併請求" : zh ? "GitHub 合并请求" : "GitHub pull request";
  if (paths.length === 1) return <PullLink path={paths[0]} info={details.get(paths[0])} label={label} compact />;
  const count = zh ? `${paths.length} ${traditional ? "個" : "个"}${label}` : `${paths.length} ${label}s`;
  return (
    <Popover.Root popup={popup}>
      <Popover.Trigger className={styles.badge} aria-label={count} openOnHover onClick={event => event.stopPropagation()}>
        <PullIcon />+{paths.length}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="right" align="start" sideOffset={4}>
          <Popover.Popup aria-label={count} className={styles.list}>
            {paths.map(path => <PullLink path={path} info={details.get(path)} label={label} key={path} />)}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
