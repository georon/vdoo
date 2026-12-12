// Turns an OdooApp into the files of an installable Odoo addon. Pure and deterministic: the same app gives the same
// files, in the same order, so exports diff cleanly in git.
import {
  type ButtonNode, type CalendarArch, type FormArch, type FormNode, type GraphArch, type KanbanArch, type ListArch, type OdooApp, type OdooField,
  type OdooModel, type OdooView, type PivotArch, type SearchArch, DECORATIONS, VIEW_TYPES, accessOf, adminsOnly, defaultSearch, fieldEditableBy, fieldVisibleTo, hasOwnRules, expressionNames, fieldById, formFieldNodes, modelById, modelByName, rolesOf, slug, titleCase,
} from "./studioModel";
import { conditionToDomain } from "./conditions";

export interface AddonFile { path: string; content: string }

// ── Small writers ────────────────────────────────────────────────────────────────────────
/** JSON string syntax is valid Python string syntax. */
const py = (s: string) => JSON.stringify(s);
const xmlText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const xmlAttr = (s: string) => xmlText(s).replace(/"/g, "&quot;");

type Attrs = Record<string, string | undefined | false>;
interface El { tag: string; attrs?: Attrs; children?: (El | string)[] }
const el = (tag: string, attrs: Attrs = {}, children: (El | string)[] = []): El => ({ tag, attrs, children });

function renderXml(node: El | string, depth: number): string {
  const pad = "    ".repeat(depth);
  if (typeof node === "string") return pad + xmlText(node);
  const attrs = Object.entries(node.attrs ?? {}).filter(([, v]) => v !== undefined && v !== false && v !== "")
    .map(([k, v]) => ` ${k}="${xmlAttr(v as string)}"`).join("");
  const kids = node.children ?? [];
  if (!kids.length) return `${pad}<${node.tag}${attrs}/>`;
  if (kids.length === 1 && typeof kids[0] === "string") return `${pad}<${node.tag}${attrs}>${xmlText(kids[0])}</${node.tag}>`;
  return `${pad}<${node.tag}${attrs}>\n${kids.map((k) => renderXml(k, depth + 1)).join("\n")}\n${pad}</${node.tag}>`;
}
const xmlFile = (records: El[]) => `<?xml version="1.0" encoding="utf-8"?>\n${renderXml(el("odoo", {}, records), 0)}\n`;

/** A Python class name from a model name: x_vendor.request → XVendorRequest. */
export const className = (model: string) => model.split(/[._]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join("") || "Model";
/** The model's table name, which is also how Odoo names its ir.model XML id. */
export const tableName = (model: string) => model.replace(/\./g, "_");

/** PostgreSQL cuts names at 63 bytes, and Odoo refuses longer table names. */
const PG_NAME_MAX = 63;

/**
 * The table a many2many field keeps its pairs in. Odoo's own name is `<a>_<b>_rel` (the two tables sorted), with a
 * `<table>_id` column per side. That fails for long model names (over 63 characters) and for a model linked to itself,
 * so those get a name of their own, written into the field as relation/column1/column2.
 */
export function m2mRelation(modelName: string, f: OdooField, siblings: OdooField[] = []): { table: string; column1: string; column2: string; explicit: boolean } {
  const own = tableName(modelName), other = tableName(f.comodel);
  const [a, b] = [own, other].sort();
  const table = `${a}_${b}_rel`, column1 = `${own}_id`, column2 = `${other}_id`;
  // Two many2many fields of a model to the same model would share the default table, which Odoo refuses.
  const shared = siblings.some((x) => x.id !== f.id && x.ttype === "many2many" && x.comodel === f.comodel);
  if (!shared && own !== other && table.length <= PG_NAME_MAX && column1.length <= PG_NAME_MAX && column2.length <= PG_NAME_MAX)
    return { table, column1, column2, explicit: false };
  const suffix = `_${f.name}_rel`;
  const last = (model: string) => model.split(".").pop()!.slice(0, 50);
  const c1 = `${last(modelName)}_id`, c2 = `${last(f.comodel)}_id`;
  return { table: `${own.slice(0, PG_NAME_MAX - suffix.length)}${suffix}`, column1: c1, column2: c1 === c2 ? `related_${c2}` : c2, explicit: true };
}

/** Modules that define common comodels, so depending on them is automatic. */
const COMODEL_MODULES: [RegExp, string][] = [
  [/^(res|ir|base)\./, "base"], [/^mail\./, "mail"], [/^product\./, "product"], [/^uom\./, "uom"], [/^sale\./, "sale"], [/^purchase\./, "purchase"],
  [/^account\./, "account"], [/^stock\./, "stock"], [/^hr\./, "hr"], [/^project\./, "project"], [/^crm\./, "crm"], [/^calendar\./, "calendar"],
];

/**
 * The module a model outside the app comes from, when vdoo can tell: Odoo's apps by their model prefix (sale.order →
 * sale), or a module the app already depends on whose name starts the model (eb_serv_providers.provider). Undefined when
 * nothing says which module defines it, so the addon may not install.
 */
export function moduleOfModel(app: OdooApp, model: string): string | undefined {
  const found = COMODEL_MODULES.find(([re]) => re.test(model));
  if (found) return found[1];
  const head = model.split(".")[0];
  return [...app.depends, "base", "mail"].map((d) => d.trim()).find((d) => d && (head === d || model.startsWith(`${d}.`)));
}

export function dependencies(app: OdooApp): string[] {
  const deps = new Set(["base"]);
  if (app.models.some((m) => m.chatter || m.fields.some((f) => f.tracking))) deps.add("mail");
  for (const m of app.models) {
    if (m.extend) { const found = COMODEL_MODULES.find(([re]) => re.test(m.name)); if (found) deps.add(found[1]); }
    for (const f of m.fields) {
      if (!f.comodel || modelByName(app, f.comodel)) continue;
      const found = COMODEL_MODULES.find(([re]) => re.test(f.comodel));
      if (found) deps.add(found[1]);
    }
  }
  for (const d of app.depends) if (d.trim()) deps.add(d.trim());
  return ["base", ...[...deps].filter((d) => d !== "base").sort()];
}

/** XML ids, made unique across the addon and stable for a given app. */
function xmlIds(app: OdooApp) {
  const used = new Set<string>();
  const take = (base: string) => { let id = base, n = 1; while (used.has(id)) id = `${base}_${++n}`; used.add(id); return id; };
  const actions = new Map(app.actions.map((a) => [a.id, take(`action_${tableName(modelById(app, a.modelId)?.name ?? slug(a.name))}`)]));
  const menus = new Map<string, string>();
  for (const m of orderedMenus(app)) menus.set(m.id, take(m.parentId === null && !menus.size ? "menu_root" : `menu_${slug(m.name)}`));
  return { actions, menus };
}

/** Parents before children, siblings by sequence, so every menuitem's parent is already defined. */
function orderedMenus(app: OdooApp) {
  const out: typeof app.menus = [];
  const visit = (parent: string | null, seen: Set<string>) => app.menus.filter((m) => m.parentId === parent && !seen.has(m.id))
    .sort((a, b) => a.sequence - b.sequence || a.name.localeCompare(b.name)).forEach((m) => { seen.add(m.id); out.push(m); visit(m.id, seen); });
  visit(null, new Set());
  return out;
}

const viewMode = (app: OdooApp, mode: string) => (mode === "list" && app.odooVersion === "17.0" ? "tree" : mode);
const listTag = (app: OdooApp) => (app.odooVersion === "17.0" ? "tree" : "list");

// ── Python ───────────────────────────────────────────────────────────────────────────────
const FIELD_CLASS: Record<OdooField["ttype"], string> = {
  char: "Char", text: "Text", html: "Html", integer: "Integer", float: "Float", monetary: "Monetary", boolean: "Boolean", date: "Date",
  datetime: "Datetime", selection: "Selection", many2one: "Many2one", one2many: "One2many", many2many: "Many2many", binary: "Binary", image: "Image",
};

function defaultValue(f: OdooField): string | null {
  const v = f.default.trim();
  if (!v) return null;
  switch (f.ttype) {
    case "boolean": return /^(true|1|yes)$/i.test(v) ? "True" : "False";
    case "integer": case "float": case "monetary": return /^-?\d+(\.\d+)?$/.test(v) ? v : null;
    case "date": return v === "today" ? "fields.Date.context_today" : py(v);
    case "datetime": return v === "now" ? "fields.Datetime.now" : py(v);
    case "many2one":
      if (v === "user") return "lambda self: self.env.user";
      if (v === "company") return "lambda self: self.env.company";
      if (v === "currency") return "lambda self: self.env.company.currency_id";
      return null;
    case "one2many": case "many2many": case "binary": case "image": return null;
    default: return py(v);
  }
}

/**
 * `expand`: the field groups a kanban that shows every column, so it gets group_expand. `modelName` is the model the field
 * belongs to and `siblings` its other fields, so a many2many whose default table name would be too long, or would be
 * shared with another many2many to the same model, gets one of its own.
 */
export function fieldLine(f: OdooField, expand = false, modelName?: string, siblings: OdooField[] = [], groups = ""): string {
  const args: string[] = [];
  if (f.ttype === "selection") args.push(`[${f.selection.map(([k, l]) => `(${py(k)}, ${py(l)})`).join(", ")}]`);
  if (f.ttype === "many2one" || f.ttype === "one2many" || f.ttype === "many2many") args.push(py(f.comodel));
  if (f.ttype === "one2many") args.push(py(f.inverseName));
  if (f.ttype === "many2many" && modelName && f.comodel) {
    const rel = m2mRelation(modelName, f, siblings);
    if (rel.explicit) args.push(`relation=${py(rel.table)}`, `column1=${py(rel.column1)}`, `column2=${py(rel.column2)}`);
  }
  args.push(`string=${py(f.string || titleCase(f.name))}`);
  if (f.required) args.push("required=True");
  if (f.readonly) args.push("readonly=True");
  if (f.index) args.push("index=True");
  if (f.tracking) args.push("tracking=True");
  if (expand && f.ttype === "selection") args.push("group_expand=True");
  if (expand && f.ttype === "many2one") args.push(`group_expand=${py("_read_group_expand_full")}`);
  if (f.ttype === "many2one" && f.ondelete !== "set null") args.push(`ondelete=${py(f.ondelete)}`);
  if (f.ttype === "monetary" && f.currencyField && f.currencyField !== "currency_id") args.push(`currency_field=${py(f.currencyField)}`);
  const d = defaultValue(f);
  if (d) args.push(`default=${d}`);
  if (f.help) args.push(`help=${py(f.help)}`);
  if (groups) args.push(`groups=${py(groups)}`);
  return `${f.name} = fields.${FIELD_CLASS[f.ttype]}(${args.join(", ")})`;
}

/** The methods behind smart buttons and header buttons of the model's form view. */
function viewMethods(app: OdooApp, model: OdooModel, form: FormArch | undefined): { fields: string[]; methods: string[][]; usesApi: boolean } {
  const fields: string[] = [], methods: string[][] = [];
  let usesApi = false;
  const defined = new Set<string>();
  for (const sb of form?.smartButtons ?? []) {
    const f = fieldById(model, sb.fieldId);
    if (!f || (f.ttype !== "one2many" && f.ttype !== "many2many") || defined.has(f.name)) continue;
    defined.add(f.name);
    usesApi = true;
    const count = `${f.name.replace(/_ids$/, "")}_count`;
    const comodel = modelByName(app, f.comodel);
    // Its own label: Odoo warns when two fields of a model share one.
    fields.push(`${count} = fields.Integer(string=${py(`${f.string || titleCase(f.name)} Count`)}, compute=${py(`_compute_${count}`)})`);
    methods.push([`@api.depends(${py(f.name)})`, `def _compute_${count}(self):`, "    for record in self:", `        record.${count} = len(record.${f.name})`]);
    const domain = f.ttype === "one2many" ? `[(${py(f.inverseName)}, "=", self.id)]` : `[("id", "in", self.${f.name}.ids)]`;
    const views = viewMode(app, "list") + ",form";
    methods.push([`def ${smartMethod(f)}(self):`, "    self.ensure_one()", "    return {", '        "type": "ir.actions.act_window",',
      `        "name": ${py(sb.string || f.string || comodel?.description || titleCase(f.name))},`, `        "res_model": ${py(f.comodel)},`,
      `        "view_mode": ${py(views)},`, `        "domain": ${domain},`,
      ...(f.ttype === "one2many" ? [`        "context": {${py(`default_${f.inverseName}`)}: self.id},`] : []), "    }"]);
  }
  const seen = new Set<string>();
  for (const b of form?.buttons ?? []) {
    if (!b.method || seen.has(b.method)) continue;
    seen.add(b.method);
    methods.push(buttonMethod(model, b));
  }
  return { fields, methods, usesApi };
}
export const smartMethod = (f: OdooField) => `action_view_${f.name.replace(/_ids$/, "")}`;
export const smartCountField = (f: OdooField) => `${f.name.replace(/_ids$/, "")}_count`;

function buttonMethod(model: OdooModel, b: ButtonNode): string[] {
  const target = b.setField ? fieldById(model, b.setField.fieldId) : undefined;
  if (!target) return [`def ${b.method}(self):`, `    # TODO: what "${b.string.replace(/"/g, "'")}" does`, "    return True"];
  const raw = b.setField!.value.trim();
  const value = target.ttype === "boolean" ? (/^(true|1|yes)$/i.test(raw) ? "True" : "False")
    : ["integer", "float", "monetary"].includes(target.ttype) && /^-?\d+(\.\d+)?$/.test(raw) ? raw
    : target.ttype === "many2one" && raw === "user" ? "self.env.user.id"
    : target.ttype === "date" && raw === "today" ? "fields.Date.context_today(self)"
    : target.ttype === "datetime" && raw === "now" ? "fields.Datetime.now()" : py(raw);
  return [`def ${b.method}(self):`, `    self.write({${py(target.name)}: ${value}})`, "    return True"];
}

function modelPy(app: OdooApp, model: OdooModel): string {
  const form = app.views.find((v) => v.modelId === model.id && v.type === "form")?.arch as FormArch | undefined;
  const extra = viewMethods(app, model, model.extend ? undefined : form);
  const head = [`class ${className(model.name)}(models.Model):`];
  if (model.extend) head.push(`    _inherit = ${py(model.name)}`);
  else {
    head.push(`    _name = ${py(model.name)}`, `    _description = ${py(model.description || titleCase(model.name))}`);
    if (model.chatter) head.push('    _inherit = ["mail.thread", "mail.activity.mixin"]');
    if (model.order.trim()) head.push(`    _order = ${py(model.order.trim())}`);
    const rec = fieldById(model, model.recName) ?? model.fields.find((f) => f.name === model.recName);
    if (rec && rec.name !== "name") head.push(`    _rec_name = ${py(rec.name)}`);
  }
  const expanded = new Set(app.views.flatMap((v) => (v.modelId === model.id && v.type === "kanban" && v.arch.expandGroups ? [v.arch.groupByFieldId] : [])));
  // A developer's note goes above its field as a comment.
  const noteLines = (f: OdooField) => (f.note?.trim() ? f.note.trim().split(/\r?\n/).map((l) => `# ${l}`.trimEnd()) : []);
  const body = [...model.fields.flatMap((f) => [...noteLines(f), fieldLine(f, expanded.has(f.id), model.name, model.fields, fieldGroups(app, f).visible)]), ...extra.fields].map((l) => `    ${l}`);
  const guard = editGuard(app, model);
  if (guard) body.push("", ...guard.attr.map((l) => `    ${l}`));
  const methods = [...extra.methods, ...(guard?.methods ?? [])].map((m) => m.map((l) => `    ${l}`).join("\n"));
  const imports = [`from odoo import ${guard ? "_, " : ""}${extra.usesApi || guard ? "api, " : ""}fields, models`, ...(guard ? ["from odoo.exceptions import AccessError"] : [])];
  return [...imports, "", "", [...head, "", ...body].join("\n") + (methods.length ? "\n\n" + methods.join("\n\n") : ""), ""].join("\n");
}

// ── Field access ─────────────────────────────────────────────────────────────────────────
/** A group's fully qualified XML id, as Python and view `groups` need it: group_admin → <module>.group_admin. */
export const qualifiedGroup = (app: OdooApp, xmlId: string) => (xmlId.includes(".") ? xmlId : `${app.technicalName}.${xmlId}`);
const SETTINGS_ADMIN = "base.group_system";

/**
 * The groups that may see a field and those that may change it, as comma-separated qualified XML ids with Settings
 * administrators added (only them, for a limit with no role); "" when the field isn't limited. The import reads these
 * back (importOdoo.ts).
 */
export function fieldGroups(app: OdooApp, f: OdooField): { visible: string; editable: string } {
  const ids = roleXmlIds(app);
  const spec = (roles: { id: string }[], list: string[] | undefined) => (roles.length || adminsOnly(list)
    ? [...new Set([...roles.map((r) => qualifiedGroup(app, ids.get(r.id)!)), SETTINGS_ADMIN])].join(",") : "");
  return { visible: spec(fieldVisibleTo(app, f), f.visibleTo), editable: spec(fieldEditableBy(app, f), f.editableBy) };
}

/** The model's class attribute naming the fields only some roles may change. Named after the module, so two addons extending one model don't clash; the import looks for it. */
export const editGroupsAttr = (app: OdooApp) => `_${slug(app.technicalName)}_edit_groups`;

/**
 * The server-side check for fields only some roles may change: a class attribute naming each such field's groups, and
 * create/write overrides that refuse a change by anyone else. The views only make the field read-only; this also stops
 * changes through the API, imports and other code run as the user.
 */
function editGuard(app: OdooApp, model: OdooModel): { attr: string[]; methods: string[][] } | null {
  const limited = model.fields.map((f) => [f.name, fieldGroups(app, f).editable] as const).filter(([, g]) => g);
  if (!limited.length) return null;
  const attr = editGroupsAttr(app), check = `_${slug(app.technicalName)}_check_edit_groups`;
  return {
    attr: [`${attr} = {`, ...limited.map(([n, g]) => `    ${py(n)}: ${py(g)},`), "}"],
    methods: [
      [`def ${check}(self, vals, creating=False):`,
        '    """Refuses changes to the fields only some roles may change."""',
        "    if self.env.su:", "        return",
        `    for name, groups in self.${attr}.items():`,
        "        if name not in vals or self.env.user.has_groups(groups):", "            continue",
        "        # A new record may leave the field empty or at its default.",
        "        if creating and (not vals[name] or vals[name] == self.default_get([name]).get(name)):", "            continue",
        '        raise AccessError(_("You are not allowed to change %s.", self._fields[name].string))'],
      ["@api.model_create_multi", "def create(self, vals_list):", "    for vals in vals_list:", `        self.${check}(vals, creating=True)`, "    return super().create(vals_list)"],
      ["def write(self, vals):", `    self.${check}(vals)`, "    return super().write(vals)"],
    ],
  };
}

/**
 * A field node as the views write it. A field only some roles may change appears twice: editable for those groups, and
 * read-only for everyone else (groups="!a,!b"), so each user gets exactly one of the two.
 */
function gated(app: OdooApp, f: OdooField, node: El): El[] {
  const { editable } = fieldGroups(app, f);
  if (!editable) return [node];
  return [el(node.tag, { ...node.attrs, groups: editable }, node.children),
    el(node.tag, { ...node.attrs, groups: editable.split(",").map((g) => `!${g}`).join(","), readonly: "True" }, node.children)];
}

// ── Views ────────────────────────────────────────────────────────────────────────────────
const mods = (n: { invisible?: string; readonly?: string; required?: string }) =>
  ({ invisible: n.invisible?.trim(), readonly: n.readonly?.trim(), required: n.required?.trim() });

function formNodeXml(app: OdooApp, model: OdooModel, n: FormNode): El[] {
  switch (n.kind) {
    case "field": {
      const f = fieldById(model, n.fieldId);
      if (!f) return [];
      return gated(app, f, el("field", { name: f.name, string: n.string, widget: n.widget, placeholder: n.placeholder, nolabel: n.nolabel ? "1" : "", ...mods(n) }));
    }
    case "group": return [el("group", { string: n.string, invisible: n.invisible.trim() }, n.children.flatMap((c) => formNodeXml(app, model, c)))];
    case "notebook": return [el("notebook", {}, n.pages.map((p) => el("page", { string: p.string || "Page", name: slug(p.string || p.id), invisible: p.invisible.trim() },
      p.children.flatMap((c) => formNodeXml(app, model, c)))))];
    case "separator": return [el("separator", { string: n.string })];
  }
}

/** Field names a view's modifiers read, minus the ones the view shows: those must be added invisibly. */
function missingFields(model: OdooModel, exprs: string[], shown: Set<string>): string[] {
  const names = new Set(exprs.flatMap((e) => expressionNames(e)));
  return model.fields.map((f) => f.name).filter((n) => names.has(n) && !shown.has(n));
}

function formXml(app: OdooApp, model: OdooModel, arch: FormArch): El {
  const status = fieldById(model, arch.statusbarFieldId), title = fieldById(model, arch.titleFieldId);
  // A button that sets a field only some roles may change shows only to them: the server would refuse anyone else.
  const buttonGroups = (b: ButtonNode) => { const f = b.setField ? fieldById(model, b.setField.fieldId) : undefined; return f ? fieldGroups(app, f).editable : ""; };
  const header: El[] = arch.buttons.map((b) => el("button", { name: b.method, type: "object", string: b.string, class: b.primary ? "btn-primary" : "btn-secondary",
    invisible: b.invisible.trim(), confirm: b.confirm, groups: buttonGroups(b) }));
  // Not clickable: the header buttons are the only way to move between states, so approval steps can't be skipped.
  if (status) header.push(el("field", { name: status.name, widget: "statusbar" }));
  const sheet: El[] = [];
  const smart = arch.smartButtons.map((sb) => ({ sb, f: fieldById(model, sb.fieldId) })).filter(({ f }) => f && (f.ttype === "one2many" || f.ttype === "many2many"));
  if (smart.length) sheet.push(el("div", { class: "oe_button_box", name: "button_box" }, smart.map(({ sb, f }) =>
    el("button", { name: smartMethod(f!), type: "object", class: "oe_stat_button", icon: sb.icon || "fa-list" },
      [el("field", { name: smartCountField(f!), widget: "statinfo", string: sb.string || f!.string || titleCase(f!.name) })]))));
  if (title) sheet.push(el("div", { class: "oe_title" }, [el("h1", {}, gated(app, title, el("field", { name: title.name, placeholder: title.string || titleCase(title.name) })))]));
  sheet.push(...arch.body.flatMap((n) => formNodeXml(app, model, n)));
  const nodes = formFieldNodes(arch.body);
  const shown = new Set([...nodes.map((n) => fieldById(model, n.fieldId)?.name), status?.name, title?.name].filter((n): n is string => !!n));
  const exprs = [...nodes.flatMap((n) => [n.invisible, n.readonly, n.required]), ...arch.buttons.map((b) => b.invisible), ...groupExprs(arch.body)];
  for (const name of missingFields(model, exprs, shown)) sheet.push(el("field", { name, invisible: "1" }));
  const children: El[] = [];
  if (header.length) children.push(el("header", {}, header));
  children.push(el("sheet", {}, sheet));
  if (model.chatter) children.push(app.odooVersion === "17.0"
    ? el("div", { class: "oe_chatter" }, [el("field", { name: "message_follower_ids" }), el("field", { name: "activity_ids" }), el("field", { name: "message_ids" })])
    : el("chatter"));
  return el("form", { string: model.description }, children);
}
const groupExprs = (body: FormNode[]): string[] => body.flatMap((n) => n.kind === "group" ? [n.invisible, ...groupExprs(n.children)]
  : n.kind === "notebook" ? n.pages.flatMap((p) => [p.invisible, ...groupExprs(p.children)]) : []);

function listXml(app: OdooApp, model: OdooModel, arch: ListArch): El {
  const attrs: Attrs = { string: model.description, editable: arch.editable };
  for (const d of DECORATIONS) attrs[`decoration-${d}`] = arch.decorations[d]?.trim();
  const cols = arch.columns.map((c) => ({ c, f: fieldById(model, c.fieldId) })).filter(({ f }) => !!f);
  const children = cols.flatMap(({ c, f }) => gated(app, f!, el("field", { name: f!.name, string: c.string, widget: c.widget, optional: c.optional,
    sum: c.sum ? "Total" : "", ...mods(c) })));
  const shown = new Set(cols.map(({ f }) => f!.name));
  const exprs = [...cols.flatMap(({ c }) => [c.invisible, c.readonly, c.required]), ...Object.values(arch.decorations).map((e) => e ?? "")];
  for (const name of missingFields(model, exprs, shown)) children.push(el("field", { name, column_invisible: "1" }));
  return el(listTag(app), attrs, children);
}

const fieldsOf = (model: OdooModel, ids: string[]) => ids.map((id) => fieldById(model, id)).filter((f): f is OdooField => !!f);
const label = (f: OdooField) => f.string || titleCase(f.name);

/** The model's own search view, or the one vdoo derives from the list when it has none. */
function searchXml(model: OdooModel, arch: SearchArch | undefined, list: ListArch | undefined): El {
  const a = arch ?? defaultSearch(model, list);
  const names = new Set<string>();
  const unique = (base: string) => { let n = base, i = 1; while (names.has(n)) n = `${base}_${++i}`; names.add(n); return n; };
  const filters: El[] = [];
  for (const f of a.filters) {
    if (f.kind === "date") {
      const field = fieldById(model, f.dateFieldId);
      if (field) filters.push(el("filter", { name: unique(`filter_${field.name}`), string: f.label || label(field), date: field.name }));
    } else {
      const domain = conditionToDomain(f.expr, model.fields);
      if (domain) filters.push(el("filter", { name: unique(`filter_${slug(f.label)}`), string: f.label, domain }));
    }
  }
  // Each filter in a group of its own, so choosing several narrows the results (filters in one group are or-ed).
  const separated = filters.flatMap((f, i) => (i ? [el("separator"), f] : [f]));
  const groupBy = fieldsOf(model, a.groupByFieldIds);
  return el("search", { string: model.description }, [
    ...fieldsOf(model, a.fieldIds).map((f) => el("field", { name: f.name })),
    ...separated, ...(filters.length && groupBy.length ? [el("separator")] : []),
    ...groupBy.map((f) => el("filter", { name: unique(`groupby_${f.name}`), string: label(f), context: `{'group_by': '${f.name}'}` })),
  ]);
}

function kanbanXml(model: OdooModel, arch: KanbanArch): El {
  const field = (id: string) => fieldById(model, id);
  const group = field(arch.groupByFieldId), title = field(arch.titleFieldId), tags = field(arch.tagsFieldId);
  const avatar = field(arch.avatarFieldId), priority = field(arch.priorityFieldId);
  const lines = arch.cardFields.map((c) => ({ c, f: field(c.fieldId) })).filter(({ f }) => !!f);
  // A monetary field needs its currency loaded on the record.
  const currencies = [...new Set(lines.filter(({ f }) => f!.ttype === "monetary").map(({ f }) => f!.currencyField || "currency_id"))]
    .filter((n) => model.fields.some((f) => f.name === n));
  const card: El[] = [
    ...(title ? [el("field", { name: title.name, class: "fw-bold fs-5" })] : []),
    ...lines.map(({ c, f }) => el("field", { name: f!.name, widget: c.widget })),
    ...(tags ? [el("field", { name: tags.name, widget: "many2many_tags" })] : []),
  ];
  const footer = [...(priority ? [el("field", { name: priority.name, widget: "priority" })] : []),
    ...(avatar ? [el("field", { name: avatar.name, widget: "many2one_avatar_user", class: "ms-auto" })] : [])];
  if (footer.length) card.push(el("footer", {}, footer));
  return el("kanban", { string: model.description, default_group_by: group?.name, quick_create: arch.quickCreate ? undefined : "false", sample: "1" }, [
    ...currencies.map((name) => el("field", { name })),
    el("templates", {}, [el("t", { "t-name": "card" }, card)]),
  ]);
}

function calendarXml(model: OdooModel, arch: CalendarArch): El {
  const name = (id: string) => fieldById(model, id)?.name;
  return el("calendar", { string: model.description, date_start: name(arch.dateStartFieldId), date_stop: name(arch.dateStopFieldId),
    all_day: name(arch.allDayFieldId), color: name(arch.colorFieldId), mode: arch.mode, quick_create: arch.quickCreate ? undefined : "0" },
  fieldsOf(model, arch.popoverFieldIds).map((f) => el("field", { name: f.name })));
}

function pivotXml(model: OdooModel, arch: PivotArch): El {
  return el("pivot", { string: model.description, sample: "1" }, [
    ...fieldsOf(model, arch.rowFieldIds).map((f) => el("field", { name: f.name, type: "row" })),
    ...fieldsOf(model, arch.colFieldIds).map((f) => el("field", { name: f.name, type: "col" })),
    ...fieldsOf(model, arch.measureFieldIds).map((f) => el("field", { name: f.name, type: "measure" })),
  ]);
}

function graphXml(model: OdooModel, arch: GraphArch): El {
  const measure = fieldById(model, arch.measureFieldId);
  return el("graph", { string: model.description, type: arch.chart, stacked: arch.chart === "pie" ? undefined : arch.stacked ? "1" : "0", sample: "1" }, [
    ...fieldsOf(model, arch.groupFieldIds).map((f) => el("field", { name: f.name })),
    ...(measure ? [el("field", { name: measure.name, type: "measure" })] : []),
  ]);
}

function viewRecord(model: OdooModel, kind: string, arch: El): El {
  const table = tableName(model.name);
  return el("record", { id: `${table}_view_${kind === "tree" ? "list" : kind}`, model: "ir.ui.view" }, [
    el("field", { name: "name" }, [`${model.name}.${kind === "tree" ? "list" : kind}`]),
    el("field", { name: "model" }, [model.name]),
    el("field", { name: "arch", type: "xml" }, [arch]),
  ]);
}

/** The arch of one view; the search view is written separately, since every model gets one. */
function viewArch(app: OdooApp, model: OdooModel, v: OdooView): El | null {
  switch (v.type) {
    case "list": return listXml(app, model, v.arch);
    case "form": return formXml(app, model, v.arch);
    case "kanban": return kanbanXml(model, v.arch);
    case "calendar": return fieldById(model, v.arch.dateStartFieldId) ? calendarXml(model, v.arch) : null;
    case "pivot": return pivotXml(model, v.arch);
    case "graph": return graphXml(model, v.arch);
    case "search": return null;
  }
}

/** The model's views in a fixed order (list, form, kanban, calendar, pivot, graph, search), so the output is stable. */
const VIEW_ORDER = ["list", "form", ...VIEW_TYPES.map((t) => t.type).filter((t) => t !== "list" && t !== "form")];

function viewsXml(app: OdooApp, model: OdooModel): string | null {
  const ofModel = app.views.filter((v) => v.modelId === model.id).sort((a, b) => VIEW_ORDER.indexOf(a.type) - VIEW_ORDER.indexOf(b.type));
  if (!ofModel.some((v) => v.type !== "search")) return null;
  const records: El[] = [];
  for (const v of ofModel) {
    const arch = viewArch(app, model, v);
    if (arch) records.push(viewRecord(model, v.type === "list" ? listTag(app) : v.type, arch));
  }
  const search = ofModel.find((v): v is Extract<OdooView, { type: "search" }> => v.type === "search");
  const list = ofModel.find((v): v is Extract<OdooView, { type: "list" }> => v.type === "list");
  records.push(viewRecord(model, "search", searchXml(model, search?.arch, list?.arch)));
  return xmlFile(records);
}

function menusXml(app: OdooApp): string | null {
  const ids = xmlIds(app);
  // With roles, the app's top menus show only to them (and the administrator, through the groups it gets).
  const roleGroups = rolesOf(app).length ? [...roleXmlIds(app).values()].join(",") : undefined;
  const records: El[] = [];
  for (const a of app.actions) {
    const model = modelById(app, a.modelId);
    if (!model) continue;
    const children: El[] = [el("field", { name: "name" }, [a.name || model.description]), el("field", { name: "res_model" }, [model.name]),
      el("field", { name: "view_mode" }, [a.viewModes.map((m) => viewMode(app, m)).join(",") || viewMode(app, "list")])];
    if (a.domain.trim()) children.push(el("field", { name: "domain" }, [a.domain.trim()]));
    if (a.context.trim()) children.push(el("field", { name: "context" }, [a.context.trim()]));
    children.push(el("field", { name: "help", type: "html" }, [el("p", { class: "o_view_nocontent_smiling_face" }, [`Create the first ${(model.description || "record").toLowerCase()}`])]));
    records.push(el("record", { id: ids.actions.get(a.id)!, model: "ir.actions.act_window" }, children));
  }
  for (const m of orderedMenus(app)) {
    const action = m.actionId ? ids.actions.get(m.actionId) : undefined;
    records.push(el("menuitem", { id: ids.menus.get(m.id)!, name: m.name, parent: m.parentId ? ids.menus.get(m.parentId) : undefined,
      action, sequence: String(m.sequence), groups: m.parentId ? undefined : roleGroups }));
  }
  return records.length ? xmlFile(records) : null;
}

/**
 * The XML id of each role's group: the existing group's id (base.group_user), or group_<name> for a group the addon
 * defines. The import reads these back, so keep them in step with importOdoo.ts.
 */
export function roleXmlIds(app: OdooApp): Map<string, string> {
  const ids = new Map<string, string>(), used = new Set<string>();
  for (const r of rolesOf(app)) {
    if (r.ref.trim()) { ids.set(r.id, r.ref.trim()); continue; }
    const base = r.xmlId?.trim() || `group_${slug(r.name || "role")}`;
    let id = base, n = 1;
    while (used.has(id)) id = `${base}_${++n}`;
    used.add(id); ids.set(r.id, id);
  }
  return ids;
}

/** The XML id of the privilege that holds the addon's groups (Odoo 19 shows them together on the user form). */
export const privilegeXmlId = (app: OdooApp) => `res_groups_privilege_${slug(app.technicalName)}`;

/** The groups the addon defines for its roles, under one privilege named after the app. Null when it defines none. */
function securityXml(app: OdooApp): string | null {
  const ids = roleXmlIds(app);
  const own = rolesOf(app).filter((r) => !r.ref.trim());
  if (!own.length) return null;
  const records: El[] = [el("record", { id: privilegeXmlId(app), model: "res.groups.privilege" }, [el("field", { name: "name" }, [app.name || app.technicalName])])];
  own.forEach((r, i) => {
    const implied = ["base.group_user", ...r.implies.map((x) => ids.get(x)).filter((x): x is string => !!x)];
    records.push(el("record", { id: ids.get(r.id)!, model: "res.groups" }, [
      el("field", { name: "name" }, [r.name || "Role"]),
      el("field", { name: "sequence" }, [String(10 * (i + 1))]),
      el("field", { name: "privilege_id", ref: privilegeXmlId(app) }),
      el("field", { name: "implied_ids", eval: `[${[...new Set(implied)].map((x) => `(4, ref('${x}'))`).join(", ")}]` }),
      ...(r.admin ? [el("field", { name: "user_ids", eval: "[(4, ref('base.user_root')), (4, ref('base.user_admin'))]" })] : []),
    ]));
  });
  return xmlFile(records);
}

/** The short key of a role's group in access and rule ids: group_manager → manager, base.group_portal → portal. */
export const roleKey = (group: string) => slug(group.replace(/^base\./, "").replace(/^[a-z0-9_]+\.(?=group_)/, "").replace(/^group_/, ""));
/** The domain of an "own records" rule (the records the user created), and of an "all records" one. Keep in step with importSecurity.ts. */
export const OWN_DOMAIN = "[('create_uid', '=', user.id)]";
export const ALL_DOMAIN = "[(1, '=', 1)]";

/**
 * Record rules for models that limit a role to its users' own records. Odoo joins the rules of a user's groups with
 * "or", so once one group is limited, every role that may see everything needs an "all records" rule of its own, and
 * so do Odoo's settings administrators: otherwise a manager who is also a user would be limited too.
 */
function rulesXml(app: OdooApp): string | null {
  const ids = roleXmlIds(app), records: El[] = [];
  const rule = (m: OdooModel, group: string, own: boolean) => {
    const t = tableName(m.name);
    records.push(el("record", { id: `rule_${t}_${roleKey(group)}_${own ? "own" : "all"}`, model: "ir.rule" }, [
      el("field", { name: "name" }, [`${m.description || m.name}: ${own ? "own records" : "all records"} (${roleKey(group)})`]),
      el("field", { name: "model_id", ref: `model_${t}` }),
      el("field", { name: "domain_force" }, [own ? OWN_DOMAIN : ALL_DOMAIN]),
      el("field", { name: "groups", eval: `[(4, ref('${group}'))]` }),
    ]));
  };
  for (const m of app.models.filter((x) => hasOwnRules(app, x)).sort((a, b) => a.name.localeCompare(b.name))) {
    const groups = new Set<string>();
    for (const r of rolesOf(app)) {
      const a = accessOf(m, r.id), group = ids.get(r.id)!;
      if (!a.read || groups.has(group)) continue;
      groups.add(group); rule(m, group, !!a.own);
    }
    if (!groups.has("base.group_system")) rule(m, "base.group_system", false);
  }
  return records.length ? xmlFile(records) : null;
}

/** One line per model and role that may do something; without roles, every internal user may do everything. */
function accessCsv(app: OdooApp): string {
  const rows = ["id,name,model_id:id,group_id:id,perm_read,perm_write,perm_create,perm_unlink"];
  const roles = rolesOf(app), ids = roleXmlIds(app);
  const bit = (b: boolean) => (b ? "1" : "0");
  for (const m of app.models.filter((x) => !x.extend)) {
    const t = tableName(m.name);
    if (!roles.length) { rows.push(`access_${t}_user,${m.name}.user,model_${t},base.group_user,1,1,1,1`); continue; }
    for (const r of roles) {
      const a = accessOf(m, r.id), group = ids.get(r.id)!;
      if (!a.read && !a.write && !a.create && !a.unlink) continue;
      const key = roleKey(group);
      rows.push(`access_${t}_${key},${m.name}.${key},model_${t},${group},${bit(a.read)},${bit(a.write)},${bit(a.create)},${bit(a.unlink)}`);
    }
  }
  return rows.join("\n") + "\n";
}

function manifest(app: OdooApp, data: string[]): string {
  const version = app.version.startsWith(app.odooVersion) ? app.version : `${app.odooVersion}.${app.version || "1.0"}`;
  const lines = [
    `    "name": ${py(app.name)},`, ...(app.summary ? [`    "summary": ${py(app.summary)},`] : []), `    "version": ${py(version)},`,
    `    "category": ${py(app.category || "Custom")},`, ...(app.author ? [`    "author": ${py(app.author)},`] : []), `    "license": ${py(app.license || "LGPL-3")},`,
    `    "depends": [${dependencies(app).map(py).join(", ")}],`, '    "data": [', ...data.map((d) => `        ${py(d)},`), "    ],",
    `    "application": ${app.menus.some((m) => m.parentId === null) ? "True" : "False"},`, '    "installable": True,',
  ];
  return `{\n${lines.join("\n")}\n}\n`;
}

/** Every file of the addon, with paths relative to the addon folder. */
export function generateAddon(app: OdooApp): AddonFile[] {
  const files: AddonFile[] = [];
  const data: string[] = [];
  const models = app.models.slice().sort((a, b) => a.name.localeCompare(b.name));
  // The groups go first: the access rules and the menus refer to them.
  const security = securityXml(app);
  if (security) { files.push({ path: "security/security.xml", content: security }); data.push("security/security.xml"); }
  if (models.some((m) => !m.extend)) { files.push({ path: "security/ir.model.access.csv", content: accessCsv(app) }); data.push("security/ir.model.access.csv"); }
  const rules = rulesXml(app);
  if (rules) { files.push({ path: "security/rules.xml", content: rules }); data.push("security/rules.xml"); }
  for (const m of models) {
    if (m.extend) continue;
    const xml = viewsXml(app, m);
    if (xml) { const path = `views/${tableName(m.name)}_views.xml`; files.push({ path, content: xml }); data.push(path); }
  }
  const menus = menusXml(app);
  if (menus) { files.push({ path: "views/menus.xml", content: menus }); data.push("views/menus.xml"); }
  const pyFiles = models.map((m) => ({ path: `models/${tableName(m.name)}.py`, content: modelPy(app, m) }));
  return [
    { path: "__manifest__.py", content: manifest(app, data) },
    { path: "__init__.py", content: models.length ? "from . import models\n" : "" },
    ...(models.length ? [{ path: "models/__init__.py", content: models.map((m) => `from . import ${tableName(m.name)}\n`).join("") }] : []),
    ...pyFiles,
    ...files,
  ];
}
