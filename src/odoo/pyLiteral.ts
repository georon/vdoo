// A small reader for the Python that Odoo code is made of: literals, names, calls and the lines they sit on. It never runs
// anything: it only reads `fields.Char(string="Name", required=True)`, a manifest dict or a domain list into plain data, and
// keeps whatever it can't read (a lambda, an expression) as raw text.

export type Py =
  | { k: "str"; v: string }
  | { k: "num"; v: number }
  | { k: "bool"; v: boolean }
  | { k: "none" }
  | { k: "list" | "tuple"; items: Py[] }
  | { k: "dict"; entries: [Py, Py][] }
  /** A name or dotted name: `uid`, `fields.Date.today`. */
  | { k: "name"; v: string }
  | { k: "call"; fn: string; args: Py[]; kwargs: Record<string, Py> }
  /** Anything else, as written. */
  | { k: "raw"; v: string };

type Tok = { t: "str" | "num" | "name" | "op" | "end"; v: string; start: number; end: number };

const STRING_START = /^([rRbBuUfF]{0,2})('''|"""|'|")/;

/** Splits an expression into tokens. Strings are decoded; comments are skipped. */
function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f") { i++; continue; }
    if (c === "\\" && (src[i + 1] === "\n" || src[i + 1] === "\r")) { i += 2; continue; }
    if (c === "#") { while (i < src.length && src[i] !== "\n") i++; continue; }
    const s = STRING_START.exec(src.slice(i, i + 5));
    if (s && (s[1] === "" || /[A-Za-z]/.test(c))) {
      const start = i, raw = /r/i.test(s[1]), quote = s[2];
      i += s[0].length;
      let v = "";
      while (i < src.length && !src.startsWith(quote, i)) {
        if (src[i] === "\\" && i + 1 < src.length) {
          const n = src[i + 1];
          if (raw) v += "\\" + n;
          else v += n === "n" ? "\n" : n === "t" ? "\t" : n === "\n" ? "" : n === "\\" || n === "'" || n === '"' ? n : "\\" + n;
          i += 2;
        } else { if (quote.length === 1 && src[i] === "\n") break; v += src[i++]; }
      }
      i += quote.length;
      out.push({ t: "str", v, start, end: i });
      continue;
    }
    const num = /^(\d[\d_]*(\.\d*)?([eE][-+]?\d+)?|\.\d+)/.exec(src.slice(i));
    if (num) { out.push({ t: "num", v: num[0].replace(/_/g, ""), start: i, end: i + num[0].length }); i += num[0].length; continue; }
    const name = /^[A-Za-z_]\w*/.exec(src.slice(i));
    if (name) { out.push({ t: "name", v: name[0], start: i, end: i + name[0].length }); i += name[0].length; continue; }
    const op = /^(\*\*|\/\/|==|!=|<=|>=|->|:=|[-+*/%@&|^~<>()[\]{},:.;=!])/.exec(src.slice(i));
    const v = op ? op[0] : c;
    out.push({ t: "op", v, start: i, end: i + v.length });
    i += v.length;
  }
  out.push({ t: "end", v: "", start: src.length, end: src.length });
  return out;
}

const CLOSE: Record<string, string> = { "(": ")", "[": "]", "{": "}" };

class Parser {
  i = 0;
  constructor(private src: string, private toks: Tok[]) {}
  get tok() { return this.toks[this.i]; }
  is(v: string) { return this.tok.t === "op" && this.tok.v === v; }
  eat(v: string) { if (this.is(v)) { this.i++; return true; } return false; }

  /** Skips to the next `,` or closing bracket at this depth (also `:` when `colonEnds`), returning the text skipped. */
  skipRaw(from: number, colonEnds: boolean): Py {
    let depth = 0, lambdaColons = 0;
    while (this.tok.t !== "end") {
      const { t, v } = this.tok;
      if (t === "name" && v === "lambda" && depth === 0) lambdaColons++;
      if (t === "op") {
        if (v in CLOSE) depth++;
        else if (v === ")" || v === "]" || v === "}") { if (depth === 0) break; depth--; }
        else if (depth === 0 && v === ",") break;
        else if (depth === 0 && v === ":") { if (lambdaColons) lambdaColons--; else if (colonEnds) break; }
      }
      this.i++;
    }
    const end = this.i > 0 ? this.toks[this.i - 1].end : from;
    return { k: "raw", v: this.src.slice(from, Math.max(from, end)).trim() };
  }

  atEnd(colonEnds: boolean) {
    const { t, v } = this.tok;
    return t === "end" || (t === "op" && (v === "," || v === ")" || v === "]" || v === "}" || (colonEnds && v === ":")));
  }

  expr(colonEnds = false): Py {
    const from = this.tok.start, at = this.i;
    const value = this.primary();
    if (value && this.atEnd(colonEnds)) return value;
    this.i = at;
    return this.skipRaw(from, colonEnds);
  }

  /** A literal, a (dotted) name or a call; null for anything else. */
  primary(): Py | null {
    const tok = this.tok;
    if (tok.t === "str") {
      let v = "";
      while (this.tok.t === "str") { v += this.tok.v; this.i++; }
      return { k: "str", v };
    }
    if (tok.t === "num") { this.i++; return { k: "num", v: Number(tok.v) }; }
    if (tok.t === "op" && tok.v === "-" && this.toks[this.i + 1].t === "num") { this.i += 2; return { k: "num", v: -Number(this.toks[this.i - 1].v) }; }
    if (tok.t === "op" && (tok.v === "[" || tok.v === "(")) {
      this.i++;
      const close = CLOSE[tok.v], items: Py[] = [];
      let comma = false;
      while (!this.is(close)) {
        if (this.tok.t === "end") return null;
        items.push(this.expr());
        if (this.eat(",")) comma = true; else if (!this.is(close)) return null;
      }
      this.i++;
      if (tok.v === "(" && items.length === 1 && !comma) return items[0];
      return { k: tok.v === "[" ? "list" : "tuple", items };
    }
    if (tok.t === "op" && tok.v === "{") {
      this.i++;
      const entries: [Py, Py][] = [];
      while (!this.is("}")) {
        if (this.tok.t === "end") return null;
        const key = this.expr(true);
        if (!this.eat(":")) return null;
        entries.push([key, this.expr()]);
        if (!this.eat(",") && !this.is("}")) return null;
      }
      this.i++;
      return { k: "dict", entries };
    }
    if (tok.t === "name") {
      if (tok.v === "True" || tok.v === "False") { this.i++; return { k: "bool", v: tok.v === "True" }; }
      if (tok.v === "None") { this.i++; return { k: "none" }; }
      if (tok.v === "lambda" || tok.v === "not") return null;
      let name = tok.v;
      this.i++;
      while (this.is(".") && this.toks[this.i + 1].t === "name") { name += "." + this.toks[this.i + 1].v; this.i += 2; }
      if (!this.eat("(")) return { k: "name", v: name };
      const args: Py[] = [], kwargs: Record<string, Py> = {};
      while (!this.is(")")) {
        if (this.tok.t === "end") return null;
        if (this.tok.t === "name" && this.toks[this.i + 1].t === "op" && this.toks[this.i + 1].v === "=") {
          const key = this.tok.v;
          this.i += 2;
          kwargs[key] = this.expr();
        } else if (this.is("*") || this.is("**")) return null;
        else args.push(this.expr());
        if (!this.eat(",") && !this.is(")")) return null;
      }
      this.i++;
      // _("Label") and _lt("Label") mark text for translation: the text is what matters.
      if ((name === "_" || name === "_lt") && args.length >= 1 && args[0].k === "str") return args[0];
      return { k: "call", fn: name, args, kwargs };
    }
    return null;
  }
}

/** Reads one Python expression. Never throws: what it can't read comes back as `raw`. */
export function parsePy(src: string): Py {
  const toks = tokenize(src);
  const p = new Parser(src, toks);
  const value = p.expr();
  return p.tok.t === "end" ? value : { k: "raw", v: src.trim() };
}

// ── Reading values out of the tree ─────────────────────────────────────────────────────────
export const pyStr = (v: Py | undefined): string | undefined => (v?.k === "str" ? v.v : undefined);
/** True for True, a non-zero number or a non-empty string (index="btree", tracking=10). */
export const pyTruthy = (v: Py | undefined): boolean =>
  !!v && ((v.k === "bool" && v.v) || (v.k === "num" && v.v !== 0) || (v.k === "str" && v.v !== ""));
export const pyStrings = (v: Py | undefined): string[] =>
  v?.k === "str" ? [v.v] : v && (v.k === "list" || v.k === "tuple") ? v.items.flatMap((x) => (x.k === "str" ? [x.v] : [])) : [];
export function pyDict(v: Py | undefined): Map<string, Py> {
  const out = new Map<string, Py>();
  if (v?.k === "dict") for (const [key, value] of v.entries) if (key.k === "str") out.set(key.v, value);
  return out;
}

// ── Logical lines ──────────────────────────────────────────────────────────────────────────
export interface PyLine { indent: number; text: string; line: number }

/**
 * Splits Python source into logical lines: a statement that runs over several lines inside brackets, a triple-quoted
 * string or after a backslash is one line. Comments and blank lines are dropped; `indent` counts columns (a tab is 8).
 */
export function logicalLines(src: string): PyLine[] {
  const out: PyLine[] = [];
  let i = 0, line = 1;
  while (i < src.length) {
    // Indentation of a new logical line.
    let indent = 0;
    while (src[i] === " " || src[i] === "\t") { indent = src[i] === "\t" ? indent + 8 - (indent % 8) : indent + 1; i++; }
    const startLine = line;
    let text = "", depth = 0;
    while (i < src.length) {
      const c = src[i];
      const s = STRING_START.exec(src.slice(i, i + 5));
      if (s && (s[1] === "" || /[A-Za-z]/.test(c)) && !(s[1] && /\w/.test(src[i - 1] ?? ""))) {
        const quote = s[2];
        let j = i + s[0].length;
        while (j < src.length && !src.startsWith(quote, j)) {
          if (src[j] === "\\") j++;
          else if (quote.length === 1 && src[j] === "\n") break;
          j++;
        }
        j = Math.min(src.length, j + quote.length);
        const chunk = src.slice(i, j);
        line += (chunk.match(/\n/g) ?? []).length;
        text += chunk; i = j;
        continue;
      }
      if (c === "#") { while (i < src.length && src[i] !== "\n") i++; continue; }
      if (c === "\\" && src[i + 1] === "\n") { text += " "; i += 2; line++; continue; }
      if (c === "(" || c === "[" || c === "{") depth++;
      else if ((c === ")" || c === "]" || c === "}") && depth > 0) depth--;
      if (c === "\n") {
        line++; i++;
        if (depth === 0) break;
        text += "\n";
        continue;
      }
      text += c; i++;
    }
    if (text.trim()) out.push({ indent, text: text.trim(), line: startLine });
  }
  return out;
}
