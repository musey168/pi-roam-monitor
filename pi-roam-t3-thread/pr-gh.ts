import type { Context } from "@earendil-works/pi-roam/v1";
import type { MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { PULL_PATH } from "./pr-links.ts";

export type Details = { title: string; state: "OPEN" | "CLOSED" | "MERGED" | "DRAFT" };

// No shell, repository config, user-provided flags, authentication prompts or stderr in the reply.
export async function describePull(host: MachineHost, path: string, ctx: Context): Promise<Details | null> {
  if (!new RegExp(PULL_PATH).test(path)) return null;
  let output = "";
  const result = await host.env.exec(["gh", "pr", "view", `https://github.com/${path}`, "--json", "title,state,isDraft"], {
    cwd: host.home, timeout: 10_000,
    env: { GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1", GH_HOST: "github.com" },
    onOutput(text, _context, info) {
      if (info.stream === "stdout" && output.length <= 8192) output += text.slice(0, 8193);
    },
  }, ctx);
  if (!result.ok || result.value.exitCode !== 0 || output.length > 8192) return null;
  try {
    const { title, state, isDraft } = JSON.parse(output);
    if (typeof title !== "string" || !["OPEN", "CLOSED", "MERGED"].includes(state)) return null;
    return { title: title.slice(0, 512), state: state === "OPEN" && isDraft === true ? "DRAFT" : state };
  } catch { return null; }
}
