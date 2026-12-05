// Reads Odoo model classes from Python source into vdoo models: `_name`, `_inherit`, `_description`, `_order`,
// `_rec_name` and every `x = fields.Type(...)`. Nothing is run; what vdoo can't represent (computed fields, methods,
// constraints) is reported as a warning, and the field is still brought in as a plain one where that makes sense.
import { type OdooField, type OdooModel, type TType, newField, newId, titleCase } from "./studioModel";

// Odoo 17+ writes a Python model like this, and older addons the same apart from `attrs` in their views:
//   class Equipment(models.Model):
//       _name = "x_equipment.item"
//       _inherit = ["mail.thread"]
//       name = fields.Char(required=True, tracking=True)
//       owner_id = fields.Many2one("res.partner", string="Owner")
import { type Py, logicalLines, parsePy, pyDict, pyStr, pyStrings, pyTruthy } from "./pyLiteral";

export interface ImportWarning { file: string; message: string }

const FIELD_TYPES: Record<string, TType> = {
  Char: "char", Text: "text", Html: "html", Integer: "integer", Float: "float", Monetary: "monetary", Boolean: "boolean",
  Date: "date", Datetime: "datetime", Selection: "selection", Many2one: "many2one", One2many: "one2many", Many2many: "many2many",
  Binary: "binary", Image: "image",
};
/** Where each field type takes its positional arguments (Odoo's own signatures). */
const POSITIONAL: Partial<Record<TType, string[]>> = {
  many2one: ["comodel_name", "string"], one2many: ["comodel_name", "inverse_name", "string"],
  many2many: ["comodel_name", "relation", "column1", "column2", "string"], selection: ["selection", "string"],
};
const MIXINS = new Set(["mail.thread", "mail.activity.mixin", "mail.thread.cc", "mail.thread.blacklist", "mail.thread.main.attachment",
  "portal.mixin", "utm.mixin", "image.mixin", "avatar.mixin", "format.address.mixin", "rating.mixin", "website.published.mixin", "sequence.mixin"]);

/** A literal default as vdoo keeps it, or "" when it is computed (a lambda, a method). */
function defaultOf(v: Py | undefined): string {
  if (!v) return "";
  if (v.k === "str") return v.v;
  if (v.k === "num") return String(v.v);
  if (v.k === "bool") return v.v ? "true" : "false";
  if (v.k === "name" && /^fields\.Date\.(today|context_today)$/.test(v.v)) return "today";
  if (v.k === "name" && v.v === "fields.Datetime.now") return "now";
  // The defaults Studio offers for a many2one, as Odoo code writes them.
  if (v.k === "raw") {
    const body = v.v.replace(/\s+/g, " ").replace(/^lambda \w+: \w+\./, "self.");
    if (body === "self.env.user") return "user";
    if (body === "self.env.company") return "company";
    if (body === "self.env.company.currency_id") return "currency";
  }
  return "";
}

/** A value a button method writes (`self.write({"state": "approved"})`), as a header button's "sets the field to" keeps it. */
function writtenValue(v: Py): string | null {
  if (v.k === "str") return v.v;
  if (v.k === "num") return String(v.v);
  if (v.k === "bool") return v.v ? "true" : "false";
  if (v.k === "name" && v.v === "self.env.user.id") return "user";
  if (v.k === "call" && v.fn === "fields.Date.context_today") return "today";
  if (v.k === "call" && v.fn === "fields.Datetime.now") return "now";
  return null;
}

const selectionOf = (v: Py | undefined): [string, string][] | null =>
  v && v.k === "list" ? v.items.flatMap((x): [string, string][] =>
    (x.k === "tuple" || x.k === "list") && x.items[0]?.k === "str" ? [[x.items[0].v, pyStr(x.items[1]) ?? x.items[0].v]] : []) : null;

/** The groups of a `groups="a,b"` spec, without negated ones (vdoo writes none on fields). */
const groupList = (spec: string | undefined) => (spec ?? "").split(",").map((g) => g.trim()).filter((g) => g && !g.startsWith("!"));

/** One `name = fields.Type(...)` line as a field, or a warning when it isn't one vdoo can hold. */
function readField(name: string, call: Extract<Py, { k: "call" }>, warn: (m: string) => void, modelName: string, related?: Map<string, string>): OdooField | null {
  const kind = call.fn.replace(/^fields\./, "");
  const ttype = FIELD_TYPES[kind];
  if (!ttype) { warn(`${modelName}.${name}: fields.${kind} isn't supported by vdoo, so it was left out.`); return null; }
  const arg: Record<string, Py> = { ...call.kwargs };
  (POSITIONAL[ttype] ?? ["string"]).forEach((key, i) => { if (call.args[i] && !(key in arg)) arg[key] = call.args[i]; });
  const field = newField({ name, ttype, string: pyStr(arg.string) ?? "", required: pyTruthy(arg.required), readonly: pyTruthy(arg.readonly),
    index: pyTruthy(arg.index), tracking: pyTruthy(arg.tracking), help: pyStr(arg.help) ?? "", default: defaultOf(arg.default),
    comodel: pyStr(arg.comodel_name) ?? "", inverseName: pyStr(arg.inverse_name) ?? "",
    // Odoo makes a required many2one without an ondelete "restrict" (it refuses "set null" on one).
    ondelete: (["restrict", "cascade", "set null"] as const).find((o) => o === pyStr(arg.ondelete)) ?? (ttype === "many2one" && pyTruthy(arg.required) ? "restrict" : "set null"),
    currencyField: ttype === "monetary" ? pyStr(arg.currency_field) ?? "currency_id" : "",
    selection: [] });
  if (ttype === "selection") {
    const values = selectionOf(arg.selection) ?? selectionOf(arg.selection_add);
    if (values) field.selection = values;
    // A related selection takes its choices from the field it follows; importOdooFiles copies them (relatedSelections).
    else if (pyStr(arg.related)) related?.set(name, pyStr(arg.related)!);
    else warn(`${modelName}.${name}: its choices come from a method, so the selection is empty. Add the choices in Studio.`);
  }
  if ((ttype === "many2one" || ttype === "many2many" || ttype === "one2many") && !field.comodel) {
    // A redefinition in an extension (`alias_id = fields.Many2one(help="…")`) only changes attributes of Odoo's field.
    warn(`${modelName}.${name} changes a field defined elsewhere (it names no related model), so it was left out.`);
    return null;
  }
  if (ttype === "one2many" && !field.inverseName) {
    warn(`${modelName}.${name} is a one2many without an inverse field (computed from a domain), so it was left out.`);
    return null;
  }
  if (arg.compute || arg.related)
    warn(`${modelName}.${name} is ${arg.related ? "related" : "computed"} in Python; vdoo brings it in as a plain stored field.`);
  return field;
}

export interface PythonModels {
  /** The models the file defines or extends, merged by technical name. */
  models: OdooModel[];
  /** Abstract models (mixins such as maintenance.mixin): their fields go to the models that inherit them (applyMixins). */
  mixins: OdooModel[];
  /** What each model inherits besides itself, by technical name. */
  inherits: Record<string, string[]>;
  /** Related selections without their own choices, as "model/field" → the path they follow ("list_id.state"). */
  relatedSelections: Record<string, string>;
  /** Fields with group_expand, as "model/field": a kanban grouped by one shows every column. */
  groupExpand: string[];
  /** Methods that only write one field (`self.write({"state": "approved"})`), by model and method: a header button's "sets the field to". */
  writes: Record<string, Record<string, { field: string; value: string }>>;
  warnings: ImportWarning[];
}

/** The models defined or extended in one Python file. Classes that aren't Odoo models are ignored. */
export function importPython(src: string, file = "models.py"): PythonModels {
  const warnings: ImportWarning[] = [];
  const warn = (message: string) => warnings.push({ file, message });
  const lines = logicalLines(src);
  const models: OdooModel[] = [], mixins: OdooModel[] = [];
  const inherits: Record<string, string[]> = {};
  const groupExpand: string[] = [];
  const relatedSelections: Record<string, string> = {};
  const writes: PythonModels["writes"] = {};
  for (let i = 0; i < lines.length; i++) {
    const head = /^class\s+(\w+)\s*\(([^)]*)\)\s*:/.exec(lines[i].text);
    if (!head) continue;
    const base = head[2].replace(/\s/g, "");
    const bodyIndent = lines[i + 1]?.indent ?? 0;
    const body: typeof lines = [];
    const methods = new Map<string, string[]>();
    let method: string[] | null = null;
    for (let j = i + 1; j < lines.length && lines[j].indent > lines[i].indent; j++) {
      if (lines[j].indent === bodyIndent) {
        body.push(lines[j]);
        const def = /^def\s+(\w+)\s*\(\s*self\s*\)/.exec(lines[j].text);
        method = def ? [] : null;
        if (def) methods.set(def[1], method!);
      } else if (method) method.push(lines[j].text);
    }
    if (!/(^|,)models\.(Model|TransientModel|AbstractModel)(,|$)/.test(base)) continue;
    const attrs = new Map<string, { value: Py; line: number }>();
    for (const l of body) {
      const m = /^([A-Za-z_]\w*)\s*(?::[^=]+)?=(?!=)\s*([\s\S]+)$/.exec(l.text);
      if (m) attrs.set(m[1], { value: parsePy(m[2]), line: l.line });
    }
    const name = pyStr(attrs.get("_name")?.value);
    const inherit = pyStrings(attrs.get("_inherit")?.value);
    const target = name ?? inherit.find((x) => !MIXINS.has(x)) ?? inherit[0];
    if (!target) { warn(`class ${head[1]} has no _name or _inherit, so it was skipped.`); continue; }
    const abstract = /models\.AbstractModel/.test(base);
    if (/models\.TransientModel/.test(base)) { warn(`${target} is a wizard (TransientModel), which vdoo doesn't design yet, so it was skipped.`); continue; }
    const extend = !name || inherit.includes(name);
    const fields: OdooField[] = [];
    const related = new Map<string, string>();
    // Fields only some groups may change: vdoo's `_<module>_edit_groups = {"field": "groups"}` (generateAddon.ts editGuard).
    const editGroups = new Map<string, string>();
    for (const [key, { value }] of attrs) if (/^_\w+_edit_groups$/.test(key)) for (const [f, g] of pyDict(value)) if (pyStr(g)) editGroups.set(f, pyStr(g)!);
    for (const [key, { value }] of attrs) {
      if (value.k !== "call" || !/^fields\.\w+$/.test(value.fn)) continue;
      const field = readField(key, value, warn, target, related);
      // Group XML ids for now; importOdooFiles turns them into roles once the groups are read (fieldAccessFromGroups).
      const visible = groupList(pyStr(value.kwargs.groups)), editable = groupList(editGroups.get(key));
      if (field && visible.length) field.visibleTo = visible;
      if (field && editable.length) field.editableBy = editable;
      if (field) fields.push(field);
      if (field && value.kwargs.group_expand) groupExpand.push(`${target}/${key}`);
    }
    for (const [name, path] of related) relatedSelections[`${target}/${name}`] = path;
    for (const [name, lines] of methods) {
      const code = lines.filter((l) => !/^(return True|self\.ensure_one\(\))$/.test(l));
      const write = code.length === 1 ? /^self\.write\(([\s\S]+)\)$/.exec(code[0]) : null;
      const dict = write ? pyDict(parsePy(write[1])) : null;
      if (!dict || dict.size !== 1) continue;
      const [[field, raw]] = [...dict];
      const v = writtenValue(raw);
      if (v !== null) (writes[target] ??= {})[name] = { field, value: v };
    }
    // Methods Studio writes itself (a header button that sets a field, a smart button and its count) aren't lost.
    const unknown = [...methods.keys()].filter((n) => !writes[target]?.[n] && !/^action_view_\w+$/.test(n) && !/^_compute_\w+_count$/.test(n));
    if (unknown.length)
      warn(`${target} has Python methods vdoo doesn't design (${unknown.slice(0, 4).join(", ")}${unknown.length > 4 ? "…" : ""}). vdoo keeps the fields; copy the methods into the exported addon by hand.`);
    if (attrs.has("_sql_constraints") || body.some((l) => /^_\w+\s*=\s*models\.Constraint/.test(l.text)))
      warn(`${target} has SQL constraints, which vdoo doesn't keep.`);
    const others = inherit.filter((x) => x !== target);
    if (others.length) inherits[target] = [...new Set([...(inherits[target] ?? []), ...others])];
    (abstract ? mixins : models).push({
      id: newId(), name: target, description: pyStr(attrs.get("_description")?.value) ?? (extend ? "" : titleCase(target.split(".").pop() ?? target)),
      extend, chatter: inherit.some((x) => x === "mail.thread" || x.startsWith("mail.thread.")), order: pyStr(attrs.get("_order")?.value) ?? "", recName: pyStr(attrs.get("_rec_name")?.value) ?? "",
      fields,
    });
  }
  return { models: mergeModels([], models), mixins: mergeModels([], mixins), inherits, relatedSelections, groupExpand, writes, warnings };
}

/**
 * Gives each model the fields of the abstract models it inherits (and the ones they inherit), when those mixins were
 * imported too, so `maintenance.equipment` gets the team and dates that `maintenance.mixin` declares. Returns new models.
 */
export function applyMixins(models: OdooModel[], mixins: OdooModel[], inherits: Record<string, string[]>): OdooModel[] {
  const byName = new Map(mixins.map((m) => [m.name, m]));
  const fieldsOf = (name: string, seen: Set<string>): OdooField[] => {
    if (seen.has(name)) return [];
    seen.add(name);
    const mixin = byName.get(name);
    if (!mixin) return [];
    return [...mixin.fields, ...(inherits[name] ?? []).flatMap((n) => fieldsOf(n, seen))];
  };
  return models.map((m) => {
    const extra = (inherits[m.name] ?? []).flatMap((n) => fieldsOf(n, new Set([m.name])))
      .filter((f, i, all) => !m.fields.some((x) => x.name === f.name) && all.findIndex((x) => x.name === f.name) === i);
    return extra.length ? { ...m, fields: [...m.fields, ...extra.map((f) => ({ ...f, id: newId() }))] } : m;
  });
}

/**
 * Adds models to a list: a model already there (by technical name) gets the fields it doesn't have yet, so classes that
 * extend one model across several files, or a second import, come together. Returns a new list.
 */
export function mergeModels(into: OdooModel[], add: OdooModel[]): OdooModel[] {
  const out = into.map((m) => ({ ...m, fields: [...m.fields] }));
  for (const m of add) {
    const existing = out.find((x) => x.name === m.name);
    if (!existing) { out.push({ ...m, fields: [...m.fields] }); continue; }
    for (const f of m.fields) if (!existing.fields.some((x) => x.name === f.name)) existing.fields.push(f);
    existing.chatter ||= m.chatter;
    if (!m.extend) { existing.extend = false; existing.description ||= m.description; existing.order ||= m.order; existing.recName ||= m.recName; }
  }
  return out;
}

/** The manifest's values vdoo keeps (name, summary, version, category, author, license, depends). Null when it isn't a dict. */
export function importManifest(src: string): { name?: string; summary?: string; version?: string; category?: string; author?: string;
  license?: string; depends: string[]; application: boolean } | null {
  const dict = pyDict(parsePy(src.replace(/^\s*#.*$/gm, "")));
  if (!dict.size) return null;
  const s = (key: string) => pyStr(dict.get(key));
  return { name: s("name"), summary: s("summary"), version: s("version"), category: s("category"), author: s("author"), license: s("license"),
    depends: pyStrings(dict.get("depends")), application: pyTruthy(dict.get("application")) };
}
