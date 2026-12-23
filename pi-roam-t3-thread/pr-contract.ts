import { arr, int, method, nullable, obj, oneOf, Server, SessionId, str } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { thread } from "./plugin.ts";
import { PULL_LIMIT, PULL_PATH } from "./pr-links.ts";

const Path = str({ max: 156, pattern: PULL_PATH });
export const Paths = arr(Path, { max: PULL_LIMIT });

export const PullFeed = thread.remote("pull-feed", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({ session: SessionId }),
  methods: { report: method(obj({ paths: Paths })) },
});

export const SessionPulls = thread.remote("session-pulls", {
  version: 1,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: { paths: Paths, revision: int() },
  methods: {
    describe: method(obj({ path: Path, machine: MachineId }), nullable(obj({
      title: str({ max: 512 }), state: oneOf("OPEN", "CLOSED", "MERGED", "DRAFT"),
    }))),
  },
});
