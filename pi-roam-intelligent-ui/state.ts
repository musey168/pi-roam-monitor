import { compile, type Block, type Card } from "./card.ts";

export type Snapshot = { revision: number; spec: string; values: Record<string, number> };

function controls(card: Card) {
  const fields = new Map<string, { kind: string; accepts: (n: number) => boolean }>();
  const binary = { kind: "boolean", accepts: (n: number) => n === 0 || n === 1 };
  function visit(node: Block) {
    switch (node.type) {
      case "stack": case "grid": case "row": node.body.forEach(visit); break;
      case "toggle": fields.set(node.id, binary); break;
      case "checklist": node.items.forEach(item => fields.set(item.id, binary)); break;
      case "segmented":
        fields.set(node.id, { kind: JSON.stringify(node.options),
          accepts: n => Number.isInteger(n) && n >= 0 && n < node.options.length });
        break;
      case "slider":
        fields.set(node.id, { kind: "slider", accepts(n) {
          const ticks = (n - node.min) / node.step;
          return n >= node.min && n <= node.max && Math.abs(ticks - Math.round(ticks)) < 1e-7;
        } });
    }
  }
  card.body.forEach(visit);
  return fields;
}

// Human-readable, fixed-format values. Show the exact outgoing message before a person confirms.
export function summary(card: Card, values: Record<string, number>, zh: boolean) {
  const lines: string[] = [];
  const binary = (item: { id: string; label: string }) => {
    const yes = values[item.id] === 1;
    lines.push(item.label + (yes ? (zh ? "：是" : ": yes") : (zh ? "：否" : ": no")));
  };
  function visit(node: Block) {
    if (node.when && values[node.when.id] !== node.when.equals) return;
    const colon = zh ? "：" : ": ";
    switch (node.type) {
      case "stack": case "grid": case "row": node.body.forEach(visit); break;
      case "toggle": binary(node); break;
      case "checklist": node.items.forEach(binary); break;
      case "segmented": lines.push(node.label + colon + node.options[values[node.id]]); break;
      case "slider": lines.push(node.label + colon + node.prefix + values[node.id] + node.suffix); break;
    }
  }
  card.body.forEach(visit);
  return lines.join("\n");
}

export function replace(input: unknown, before?: Snapshot): Snapshot {
  const card = compile(input);
  const values = Object.fromEntries(card.initial);
  if (before) {
    const old = controls(compile(JSON.parse(before.spec)));
    for (const [id, field] of controls(card)) {
      if (field.kind === old.get(id)?.kind && field.accepts(before.values[id])) values[id] = before.values[id];
    }
  }
  return { revision: (before?.revision ?? 0) + 1, spec: JSON.stringify(input), values };
}

export function select(current: Snapshot, revision: number, change?: { id: string; value: number }) {
  if (!current.revision || current.revision !== revision) throw Error("Card changed. Try again.");
  const card = compile(JSON.parse(current.spec));
  if (!change) return Object.fromEntries(card.initial);
  const { id, value } = change;
  if (!Number.isFinite(value) || !controls(card).get(id)?.accepts(value)) throw Error("Invalid control value");
  return { ...current.values, [id]: value };
}
