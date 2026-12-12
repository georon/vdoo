// Reads a .vdoospecs file (or the JSON an AI proposes) defensively: unknown keys are dropped and missing ones get defaults,
// so a hand-edited file never crashes the specs page. Ids that are missing or repeated are replaced.
import { type OdooVersion, type TType, type ViewMode, type ViewType, ODOO_VERSIONS, VIEW_TYPES, isViewMode, newId } from "../odoo/studioModel";
import {
  type AppSpec, type EntityKind, type MenuPlace, type NativeMatch, type SpecEntity, type SpecField, type SpecLink, type SpecRelation, ENTITY_KINDS, MATCHES, MENU_PLACES, SPEC_TYPES, newSpec, newSpecRole, rolesFromText,
} from "./specModel";

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? v as Raw : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, d = "") => (typeof v === "string" ? v : typeof v === "number" ? String(v) : d);
const bool = (v: unknown, d = false) => (typeof v === "boolean" ? v : d);
const oneOf = <T extends string>(v: unknown, values: readonly T[], d: T): T => (values.includes(v as T) ? v as T : d);
const strings = (v: unknown) => (typeof v === "string" ? v.split(",") : arr(v)).map((x) => str(x).trim()).filter(Boolean);

/** Hands out ids, replacing missing and repeated ones (an AI may copy an entity and keep its id). */
function idMaker() {
  const used = new Set<string>();
  return (v: unknown) => {
    let id = str(v).trim();
    if (!id || used.has(id)) id = newId();
    used.add(id);
    return id;
  };
}

const VIEWS = VIEW_TYPES.map((v) => v.type);

function field(v: unknown, id: (v: unknown) => string): SpecField {
  const r = obj(v);
  // one2many isn't asked for field by field (it comes from master-detail), so it is read as a many2many.
  const type = r.type === "one2many" ? "many2many" : oneOf<TType>(r.type, SPEC_TYPES, "char");
  return { id: id(r.id), label: str(r.label), name: str(r.name), type, required: bool(r.required), target: str(r.target), options: strings(r.options).join(", "), notes: str(r.notes) };
}

function entity(v: unknown, id: (v: unknown) => string, fieldId: (v: unknown) => string): SpecEntity {
  const r = obj(v), h = obj(r.hints);
  const kind = oneOf<EntityKind>(r.kind, ENTITY_KINDS.map((k) => k.kind), "main");
  const screens = [...new Set(strings(r.screens).filter((s): s is ViewType => (VIEWS as string[]).includes(s)))];
  const modes = screens.filter(isViewMode);
  const defaultScreen = oneOf<ViewMode>(r.defaultScreen, modes, modes[0] ?? "list");
  return {
    id: id(r.id), kind, name: str(r.name), technicalName: str(r.technicalName), description: str(r.description),
    match: oneOf<NativeMatch>(r.match, MATCHES.map((m) => m.match), "new"), nativeModel: str(r.nativeModel),
    fields: arr(r.fields).map((f) => field(f, fieldId)),
    usedBy: strings(r.usedBy), multiple: bool(r.multiple), statuses: strings(r.statuses), chatter: bool(r.chatter, kind === "main"),
    screens: r.screens === undefined ? ["list", "form"] : screens, defaultScreen,
    hints: { groupBy: str(h.groupBy), dateStart: str(h.dateStart), dateStop: str(h.dateStop), measure: str(h.measure) },
    menu: oneOf<MenuPlace>(r.menu, MENU_PLACES.map((m) => m.place), kind === "main" ? "main" : kind === "lookup" ? "configuration" : "none"),
    link: str(r.link),
    ...(str(r.source).trim() ? { source: str(r.source).trim() } : {}),
    ...(Array.isArray(r.access) ? { access: r.access.map((x) => { const a = obj(x);
      return { roleId: str(a.roleId), create: bool(a.create), read: bool(a.read), write: bool(a.write), unlink: bool(a.unlink), own: bool(a.own) }; }).filter((a) => a.roleId) } : {}),
    ...(arr(r.fieldAccess).length ? { fieldAccess: arr(r.fieldAccess).map((x) => { const a = obj(x);
      return { fieldId: str(a.fieldId), roleId: str(a.roleId), see: bool(a.see, true), change: bool(a.change, true) }; }).filter((a) => a.fieldId && a.roleId && !(a.see && a.change)) } : {}),
  };
}

export function normalizeSpec(raw: unknown): AppSpec {
  const r = obj(raw);
  const base = newSpec();
  const entityId = idMaker(), fieldId = idMaker(), relationId = idMaker();
  const entities = arr(r.entities).map((e) => entity(e, entityId, fieldId));
  const ids = new Set(entities.map((e) => e.id));
  // References to entities that aren't there are dropped. Hints may name fields the builder adds (the status, a lookup's
  // link), so they are kept; the builder ignores one that names no field.
  for (const e of entities) e.usedBy = [...new Set(e.usedBy.filter((u) => ids.has(u) && u !== e.id))];
  const relations: SpecRelation[] = arr(r.relations).map((v) => {
    const x = obj(v);
    const name = str(x.name).trim();
    return { id: relationId(x.id), masterId: str(x.masterId), detailId: str(x.detailId), label: str(x.label), cascade: bool(x.cascade, true), ...(name ? { name } : {}) };
  }).filter((x) => ids.has(x.masterId) && ids.has(x.detailId));
  const linkId = idMaker();
  const links: SpecLink[] = arr(r.links).map((v) => {
    const x = obj(v);
    return { id: linkId(x.id), path: str(x.path), kind: x.kind === "vdooview" ? "vdooview" : "vdoomodel", name: str(x.name) } as SpecLink;
  }).filter((l) => l.path);
  const linkIds = new Set(links.map((l) => l.id));
  for (const e of entities) if (!linkIds.has(e.link)) e.link = "";
  return {
    ...base,
    name: str(r.name), technicalName: str(r.technicalName), summary: str(r.summary), description: str(r.description), category: str(r.category, base.category),
    odooVersion: oneOf<OdooVersion>(r.odooVersion, ODOO_VERSIONS, "19.0"), author: str(r.author),
    audience: str(r.audience), roles: Array.isArray(r.roles) ? r.roles.map((x) => { const o = obj(x);
      return newSpecRole({ ...(str(o.id) ? { id: str(o.id) } : {}), name: str(o.name), description: str(o.description), builtin: bool(o.builtin), ref: bool(o.builtin) ? str(o.ref).trim() : "" }); })
      : rolesFromText(str(r.roles)), goals: str(r.goals), depends: [...new Set(strings(r.depends))],
    entities, relations, links, openQuestions: str(r.openQuestions),
  };
}

/** Reads a .vdoospecs file. Throws when it isn't JSON or isn't specs. */
export function parseSpec(text: string): AppSpec {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error("it isn't valid JSON"); }
  const r = obj(raw);
  if (r.format !== undefined && r.format !== "vdoospecs") throw new Error("it isn't a vdoo specs file");
  if (r.format === undefined && !Array.isArray(r.entities)) throw new Error("it has no entities");
  return normalizeSpec(raw);
}
