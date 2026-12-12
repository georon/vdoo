// The specs of an Odoo app, gathered step by step before anything is designed (a .vdoospecs file). Plain data, like the app:
// every edit returns a new object so the undo history can hold it. buildApp.ts turns the specs into an OdooApp for Studio.
import { type OdooVersion, type TType, type ViewMode, type ViewType, MODULE_NAME, isViewMode, newId, slug } from "../odoo/studioModel";

/** Main entities are what the app is about; lookups are the lists users pick from; supporting ones hold lines, logs and the like. */
export type EntityKind = "main" | "lookup" | "supporting";
export const ENTITY_KINDS: { kind: EntityKind; label: string; plural: string }[] = [
  { kind: "main", label: "Main entity", plural: "Main entities" },
  { kind: "lookup", label: "Lookup", plural: "Lookups" },
  { kind: "supporting", label: "Supporting entity", plural: "Supporting entities" },
];
export const kindLabel = (k: EntityKind) => ENTITY_KINDS.find((x) => x.kind === k)!.label;

/**
 * How an entity relates to what Odoo already has:
 * - new: Odoo has nothing like it, so the app adds a model.
 * - similar: Odoo has something like it, but the app keeps its own model (the native one is noted for reference).
 * - extend: it is Odoo's model, with extra fields the app adds.
 * - use: it is Odoo's model as it is; the app only points at it.
 */
export type NativeMatch = "new" | "similar" | "extend" | "use";
export const MATCHES: { match: NativeMatch; label: string; hint: string }[] = [
  { match: "new", label: "New: Odoo has nothing like it", hint: "The app adds its own model." },
  { match: "similar", label: "Similar to an Odoo model", hint: "The app still adds its own model; the Odoo one is noted for reference." },
  { match: "extend", label: "Same as an Odoo model, plus fields", hint: "The app adds the fields below to Odoo's model." },
  { match: "use", label: "Same as an Odoo model, as it is", hint: "Nothing is added: the app's fields point at Odoo's model." },
];
/** Entities that live in Odoo's own model. */
export const isNative = (e: SpecEntity) => e.match === "extend" || e.match === "use";

export interface SpecField {
  id: string;
  label: string;
  /** The technical name; empty means it is made from the label (see fieldName). */
  name: string;
  type: TType;
  required: boolean;
  /** For many2one and many2many: an entity id of these specs, or an Odoo model such as res.partner. */
  target: string;
  /** For selection: the choices, comma-separated ("Low, Normal, High"). */
  options: string;
  notes: string;
}

/** Which fields the screens are built around: field ids of the entity, or "". */
export interface ScreenHints { groupBy: string; dateStart: string; dateStop: string; measure: string }

export type MenuPlace = "main" | "configuration" | "none";
export const MENU_PLACES: { place: MenuPlace; label: string }[] = [
  { place: "main", label: "In the app's main menu" }, { place: "configuration", label: "Under Configuration" }, { place: "none", label: "No menu (opened from another record)" },
];

export interface SpecEntity {
  id: string;
  kind: EntityKind;
  /** What users call it, in the singular: "Purchase request". */
  name: string;
  /** The model's technical name; empty means it is made from the app and the name. */
  technicalName: string;
  description: string;
  match: NativeMatch;
  /** The Odoo model for similar, extend and use, e.g. res.partner. */
  nativeModel: string;
  fields: SpecField[];
  /** Lookups only: the entities that pick a value from it. */
  usedBy: string[];
  /** Lookups only: a record can pick several (tags, a many2many) instead of one (a many2one). */
  multiple: boolean;
  /** The steps a record goes through, in order ("Draft, Submitted, Approved"). Empty for none. */
  statuses: string[];
  /** Messages, followers, activities and tracked changes. */
  chatter: boolean;
  screens: ViewType[];
  defaultScreen: ViewMode;
  hints: ScreenHints;
  menu: MenuPlace;
  /** The id of the SpecLink this entity comes from, or "": a linked entity is read again from its file at every build. */
  link: string;
  /** The model's name in the file it was brought in from, when it was renamed then because its name was taken. */
  source?: string;
  /** What each role may do with its records. A role not listed has the default rights (see specAccessOf). */
  access?: SpecAccess[];
  /** Fields some roles may not see or not change. Only limits are kept: anything else follows the role's rights on the entity. */
  fieldAccess?: SpecFieldAccess[];
}

/** A role's rights on an entity's records: create, read, update (write) and delete (unlink), on all or only its own. */
export interface SpecAccess { roleId: string; create: boolean; read: boolean; write: boolean; unlink: boolean; own: boolean }
export type SpecPerm = "create" | "read" | "write" | "unlink";
export const SPEC_PERMS: { perm: SpecPerm; label: string; short: string }[] = [
  { perm: "create", label: "Create", short: "C" }, { perm: "read", label: "Read", short: "R" },
  { perm: "write", label: "Update", short: "U" }, { perm: "unlink", label: "Delete", short: "D" },
];
/** Odoo's groups whose users only read by default. */
const READ_ONLY_REFS = new Set(["base.group_portal", "base.group_public"]);
/** The rights a role has until they are set: everything on all records, or only reading for portal and public users. */
export const defaultAccess = (role: SpecRole): SpecAccess => {
  const all = !(role.builtin && READ_ONLY_REFS.has(role.ref.trim()));
  return { roleId: role.id, create: all, read: true, write: all, unlink: all, own: false };
};
/** A role's rights on an entity: those set in the specs, or the default ones. */
export const specAccessOf = (e: SpecEntity, role: SpecRole): SpecAccess => e.access?.find((a) => a.roleId === role.id) ?? defaultAccess(role);
/** Entities that get rights: the app's own models (Odoo's models keep the rights Odoo gives them). */
export const accessEntities = (s: AppSpec) => s.entities.filter((e) => !isNative(e));

/**
 * Sets a role's rights on an entity. Any right comes with Read, and taking Read away takes the others; Own (only the
 * records the user created) gives every right on them, which can then be taken away one by one.
 */
export function setSpecAccess(s: AppSpec, entityId: string, roleId: string, patch: Partial<Omit<SpecAccess, "roleId">>): AppSpec {
  const e = entityById(s, entityId), role = s.roles.find((r) => r.id === roleId);
  if (!e || !role) return s;
  let next: SpecAccess = { ...specAccessOf(e, role), ...patch };
  if (patch.own) next = { ...next, create: true, read: true, write: true, unlink: true };
  if (patch.create || patch.write || patch.unlink) next = { ...next, read: true };
  if (patch.read === false) next = { ...next, create: false, write: false, unlink: false, own: false };
  return updateEntity(s, entityId, { access: [...(e.access ?? []).filter((a) => a.roleId !== roleId), next] });
}

/**
 * One role's limit on one field of an entity. `fieldId` is the id of the field as the build makes it: a field of the
 * entity, or one the build adds (the status field is statusFieldId in buildApp.ts). A role that may read the entity sees
 * every field, and one that may create or update it changes every field, unless a limit says otherwise.
 */
export interface SpecFieldAccess { fieldId: string; roleId: string; see: boolean; change: boolean }

/** Whether a role may see and change a field: its rights on the entity, less the field's limits. */
export function specFieldAccessOf(e: SpecEntity, fieldId: string, role: SpecRole): { see: boolean; change: boolean } {
  const a = specAccessOf(e, role), limit = e.fieldAccess?.find((x) => x.fieldId === fieldId && x.roleId === role.id);
  const see = a.read && (limit?.see ?? true);
  return { see, change: see && (a.create || a.write) && (limit?.change ?? true) };
}

/**
 * Sets whether a role may see or change a field. Not seeing a field means not changing it either, and changing it means
 * seeing it. A role back to its full rights on the field is dropped from the limits.
 */
export function setSpecFieldAccess(s: AppSpec, entityId: string, fieldId: string, roleId: string, patch: { see?: boolean; change?: boolean }): AppSpec {
  const e = entityById(s, entityId);
  if (!e) return s;
  const prev = e.fieldAccess?.find((x) => x.fieldId === fieldId && x.roleId === roleId) ?? { fieldId, roleId, see: true, change: true };
  let next = { ...prev, ...patch };
  if (patch.see === false) next = { ...next, change: false };
  if (patch.change === true) next = { ...next, see: true };
  const rest = (e.fieldAccess ?? []).filter((x) => !(x.fieldId === fieldId && x.roleId === roleId));
  const list = next.see && next.change ? rest : [...rest, next];
  return updateEntity(s, entityId, { fieldAccess: list.length ? list : undefined });
}

/** How many field limits an entity has, counting only roles and fields that still exist (fieldIds: the built fields). */
export const fieldLimitCount = (s: AppSpec, e: SpecEntity, fieldIds: string[]) =>
  (e.fieldAccess ?? []).filter((x) => fieldIds.includes(x.fieldId) && s.roles.some((r) => r.id === x.roleId)).length;

/**
 * A .vdoomodel or .vdooview file the specs follow. Its models are entities here (with `link` set), and each build reads
 * the file again, so changes made there reach the build; a .vdooview's own views replace the default ones.
 */
export interface SpecLink {
  id: string;
  /** The file, relative to the specs file (absolute until the specs are saved). */
  path: string;
  kind: "vdoomodel" | "vdooview";
  name: string;
}

/** A master-detail pair: the detail's records belong to one master record and show as its lines. */
export interface SpecRelation {
  id: string;
  masterId: string;
  detailId: string;
  /** The lines' label on the master's form, e.g. "Lines". */
  label: string;
  /** Deleting the master deletes its lines. */
  cascade: boolean;
  /** The technical name of the master's one2many; empty means it is made from the detail's name. Kept from copied models. */
  name?: string;
}

/**
 * A kind of user. A custom role becomes a user group of the module, created when the module installs; a built-in one is
 * one of Odoo's groups (`ref`, such as base.group_user), which the module only uses.
 */
export interface SpecRole {
  id: string;
  name: string;
  /** What users with this role do, and what they must not do. */
  description: string;
  builtin: boolean;
  /** For a built-in role: the Odoo group's XML id. */
  ref: string;
}

export const newSpecRole = (partial: Partial<SpecRole> = {}): SpecRole => ({ id: newId(), name: "", description: "", builtin: false, ref: "", ...partial });

/** Roles from text, one per line ("Requester: creates requests"), as older specs kept them. All are custom. */
export const rolesFromText = (text: string): SpecRole[] => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
  const at = line.indexOf(":");
  return newSpecRole(at > 0 ? { name: line.slice(0, at).trim(), description: line.slice(at + 1).trim() } : { name: line });
});

export interface AppSpec {
  format: "vdoospecs";
  version: 1;
  name: string;
  /** The addon's folder name; empty means x_<name>. */
  technicalName: string;
  /** One line, shown under the app's name. */
  summary: string;
  description: string;
  category: string;
  odooVersion: OdooVersion;
  author: string;
  /** Who uses the app, and what each kind of user does. */
  audience: string;
  /** The kinds of users, one per role: Odoo's own groups, or groups the module adds. */
  roles: SpecRole[];
  /** The problem it solves and what success looks like. */
  goals: string;
  /** Odoo apps it works with, as module names (sale, hr…). */
  depends: string[];
  entities: SpecEntity[];
  relations: SpecRelation[];
  /** Model and view files the specs follow (Copy or link models…). */
  links: SpecLink[];
  /** Anything still to decide. */
  openQuestions: string;
}

// ── Odoo's own models ─────────────────────────────────────────────────────────────────────
/** Odoo models people commonly mean, with the words that suggest them and the module that defines them. */
export const NATIVE_MODELS: { model: string; label: string; module: string; words: string[] }[] = [
  { model: "res.partner", label: "Contact", module: "base", words: ["contact", "customer", "client", "vendor", "supplier", "partner", "company", "person", "patient", "member", "tenant"] },
  { model: "res.users", label: "User", module: "base", words: ["user", "salesperson", "responsible", "owner", "assignee", "approver", "manager"] },
  { model: "res.company", label: "Company", module: "base", words: ["branch", "subsidiary"] },
  { model: "res.currency", label: "Currency", module: "base", words: ["currency"] },
  { model: "res.country", label: "Country", module: "base", words: ["country"] },
  { model: "res.country.state", label: "State / province", module: "base", words: ["state", "province", "region"] },
  { model: "product.product", label: "Product", module: "product", words: ["product", "item", "article", "service", "sku", "part", "material"] },
  { model: "product.category", label: "Product category", module: "product", words: ["product category"] },
  { model: "uom.uom", label: "Unit of measure", module: "uom", words: ["unit", "uom", "measure"] },
  { model: "hr.employee", label: "Employee", module: "hr", words: ["employee", "staff", "worker", "technician", "driver", "teacher", "doctor"] },
  { model: "hr.department", label: "Department", module: "hr", words: ["department", "team"] },
  { model: "project.project", label: "Project", module: "project", words: ["project"] },
  { model: "project.task", label: "Task", module: "project", words: ["task", "todo", "to-do", "ticket"] },
  { model: "sale.order", label: "Sales order", module: "sale", words: ["sales order", "quotation", "quote", "sale"] },
  { model: "purchase.order", label: "Purchase order", module: "purchase", words: ["purchase order", "po"] },
  { model: "account.move", label: "Invoice / bill", module: "account", words: ["invoice", "bill", "journal entry"] },
  { model: "account.tax", label: "Tax", module: "account", words: ["tax", "vat"] },
  { model: "stock.warehouse", label: "Warehouse", module: "stock", words: ["warehouse"] },
  { model: "stock.location", label: "Stock location", module: "stock", words: ["location", "bin", "shelf"] },
  { model: "stock.picking", label: "Transfer", module: "stock", words: ["delivery", "receipt", "transfer", "shipment"] },
  { model: "crm.lead", label: "Lead / opportunity", module: "crm", words: ["lead", "opportunity", "prospect", "deal"] },
  { model: "calendar.event", label: "Meeting", module: "calendar", words: ["meeting", "appointment", "event"] },
  { model: "maintenance.equipment", label: "Equipment", module: "maintenance", words: ["equipment", "machine", "asset", "device"] },
  { model: "fleet.vehicle", label: "Vehicle", module: "fleet", words: ["vehicle", "car", "truck", "van"] },
];
export const nativeModel = (model: string) => NATIVE_MODELS.find((n) => n.model === model);
/** Odoo apps an app commonly works with, for the "works with" question. */
export const ODOO_APPS: { module: string; label: string }[] = [
  { module: "contacts", label: "Contacts" }, { module: "sale", label: "Sales" }, { module: "purchase", label: "Purchase" }, { module: "account", label: "Invoicing" },
  { module: "stock", label: "Inventory" }, { module: "crm", label: "CRM" }, { module: "project", label: "Project" }, { module: "hr", label: "Employees" },
  { module: "calendar", label: "Calendar" }, { module: "maintenance", label: "Maintenance" }, { module: "fleet", label: "Fleet" }, { module: "website", label: "Website" },
];

/** The Odoo model an entity's name suggests, if any ("Vendor" → res.partner). Whole words only, longest phrase first. */
export function suggestNative(name: string): (typeof NATIVE_MODELS)[number] | undefined {
  const text = ` ${name.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  let best: (typeof NATIVE_MODELS)[number] | undefined, bestLen = 0;
  for (const n of NATIVE_MODELS) for (const w of n.words) {
    const forms = [w, `${w}s`, `${w}es`, w.replace(/y$/, "ies")];
    if (w.length > bestLen && forms.some((f) => text.includes(` ${f} `))) { best = n; bestLen = w.length; }
  }
  return best;
}

// ── Construction ─────────────────────────────────────────────────────────────────────────
export const SPEC_TYPES: TType[] = ["char", "text", "html", "integer", "float", "monetary", "boolean", "date", "datetime", "selection", "many2one", "many2many", "binary", "image"];

export function newSpec(name = ""): AppSpec {
  return { format: "vdoospecs", version: 1, name, technicalName: "", summary: "", description: "", category: "Custom", odooVersion: "19.0", author: "",
    audience: "", roles: [], goals: "", depends: [], entities: [], relations: [], links: [], openQuestions: "" };
}

export function newSpecField(partial: Partial<SpecField> = {}): SpecField {
  return { id: newId(), label: "", name: "", type: "char", required: false, target: "", options: "", notes: "", ...partial };
}

const DEFAULT_SCREENS: Record<EntityKind, ViewType[]> = { main: ["list", "form", "search"], lookup: ["list", "form"], supporting: ["list", "form"] };

export function newEntity(kind: EntityKind, name: string, partial: Partial<SpecEntity> = {}): SpecEntity {
  return {
    id: newId(), kind, name, technicalName: "", description: "", match: "new", nativeModel: "",
    fields: [newSpecField({ label: "Name", name: "name", required: true })],
    usedBy: [], multiple: false, statuses: [], chatter: kind === "main", screens: DEFAULT_SCREENS[kind], defaultScreen: "list",
    hints: { groupBy: "", dateStart: "", dateStop: "", measure: "" }, menu: kind === "main" ? "main" : kind === "lookup" ? "configuration" : "none",
    link: "", ...partial,
  };
}

/** The technical name of the addon. */
export const specTechnicalName = (s: AppSpec) => (MODULE_NAME.test(s.technicalName) ? s.technicalName : `x_${slug(s.name || "app")}`);

/** A field's technical name: the one typed, or one made from the label (many2one ends in _id, many2many in _ids). */
export function fieldName(f: SpecField): string {
  if (f.name.trim()) return f.name.trim();
  let base = slug(f.label || "field");
  if (/^\d/.test(base)) base = `x_${base}`;
  if (f.type === "many2one" && !base.endsWith("_id")) base += "_id";
  if (f.type === "many2many" && !base.endsWith("_ids")) base = `${base.replace(/_id$/, "")}_ids`;
  return base;
}

/** The selection's choices as [key, label]. */
/**
 * A choice field's values from its options: "Monday, Tuesday" gives keys monday and tuesday; "0=Monday, 1=Tuesday" (or
 * "0: Monday") sets the keys Odoo stores.
 */
export const selectionOf = (f: SpecField): [string, string][] => {
  const seen = new Set<string>();
  return f.options.split(",").map((o) => o.trim()).filter(Boolean).map((option): [string, string] => {
    const m = /^([A-Za-z0-9_]+)\s*[=:]\s*(.+)$/.exec(option);
    return m ? [m[1].trim(), m[2].trim()] : [slug(option), option];
  })
    .filter(([key]) => (seen.has(key) ? false : (seen.add(key), true)));
};
/** The statuses as selection keys and labels. */
export const statusKeys = (e: SpecEntity): [string, string][] => selectionOf(newSpecField({ options: e.statuses.join(",") }));

export const entityById = (s: AppSpec, id: string) => s.entities.find((e) => e.id === id);
export const entitiesOf = (s: AppSpec, kind: EntityKind) => s.entities.filter((e) => e.kind === kind);
/** What a target points at, for display: an entity's name or the Odoo model. */
export const targetLabel = (s: AppSpec, target: string) => entityById(s, target)?.name ?? (target ? (nativeModel(target)?.label ?? target) : "");

/** The Odoo models the app uses, picked in the built-in models step: main entities that are Odoo's own. */
export const pickedNatives = (s: AppSpec) => s.entities.filter((e) => e.kind === "main" && isNative(e));
/** The app's own main entities, in the order they were added. */
export const ownMains = (s: AppSpec) => s.entities.filter((e) => e.kind === "main" && !isNative(e));
/** The entity that stands for an Odoo model, by its technical name. */
export const entityForModel = (s: AppSpec, model: string) => s.entities.find((e) => isNative(e) && e.nativeModel.trim() === model);

/**
 * What a field of an entity can link to (its foreign keys): the Odoo models picked for the app, and the main entities
 * named before this one (or the entity itself, for a parent). A field of a lookup or supporting entity may also link to
 * any main entity, since those come first.
 */
export function linkTargets(s: AppSpec, entityId: string): { odoo: SpecEntity[]; mains: SpecEntity[] } {
  const self = entityById(s, entityId);
  const mains = ownMains(s);
  const at = mains.findIndex((e) => e.id === entityId);
  return { odoo: pickedNatives(s).filter((e) => e.id !== entityId), mains: self?.kind === "main" && !isNative(self) ? mains.slice(0, at + 1) : mains };
}

// ── Edits ────────────────────────────────────────────────────────────────────────────────
export const updateEntity = (s: AppSpec, id: string, patch: Partial<SpecEntity>): AppSpec =>
  ({ ...s, entities: s.entities.map((e) => (e.id === id ? { ...e, ...patch } : e)) });

export const addEntity = (s: AppSpec, entity: SpecEntity): AppSpec => ({ ...s, entities: [...s.entities, entity] });

/** Adds one of Odoo's models for the app to use as it is (the build adds its module to the addon's dependencies). */
export function pickNative(s: AppSpec, model: string, name = nativeModel(model)?.label ?? model): AppSpec {
  if (entityForModel(s, model)) return s;
  const entity = newEntity("main", name, { match: "use", nativeModel: model, fields: [], chatter: false, menu: "none" });
  // Picked models go before the app's own entities, as they are picked first.
  const at = s.entities.findIndex((e) => !isNative(e));
  const entities = at < 0 ? [...s.entities, entity] : [...s.entities.slice(0, at), entity, ...s.entities.slice(at)];
  return { ...s, entities };
}

/** Removes an entity and everything that points at it: field targets, lookups' users and master-detail pairs. */
export function removeEntity(s: AppSpec, id: string): AppSpec {
  return { ...s, relations: s.relations.filter((r) => r.masterId !== id && r.detailId !== id),
    entities: s.entities.filter((e) => e.id !== id).map((e) => ({ ...e, usedBy: e.usedBy.filter((u) => u !== id),
      fields: e.fields.map((f) => (f.target === id ? { ...f, target: "" } : f)) })) };
}

export function updateField(s: AppSpec, entityId: string, fieldId: string, patch: Partial<SpecField>): AppSpec {
  const e = entityById(s, entityId);
  return e ? updateEntity(s, entityId, { fields: e.fields.map((f) => (f.id === fieldId ? { ...f, ...patch } : f)) }) : s;
}

export function addSpecField(s: AppSpec, entityId: string, field: SpecField): AppSpec {
  const e = entityById(s, entityId);
  return e ? updateEntity(s, entityId, { fields: [...e.fields, field] }) : s;
}

/** Removes a field, and clears the screen hints that used it. */
export function removeSpecField(s: AppSpec, entityId: string, fieldId: string): AppSpec {
  const e = entityById(s, entityId);
  if (!e) return s;
  const hints = Object.fromEntries(Object.entries(e.hints).map(([k, v]) => [k, v === fieldId ? "" : v])) as unknown as ScreenHints;
  const fieldAccess = e.fieldAccess?.filter((x) => x.fieldId !== fieldId);
  return updateEntity(s, entityId, { fields: e.fields.filter((f) => f.id !== fieldId), hints, fieldAccess: fieldAccess?.length ? fieldAccess : undefined });
}

/** Stops following a file: its entities stay, as copies. */
export const removeLink = (s: AppSpec, id: string): AppSpec =>
  ({ ...s, links: s.links.filter((l) => l.id !== id), entities: s.entities.map((e) => (e.link === id ? { ...e, link: "" } : e)) });

/** Sets the screens, keeping the default one among them. */
export function setScreens(s: AppSpec, entityId: string, screens: ViewType[]): AppSpec {
  const e = entityById(s, entityId);
  if (!e) return s;
  const modes = screens.filter(isViewMode);
  return updateEntity(s, entityId, { screens, defaultScreen: modes.includes(e.defaultScreen) ? e.defaultScreen : modes[0] ?? "list" });
}

// ── Files ────────────────────────────────────────────────────────────────────────────────
export const serializeSpec = (s: AppSpec) => `${JSON.stringify(s, null, 2)}\n`;
