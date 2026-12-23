import { int, map, method, num, obj, opt, Session, SessionId, str } from "@earendil-works/pi-roam/v1";
import { intelligentUI } from "./plugin.ts";

export const Key = str({ min: 1, max: 128 });
export const State = obj({ revision: int(), spec: str(), values: map(num()) });
export const Change = obj({ revision: int({ min: 1 }), change: opt(obj({ id: str({ max: 32 }), value: num() })) });

export const LiveCard = intelligentUI.remote("card", {
  version: 1,
  params: { session: SessionId, card: Key },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  state: { snapshot: State },
  methods: { select: method(Change) },
  ticks: { read: { gives: ["snapshot"] }, send: { gives: ["read", "select"] } },
});
