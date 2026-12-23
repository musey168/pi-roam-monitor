import { formula, type Formula } from "./expression.ts";

type Format = { prefix: string; suffix: string; digits: number | undefined };
type Control = { id: string; label: string };
type Shape =
  | { kind: "caption"; text: string; coords: Formula[] }
  | { kind: "line" | "dot" | "rect" | "circle"; coords: Formula[] };

type Content =
  | { type: "text" | "badge" | "heading"; text: string }
  | { type: "diagram"; label: string; shapes: Shape[] }
  | { type: "stack" | "row" | "grid"; body: Block[] }
  | ({ type: "metric"; label: string; value: Formula } & Format)
  | ({ type: "slider"; min: number; max: number; step: number } & Control & Format)
  | ({ type: "toggle" } & Control)
  | ({ type: "segmented"; options: string[] } & Control)
  | { type: "checklist"; items: Control[] }
  | { type: "table"; headers: string[]; rows: string[][] }
  | ({ type: "line" | "bar"; label: string; labels: string[]; values: Formula[]; follow?: Formula } & Format);

export type Block = Content & { key?: string; when?: { id: string; equals: number } };
export type Card = { title: string; body: Block[]; initial: ReadonlyMap<string, number> };

function check(ok: unknown, why: string): asserts ok {
  if (!ok) throw Error(why);
}

function record(value: unknown): Record<string, unknown> {
  check(value && typeof value === "object" && !Array.isArray(value), "Expected an object");
  return value as Record<string, unknown>;
}

function string(value: unknown, max = 120): string {
  check(typeof value === "string" && value.trim() && value.length <= max, "Expected nonempty text up to " + max);
  return value;
}

function list(value: unknown, max: number, min = 1): unknown[] {
  check(Array.isArray(value) && value.length >= min && value.length <= max, "Expected array length " + min + "…" + max);
  return value;
}

function number(value: unknown): number {
  check(typeof value === "number" && Number.isFinite(value), "Expected a finite number");
  return value;
}

function format(raw: Record<string, unknown>): Format {
  const digits = raw.digits === undefined ? undefined : number(raw.digits);
  check(digits === undefined || (Number.isInteger(digits) && digits >= 0 && digits <= 6), "digits must be 0…6");
  return {
    prefix: raw.prefix === undefined ? "" : string(raw.prefix, 16),
    suffix: raw.suffix === undefined ? "" : string(raw.suffix, 16),
    digits,
  };
}

export function display(value: number, fmt: Format): string {
  if (!Number.isFinite(value)) return "—";
  return fmt.prefix + value.toLocaleString(undefined, {
    minimumFractionDigits: fmt.digits ?? 0,
    maximumFractionDigits: fmt.digits ?? 6,
  }) + fmt.suffix;
}

// Both the worker and the reader of an old transcript start here. Never spread raw properties into the DOM.
export function compile(input: unknown): Card {
  const raw = record(input);
  check(JSON.stringify(raw).length <= 32000, "Card exceeds 32000 characters");
  const initial = new Map<string, number>();
  const references = new Set<string>();
  const keys = new Set<string>();
  let count = 0;

  function register(node: Record<string, unknown>, value: number): Control {
    const id = string(node.id, 32);
    check(/^[a-zA-Z][a-zA-Z0-9_]*$/.test(id) && !initial.has(id) && !Object.hasOwn(Object.prototype, id) && id !== "prototype", "Invalid or duplicate control id: " + id);
    check(initial.size < 64, "Use at most 64 controls");
    initial.set(id, value);
    return { id, label: string(node.label) };
  }

  function binary(node: Record<string, unknown>) {
    const value = node.value ?? false;
    check(typeof value === "boolean", "Expected true or false");
    return register(node, Number(value));
  }

  function content(node: Record<string, unknown>, depth: number): Content {
    const type = node.type;
    switch (type) {
      case "stack":
      case "row":
      case "grid":
        return { type, body: blocks(node.body, depth + 1) };
      case "heading":
      case "text":
      case "badge":
        return { type, text: string(node.text, type === "text" ? 1200 : 60) };
      case "diagram": {
        const shapes = list(node.shapes, 64).map((raw): Shape => {
          const { kind, coords, text } = record(raw);
          check(kind === "line" || kind === "rect" || kind === "dot" || kind === "circle" || kind === "caption", "Unknown shape");
          const size = kind === "caption" ? 2 : kind === "dot" || kind === "circle" ? 3 : 4;
          const points = list(coords, size, size).map(v => formula(v, references));
          return kind === "caption" ? { kind, coords: points, text: string(text, 40) } : { kind, coords: points };
        });
        return { type, label: string(node.label), shapes };
      }
      case "plot": {
        // Expand to the ordinary chart runtime, with an independent x binding per sample.
        const min = number(node.min), max = number(node.max);
        check(max > min && Number.isFinite(max - min), "Expected a finite plot domain");
        const names = new Set<string>();
        const f = formula(node.expr, names);
        for (const name of names) if (name !== "x") references.add(name);
        const samples = Array.from({ length: 81 }, (_, i) => min + (i / 80) * (max - min));
        const labels = samples.map(x => String(Number(x.toPrecision(7))));
        const values = samples.map(x => (inputs: Parameters<Formula>[0]) => f(new Map(inputs).set("x", x)));
        const bind = node.follow === undefined ? undefined : formula(node.follow, references);
        const follow: Formula | undefined = bind && (inputs => Math.round(80 * (bind(inputs) - min) / (max - min)));
        return { type: "line", label: string(node.label), labels, values, follow, ...format(node) };
      }
      case "metric":
        return { type, label: string(node.label), value: formula(node.value, references), ...format(node) };
      case "toggle":
        return { type, ...binary(node) };
      case "checklist":
        return { type, items: list(node.items, 24).map(item => binary(record(item))) };
      case "slider": {
        const min = number(node.min), max = number(node.max), step = number(node.step ?? 1);
        const value = number(node.value);
        const ticks = (value - min) / step;
        check(min < max && step > 0 && step <= max - min && (max - min) / step <= 1000000,
          "Expected min < max and a positive, usable step");
        check(value >= min && value <= max && Math.abs(ticks - Math.round(ticks)) < 1e-7,
          "Slider value must be in range and on a step");
        return { type, min, max, step, ...register(node, value), ...format(node) };
      }
      case "segmented": {
        const options = list(node.options, 8, 2).map(x => string(x, 48));
        const value = number(node.value ?? 0);
        check(Number.isInteger(value) && value >= 0 && value < options.length, "Expected zero-based option index");
        return { type, options, ...register(node, value) };
      }
      case "line":
      case "bar": {
        const labels = list(node.labels, 180, type === "line" ? 2 : 1).map(x => string(x, 64));
        const values = list(node.values, labels.length, labels.length).map(x => formula(x, references));
        return { type, label: string(node.label), labels, values, ...format(node) };
      }
      case "table": {
        const headers = list(node.headers, 10).map(x => string(x));
        const rows = list(node.rows, 60).map(row =>
          list(row, headers.length, headers.length).map(x => typeof x === "number" ? String(number(x)) : string(x, 300)));
        return { type, headers, rows };
      }
      default:
        throw Error("Unknown block type: " + String(type));
    }
  }

  function blocks(value: unknown, depth: number): Block[] {
    check(depth <= 5, "Card nested too deeply");
    return list(value, 48).map(item => {
      check(++count <= 48, "Use at most 48 blocks");
      const node = record(item);
      const block: Block = content(node, depth);
      if (node.key !== undefined || "id" in block) {
        const key = string(node.key ?? node.id, 48);
        check(!keys.has(key), "Duplicate block key: " + key);
        keys.add(key);
        block.key = key;
      }
      if (node.when === undefined) return block;
      const [name, expected] = list(node.when, 2, 2);
      const id = string(name, 32);
      references.add(id);
      return { ...block, when: { id, equals: number(expected) } };
    });
  }

  const title = string(raw.title);
  const body = blocks(raw.body, 1);
  for (const id of references) check(initial.has(id), "Unknown control: " + id);
  return { title, body, initial };
}
