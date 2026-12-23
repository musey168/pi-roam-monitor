// Only arithmetic and names declared by this card. No code generation or property lookup.
export type Values = ReadonlyMap<string, number>;
export type Formula = (values: Values) => number;

const functions = new Map<string, (x: number) => number>([
  ["round", Math.round], ["abs", Math.abs], ["sqrt", Math.sqrt], ["sin", Math.sin], ["cos", Math.cos],
]);

export function formula(source: unknown, references: Set<string>): Formula {
  if (typeof source === "number" && Number.isFinite(source)) return () => source;
  if (typeof source !== "string" || source.length > 180) throw Error("Expected a number or short formula");
  const tokens = source.match(/[a-zA-Z][a-zA-Z0-9_]*|(?:\d*\.)?\d+|\S/g) ?? [];
  let i = 0;

  function primary(): Formula {
    const token = tokens[i++];
    if (token === "-") {
      const negate = primary();
      return values => -negate(values);
    }
    if (token === "(") {
      const inside = expression();
      if (tokens[i++] !== ")") throw Error("Missing )");
      return inside;
    }
    if (!token) throw Error("Missing expression");
    if (/^[a-zA-Z]/.test(token)) {
      const fn = functions.get(token);
      if (fn && tokens[i] === "(") {
        const arg = primary();
        return values => fn(arg(values));
      }
      references.add(token);
      return values => values.get(token) ?? NaN;
    }
    const number = Number(token);
    if (!Number.isFinite(number)) throw Error("Unexpected token: " + token);
    return () => number;
  }

  function product(): Formula {
    let left = primary();
    while (tokens[i] === "*" || tokens[i] === "/") {
      const op = tokens[i++], a = left, b = primary();
      left = op === "*" ? v => a(v) * b(v) : v => a(v) / b(v);
    }
    return left;
  }

  function expression(): Formula {
    let left = product();
    while (tokens[i] === "+" || tokens[i] === "-") {
      const op = tokens[i++], a = left, b = product();
      left = op === "+" ? v => a(v) + b(v) : v => a(v) - b(v);
    }
    return left;
  }

  const read = expression();
  if (i !== tokens.length) throw Error("Unexpected token in formula: " + tokens[i]);
  return read;
}
