// Keep only the repository and number. No query, fragment, command, token or output goes on the wire.
export const PULL_LIMIT = 32;
const path = String.raw`[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?/(?!\.{1,2}/)[a-z0-9._-]{1,100}/pull/[1-9][0-9]{0,9}`;
const token = /(?:gh[opusr]_|github_pat_)/i;
export const PULL_PATH = `^(?!.*${token.source})${path}$`;
const address = String.raw`https://github\.com/(${path})`;
const link = new RegExp(String.raw`(?:^|[\s<\x60("'\[：，。、])${address}(?=$|[/?#\s>\x60)"'\],;，。：、）]|\.(?!\w))`, "gi");

/** First occurrence wins. The server puts the newest batch before previously seen links. */
export function recentPaths(paths: readonly string[]): string[] {
  return [...new Set(paths)].slice(0, PULL_LIMIT);
}

export function personPaths(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.slice(0, 65536).matchAll(link)) {
    const value = match[1]!.toLowerCase();
    if (!token.test(value)) found.add(value);
    if (found.size === PULL_LIMIT) break;
  }
  return [...found];
}

// Recognise direct invocations only. Never interpret shell syntax, scan incidental output for links,
// or mistake a URL in a --body argument for the PR being acted on.
const action = new RegExp(String.raw`^(?:checkout|close|comment|edit|lock|merge|ready|reopen|review|unlock)[ \t]+["']?${address}/?["']?(?=$|[ \t])`, "i");
const created = new RegExp(`^${address}/?$`, "i");

/** Correlate only short-lived call ids and their targets, scoped to a conversation. */
export class PullCalls {
  readonly #pending = new Map<string, string>();

  start(id: string, command: unknown): void {
    this.#pending.delete(id);
    if (typeof command !== "string" || command.length > 16384) return;
    const args = /^gh[ \t]+pr[ \t]+(.+)$/.exec(command.trim())?.[1];
    if (!args || /[;&|`$<>]/.test(args)) return;
    const target = /^create(?:[ \t]|$)/.test(args) ? "create" : action.exec(args)?.[1]?.toLowerCase();
    if (!target || token.test(target)) return;
    if (this.#pending.size >= 64) this.#pending.delete(this.#pending.keys().next().value!);
    this.#pending.set(id, target);
  }

  finish(id: string, failed: boolean, output: string): string | undefined {
    const target = this.#pending.get(id);
    this.#pending.delete(id);
    if (failed) return undefined;
    if (target !== "create") return target;
    if (output.length > 8192) return undefined;
    const path = created.exec(output.trim().split(/\r?\n/).at(-1)!)?.[1];
    return path && !token.test(path) ? path.toLowerCase() : undefined;
  }
}
