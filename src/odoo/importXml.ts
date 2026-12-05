// Reads an addon's XML data files into views, window actions and menus that Studio can edit: `ir.ui.view` records
// (form, list/tree, kanban, calendar, pivot, graph, search), `ir.actions.act_window` records and `<menuitem>`s.
// The result names models and fields the way the XML does (like a .vdooview file); joinViews() resolves them against
// the module's models. What Studio can't edit (inherited views, smart buttons, QWeb, `attrs` from Odoo 16) is left
// out with a warning, so an import never fails on a real addon.
import { domainToCondition } from "./conditions";
import { MAIL_FIELDS, type ViewsPart } from "./viewFile";
import { expressionNames } from "./studioModel";
import { type ImportWarning } from "./importPython";
import { isViewMode, newId } from "./studioModel";
import { parsePy, pyDict, pyStr } from "./pyLiteral";

type Raw = Record<string, unknown>;

const kids = (el: Element) => [...el.children];
const attr = (el: Element, name: string) => el.getAttribute(name) ?? "";
const classes = (el: Element) => attr(el, "class").split(/\s+/);
const truthy = (v: string) => /^(1|true)$/i.test(v.trim());
const falsy = (v: string) => /^(0|false)$/i.test(v.trim());
/** A modifier as Studio keeps it: "" for never, "True" for always, else the Odoo 17+ expression. */
const modifier = (v: string) => (!v.trim() || falsy(v) ? "" : truthy(v) ? "True" : v.trim());
const text = (el: Element | undefined) => el?.textContent?.trim() ?? "";
/**
 * The read-only copy of a field only some roles may change: groups="!a,!b" (generateAddon.ts gated). Its editable twin
 * carries the field; the access itself is read from the Python.
 */
const readOnlyTwin = (el: Element) => { const g = attr(el, "groups").split(",").map((x) => x.trim()).filter(Boolean); return g.length > 0 && g.every((x) => x.startsWith("!")); };

/** What one file adds, with XML ids kept so menus and actions in other files can find them. */
interface FileResult { views: Raw[]; actions: { xmlId: string; action: Raw }[]; menus: { xmlId: string; parent: string; action: string; menu: Raw }[] }

class Reader {
  warned = new Set<string>();
  constructor(private file: string, private warnings: ImportWarning[]) {}
  warn(message: string) { if (!this.warned.has(message)) { this.warned.add(message); this.warnings.push({ file: this.file, message }); } }

  mods(el: Element) {
    if (el.hasAttribute("attrs") || el.hasAttribute("states"))
      this.warn("Some elements use attrs or states (Odoo 16 and older). Those conditions were left out; set them again in Studio.");
    return { invisible: modifier(attr(el, "invisible")), readonly: modifier(attr(el, "readonly")), required: modifier(attr(el, "required")) };
  }

  // ── Form ───────────────────────────────────────────────────────────────────────────────
  form(root: Element, model: string): Raw {
    const arch: Raw & { buttons: Raw[]; body: Raw[] } = { statusbarFieldId: "", titleFieldId: "", buttons: [], smartButtons: [], body: [] };
    const header = kids(root).find((e) => e.tagName === "header");
    for (const el of header ? kids(header) : []) {
      if (el.tagName === "field" && attr(el, "widget") === "statusbar" && !arch.statusbarFieldId) arch.statusbarFieldId = attr(el, "name");
      else if (el.tagName === "button") {
        if (attr(el, "type") === "action" || attr(el, "name").startsWith("%(")) { this.warn(`${model}: header buttons that open an action were left out.`); continue; }
        if (!attr(el, "name")) continue;
        arch.buttons.push({ id: newId(), string: attr(el, "string") || text(el) || attr(el, "name"), method: attr(el, "name"),
          primary: classes(el).some((c) => c === "oe_highlight" || c === "btn-primary"), invisible: modifier(attr(el, "invisible")),
          confirm: attr(el, "confirm"), setField: null });
      }
    }
    const sheet = kids(root).find((e) => e.tagName === "sheet") ?? root;
    arch.body = this.formNodes(kids(sheet).filter((e) => e.tagName !== "header"), arch, model);
    return arch;
  }

  formNodes(els: Element[], arch: Raw, model: string): Raw[] {
    return els.flatMap((el): Raw[] => {
      const tag = el.tagName;
      if (tag === "field") {
        const m = this.mods(el);
        // invisible="1" marks a helper field a condition reads (Studio adds those itself); invisible="True" is a placed field.
        if (attr(el, "invisible").trim() === "1" || !attr(el, "name") || readOnlyTwin(el)) return [];
        return [{ id: newId(), kind: "field", fieldId: attr(el, "name"), string: attr(el, "string"), widget: attr(el, "widget"),
          placeholder: attr(el, "placeholder"), nolabel: truthy(attr(el, "nolabel")), ...m }];
      }
      if (tag === "group") return [{ id: newId(), kind: "group", string: attr(el, "string"), invisible: modifier(attr(el, "invisible")),
        children: this.formNodes(kids(el), arch, model) }];
      if (tag === "notebook") return [{ id: newId(), kind: "notebook", pages: kids(el).filter((p) => p.tagName === "page").map((p) => ({
        id: newId(), kind: "page", string: attr(p, "string") || "Page", invisible: modifier(attr(p, "invisible")), children: this.formNodes(kids(p), arch, model) })) }];
      if (tag === "separator") return [{ id: newId(), kind: "separator", string: attr(el, "string") }];
      if (tag === "div" && (classes(el).includes("oe_button_box") || attr(el, "name") === "button_box")) {
        // A smart button that counts records (a statinfo field) can be Studio's; importOdooFiles matches it to its one2many.
        for (const b of kids(el).filter((x) => x.tagName === "button")) {
          const count = [...b.querySelectorAll("field")].find((f) => attr(f, "widget") === "statinfo");
          if (count && attr(b, "type") === "object") (arch.smartButtons as Raw[]).push({ id: newId(), string: attr(count, "string") || attr(b, "string"),
            icon: attr(b, "icon") || "fa-list", countField: attr(count, "name"), method: attr(b, "name") });
          else this.warn(`${model}: smart buttons that don't count records were left out.`);
        }
        return [];
      }
      if (tag === "div" && classes(el).includes("oe_title")) {
        const fields = [...el.querySelectorAll("field")].filter((f) => !readOnlyTwin(f));
        const title = fields.find((f) => f.closest("h1, h2")) ?? fields[0];
        if (title && !arch.titleFieldId) arch.titleFieldId = attr(title, "name");
        return this.formNodes(fields.filter((f) => f !== title), arch, model);
      }
      if (tag === "chatter" || (tag === "div" && classes(el).includes("oe_chatter"))) return [];
      if (tag === "widget" || tag === "button" || tag === "label" || tag === "xpath") return [];
      // Layout Studio doesn't draw (div, span, h1…): its fields are kept in place.
      return this.formNodes(kids(el), arch, model);
    });
  }

  // ── List ───────────────────────────────────────────────────────────────────────────────
  list(root: Element): Raw {
    const decorations: Raw = {};
    for (const a of [...root.attributes]) { const m = /^decoration-(\w+)$/.exec(a.name); if (m) decorations[m[1]] = a.value; }
    const editable = attr(root, "editable");
    const columns = kids(root).filter((e) => e.tagName === "field" && attr(e, "name")).flatMap((el): Raw[] => {
      if (truthy(attr(el, "column_invisible")) || readOnlyTwin(el)) return [];
      const optional = attr(el, "optional");
      return [{ id: newId(), fieldId: attr(el, "name"), string: attr(el, "string"), widget: attr(el, "widget"),
        optional: optional === "show" || optional === "hide" ? optional : "", sum: !!attr(el, "sum"), ...this.mods(el) }];
    });
    return { editable: editable === "top" || editable === "bottom" ? editable : "", columns, decorations };
  }

  // ── Kanban ─────────────────────────────────────────────────────────────────────────────
  kanban(root: Element): Raw {
    const templates = kids(root).find((e) => e.tagName === "templates");
    const fields = [...(templates ?? root).querySelectorAll("field")].filter((f) => attr(f, "name"));
    const arch = { groupByFieldId: attr(root, "default_group_by"), expandGroups: false, titleFieldId: "", cardFields: [] as Raw[],
      tagsFieldId: "", avatarFieldId: "", priorityFieldId: "", quickCreate: !falsy(attr(root, "quick_create")) };
    const title = fields.find((f) => f.closest("strong, h1, h2, h3, h4, h5") || /fw-bold|o_kanban_record_title|card_title/.test(attr(f, "class")))
      ?? fields.find((f) => attr(f, "name") === "name");
    if (title) arch.titleFieldId = attr(title, "name");
    const seen = new Set([arch.titleFieldId]);
    for (const f of fields) {
      const name = attr(f, "name"), widget = attr(f, "widget");
      if (seen.has(name) || truthy(attr(f, "invisible"))) continue;
      seen.add(name);
      if (widget === "many2many_tags" && !arch.tagsFieldId) arch.tagsFieldId = name;
      else if (widget === "priority" && !arch.priorityFieldId) arch.priorityFieldId = name;
      else if (/^many2one_avatar/.test(widget) && !arch.avatarFieldId) arch.avatarFieldId = name;
      else arch.cardFields.push({ id: newId(), fieldId: name, widget });
    }
    return arch;
  }

  calendar(root: Element): Raw {
    const mode = attr(root, "mode");
    return { dateStartFieldId: attr(root, "date_start"), dateStopFieldId: attr(root, "date_stop"), allDayFieldId: attr(root, "all_day"),
      colorFieldId: attr(root, "color"), mode: ["day", "week", "month", "year"].includes(mode) ? mode : "month",
      quickCreate: !falsy(attr(root, "quick_create")), popoverFieldIds: kids(root).filter((e) => e.tagName === "field" && !truthy(attr(e, "invisible"))).map((e) => attr(e, "name")) };
  }

  pivot(root: Element): Raw {
    const fields = kids(root).filter((e) => e.tagName === "field");
    const of = (type: string) => fields.filter((e) => (attr(e, "type") || "row") === type && !truthy(attr(e, "invisible"))).map((e) => attr(e, "name"));
    return { rowFieldIds: of("row"), colFieldIds: of("col"), measureFieldIds: of("measure") };
  }

  graph(root: Element): Raw {
    const fields = kids(root).filter((e) => e.tagName === "field" && !truthy(attr(e, "invisible")));
    const chart = attr(root, "type");
    return { chart: ["bar", "line", "pie"].includes(chart) ? chart : "bar", stacked: !falsy(attr(root, "stacked")),
      groupFieldIds: fields.filter((e) => attr(e, "type") !== "measure").map((e) => attr(e, "name")),
      measureFieldId: attr(fields.find((e) => attr(e, "type") === "measure") ?? root, "name") };
  }

  // ── Search ─────────────────────────────────────────────────────────────────────────────
  search(root: Element, model: string): Raw {
    const arch = { fieldIds: [] as string[], filters: [] as Raw[], groupByFieldIds: [] as string[] };
    const walk = (els: Element[]) => {
      for (const el of els) {
        if (el.tagName === "group") { walk(kids(el)); continue; }
        if (el.tagName === "searchpanel") { this.warn(`${model}: the search panel was left out.`); continue; }
        if (el.tagName === "field" && attr(el, "name")) { arch.fieldIds.push(attr(el, "name")); continue; }
        if (el.tagName !== "filter") continue;
        const label = attr(el, "string") || attr(el, "name") || "Filter";
        const groupBy = pyStr(pyDict(parsePy(attr(el, "context"))).get("group_by"));
        if (groupBy) { arch.groupByFieldIds.push(groupBy.split(":")[0]); continue; }
        if (attr(el, "date")) { arch.filters.push({ id: newId(), label, kind: "date", expr: "", dateFieldId: attr(el, "date") }); continue; }
        const domain = attr(el, "domain");
        const expr = domain ? domainToCondition(domain) : null;
        if (expr && expressionNames(expr).some((n) => MAIL_FIELDS.has(n))) continue; // activity and message filters come with the chatter
        if (expr) arch.filters.push({ id: newId(), label, kind: "condition", expr, dateFieldId: "" });
        else if (domain) this.warn(`${model}: the filter "${label}" uses a domain vdoo can't edit (${domain.length > 60 ? domain.slice(0, 60) + "…" : domain}), so it was left out.`);
      }
    };
    walk(kids(root));
    return arch;
  }

  view(record: Element, fields: Map<string, Element>): Raw | null {
    const id = attr(record, "id");
    if (fields.has("inherit_id")) { this.warn(`Inherited views (such as ${id}) change another module's view, which vdoo doesn't design yet, so they were left out.`); return null; }
    const model = text(fields.get("model"));
    const root = fields.get("arch") ? kids(fields.get("arch")!)[0] : undefined;
    if (!root) return null;
    const tag = root.tagName === "tree" ? "list" : root.tagName;
    if (!model) { this.warn(`The view ${id} has no model, so it was left out.`); return null; }
    const arch = tag === "form" ? this.form(root, model) : tag === "list" ? this.list(root) : tag === "kanban" ? this.kanban(root)
      : tag === "calendar" ? this.calendar(root) : tag === "pivot" ? this.pivot(root) : tag === "graph" ? this.graph(root)
        : tag === "search" ? this.search(root, model) : null;
    if (!arch) { this.warn(`${model}: ${tag} views aren't designed in vdoo yet, so the view ${id} was left out.`); return null; }
    return { id: newId(), model, type: tag, arch };
  }
}

const recordFields = (record: Element) => new Map(kids(record).filter((e) => e.tagName === "field").map((e) => [attr(e, "name"), e] as const));

function readFile(xml: string, file: string, warnings: ImportWarning[]): FileResult {
  const out: FileResult = { views: [], actions: [], menus: [] };
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const error = doc.getElementsByTagName("parsererror")[0];
  if (error) { warnings.push({ file, message: `This isn't well-formed XML, so it was skipped: ${text(error).split("\n")[0]}` }); return out; }
  const reader = new Reader(file, warnings);
  for (const record of [...doc.getElementsByTagName("record")]) {
    const model = attr(record, "model"), fields = recordFields(record);
    if (model === "ir.ui.view") { const v = reader.view(record, fields); if (v) out.views.push(v); }
    else if (model === "ir.actions.act_window") {
      const modes = text(fields.get("view_mode")).split(",").map((m) => m.trim()).map((m) => (m === "tree" ? "list" : m)).filter(isViewMode);
      out.actions.push({ xmlId: attr(record, "id"), action: { id: newId(), name: text(fields.get("name")) || "Records", model: text(fields.get("res_model")),
        viewModes: modes.length ? [...new Set(modes)] : ["list", "form"], domain: text(fields.get("domain")), context: text(fields.get("context")) } });
    }
  }
  const menus = (parent: Element, parentId: string) => {
    for (const el of kids(parent)) {
      if (el.tagName === "menuitem") {
        const xmlId = attr(el, "id") || newId();
        out.menus.push({ xmlId, parent: attr(el, "parent") || parentId, action: attr(el, "action"),
          menu: { id: newId(), name: attr(el, "name"), sequence: Number(attr(el, "sequence")) || 10 } });
        menus(el, xmlId);
      } else menus(el, parentId);
    }
  };
  menus(doc.documentElement, "");
  return out;
}

/** The views, actions and menus of an addon's XML files, by name. Menus and actions refer to each other across files. */
export function importXml(files: { path: string; text: string }[], module = ""): ViewsPart & { warnings: ImportWarning[] } {
  const warnings: ImportWarning[] = [];
  const results = files.map((f) => readFile(f.text, f.path, warnings));
  // An XML id may be written with the module's name in front ("x_equipment.action_items").
  const local = (ref: string) => (module && ref.startsWith(`${module}.`) ? ref.slice(module.length + 1) : ref);
  // Ids may be defined with the module's name too (id="x_equipment.menu_root").
  const actionIds = new Map(results.flatMap((r) => r.actions.map((a) => [local(a.xmlId), a.action] as const)));
  const menuIds = new Map(results.flatMap((r) => r.menus.map((m) => [local(m.xmlId), m.menu.id as string] as const)));
  const outside = new Set<string>();
  const menus = results.flatMap((r) => r.menus.map(({ parent, action, menu }) => {
    const a = action ? actionIds.get(local(action)) : undefined;
    if (action && !a) outside.add(action);
    const parentId = parent ? menuIds.get(local(parent)) ?? null : null;
    if (parent && !parentId) warnings.push({ file: "menus", message: `The menu "${menu.name || action}" sits under ${parent}, which belongs to another module, so it became a top menu.` });
    // An action of another module stays as its XML id, which joinViews treats like a left-out action.
    return { ...menu, name: (menu.name as string) || (a?.name as string) || "Menu", parentId, actionId: (a?.id as string) ?? (action || null) };
  }));
  if (outside.size) warnings.push({ file: "menus", message: `Some menus open actions from other modules or reports (${[...outside].slice(0, 3).join(", ")}…); they were kept without an action.` });
  return { views: results.flatMap((r) => r.views), actions: results.flatMap((r) => r.actions.map((a) => a.action)), menus, warnings };
}
