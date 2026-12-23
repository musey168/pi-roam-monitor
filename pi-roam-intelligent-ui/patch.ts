// Only address blocks, never arbitrary property paths. A batch publishes once or not at all.
import { compile } from "./card.ts";

type Node = Record<string, unknown>;

function object(raw: unknown): Node {
  if (!raw || Array.isArray(raw) || typeof raw !== "object") throw Error("Expected an object");
  return raw as Node;
}

function find(body: Node[], key: unknown): { list: Node[]; block: Node } | undefined {
  if (typeof key !== "string" || !key) throw Error("Expected a block key");
  for (const block of body) {
    if ((block.key ?? block.id) === key) return { list: body, block };
    if (["row", "grid", "stack"].includes(String(block.type)) && Array.isArray(block.body)) {
      const nested = find(block.body, key);
      if (nested) return nested;
    }
  }
}

export function patch(source: string, ops: Node[]) {
  if (!ops.length || ops.length > 16 || JSON.stringify(ops).length > 32000) throw Error("Patch exceeds limits");
  const next = JSON.parse(source);
  for (const change of ops) {
    const { op, key } = change;
    const target = key === undefined ? undefined : find(next.body, key);
    if (key !== undefined && !target) throw Error("Missing block: " + String(key));
    if (op === "append") {
      const group = target?.block;
      if (group && !["stack", "row", "grid"].includes(String(group.type))) throw Error("Append to a layout");
      const body = group ? group.body : next.body;
      if (!Array.isArray(body)) throw Error("Expected a layout");
      body.push(object(change.block));
    } else if (op === "remove" && target) {
      target.list.splice(target.list.indexOf(target.block), 1);
    } else if (op === "set" && target) {
      for (const [field, value] of Object.entries(object(change.fields))) {
        if (!["text", "label", "prefix", "suffix", "digits", "when", "value", "min", "max", "step", "options",
              "labels", "values", "headers", "rows", "items", "shapes", "expr", "follow"].includes(field))
          throw Error("Cannot set " + field);
        target.block[field] = value;
      }
    } else throw Error("Expected append, set or remove (with key)");
  }
  compile(next);
  return next;
}
