import { type FacetHost, int, invalid, keyed, method, obj, type PiRoamPrincipal, str } from "@earendil-works/pi-roam/v1";
import { admitBySessionAccess } from "@earendil-works/pi-roam/v1/worker";
import { Change, Key, LiveCard, State } from "./contract.ts";
import { intelligentUI } from "./plugin.ts";
import { replace, select } from "./state.ts";

// The worker store is per session. Only local tools can publish a spec; people with Send can change controls.
const Cards = intelligentUI.document("cards", {
  version: 1, keyed: true, persist: true, schema: State,
  initial: () => ({ revision: 0, spec: "", values: {} }),
  checkpointWhen: () => true,
});

export const Store = intelligentUI.local("store", {
  version: 1,
  params: {},
  members: {
    cards: keyed(State),
    publish: method(obj({ card: Key, revision: int(), spec: str() }), State),
    select: method(obj({ card: Key, args: Change })),
  },
});

export function serveStore(host: FacetHost<PiRoamPrincipal>) {
  host.serve(Store, (_params, self) => {
    const cards = self.document(Cards);
    return {
      cards,
      publish: ({ card, revision, spec }, ctx) => cards.change(card, draft => {
        if (draft.revision !== revision) throw invalid("args", "Card changed. Read the current revision first.");
        const next = replace(JSON.parse(spec), revision ? draft : undefined);
        Object.assign(draft, next);
        return next;
      }, ctx),
      select: async ({ card, args }, ctx) => {
        await cards.change(card, draft => {
          try { draft.values = select(draft, args.revision, args.change); }
          catch { throw invalid("args", "Card or option changed. Please try again."); }
        }, ctx);
        return null;
      },
    };
  });
  host.serve(LiveCard, ({ card }, _principal, _admitted, self) => {
    const store = self.get(Store, {});
    return {
      snapshot: () => store.cards.at(card),
      select: (args, ctx) => store.select({ card, args }, ctx),
    };
  }, { admit: admitBySessionAccess(LiveCard) });
}
