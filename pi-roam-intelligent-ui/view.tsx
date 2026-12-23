import { type ReactNode, useEffect, useMemo, useState } from "react";
import { compile, display, type Block, type Card } from "./card.ts";
import type { Values } from "./expression.ts";
import s from "./view.module.css";

type Sync = {
  values: Record<string, number>;
  revision: number;
  save?: (change?: { id: string; value: number }) => Promise<void>;
  preview?: (render: (block: Block, index: number) => ReactNode) => ReactNode;
  footer: ReactNode;
};

export function InlineCard({ input, sync }: { input: unknown; sync?: Sync }) {
  const card = useMemo(() => {
    try { return compile(input); }
    catch { return null; }
  }, [input]);
  if (!card) return <small role="status">This interactive answer is unavailable.</small>;
  return <Panel card={card} sync={sync} />;
}

function Panel({ card, sync }: { card: Card; sync?: Sync }) {
  const [local, setLocal] = useState<Values>(card.initial);
  const [pending, setPending] = useState<{ revision: number; fields: Values }>();
  const [drag, setDrag] = useState<{ id: string; input: HTMLInputElement; pointer: number }>();
  const [draft, setDraft] = useState<number>();
  const values = sync ? new Map(Object.entries(sync.values)) : new Map(local);
  if (sync && pending?.revision === sync.revision) {
    for (const [id, value] of pending.fields) values.set(id, value);
  }
  if (drag && draft !== undefined && values.has(drag.id)) values.set(drag.id, draft);
  const readonly = sync !== undefined && !sync.save;
  // Reset the charts’ local cursors without remounting the focused button or inputs.
  const [reset, setReset] = useState(0);
  function update(id: string, value: number) {
    if (!sync) return setLocal(prev => new Map(prev).set(id, value));
    if (!sync.save) return;
    setPending(prev => ({
      revision: sync.revision,
      fields: new Map(prev?.revision === sync.revision ? prev.fields : []).set(id, value),
    }));
    void sync.save({ id, value }).then(() => setPending(prev => {
      if (prev?.revision !== sync.revision || prev.fields.get(id) !== value) return prev;
      const fields = new Map(prev.fields);
      fields.delete(id);
      return { ...prev, fields };
    }));
  }

  // The browser owns the thumb. Capturing its pointer on the input breaks native dragging in WebKit.
  // Watch release outside the track too, and persist just once against the latest card revision.
  useEffect(() => {
    if (!drag) return;
    const { input, id, pointer } = drag;
    function finish(event: PointerEvent | FocusEvent) {
      if ("pointerId" in event && event.pointerId !== pointer) return;
      stop();
      setDrag(undefined);
      setDraft(undefined);
      if (input.isConnected && sync && input.valueAsNumber !== sync.values[id]) update(id, input.valueAsNumber);
    }
    function stop() {
      window.removeEventListener("pointerup", finish, true);
      window.removeEventListener("pointercancel", finish, true);
      window.removeEventListener("blur", finish);
    }
    window.addEventListener("pointerup", finish, true);
    window.addEventListener("pointercancel", finish, true);
    window.addEventListener("blur", finish);
    return stop;
  }, [drag, sync]);

  function render(block: Block, position: number): React.ReactNode {
    const index = block.key ? "key:" + block.key : "pos:" + position;
    if (block.when && values.get(block.when.id) !== block.when.equals) return null;
    switch (block.type) {
      case "stack":
      case "row":
      case "grid":
        return <div key={index} className={s[block.type]}>{block.body.map(render)}</div>;
      case "heading":
        return <strong className={s.heading} key={index}>{block.text}</strong>;
      case "diagram":
        return <figure key={index} className={s.diagram}>
          <figcaption>{block.label}</figcaption>
          <svg viewBox="0 0 320 180" role="img" aria-label={block.label}>
            {block.shapes.map((shape, i) => {
              const coords = shape.coords.map(f => f(values));
              if (!coords.every(n => Number.isFinite(n) && Math.abs(n) <= 10000)) return null;
              const [x, y, a, b] = coords;
              switch (shape.kind) {
                case "caption": return <text key={i} x={x} y={y} textAnchor="middle">{shape.text}</text>;
                case "line": return <line key={i} x1={x} y1={y} x2={a} y2={b} />;
                case "rect": return <rect key={i} x={x} y={y} width={Math.max(0, a)} height={Math.max(0, b)} rx={3} />;
                case "circle":
                case "dot": return <circle key={i} cx={x} cy={y} r={Math.max(0, a)} className={s[shape.kind === "dot" ? "point" : "ring"]} />;
              }
            })}
          </svg>
        </figure>;
      case "text":
      case "badge":
        return <div key={index} className={s[block.type]}>{block.text}</div>;
      case "metric":
        return <div key={index} className={s.metric}>
          <div className={s.muted}>{block.label}</div>
          <strong>{display(block.value(values), block)}</strong>
        </div>;
      case "slider": {
        const value = values.get(block.id)!;
        return <div key={index} className={s.slider}>
          <div className={s.pair}><span>{block.label}</span>
            <SliderValue block={block} value={value} readonly={readonly} onCommit={n => update(block.id, n)} />
          </div>
          <input type="range" disabled={readonly}
            onPointerDown={e => {
              if (sync && e.isPrimary && e.button === 0) setDrag({ id: block.id, input: e.currentTarget, pointer: e.pointerId });
            }}
            min={block.min} max={block.max} step={block.step} value={value}
            aria-label={block.label} aria-valuetext={display(value, block)}
            onChange={event => {
              const next = event.currentTarget.valueAsNumber;
              if (drag?.id === block.id) setDraft(next);
              else update(block.id, next);
            }} />
        </div>;
      }
      case "toggle":
        return <label key={index} className={s.toggle}>
          <span>{block.label}</span>
          <input type="checkbox" disabled={readonly} role="switch" checked={!!values.get(block.id)}
            onChange={event => update(block.id, Number(event.target.checked))} />
        </label>;
      case "segmented":
        return <div key={index} className={s.group} role="group" aria-label={block.label}>
          <div className={s.muted}>{block.label}</div>
          <div className={s.options}>{block.options.map((option, i) =>
            <button key={i} type="button" disabled={readonly} aria-pressed={values.get(block.id) === i}
              onClick={() => update(block.id, i)}>{option}</button>
          )}</div>
        </div>;
      case "checklist":
        return <div key={index}>{block.items.map(item =>
          <label key={item.id} className={s.task}>
            <input type="checkbox" disabled={readonly} checked={!!values.get(item.id)}
              onChange={event => update(item.id, Number(event.target.checked))} />
            <span>{item.label}</span>
          </label>
        )}</div>;
      case "table":
        return <div key={index} className={s.scroll}>
          <table><thead><tr>{block.headers.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead>
            <tbody>{block.rows.map((row, j) =>
              <tr key={j}>{row.map((cell, i) => <td key={i}>{cell}</td>)}</tr>
            )}</tbody>
          </table>
        </div>;
      case "line":
      case "bar":
        return <Chart key={index + ":" + reset} block={block} values={values} />;
    }
  }

  return <section className={s.panel} aria-label={card.title}>
    <header className={s.pair}>
      <strong>{card.title}{sync && sync.revision > 1 && <small className={s.version}>v{sync.revision}</small>}</strong>
      {values.size > 0 && <button type="button" className={s.reset}
        disabled={readonly || [...values].every(([id, n]) => n === card.initial.get(id))} onClick={() => {
          setPending(undefined);
          if (sync) void sync.save?.();
          else setLocal(card.initial);
          setReset(n => n + 1);
        }}
        title="Reset" aria-label="Reset">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
          strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2.5 2v4h4 M2.5 6a5.7 5.7 0 1 1 .4 5" />
        </svg>
      </button>}
    </header>
    {card.body.map(render)}
    {sync?.preview?.(render)}
    {sync?.footer}
  </section>;
}

type Slider = Extract<Block, { type: "slider" }>;

function SliderValue({ block, value, readonly, onCommit }: {
  block: Slider; value: number; readonly: boolean; onCommit: (n: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const zh = /[\u3400-\u9fff]/.test(block.label);
  const hint = (zh ? "输入数值，步长 " : "Enter value, step ") + block.step;
  if (!editing || readonly) return <button type="button" className={s.amount} title={hint} disabled={readonly}
    onClick={() => setEditing(true)}>{display(value, block)}</button>;

  return <input type="number" className={s.exact} autoFocus aria-label={block.label + " · " + hint}
    min={block.min} max={block.max} step={block.step} defaultValue={value} onFocus={e => e.currentTarget.select()}
    onKeyDown={e => {
      if (e.key === "Escape") { e.preventDefault(); setEditing(false); }
      if (e.key === "Enter") {
        e.preventDefault();
        if (e.currentTarget.reportValidity()) e.currentTarget.blur();
      }
    }}
    onBlur={e => {
      const input = e.currentTarget;
      setEditing(false);
      if (input.validity.valid && Number.isFinite(input.valueAsNumber) && input.valueAsNumber !== value) {
        onCommit(input.valueAsNumber);
      }
    }} />;
}

type Plot = Extract<Block, { type: "line" | "bar" }>;

function Chart({ block, values }: { block: Plot; values: Values }) {
  const data = block.values.map(read => read(values));
  const last = data.length - 1;
  const [cursor, setCursor] = useState<number>();
  const focus = block.follow?.(values) ?? last;
  const selected = Math.max(0, Math.min(cursor ?? (Number.isFinite(focus) ? focus : last), last));
  const bars = block.type === "bar";
  let lo = Math.min(...data), hi = Math.max(...data);
  if (bars) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
  if (lo === hi) { hi += 1; if (!bars) lo -= 1; }
  if (!Number.isFinite(hi - lo) || hi <= lo) return <div>{block.label} · —</div>;
  const x = (i: number) => bars ? (i + 0.5) * 100 / data.length : i * 100 / last;
  const y = (n: number) => 96 - (n - lo) / (hi - lo) * 92;
  const width = Math.min(16, 76 / data.length);
  const readout = block.labels[selected] + " · " + display(data[selected], block);

  return <div className={s.chart}>
    <div className={s.pair}><span>{block.label}</span><output>{readout}</output></div>
    <div className={s.graph}>
      <div className={s.scale}>
        <span>{display(hi, block)}</span><span>{display(lo, block)}</span>
      </div>
      <div className={s.plot} role="slider" tabIndex={0} aria-label={block.label}
        aria-valuemin={0} aria-valuemax={last} aria-valuenow={selected} aria-valuetext={readout}
        onKeyDown={event => {
          const moves = new Map([["ArrowLeft", -1], ["ArrowDown", -1], ["ArrowRight", 1], ["ArrowUp", 1],
            ["Home", -last], ["End", last]]);
          const delta = moves.get(event.key);
          if (delta === undefined) return;
          event.preventDefault();
          setCursor(Math.max(0, Math.min(last, selected + delta)));
        }}
        onPointerLeave={() => { if (block.follow) setCursor(undefined); }}
        onBlur={() => { if (block.follow) setCursor(undefined); }}
        onPointerMove={scrub} onPointerDown={scrub}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {[4, 50, 96].map(level => <path key={level} d={"M0 " + level + "H100"} className={s.rule} />)}
          {bars ? <>
            <path d={"M0 " + y(0) + "H100"} className={s.baseline} />
            {data.map((v, i) => <rect key={i} x={x(i) - width / 2} y={Math.min(y(v), y(0))}
              width={width} height={Math.abs(y(v) - y(0))} opacity={selected === i ? 1 : 0.55} />)}
          </> : <>
            <polyline points={data.map((v, i) => x(i) + "," + y(v)).join(" ")} />
            <path d={"M" + x(selected) + " 4V96"} className={s.baseline} />
          </>}
        </svg>
        {!bars && <span className={s.dot} style={{ left: x(selected) + "%", top: y(data[selected]) + "%" }} />}
      </div>
      <div className={s.ends}><span>{block.labels[0]}</span>{last > 0 && <span>{block.labels[last]}</span>}</div>
    </div>
  </div>;

  function scrub(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const p = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    setCursor(bars ? Math.min(last, Math.floor(p * data.length)) : Math.round(p * last));
  }
}
