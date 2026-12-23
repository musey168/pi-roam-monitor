import {
  Locate, NOT_ASKED, ShareList, ThingsList,
  type PersonId, type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { useAction, useHeld, useHeldEach, useMe, useSelection } from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { useEffect, useRef, useState } from "react";
import { creationEvidence, direct } from "./new-policy.ts";
import { ByCreation } from "./new-selection.ts";

// 1.10 doesn't expose madeBy. For owners verify a local role on the fixed Agent too:
// Pi makes it with the same maker in the session's commit. An ordinary share of the
// session alone doesn't grant this second role. Rewritten role rows can lose this evidence.
function useAgentRole(workspace: WorkspaceId | undefined, person: PersonId | undefined) {
  const things = useHeld(ThingsList, workspace ? { workspace, kind: AgentKind.name, from: "here" } : undefined, ["list"]);
  const agent = things.kind === "ready" ? things.held.data.list.rows.find(row => row.fixed) : undefined;
  const roles = useHeld(ShareList, workspace && agent ? { workspace, thing: agent.thing } : undefined, ["list"]);
  if (!workspace || !person) return false;
  if (things.kind === "loading" || (agent && roles.kind === "loading")) return undefined;
  return roles.kind === "ready" && roles.held.data.list.rows.some(row => direct(row, person));
}

// Only mounted for a press, never a standing subscription per session. Probe a small
// batch at a time, in creation order; don't choose an older result while a newer one loads.
export function FindProject({ model, open }: { model: RailModel; open: (place: WorkspaceId) => void }) {
  const { root } = model;
  const me = useMe();
  const person = me?.kind === "person" ? me.person : undefined;
  const list = useSelection(ByCreation, { workspace: root });
  const rows = list.kind === "ready" ? list.rows : [];
  const [cursor, setCursor] = useState<WorkspaceId>();
  const offset = cursor ? rows.findIndex(row => row.row === cursor) + 1 : 0;
  const batch = rows.slice(offset, offset + 4);
  const probes = useHeldEach(Locate, person ? batch.map(({ row }) => ({ ...NOT_ASKED, workspace: row, person })) : [], ["located"]);
  const evidence = probes.map(probe => probe.kind === "ready" && person ? creationEvidence(probe.held.data.located, person) : probe.kind);
  const index = evidence.findIndex(value => value !== "skip");
  const candidate = batch[index];
  const check = evidence[index];
  const agentRole = useAgentRole(check === "check-agent" ? candidate?.row : undefined, person);
  const project = model.source.useFacts(candidate?.parent);
  const page = useAction();
  const requested = useRef(0);
  const done = useRef(false);

  useEffect(() => {
    // Never leave New waiting indefinitely for a connection or an unbounded shared history.
    const timer = setTimeout(() => {
      if (!done.current) open(root);
      done.current = true;
    }, 4000);
    return () => clearTimeout(timer);
  }, [open, root]);

  useEffect(() => {
    if (done.current || me === undefined || list.kind === "loading" || check === "loading" || agentRole === undefined) return;
    if (person && list.kind === "ready") {
      if (check === "check-agent" && !agentRole) return setCursor(candidate?.row);
      if (!candidate && batch.length) return setCursor(batch.at(-1)?.row);
      if (!candidate && list.moreAfter && !page.error) {
        if (!page.pending && requested.current !== rows.length) {
          requested.current = rows.length;
          void page.run(list.more);
        }
        return;
      }
      if (candidate && (check === "mine" || agentRole)) {
        if (project.kind === "loading") return;
        // Once we find our session, stop even if it was projectless or access has changed.
        if (project.kind === "ready" && project.value.kind === Project.name && project.value.makes.includes(SessionWorkspace.name)) {
          done.current = true;
          return open(candidate.parent);
        }
      }
    }
    done.current = true;
    open(root);
  });
  return null;
}
