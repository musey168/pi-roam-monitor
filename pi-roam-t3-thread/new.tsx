import { Button, IconButton } from "@earendil-works/elanor-react";
import type { KindName, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp, messages, Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  AddIcon, AddThing, Menu, MoreHorizIcon, Recommended, useKindIcon, useLinks,
  useMessages, useNames, useNarrowViewport, usePageSlot, useRegistry, useScreenId,
} from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { useCallback, useEffect, useState } from "react";
import { messages as threadMessages } from "./messages.ts";
import { showDetails } from "./pr.tsx";
import { FindProject } from "./new-project.tsx";
import styles from "./new.module.css";

export function NewSession({ model }: { model: RailModel }) {
  const facts = model.source.useFacts(model.root);
  const root = facts.kind === "ready" ? facts.value : undefined;
  const links = useLinks();
  const screen = useScreenId();
  const [pending, setPending] = useState<string>();
  const [sheet, setSheet] = useState<{ kind?: KindName }>();
  // A different navigation cancels the lookup, including on a subsequent Back.
  useEffect(() => {
    if (pending !== undefined && pending !== screen) setPending(undefined);
  }, [pending, screen]);
  const narrow = useNarrowViewport();
  const recommended = useRegistry(Recommended);
  const names = useNames();
  const icon = useKindIcon();
  const [details, toggleDetails] = usePageSlot(showDetails);
  const prText = useMessages(threadMessages).t;
  const { t, locale } = useMessages(messages);
  const zh = locale?.startsWith("zh");
  const traditional = locale?.includes("Hant");
  const label = zh ? "新建" : t("new");
  const session = SessionWorkspace.name;
  const open = useCallback((place: WorkspaceId) => {
    setPending(undefined);
    setSheet(undefined);
    // Coding's start route sets Where, without making anything until the first send.
    links.open({ kind: "workspace", workspace: model.root }, { kind: "app", app: CodingApp, piece: ["~new", place] });
  }, [links, model.root]);
  if (!root || !model.offersAny(root)) return null;

  const kinds = new Set<KindName>();
  for (const item of recommended?.get(root.kind) ?? []) {
    if (item.app && item.app !== CodingApp) continue;
    for (const kind of item.kinds) if (root.makes.includes(kind.name)) kinds.add(kind.name);
  }
  function title(kind?: KindName) {
    if (!kind) return zh ? "新建其他…" : t("newAny");
    if (kind === session) return zh ? (traditional ? "新建對話" : "新建会话") : t("newSession");
    if (kind === Project.name) return zh ? (traditional ? "新建專案…" : "新建项目…") : t("newProject");
    return zh ? `新建${names.kind(kind)}` : t("newKind", names.kind(kind));
  }
  function choose(kind?: KindName) {
    if (kind === session) setPending(screen);
    else {
      setPending(undefined);
      setSheet(kind ? { kind } : {});
    }
  }
  const busy = pending === screen;
  const close = () => setSheet(undefined);
  return (
    <div className={styles.actions}>
      <Button hierarchy="tertiary" iconStart={<AddIcon />} data-coding-new="" aria-busy={busy} aria-label={label}
        onClick={() => choose(root.makes.includes(session) ? session : undefined)}>
        <span data-coding-new-label="">{label}</span>
      </Button>
      <Menu.Root>
        <Menu.Trigger render={<IconButton hierarchy="tertiary" data-coding-new-more=""
          density={narrow ? "default" : "compact"} aria-label={zh ? (traditional ? "更多新建選項" : "更多新建选项") : t("newMore")} />}>
          <MoreHorizIcon />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner align="end" sideOffset={4}>
            <Menu.Popup data-coding-new-menu="">
              {[...kinds, undefined].map(kind => {
                const Icon = kind ? icon(kind) : AddIcon;
                return <Menu.Item key={kind ?? "any"} icon={<Icon />} closeOnClick onClick={() => choose(kind)}>
                  {title(kind)}
                </Menu.Item>;
              })}
              <Menu.Separator />
              <Menu.Item closeOnClick onClick={() => toggleDetails(!details)}>
                {prText(details ? "disableGh" : "enableGh")}
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      {busy && <FindProject model={model} open={open} />}
      {sheet && <AddThing workspace={model.root} opens instead={new Map([[session, open]])}
        start={sheet.kind ? { kind: sheet.kind } : undefined} onClose={close} onAdded={close} />}
    </div>
  );
}
