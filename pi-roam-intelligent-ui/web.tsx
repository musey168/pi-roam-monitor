import { defineFacet, type SessionId, uuidv7 } from "@earendil-works/pi-roam/v1";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { type ConversationView, type LiveState, useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import { toolCard, type ItemCall } from "@earendil-works/pi-roam/v1/web/transcript";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { type Block, compile } from "./card.ts";
import { summary } from "./state.ts";
import { LiveCard } from "./contract.ts";
import { stateTool, tool } from "./plugin.ts";
import { completed, preview } from "./preview.ts";
import { InlineCard } from "./view.tsx";
import s from "./view.module.css";

function Result({ call }: { call: ItemCall }) {
  const input = call.args.kind === "object" ? call.args.value : null;
  const details = call.details;
  if (!details || typeof details !== "object" || !("card" in details) || typeof details.card !== "string") {
    // Early development builds produced calls without persisted state or an ID.
    return <InlineCard input={input} />;
  }
  return <Connected session={call.session} card={details.card} />;
}

function Connected({ session, card }: { session: SessionId; card: string }) {
  const hold = useHeld(LiveCard, { session, card }, ["snapshot"]);
  const held = hold.kind === "ready" ? hold.held : undefined;
  const save = useAction(held);
  const snapshot = held?.data.snapshot;
  const spec = snapshot?.spec;
  const input = useMemo(() => spec ? JSON.parse(spec) : null, [spec]);
  if (hold.kind === "loading") return <small role="status">…</small>;
  if (!snapshot?.revision) return <small role="status">Card unavailable</small>;
  const sender = held?.can.send;
  const { revision, values } = snapshot;
  const zh = /[\u3400-\u9fff]/.test(input.title);
  return <InlineCard input={input} sync={{
    values, revision,
    save: sender && (async change => {
      await save.overlap(ctx => sender.select({ revision, ...(change ? { change } : {}) }, ctx));
    }),
    preview: render => <Stream key={revision} session={session} card={card} spec={snapshot.spec}
      revision={revision} zh={zh} render={render} />,
    footer: Object.keys(values).length > 0 ? <footer className={s.footer}>
      <div className={s.pair}>
        <span role="status">{save.error ?? (!sender ? (zh ? "只读" : "Read only")
          : save.pending ? (zh ? "保存中…" : "Saving…") : (zh ? "会话内共享 · Pi 可读取" : "Shared in chat · Pi can read"))}</span>
        {sender && <Send session={session} zh={zh} busy={save.pending}
          selection={card + " · v" + revision + "\n" + summary(compile(input), values, zh)} />}
      </div>
    </footer> : null,
  }} />;
}

// Follow the public live conversation view here, not in Panel: tokens must not
// rerender a card's active inputs. The authoritative snapshot always wins.
function Stream({ session, card, revision, spec, zh, render }: {
  session: SessionId; card: string; revision: number; spec: string; zh: boolean;
  render: (block: Block, index: number) => ReactNode;
}) {
  const main = useMainConversation(session);
  const feed = useHeld(AgentConversation, main.kind === "ready" ? { session, conversation: main.main } : undefined, ["view"]);
  const view = feed.kind === "ready" ? feed.held.data.view as ConversationView | null : null;
  const live = view?.docs["pi.live"] as LiveState | undefined;
  const call = live?.generation?.message?.content.find(part =>
    part.type === "toolCall" && part.name === stateTool && part.arguments.card === card);
  const args = call?.type === "toolCall" ? call.arguments : undefined;
  const streaming = args?.revision === revision && Array.isArray(args.patch);
  const prefix = args && completed(args, card, revision);
  // The model's partial message clears before the worker publishes the new revision.
  // Keep the preview through that handoff only; a new generation, stop or revision clears it.
  const [last, setLast] = useState<string>();
  const executing = !!live?.run && !live.generation?.message;
  useEffect(() => {
    if (!executing) setLast(prefix);
  }, [executing, prefix]);
  const encoded = executing ? last : prefix;
  const blocks = useMemo(() => encoded ? preview(spec, encoded) : [], [spec, encoded]);
  const content = useMemo(() => blocks.map(render), [blocks, render]);
  if (!streaming && !content.length) return null;
  return <>
    {content}
    <small role="status" className={s.muted}>{zh ? "正在补充…" : "Adding details…"}</small>
  </>;
}

function Send({ session, zh, busy, selection }: { session: SessionId; zh: boolean; busy: boolean; selection: string }) {
  const main = useMainConversation(session);
  const feed = useHeld(AgentConversation, main.kind === "ready" ? { session, conversation: main.main } : undefined, []);
  const held = feed.kind === "ready" ? feed.held : undefined;
  const send = held?.can.send;
  const action = useAction(held);
  const [preview, setPreview] = useState(false);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState("");
  if (!send) return null;
  const summary = (zh ? "请根据以下选择继续分析：" : "Continue with this selection: ") + selection;
  if (!preview) return <button className={s.link} type="button" disabled={busy} onClick={() => setPreview(true)}>
    {sent === selection ? (zh ? "已发送 · 再次查看" : "Sent · Review") : (zh ? "带入对话 ↗" : "Discuss ↗")}
  </button>;

  return <div className={s.preview}>
    <div>{summary}</div>
    <textarea aria-label={zh ? "补充问题" : "Question"} maxLength={1000} rows={2}
      placeholder={zh ? "补充问题（可选）" : "Optional question"} value={note}
      onChange={event => setNote(event.target.value)} />
    {action.error && <span role="alert">{action.error}</span>}
    <div>
      <button type="button" disabled={action.pending} onClick={() => setPreview(false)}>{zh ? "取消" : "Cancel"}</button>
      <button type="button" className={s.confirm} disabled={busy || action.pending} onClick={async () => {
        const result = await action.run(ctx => send.submit({
          requestId: uuidv7(), parts: [summary + (note.trim() ? "\n" + note.trim() : "")], to: "agent", whenBusy: "followUp",
        }, ctx));
        if (result.kind === "done") { setPreview(false); setNote(""); setSent(selection); }
      }}>{zh ? "发送给 Pi" : "Send to Pi"}</button>
    </div>
  </div>;
}

export default defineFacet((_host, self) => {
  toolCard(self, tool, { standalone: true, item: Result });
});
