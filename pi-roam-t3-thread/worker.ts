import { contribute, defineFacet, until, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { conversationKey, INPUT_ENTRY, inputAuthor, saidParts } from "@earendil-works/pi-roam/v1/harness";
import { type EntryRecord, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { thread } from "./plugin.ts";
import { PullFeed } from "./pr-contract.ts";
import { personPaths, PullCalls, recentPaths } from "./pr-links.ts";

// Passive, best-effort observation only. No backfill, worker wakeup, tool execution or WorkerBusy hold.
export default defineFacet(host => {
  contribute(host, thread.id("pull-observer"), self => {
    const harness = self.registry(SessionHarness);
    const settings = self.registry(SessionSettings);
    const runtime = self.registry(WorkerRuntime);
    self.on(harness, async ({ value: open }, ctx) => {
      if (!open || open.closing) return;
      const calls = new PullCalls();
      const observer = open.durable.observeCommits({
        advance({ changes }) {
          const current = settings.value;
          if (!current?.known || current.ended || open.closing) return;
          const paths: string[] = [];
          for (const change of changes) {
            if (change.type !== "entry") continue;
            const key = conversationKey(change.value.conversationId);
            if (current.main !== key && !current.conversations.get(key)?.name) continue;
            collect(change.value, calls, paths);
          }
          if (!paths.length) return;
          // Never wait for the server in a commit callback. Drop reports on disconnect or shutdown.
          const report = async () => {
            const timeout = AbortSignal.timeout(5000);
            const signal = ctx.abortSignal ? AbortSignal.any([ctx.abortSignal, timeout]) : timeout;
            await runtime.value.host.root(async inner => {
              const feed = await inner.get(PullFeed, {});
              await feed.report({ paths: recentPaths(paths) }, inner);
            }, withAbortSignal(signal, ctx));
          };
          void Promise.resolve().then(report).catch(() => {});
        },
        end() {},
      });
      try {
        await until(harness, value => value !== open, ctx);
      } finally {
        observer.detach();
      }
    });
  });
});

function collect(entry: EntryRecord, calls: PullCalls, paths: string[]): void {
  const message = entry.model?.[0];
  if (entry.kind === INPUT_ENTRY && message?.role === "user" && inputAuthor(entry)?.kind === "person") {
    if (typeof message.content === "string") return;
    for (const part of saidParts(message.content, entry)) {
      if (part.type === "text") paths.push(...personPaths(part.text));
    }
  }
  if (entry.kind === "pi.assistant" && message?.role === "assistant") {
    for (const part of message.content) {
      if (part.type === "toolCall" && part.name === "bash") {
        calls.start(`${entry.conversationId}:${part.id}`, part.arguments?.command);
      }
    }
  }
  if (entry.kind === "pi.tool-result" && message?.role === "toolResult" && message.toolName === "bash") {
    const first = message.content[0];
    const path = calls.finish(`${entry.conversationId}:${message.toolCallId}`, message.isError, first?.type === "text" ? first.text : "");
    if (path) paths.push(path);
  }
}
