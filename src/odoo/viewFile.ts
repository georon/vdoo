// The .vdooview file: an Odoo module's views, window actions and menus (the XML side of an addon). It links to the
// .vdoomodel that holds the module's models and fields (the Python side), as `"model": "equipment.vdoomodel"`, a path
// relative to the view file.
//
// Inside vdoo a view points at its model and fields by id. In the file they are written by technical name instead
// (`"model": "x_equipment.item"`, `"fieldId": "owner_id"`), the way Odoo's XML names them, so a view file still fits its
// model after the model is re-imported from Python or edited elsewhere. joinViews() turns names back into ids, and adds
// a placeholder for a model or field that isn't there, with a warning, rather than dropping the view.
import { type OdooApp, type OdooField, type OdooModel, MAGIC_FIELDS, fieldById, modelById, newField, newId, titleCase } from "./studioModel";
import { normalizeApp } from "./normalize";

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? v as Raw : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Keys that hold a field reference: `fieldId`, `statusbarFieldId`… (a string) and `rowFieldIds`… (a list). */
const ONE_REF = /^(fieldId|\w+FieldId)$/;
const MANY_REFS = /^(fieldIds|\w+FieldIds)$/;

/**
 * Fields that mail.thread and mail.activity.mixin give a model with a chatter. Views use them for the chatter and for
 * "My activities" filters; Studio's chatter brings them itself, so an import leaves their references out.
 */
export const MAIL_FIELDS = new Set(["message_ids", "message_follower_ids", "message_partner_ids", "message_needaction", "message_needaction_counter",
  "message_is_follower", "message_has_error", "message_has_error_counter", "message_has_sms_error", "message_attachment_count", "message_main_attachment_id",
  "has_message", "website_message_ids", "activity_ids", "activity_state", "activity_user_id", "activity_type_id", "activity_type_icon",
  "activity_date_deadline", "my_activity_date_deadline", "activity_summary", "activity_exception_decoration", "activity_exception_icon",
  "activity_calendar_event_id", "email_cc", "rating_ids"]);

/**
 * Every field reference in a view's arch, mapped through `fn` (an empty reference stays empty). A list item whose own
 * `fieldId` maps to "" (a form field, a list column, a card line) is dropped. Returns a new value.
 */
export function mapFieldRefs<T>(value: T, fn: (ref: string) => string): T {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk).filter((x) => !(x && typeof x === "object" && (x as Raw).fieldId === ""));
    if (!v || typeof v !== "object") return v;
    return Object.fromEntries(Object.entries(v as Raw).map(([key, x]) => {
      if (ONE_REF.test(key) && typeof x === "string") return [key, x ? fn(x) : x];
      if (MANY_REFS.test(key) && Array.isArray(x)) return [key, x.map((r) => (typeof r === "string" && r ? fn(r) : r)).filter((r) => r !== "")];
      return [key, walk(x)];
    }));
  };
  return walk(value) as T;
}

/** The views, actions and menus of a .vdooview, as the file holds them (models and fields by name). */
export interface ViewsPart { views: Raw[]; actions: Raw[]; menus: Raw[] }

/** The app's views, actions and menus with names in place of ids. */
export function viewsByName(app: OdooApp): ViewsPart {
  return {
    views: app.views.map((v) => {
      const model = modelById(app, v.modelId);
      return { id: v.id, model: model?.name ?? "", type: v.type, arch: mapFieldRefs(v.arch, (id) => fieldById(model, id)?.name ?? "") };
    }),
    actions: app.actions.map(({ modelId, ...a }) => ({ ...a, model: modelById(app, modelId)?.name ?? "" })),
    menus: app.menus.map((m) => ({ ...m })),
  };
}

export const VIEW_FORMAT = "vdooview";

/** A .vdooview file. `modelPath` is where its .vdoomodel is, relative to the view file. */
export function serializeViews(app: OdooApp, modelPath: string): string {
  return JSON.stringify({ format: VIEW_FORMAT, version: 1, name: app.name, model: modelPath, ...viewsByName(app) }, null, 2) + "\n";
}

/** Reads a .vdooview file. Throws when it isn't one. */
export function parseViews(text: string): ViewsPart & { name: string; model: string } {
  let data: Raw;
  try { data = obj(JSON.parse(text)); } catch { throw new Error("it isn't valid JSON"); }
  if (data.format !== VIEW_FORMAT) throw new Error("it isn't a vdoo view file");
  return { name: typeof data.name === "string" ? data.name : "", model: typeof data.model === "string" ? data.model : "",
    views: arr(data.views).map(obj), actions: arr(data.actions).map(obj), menus: arr(data.menus).map(obj) };
}

/**
 * Puts views (by name) into an app: each view's model and fields are looked up by technical name. A model the app
 * doesn't have is added as a new model, and a field it doesn't have as a text field, so nothing is lost; `warnings`
 * says which. Views replace the app's view of the same model and type; actions and menus are added.
 */
export function joinViews(base: OdooApp, part: ViewsPart, { missingModels = "add" }: { missingModels?: "add" | "skip" } = {}): { app: OdooApp; warnings: string[] } {
  const warnings: string[] = [];
  const models: OdooModel[] = base.models.map((m) => ({ ...m, fields: [...m.fields] }));
  const added = new Map<string, string[]>();
  const modelFor = (name: string): OdooModel | undefined => {
    if (!name) return undefined;
    let model = models.find((m) => m.name === name);
    if (!model && missingModels === "skip") {
      if (!skipped.has(name)) { skipped.add(name); warnings.push(`${name} belongs to another module (it isn't among the imported models), so its views and actions were left out.`); }
      return undefined;
    }
    if (!model) {
      model = { id: newId(), name, description: titleCase(name.split(".").pop() ?? name), extend: false, chatter: false, order: "", recName: "", fields: [] };
      models.push(model);
      warnings.push(`The model ${name} isn't in the model file, so it was added. Import its Python file to get its real fields.`);
    }
    return model;
  };
  const skipped = new Set<string>();
  const fieldFor = (model: OdooModel, name: string): string => {
    // Fields every model has (display_name, create_date…) or that the chatter brings aren't Studio's to add.
    if ((MAIL_FIELDS.has(name) || MAGIC_FIELDS.includes(name)) && !model.fields.some((f) => f.name === name)) return "";
    let field: OdooField | undefined = model.fields.find((f) => f.name === name);
    if (!field) {
      field = newField({ name, string: titleCase(name) || name });
      model.fields.push(field);
      added.set(model.name, [...(added.get(model.name) ?? []), name]);
    }
    return field.id;
  };
  const views = part.views.flatMap((v) => {
    const model = modelFor(typeof v.model === "string" ? v.model : "");
    if (!model) { if (!v.model) warnings.push(`A ${String(v.type ?? "")} view has no model, so it was left out.`); return []; }
    const arch = mapFieldRefs(obj(v.arch), (name) => fieldFor(model, name));
    // Studio's status bar is a selection field; Odoo's own addons often use a stage many2one, which Studio can't show there.
    const bar = typeof arch.statusbarFieldId === "string" ? model.fields.find((f) => f.id === arch.statusbarFieldId) : undefined;
    if (bar && bar.ttype !== "selection") {
      arch.statusbarFieldId = "";
      warnings.push(`${model.name}: the status bar shows ${bar.name}, which isn't a selection field, so it was left out of the form.`);
    }
    return [{ ...v, modelId: model.id, arch }];
  });
  const actions = part.actions.flatMap((a) => {
    const model = modelFor(typeof a.model === "string" ? a.model : "");
    return model ? [{ ...a, modelId: model.id }] : [];
  });
  for (const [model, names] of added)
    warnings.push(`${model}: ${names.join(", ")} ${names.length > 1 ? "aren't" : "isn't"} in the model, so ${names.length > 1 ? "they were" : "it was"} added as text. Set the right type in Studio.`);
  const raw = normalizeApp({ ...base, models, views, actions, menus: part.menus }) ?? base;
  const replaced = new Set(raw.views.map((v) => `${v.modelId}/${v.type}`));
  const app: OdooApp = {
    ...base, models: raw.models,
    views: [...base.views.filter((v) => !replaced.has(`${v.modelId}/${v.type}`)), ...dedupeViews(raw.views, warnings, raw)],
    actions: [...base.actions, ...raw.actions],
    menus: [...base.menus, ...menusWithActions(raw.menus, new Set(raw.actions.map((x) => x.id)), part.actions.length > raw.actions.length, warnings)],
  };
  return { app, warnings };
}

/** Menus whose action was left out: a leaf menu goes too (it would open nothing), a parent menu stays without it. */
function menusWithActions(menus: OdooApp["menus"], actions: Set<string>, someLeftOut: boolean, warnings: string[]) {
  const parents = new Set(menus.map((m) => m.parentId).filter(Boolean));
  const dropped: string[] = [];
  const kept = menus.flatMap((m) => {
    if (!m.actionId || actions.has(m.actionId)) return [m];
    if (parents.has(m.id)) return [{ ...m, actionId: null }];
    dropped.push(m.name);
    return [];
  });
  if (dropped.length && someLeftOut) warnings.push(`The menus ${dropped.join(", ")} opened actions that were left out, so they were left out too.`);
  return kept;
}

/** Studio holds one view of each type per model: a second one is left out. */
function dedupeViews(views: OdooApp["views"], warnings: string[], app: OdooApp) {
  const seen = new Set<string>();
  return views.filter((v) => {
    const key = `${v.modelId}/${v.type}`;
    if (!seen.has(key)) { seen.add(key); return true; }
    warnings.push(`${modelById(app, v.modelId)?.name ?? "A model"} has more than one ${v.type} view; vdoo kept the first.`);
    return false;
  });
}

/** The path of `to` relative to the folder `fromDir`, with forward slashes; `to` itself when they share no root. */
export function relativePath(fromDir: string, to: string): string {
  const split = (p: string) => p.split(/[\\/]+/).filter((s, i) => s || i === 0);
  const a = split(fromDir), b = split(to);
  if (a[0] !== b[0]) return to;
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...Array(a.length - i).fill(".."), ...b.slice(i)].join("/");
}

export const dirName = (path: string) => path.replace(/[\\/][^\\/]*$/, "");

export const isAbsolutePath = (path: string) => /^([a-z]:)?[\\/]/i.test(path);

/** `rel` (as relativePath writes it) resolved against the folder `dir`; an absolute `rel` is returned as it is. */
export function resolvePath(dir: string, rel: string): string {
  if (isAbsolutePath(rel)) return rel;
  const sep = dir.includes("\\") && !dir.includes("/") ? "\\" : "/";
  const parts = dir.split(/[\\/]+/);
  for (const piece of rel.split(/[\\/]+/)) {
    if (piece === "..") { if (parts.length > 1) parts.pop(); }
    else if (piece && piece !== ".") parts.push(piece);
  }
  return parts.join(sep) || sep;
}
