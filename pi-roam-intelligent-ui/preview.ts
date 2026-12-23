import { compile, type Block } from "./card.ts";

// A subsequent array element proves the previous operation is complete, even if the
// current element is a partial JSON object. Never guess the end of a streaming number.
export function completed(args: Record<string, unknown>, card: string, revision: number) {
  if (args.card !== card || args.revision !== revision || args.replace !== undefined) return;
  const ops = args.patch;
  if (!Array.isArray(ops) || ops.length < 2 || ops.length > 16) return;
  const blocks: unknown[] = [];
  for (const op of ops.slice(0, -1)) {
    if (op?.op !== "append" || op.key !== undefined || !op.block) break;
    blocks.push(op.block);
  }
  if (!blocks.length) return;
  const encoded = JSON.stringify(blocks);
  return encoded.length <= 32000 ? encoded : undefined;
}

// Previews are disposable. Never expose new inputs, modify the current card, or send
// draft values to the worker. The complete batch still goes through patch() on commit.
export function preview(spec: string, encoded: string): Block[] {
  try {
    const raw = JSON.parse(spec);
    const before = raw.body.length;
    raw.body.push(...JSON.parse(encoded));
    const extra = compile(raw).body.slice(before);
    return extra.every(outputOnly) ? extra : [];
  } catch {
    return [];
  }
}

function outputOnly(block: Block): boolean {
  switch (block.type) {
    case "slider": case "toggle": case "segmented": case "checklist": return false;
    case "stack": case "row": case "grid": return block.body.every(outputOnly);
    default: return true;
  }
}
