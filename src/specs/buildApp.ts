// Turns the specs into an Odoo app that Studio opens: entities become models, lookups and master-detail pairs become
// relational fields, statuses become a status bar with buttons, and screens become views, actions and menus.
// Pure: the same specs give the same app (ids come from the specs), so building twice gives the same addon.
import {
  type OdooApp, type OdooField, type OdooMenu, type OdooModel, type OdooRole, type OdooView, type ViewMode, type WindowAction,
  FIELD_NAME, MAGIC_FIELDS, MODEL_NAME, VIEW_MODES, VIEW_TYPES, buttonNode, defaultView, humanize, isDate, isGroupable, isNumeric, isRelational, isViewMode, newField, slug, titleCase,
} from "../odoo/studioModel";
import {
  type AppSpec, type SpecEntity, type SpecField, entityById, fieldName, isNative, specAccessOf, specFieldAccessOf, accessEntities, nativeModel, selectionOf, specTechnicalName, statusKeys,
} from "./specModel";
import type { StepId } from "./questions";

/** Ids of the fields the builder adds, made from the specs' ids so they stay the same build after build (8 characters, no underscores). */
const derivedId = (prefix: string, ...ids: string[]) => (prefix + ids.map((id) => id.slice(0, Math.ceil(6 / ids.length))).join("")).slice(0, 8);
/** The id of the status field the builder adds to an entity with statuses, and of a lookup's link on an entity that uses it. */
export const statusFieldId = (e: SpecEntity) => derivedId("st", e.id);
export const lookupFieldId = (lookup: SpecEntity, user: SpecEntity) => derivedId("lk", lookup.id, user.id);
const UNCOUNTABLE = /(equipment|staff|software|hardware|information|inventory|data|feedback|furniture|stock|personnel|maintenance)$/i;
/** The plural of a name, in the name's own case: "Category" → "Categories", "CATEGORY" → "CATEGORIES". */
export const plural = (name: string) => {
  if (/s$/i.test(name) || UNCOUNTABLE.test(name)) return name;
  const upper = /[A-Z]$/.test(name) && name === name.toUpperCase();
  const end = /[^aeiou]y$/i.test(name) ? { cut: 1, add: "ies" } : /(x|z|ch|sh)$/i.test(name) ? { cut: 0, add: "es" } : { cut: 0, add: "s" };
  return name.slice(0, name.length - end.cut) + (upper ? end.add.toUpperCase() : end.add);
};
/** An entity's name as people read it in labels, menus and actions. */
const label = (name: string, fallback: string) => humanize(name) || fallback;

/** The entity lives in an Odoo model the specs name properly. */
const inOdoo = (e: SpecEntity) => isNative(e) && MODEL_NAME.test(e.nativeModel.trim());
/** The app writes a model for it: its own, or Odoo's with extra fields. */
const hasModel = (e: SpecEntity) => !(inOdoo(e) && e.match === "use");
/** The app writes views, an action and a menu for it. */
const hasViews = (e: SpecEntity) => !inOdoo(e);

/** The technical model name of every entity. */
export function modelNames(spec: AppSpec): Map<string, string> {
  const tech = specTechnicalName(spec);
  const names = new Map<string, string>(), used = new Set<string>();
  for (const e of spec.entities) {
    if (inOdoo(e)) { names.set(e.id, e.nativeModel.trim()); continue; }
    const base = MODEL_NAME.test(e.technicalName.trim()) ? e.technicalName.trim() : `${tech}.${slug(e.name || "record")}`;
    let name = base, n = 1;
    while (used.has(name)) name = `${base}_${++n}`;
    used.add(name); names.set(e.id, name);
  }
  return names;
}

const uniqueName = (fields: OdooField[], base: string) => { let name = base, n = 1; while (fields.some((f) => f.name === name)) name = `${base}_${++n}`; return name; };
/**
 * A field the user already typed that a lookup or master-detail link can be: the same name, and a link to the same model
 * or to none yet. The build fills in its target instead of adding a second field called <name>_2.
 */
const adoptable = (fields: OdooField[], name: string, ttypes: OdooField["ttype"][], comodel: string) =>
  fields.find((f) => f.name === name && ttypes.includes(f.ttype) && (!f.comodel.trim() || f.comodel === comodel));

/** Every model's fields as the app will have them: the entity's own, plus those that statuses, lookups and master-detail pairs add. */
export function buildFields(spec: AppSpec): Map<string, OdooField[]> {
  const names = modelNames(spec);
  const resolve = (target: string) => names.get(target) ?? target.trim();
  const out = new Map<string, OdooField[]>();
  const toField = (f: SpecField, taken: OdooField[]): OdooField => {
    const ttype = f.type, name = uniqueName(taken, fieldName(f));
    return newField({ id: f.id, name, string: humanize(f.label) || titleCase(name), ttype, required: f.required, ...(f.notes.trim() ? { note: f.notes.trim() } : {}),
      selection: ttype === "selection" ? selectionOf(f) : [], comodel: isRelational(ttype) ? resolve(f.target) : "",
      ondelete: ttype === "many2one" && f.required ? "restrict" : "set null", currencyField: ttype === "monetary" ? "currency_id" : "" });
  };
  for (const e of spec.entities) {
    if (!hasModel(e)) continue;
    const fields: OdooField[] = [];
    for (const f of e.fields) fields.push(toField(f, fields));
    if (!inOdoo(e)) {
      // Every record needs a name: a "name" field, else the first text field (as the model's record name), else one is added.
      if (!fields.some((f) => f.name === "name") && !fields.some((f) => f.ttype === "char"))
        fields.unshift(newField({ id: derivedId("nm", e.id), name: "name", string: "Name", required: true }));
      const states = statusKeys(e);
      if (states.length && !fields.some((f) => f.name === "state"))
        fields.push(newField({ id: statusFieldId(e), name: "state", string: "Status", ttype: "selection", selection: states, default: states[0][0], tracking: e.chatter }));
    }
    if (fields.some((f) => f.ttype === "monetary") && !fields.some((f) => f.name === "currency_id"))
      fields.push(newField({ id: derivedId("cu", e.id), name: "currency_id", string: "Currency", ttype: "many2one", comodel: "res.currency", default: "currency" }));
    out.set(e.id, fields);
  }
  // Lookups: a many2one (or many2many for several values) on each entity that uses them, unless it already has one.
  for (const l of spec.entities) {
    if (l.kind !== "lookup") continue;
    for (const userId of l.usedBy) {
      const fields = out.get(userId), user = entityById(spec, userId);
      if (!fields || !user || fields.some((f) => (f.ttype === "many2one" || f.ttype === "many2many") && f.comodel === names.get(l.id))) continue;
      const ttype = l.multiple ? "many2many" : "many2one", base = `${slug(l.name || "lookup")}_${l.multiple ? "ids" : "id"}`;
      const own = adoptable(fields, base, [ttype], names.get(l.id)!);
      if (own) { Object.assign(fields[fields.indexOf(own)], { ttype, comodel: names.get(l.id)!, selection: [] }); continue; }
      fields.push(newField({ id: lookupFieldId(l, user), name: uniqueName(fields, base),
        string: label(l.multiple ? plural(l.name) : l.name, "Lookup"), ttype, comodel: names.get(l.id)! }));
    }
  }
  // Master-detail: the detail points at its master (required), and the master lists its details.
  for (const r of spec.relations) {
    const master = entityById(spec, r.masterId), detail = entityById(spec, r.detailId);
    const detailFields = out.get(r.detailId);
    if (!master || !detail || !detailFields || master.id === detail.id) continue;
    const masterModel = names.get(master.id)!;
    const linkName = `${slug(master.name || "master")}_id`;
    let link = detailFields.find((f) => f.ttype === "many2one" && f.comodel === masterModel) ?? adoptable(detailFields, linkName, ["many2one"], masterModel);
    const ondelete = r.cascade ? "cascade" : "restrict";
    if (link) Object.assign(detailFields[detailFields.indexOf(link)], { ttype: "many2one", comodel: masterModel, selection: [], required: true, ondelete });
    else {
      link = newField({ id: derivedId("md", r.id), name: uniqueName(detailFields, linkName), string: label(master.name, "Master"),
        ttype: "many2one", comodel: masterModel, required: true, ondelete });
      detailFields.unshift(link);
    }
    const masterFields = out.get(master.id);
    if (masterFields && !masterFields.some((f) => f.ttype === "one2many" && f.comodel === names.get(detail.id) && f.inverseName === link!.name))
      masterFields.push(newField({ id: derivedId("ml", r.id), name: uniqueName(masterFields, r.name && FIELD_NAME.test(r.name) ? r.name : `${slug(detail.name || "line")}_ids`),
        string: r.label.trim() || label(plural(detail.name || "Lines"), "Lines"), ttype: "one2many", comodel: names.get(detail.id)!, inverseName: link.name }));
  }
  return out;
}

/** The app's roles: a custom role is a new group of the module (the administrator gets it); a built-in one is Odoo's group. */
export const appRoles = (spec: AppSpec): OdooRole[] => spec.roles.map((r) => ({
  id: r.id, name: r.name.trim() || "Role", ref: r.builtin ? r.ref.trim() : "", implies: [], admin: !r.builtin,
}));

/**
 * Who may see and who may change a field, from the specs' field limits: the roles that may read the entity and see the
 * field (Studio's Visible to), and those that may create or update it and change the field (Editable by). A field
 * nobody is limited on, or that every role is limited on (a problem, see fieldAccessProblems), gets no limit.
 */
function fieldAccess(spec: AppSpec, e: SpecEntity, f: OdooField): OdooField {
  if (!e.fieldAccess?.length) return f;
  const rs = spec.roles.map((r) => ({ id: r.id, a: specAccessOf(e, r), fa: specFieldAccessOf(e, f.id, r) }));
  const readers = rs.filter((x) => x.a.read), seers = readers.filter((x) => x.fa.see);
  const writers = readers.filter((x) => x.a.create || x.a.write), changers = writers.filter((x) => x.fa.change);
  return { ...f, ...(seers.length && seers.length < readers.length ? { visibleTo: seers.map((x) => x.id) } : {}),
    ...(changers.length && changers.length < writers.length ? { editableBy: changers.map((x) => x.id) } : {}) };
}

/** The fields an entity's field limits can apply to: those the build makes for it, in their order. */
export const accessFields = (spec: AppSpec, e: SpecEntity, built = buildFields(spec)) => built.get(e.id) ?? [];

/** The view modes an action opens, the default first. */
function actionModes(e: SpecEntity): ViewMode[] {
  const modes = VIEW_MODES.filter((m) => e.screens.includes(m));
  if (!modes.length) return ["list", "form"];
  return modes.includes(e.defaultScreen) ? [e.defaultScreen, ...modes.filter((m) => m !== e.defaultScreen)] : modes;
}

export function specToApp(spec: AppSpec): OdooApp {
  const names = modelNames(spec), allFields = buildFields(spec);
  const models: OdooModel[] = spec.entities.filter(hasModel).map((e) => {
    const fields = allFields.get(e.id) ?? [];
    const own = !inOdoo(e);
    const rec = own && !fields.some((f) => f.name === "name") ? fields.find((f) => f.ttype === "char") : undefined;
    return { id: e.id, name: names.get(e.id)!, description: label(e.name, titleCase(names.get(e.id)!)), extend: !own,
      chatter: own && (e.chatter || fields.some((f) => f.tracking)), order: "", recName: rec?.id ?? "", fields };
  });
  let app: OdooApp = {
    technicalName: specTechnicalName(spec), name: spec.name.trim() || "New app", summary: spec.summary.trim(), version: "1.0", odooVersion: spec.odooVersion,
    category: spec.category.trim() || "Custom", author: spec.author.trim(), license: "LGPL-3",
    depends: [...new Set([...spec.depends, ...spec.entities.filter(inOdoo).map((e) => nativeModel(e.nativeModel.trim())?.module ?? "")])]
      .filter((d) => d && d !== "base").sort(),
    models, views: [], actions: [], menus: [],
    ...(spec.roles.length ? { roles: appRoles(spec) } : {}),
  };
  // Each role's rights on each of the app's own models, as the specs set them (or the defaults).
  if (app.roles) app = { ...app, models: app.models.map((m) => {
    const e = entityById(spec, m.id);
    if (m.extend || !e) return m;
    return { ...m, access: spec.roles.map((r) => specAccessOf(e, r)).filter((a) => a.read)
      .map((a) => ({ roleId: a.roleId, read: a.read, write: a.write, create: a.create, unlink: a.unlink, ...(a.own ? { own: true } : {}) })),
      fields: m.fields.map((f) => fieldAccess(spec, e, f)) };
  }) };

  for (const e of spec.entities.filter(hasViews)) {
    const model = models.find((m) => m.id === e.id)!;
    const field = (id: string) => model.fields.find((f) => f.id === id);
    const groupBy = field(e.hints.groupBy), start = field(e.hints.dateStart), stop = field(e.hints.dateStop), measure = field(e.hints.measure);
    const ok = { group: groupBy && isGroupable(groupBy.ttype) ? groupBy : undefined, measure: measure && isNumeric(measure.ttype) ? measure : undefined };
    const screens = VIEW_TYPES.map((t) => t.type).filter((t) => e.screens.includes(t) || t === "form" || t === "list");
    for (const type of screens) {
      let view = defaultView(app, model, type);
      view = withHints(view, model, e, { ...ok, start: start && isDate(start.ttype) ? start : undefined, stop: stop && isDate(stop.ttype) ? stop : undefined });
      app = { ...app, views: [...app.views, view] };
    }
  }

  // An action and a menu for every entity with a menu place; the app's top menu opens the first main entity.
  const actions: WindowAction[] = [];
  const menus: OdooMenu[] = [];
  const root: OdooMenu = { id: derivedId("mr", spec.entities[0]?.id ?? "00000000"), name: app.name, parentId: null, actionId: null, sequence: 10 };
  menus.push(root);
  let config: OdooMenu | null = null;
  for (const e of spec.entities.filter(hasViews)) {
    if (e.menu === "none") continue;
    const action: WindowAction = { id: derivedId("ac", e.id), name: label(plural(e.name.trim() || "Records"), "Records"), modelId: e.id, viewModes: actionModes(e), domain: "", context: "" };
    actions.push(action);
    if (e.menu === "configuration" && !config) { config = { id: derivedId("mc", root.id), name: "Configuration", parentId: root.id, actionId: null, sequence: 100 }; menus.push(config); }
    const parent = e.menu === "configuration" ? config! : root;
    menus.push({ id: derivedId("mn", e.id), name: action.name, parentId: parent.id, actionId: action.id, sequence: 10 * (menus.filter((m) => m.parentId === parent.id).length + 1) });
  }
  const mains = spec.entities.filter((e) => e.kind === "main");
  root.actionId = actions.find((a) => mains.some((e) => e.id === a.modelId))?.id ?? actions[0]?.id ?? null;
  return { ...app, actions, menus };
}

/** Applies the entity's screen hints and statuses to a freshly made view. */
function withHints(view: OdooView, model: OdooModel, e: SpecEntity,
  h: { group?: OdooField; measure?: OdooField; start?: OdooField; stop?: OdooField }): OdooView {
  switch (view.type) {
    case "form": {
      const state = model.fields.find((f) => f.name === "state" && f.ttype === "selection");
      const title = model.fields.find((f) => f.name === "name" && f.ttype === "char") ?? model.fields.find((f) => f.id === model.recName);
      const arch = { ...view.arch, titleFieldId: title?.id ?? view.arch.titleFieldId };
      const keys = statusKeys(e);
      if (!state || keys.length < 2 || state.selection.map(([k]) => k).join() !== keys.map(([k]) => k).join()) return { ...view, arch };
      // A button moves the record to the next status; from the last ones, one goes back to the first.
      const buttons = keys.slice(1).map(([key, label], i) => buttonNode({ string: label, method: `action_${key}`, primary: true,
        invisible: `state != '${keys[i][0]}'`, setField: { fieldId: state.id, value: key } }));
      if (keys.length > 2) buttons.push(buttonNode({ string: `Back to ${keys[0][1]}`, method: `action_${keys[0][0]}`, primary: false,
        invisible: `state == '${keys[0][0]}'`, setField: { fieldId: state.id, value: keys[0][0] } }));
      return { ...view, arch: { ...arch, statusbarFieldId: state.id, buttons } };
    }
    case "kanban": {
      const group = h.group && (h.group.ttype === "selection" || h.group.ttype === "many2one") ? h.group : undefined;
      return group ? { ...view, arch: { ...view.arch, groupByFieldId: group.id, expandGroups: true } } : view;
    }
    case "calendar":
      return { ...view, arch: { ...view.arch, dateStartFieldId: h.start?.id ?? view.arch.dateStartFieldId,
        dateStopFieldId: h.stop && h.stop.ttype === (h.start ?? h.stop).ttype && h.stop.id !== h.start?.id ? h.stop.id : view.arch.dateStopFieldId } };
    case "pivot":
      return { ...view, arch: { ...view.arch, rowFieldIds: h.group ? [h.group.id] : view.arch.rowFieldIds, measureFieldIds: h.measure ? [h.measure.id] : view.arch.measureFieldIds } };
    case "graph":
      return { ...view, arch: { ...view.arch, groupFieldIds: h.group ? [h.group.id] : view.arch.groupFieldIds, measureFieldId: h.measure?.id ?? view.arch.measureFieldId } };
    default: return view;
  }
}

// ── Checks ───────────────────────────────────────────────────────────────────────────────
/**
 * Field limits that would lock people out or that Odoo refuses: a field nobody may see or change, a required field a
 * role may create records without being able to fill in, and hidden fields that the record's name, its status bar and
 * buttons, or its screens read.
 */
function fieldAccessProblems(spec: AppSpec, built: Map<string, OdooField[]>, add: (step: StepId, message: string, entityId?: string) => void) {
  for (const e of accessEntities(spec)) {
    if (!e.fieldAccess?.length) continue;
    const who = e.name.trim() || "An entity", fields = built.get(e.id) ?? [];
    const readers = spec.roles.filter((r) => specAccessOf(e, r).read);
    const creators = readers.filter((r) => specAccessOf(e, r).create), writers = readers.filter((r) => { const a = specAccessOf(e, r); return a.create || a.write; });
    // Fields every reader must see: the record's name, the status the buttons read, and what the screens are built around.
    const recName = fields.find((f) => f.name === "name") ?? fields.find((f) => f.ttype === "char");
    const needed = new Set([recName?.id, statusFieldId(e), e.hints.groupBy, e.hints.dateStart, e.hints.dateStop, e.hints.measure].filter(Boolean));
    for (const f of fields) {
      const label = f.string || f.name, see = readers.filter((r) => specFieldAccessOf(e, f.id, r).see);
      if (!e.fieldAccess.some((x) => x.fieldId === f.id)) continue;
      if (readers.length && !see.length) { add("field-access", `Nobody may see ${who}'s ${label}: keep See ticked for at least one role.`, e.id); continue; }
      if (writers.length && !writers.some((r) => specFieldAccessOf(e, f.id, r).change))
        add("field-access", `Nobody may change ${who}'s ${label}: keep Change ticked for at least one role.`, e.id);
      if (needed.has(f.id) && see.length < readers.length)
        add("field-access", `${who}'s ${label} must be seen by every role that may read ${who} (${f.id === statusFieldId(e) ? "the status bar and buttons use it" : f.id === recName?.id ? "it names the record" : "a screen is built around it"}).`, e.id);
      const stuck = creators.filter((r) => !specFieldAccessOf(e, f.id, r).change);
      if (f.required && !f.default.trim() && stuck.length)
        add("field-access", `${stuck.map((r) => r.name).join(", ")} may create ${plural(who)} but not fill in ${label}, which is required.`, e.id);
    }
  }
}

export interface SpecProblem { step: StepId; message: string; entityId?: string }

/** What is missing or contradictory in the answers, by the step that asks about it. */
export function specProblems(spec: AppSpec): SpecProblem[] {
  const out: SpecProblem[] = [];
  const add = (step: StepId, message: string, entityId?: string) => out.push({ step, message, entityId });
  const built = buildFields(spec);
  if (!spec.name.trim()) add("app", "The app needs a name.");
  const roleNames = new Set<string>();
  for (const r of spec.roles) {
    const who = r.name.trim() || "A role";
    if (!r.name.trim()) add("users", "A role needs a name.");
    else if (roleNames.has(r.name.trim().toLowerCase())) add("users", `There are two roles called ${who}.`);
    roleNames.add(r.name.trim().toLowerCase());
    if (r.builtin && !/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/.test(r.ref.trim())) add("users", `${who} is one of Odoo's roles: choose its group (e.g. base.group_user).`);
  }
  const refs = spec.roles.filter((r) => r.builtin && r.ref.trim()).map((r) => r.ref.trim());
  if (new Set(refs).size < refs.length) add("users", "Two built-in roles are the same Odoo group.");
  if (spec.roles.length) for (const e of accessEntities(spec))
    if (!spec.roles.some((r) => specAccessOf(e, r).read)) add("access", `No role may read ${e.name.trim() || "an entity"}: tick Read for at least one role.`, e.id);
  if (spec.roles.length) fieldAccessProblems(spec, built, add);
  if (spec.technicalName && !/^[a-z][a-z0-9_]*$/.test(spec.technicalName)) add("app", "The technical name may contain only lowercase letters, digits and underscores.");
  // Odoo's models picked for the app are main entities too; the app still needs one of its own, unless it only adds fields to Odoo's.
  if (!spec.entities.some((e) => e.kind === "main" && (!isNative(e) || e.match === "extend"))) add("entities", "Add at least one main entity: the thing the app is about.");
  // A lookup or master-detail link whose name a field of the user's already takes gets a _2 name: say so, as Odoo would
  // then have two fields where one was meant (and renaming later needs a data migration).
  for (const e of spec.entities) for (const f of built.get(e.id) ?? []) {
    const m = /^(.*)_(\d+)$/.exec(f.name), own = m && (built.get(e.id) ?? []).find((x) => x.name === m[1]);
    if (!m || !own || e.fields.some((x) => x.id === f.id)) continue;
    add(f.id.startsWith("lk") ? "lookups" : "master-detail", `${e.name.trim() || "An entity"} already has a field called "${own.name}" (${own.ttype}${own.comodel ? ` to ${own.comodel}` : ""}), so the link to ${f.comodel} would be called "${f.name}". Rename your field, or make it a ${f.ttype} to ${f.comodel} so the link uses it.`, e.id);
  }
  const seen = new Set<string>();
  for (const e of spec.entities) {
    // Odoo's models picked for the app (and their extra fields) are answered on the built-in models step.
    const step: StepId = e.kind === "main" ? (isNative(e) ? "native" : "entities") : e.kind === "lookup" ? "lookups" : "supporting";
    const who = e.name.trim() || "An entity";
    if (!e.name.trim()) add(step, `A ${e.kind === "main" ? "main entity" : e.kind === "lookup" ? "lookup" : "supporting entity"} needs a name.`, e.id);
    if (seen.has(e.name.trim().toLowerCase())) add(step, `There are two entities called ${who}.`, e.id);
    seen.add(e.name.trim().toLowerCase());
    if (e.technicalName.trim() && !MODEL_NAME.test(e.technicalName.trim())) add(step, `${who}: the technical name "${e.technicalName}" should look like x_app.record.`, e.id);
    if (isNative(e) && !e.nativeModel.trim()) add("native", `${who} is the same as an Odoo model: say which one (e.g. res.partner).`, e.id);
    else if (e.match !== "new" && e.nativeModel.trim() && !MODEL_NAME.test(e.nativeModel.trim())) add("native", `${who}: "${e.nativeModel}" isn't an Odoo model name like res.partner.`, e.id);
    if (e.match === "use") {
      if (e.statuses.length) add("workflow", `${who} is Odoo's model as it is, so it can't get statuses. Choose "plus fields" or a model of its own.`, e.id);
    } else {
      const names = new Set<string>();
      for (const f of e.fields) {
        const name = fieldName(f), label = f.label.trim() || name;
        if (!f.label.trim()) add(step, `${who}: a field has no label.`, e.id);
        if (!FIELD_NAME.test(name)) add(step, `${who}: the field name "${name}" may contain only lowercase letters, digits and underscores.`, e.id);
        if (MAGIC_FIELDS.includes(name)) add(step, `${who}: Odoo adds a field called "${name}" by itself; call it something else.`, e.id);
        if (names.has(name)) add(step, `${who} has two fields called "${name}".`, e.id);
        names.add(name);
        if (f.type === "selection" && !selectionOf(f).length) add(step, `${who}: the choice field ${label} needs its choices.`, e.id);
        if ((f.type === "many2one" || f.type === "many2many") && !f.target.trim()) add(step, `${who}: say what the field ${label} links to.`, e.id);
        else if ((f.type === "many2one" || f.type === "many2many") && !entityById(spec, f.target) && !MODEL_NAME.test(f.target.trim()))
          add(step, `${who}: the field ${label} links to "${f.target}", which isn't an entity or an Odoo model.`, e.id);
      }
      if (e.statuses.length === 1) add("workflow", `${who} has only one status: add the others, or remove it.`, e.id);
      if (e.statuses.length && isNative(e)) add("workflow", `${who} is an Odoo model, which has its own statuses: these aren't added.`, e.id);
    }
    if (e.kind === "lookup") {
      if (!e.usedBy.length) add("lookups", `Which entities use the lookup ${who}?`, e.id);
      for (const u of e.usedBy) { const user = entityById(spec, u); if (user?.match === "use") add("lookups", `${user.name} is Odoo's model as it is, so it can't get a ${who} field. Choose "plus fields" for it.`, e.id); }
    }
    if (hasViews(e)) {
      const fields = built.get(e.id) ?? [];
      if (e.screens.includes("calendar") && !fields.some((f) => isDate(f.ttype))) add("screens", `${who} has a calendar but no date field.`, e.id);
      if ((e.screens.includes("pivot") || e.screens.includes("graph")) && !fields.some((f) => isNumeric(f.ttype)) && !e.hints.groupBy)
        add("screens", `${who}'s pivot and graph would only count records: add a number or amount field, or a group-by.`, e.id);
      if (e.menu !== "none" && !e.screens.some(isViewMode)) add("screens", `${who} is in a menu but has no screens.`, e.id);
    }
  }
  for (const r of spec.relations) {
    const m = entityById(spec, r.masterId), d = entityById(spec, r.detailId);
    if (!m || !d) continue;
    if (m.id === d.id) add("master-detail", `${m.name} can't be its own detail.`);
    if (d.match === "use") add("master-detail", `${d.name} is Odoo's model as it is, so it can't belong to ${m.name}. Choose "plus fields" for it.`, d.id);
    if (m.match === "use") add("master-detail", `${m.name} is Odoo's model as it is, so its form won't list ${plural(d.name)}.`, m.id);
  }
  const details = spec.relations.map((r) => r.detailId);
  for (const id of new Set(details)) if (details.filter((x) => x === id).length > 1)
    add("master-detail", `${entityById(spec, id)?.name} is the detail of more than one master; usually a line belongs to one.`, id);
  return out;
}
