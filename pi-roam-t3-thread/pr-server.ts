import {
  allow, constant, contribute, deny, eq, type FacetHost, int, json, method, obj,
  type PiRoamPrincipal, queries, query, SessionId,
} from "@earendil-works/pi-roam/v1";
import { callerKey, callerOfPrincipal, SessionAccess, Things } from "@earendil-works/pi-roam/v1/server";
import { machineAnswer, machineAvailable, MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { describePull } from "./pr-gh.ts";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { thread } from "./plugin.ts";
import { Paths, PullFeed, SessionPulls } from "./pr-contract.ts";
import { recentPaths } from "./pr-links.ts";

const Rows = thread.table("pull-references", {
  version: 1,
  columns: { session: SessionId, revision: int(), paths: json(Paths, { version: 1 }) },
  key: ["session"],
});

const Store = thread.local("pull-store", {
  version: 1,
  params: {},
  members: {
    pulls: queries(obj({ paths: Paths, revision: int() }), { forSession: obj({ session: SessionId }) }),
    add: method(obj({ session: SessionId, paths: Paths })),
    remove: method(obj({ session: SessionId })),
  },
});

export function servePulls(host: FacetHost<PiRoamPrincipal>): void {
  host.serve(Store, (_params, self) => {
    const rows = self.table(Rows);
    return {
      pulls: self.queries(rows, { map: ({ paths, revision }) => ({ paths, revision }) }, {
        forSession: ({ session }: { session: SessionId }) => query(Rows).where(row => eq(row.session, session)),
      }),
      add: ({ session, paths }, ctx) => self.tx(async tx => {
        const previous = await tx.get(rows, { session });
        tx.put(rows, { session, revision: (previous?.revision ?? 0) + 1, paths: recentPaths([...paths, ...(previous?.paths ?? [])]) });
        return null;
      }, ctx),
      remove: ({ session }, ctx) => self.tx(async tx => {
        tx.delete(rows, { session });
        return null;
      }, ctx),
    };
  });
  contribute(host, thread.id("pull-cleanup"), self => {
    self.contribute(SessionRemoved, async (session, ctx) => {
      await (await ctx.get(Store, {})).remove({ session }, ctx);
    });
  });

  // No session parameter from the reporting code. No person can inject a report.
  host.serve(PullFeed, (_params, _principal, { session }, self) => {
    const store = self.get(Store, {});
    return { report: ({ paths }, ctx) => store.add({ session, paths }, ctx) };
  }, {
    admit: (_params, principal) => constant(principal.kind === "worker"
      ? allow({ session: principal.session }) : deny("Worker only")),
  });

  // Read is live: revocation, archive or removal drops the hold. A visible sidebar row alone isn't enough.
  host.serve(SessionPulls, ({ session }, principal, _given, self) => {
    const store = self.get(Store, {});
    const result = self.liveQuery(store.pulls.forSession, { session }, { first: 1 });
    const things = self.get(Things, {});
    const keep = self.registry(MachineConnections);
    const caller = callerOfPrincipal(principal);
    return {
      paths: self.derive([result], ([page]) => page.rows[0]?.paths ?? []),
      revision: self.derive([result], ([page]) => page.rows[0]?.revision ?? 0),
      async describe({ machine, path }, ctx) {
        if (caller.kind !== "person" || !result.value.rows[0]?.paths.includes(path)) return null;
        const permitted = async () => machineAvailable(caller, await machineAnswer(things, session, machine, caller, ctx));
        if (!await permitted()) return null;
        try {
          const host = await reachMachine(things, keep.value, session, machine, ctx);
          if (!host) return null;
          const answer = await describePull(host, path, ctx);
          return answer && await permitted() ? answer : null;
        } catch {
          ctx.abortSignal?.throwIfAborted();
          return null;
        }
      },
    };
  }, {
    admit: ({ session }, principal, self) => {
      if (principal.kind !== "person") return constant(deny("People only"));
      const { answer } = self.get(SessionAccess, { session, callerKey: callerKey(principal) });
      return self.derive([answer], ([access]) => access?.ticks.includes("read")
        ? allow({}) : deny("Session read required"));
    },
  });
}
