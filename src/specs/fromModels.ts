// Brings existing models and views into the specs: each Odoo model becomes an entity (its fields, statuses, screens and
// menu), one2many fields become master-detail pairs. A copy is made once; a link (a SpecLink) remembers the .vdoomodel or
// .vdooview file, and every build reads it again (refreshLinked) so the specs follow the file. Pure, like the rest of specs.
import { type OdooApp, type OdooModel, type ViewType, VIEW_TYPES, isViewMode, modelById, newId, titleCase, viewOf } from "../odoo/studioModel";
import { joinViews, viewsByName } from "../odoo/viewFile";
import {
  type AppSpec, type EntityKind, type MenuPlace, type SpecEntity, type SpecField, type SpecLink, type SpecRelation, SPEC_TYPES, fieldName, isNative, newEntity,
} from "./specModel";
import { modelNames } from "./buildApp";

/** The Odoo model an entity stands for: its own technical name, or Odoo's model it extends or uses. */
export const modelKey = (e: SpecEntity) => (isNative(e) ? e.nativeModel.trim() : e.technicalName.trim());

/** What an entity is, judged from how the models link to each other. */
function kindOf(app: OdooApp, m: OdooModel): EntityKind {
  const inApp = (name: string) => app.models.some((x) => x.name === name && x.id !== m.id);
  // A detail: a required many2one to a model that lists it with a one2many.
  const isDetail = m.fields.some((f) => f.ttype === "many2one" && inApp(f.comodel)
    && app.models.find((x) => x.name === f.comodel)?.fields.some((o) => o.ttype === "one2many" && o.comodel === m.name && o.inverseName === f.name));
  if (isDetail) return "supporting";
  const pickedBy = app.models.some((x) => x.id !== m.id && x.fields.some((f) => (f.ttype === "many2one" || f.ttype === "many2many") && f.comodel === m.name));
  const ownLinks = m.fields.some((f) => (f.ttype === "many2one" || f.ttype === "one2many") && inApp(f.comodel));
  return pickedBy && !ownLinks && m.fields.length <= 4 ? "lookup" : "main";
}

/** Where the module's menus put a model: under a "Configuration" menu, in the main menu, or nowhere. */
function menuOf(app: OdooApp, m: OdooModel, kind: EntityKind): MenuPlace {
  const actions = new Set(app.actions.filter((a) => a.modelId === m.id).map((a) => a.id));
  if (!app.menus.length) return newEntity(kind, "").menu;
  const menu = app.menus.find((x) => x.actionId && actions.has(x.actionId));
  if (!menu) return "none";
  const parent = app.menus.find((x) => x.id === menu.parentId);
  return parent && /config|setting/i.test(parent.name) ? "configuration" : "main";
}

/** The models of an app as spec entities and master-detail pairs. Entity and field ids are new. */
export function entitiesFromApp(app: OdooApp, link = ""): { entities: SpecEntity[]; relations: SpecRelation[] } {
  const ids = new Map(app.models.map((m) => [m.name, newId()]));
  const relations: SpecRelation[] = [];
  const entities = app.models.map((m): SpecEntity => {
    const kind = kindOf(app, m);
    const state = m.fields.find((f) => f.name === "state" && f.ttype === "selection");
    const fieldIds = new Map<string, string>();
    const fields = m.fields.flatMap((f): SpecField[] => {
      if (f === state) return [];
      if (f.ttype === "one2many") {
        if (ids.has(f.comodel) && f.inverseName) {
          const inverse = app.models.find((x) => x.name === f.comodel)?.fields.find((x) => x.name === f.inverseName);
          relations.push({ id: newId(), masterId: ids.get(m.name)!, detailId: ids.get(f.comodel)!, label: f.string || titleCase(f.name), cascade: inverse?.ondelete === "cascade", name: f.name });
        }
        return [];
      }
      if (!SPEC_TYPES.includes(f.ttype)) return [];
      const id = newId();
      fieldIds.set(f.id, id);
      return [{ id, label: f.string || titleCase(f.name), name: f.name, type: f.ttype, required: f.required,
        target: f.ttype === "many2one" || f.ttype === "many2many" ? ids.get(f.comodel) ?? f.comodel : "",
        options: f.ttype === "selection" ? f.selection.map(([, label]) => label).join(", ") : "", notes: f.help }];
    });
    const types = VIEW_TYPES.map((t) => t.type).filter((t) => viewOf(app, m.id, t));
    const action = app.actions.find((a) => a.modelId === m.id);
    const base = newEntity(kind, m.description || titleCase(m.name.split(".").pop() ?? m.name));
    const screens: ViewType[] = types.length ? types : base.screens;
    const modes = screens.filter(isViewMode);
    const hint = (id: string | undefined) => (id ? fieldIds.get(id) ?? "" : "");
    const kanban = viewOf(app, m.id, "kanban"), calendar = viewOf(app, m.id, "calendar"), graph = viewOf(app, m.id, "graph");
    return {
      ...base, id: ids.get(m.name)!, technicalName: m.extend ? "" : m.name, match: m.extend ? "extend" : "new", nativeModel: m.extend ? m.name : "",
      fields, statuses: state ? state.selection.map(([, label]) => label) : [], chatter: m.chatter, screens,
      defaultScreen: action?.viewModes.find((v) => modes.includes(v)) ?? modes[0] ?? "list",
      hints: { groupBy: hint(kanban?.arch.groupByFieldId), dateStart: hint(calendar?.arch.dateStartFieldId), dateStop: hint(calendar?.arch.dateStopFieldId),
        measure: hint(graph?.arch.measureFieldId) },
      menu: m.extend ? "none" : menuOf(app, m, kind), link,
    };
  });
  // Lookups list the entities that pick from them; a many2many pick means several values.
  for (const e of entities) {
    if (e.kind !== "lookup") continue;
    const pickers = entities.filter((x) => x.fields.some((f) => f.target === e.id));
    e.usedBy = pickers.map((x) => x.id);
    e.multiple = pickers.some((x) => x.fields.some((f) => f.target === e.id && f.type === "many2many"));
  }
  return { entities, relations };
}

/**
 * Puts entities into the specs. An entity for a model the specs already have (by technical name) is updated in place;
 * it keeps its id, kind, name, description and menu, and its fields keep their ids when the name matches. With "copy" new
 * models are added as entities; with "refresh" only the entities linked to `linkId` change. Returns the specs unchanged
 * when nothing differs.
 */
export function mergeEntities(spec: AppSpec, fresh: { entities: SpecEntity[]; relations: SpecRelation[] }, mode: "copy" | "refresh", linkId = ""): AppSpec {
  const idOf = new Map<string, string>();
  const freshKey = new Map(fresh.entities.map((e) => [e.id, modelKey(e)]));
  for (const f of fresh.entities) {
    const existing = spec.entities.find((e) => modelKey(e) === modelKey(f) && (mode === "copy" || e.link === linkId));
    if (existing) idOf.set(f.id, existing.id);
    else if (mode === "copy") idOf.set(f.id, f.id);
  }
  // A target that isn't among the specs' entities points at the model by name instead.
  const target = (t: string) => idOf.get(t) ?? freshKey.get(t) ?? t;
  let entities = spec.entities;
  for (const f of fresh.entities) {
    const id = idOf.get(f.id);
    if (!id) continue;
    const existing = entities.find((e) => e.id === id);
    const oldIds = new Map(existing?.fields.map((x) => [fieldName(x), x.id]) ?? []);
    const fieldIds = new Map<string, string>();
    const fields = f.fields.map((x) => { const keep = oldIds.get(fieldName(x)) ?? x.id; fieldIds.set(x.id, keep); return { ...x, id: keep, target: x.target ? target(x.target) : "" }; });
    const hints = Object.fromEntries(Object.entries(f.hints).map(([k, v]) => [k, v ? fieldIds.get(v) ?? "" : ""])) as unknown as SpecEntity["hints"];
    const updated: SpecEntity = { ...f, id, fields, hints, usedBy: [...new Set([...(existing?.usedBy ?? []), ...f.usedBy.map(target)])].filter((u) => u !== id),
      link: linkId || existing?.link || "",
      ...(existing ? { kind: existing.kind, name: existing.name, description: existing.description || f.description, menu: existing.menu, multiple: existing.multiple || f.multiple } : {}) };
    entities = existing ? entities.map((e) => (e.id === id ? updated : e)) : [...entities, updated];
  }
  const known = new Set(entities.map((e) => e.id));
  entities = entities.map((e) => ({ ...e, usedBy: e.usedBy.filter((u) => known.has(u)) }));
  const relations = [...spec.relations];
  for (const r of fresh.relations) {
    const masterId = idOf.get(r.masterId), detailId = idOf.get(r.detailId);
    if (masterId && detailId && !relations.some((x) => x.masterId === masterId && x.detailId === detailId)) relations.push({ ...r, masterId, detailId });
  }
  const next = { ...spec, entities, relations };
  return JSON.stringify(next) === JSON.stringify(spec) ? spec : next;
}

/** Copies (or, with `link`, links) the models of an app into the specs. */
export function copyIntoSpec(spec: AppSpec, app: OdooApp, link?: SpecLink): AppSpec {
  const withLink = link ? { ...spec, links: [...spec.links.filter((l) => l.id !== link.id), link] } : spec;
  return mergeEntities(withLink, entitiesFromApp(app, link?.id ?? ""), "copy", link?.id ?? "");
}

/** Updates the entities linked to each file from the file's latest models. `linked` maps link ids to what the file holds. */
export function refreshLinked(spec: AppSpec, linked: Map<string, OdooApp>): AppSpec {
  let next = spec;
  for (const l of spec.links) {
    const app = linked.get(l.id);
    if (app) next = mergeEntities(next, entitiesFromApp(app, l.id), "refresh", l.id);
  }
  return next;
}

/**
 * The linked .vdooview files' own views, in place of the default views the builder made for their entities' models.
 * Views are matched to the built models and fields by technical name.
 */
export function applyLinkedViews(built: OdooApp, spec: AppSpec, linked: Map<string, OdooApp>): { app: OdooApp; warnings: string[] } {
  const names = modelNames(spec);
  let app = built;
  const warnings: string[] = [];
  for (const l of spec.links) {
    const source = linked.get(l.id);
    if (!source?.views.length) continue;
    const models = new Set(spec.entities.filter((e) => e.link === l.id).map((e) => names.get(e.id)));
    const views = source.views.filter((v) => models.has(modelById(source, v.modelId)?.name));
    if (!views.length) continue;
    const part = viewsByName({ ...source, views });
    const joined = joinViews(app, { views: part.views, actions: [], menus: [] }, { missingModels: "skip" });
    app = joined.app;
    warnings.push(...joined.warnings);
  }
  return { app, warnings };
}
