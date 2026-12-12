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

/** An entity renamed as it was brought in, because its name or model was taken: [old name, new name]. */
export type Renamed = [from: string, to: string];

/** The model name an entity had in the file it was brought in from. */
const sourceKey = (e: SpecEntity) => e.source || modelKey(e);

/**
 * Names for the incoming entities of a copy. An entity whose name (in any case) or model is in the specs already is
 * added again as `Name1` / `x_model1` (then 2, 3…), never merged; the file's model name is kept as `source`. Odoo's own
 * models (extended or used) aren't renamed: they can't be there twice, so they are merged instead (see mergeEntities).
 */
function renamesFor(spec: AppSpec, incoming: SpecEntity[]) {
  const names = new Set(spec.entities.map((e) => e.name.trim().toLowerCase()));
  const models = new Set(modelNames(spec).values());
  const renames = new Map<string, Pick<SpecEntity, "name" | "technicalName" | "source">>();
  for (const f of incoming) {
    if (isNative(f)) continue;
    const name = f.name.trim(), model = f.technicalName.trim();
    let n = 0;
    const suffix = () => (n ? String(n) : "");
    while (names.has(`${name}${suffix()}`.toLowerCase()) || (model && models.has(`${model}${suffix()}`))) n++;
    names.add(`${name}${suffix()}`.toLowerCase());
    if (model) models.add(`${model}${suffix()}`);
    if (n) renames.set(f.id, { name: `${name}${n}`, technicalName: model ? `${model}${n}` : "", source: model });
  }
  return renames;
}

/**
 * Puts entities into the specs. With "copy" every model is added as a new entity, renamed when its name or model is
 * taken (see renamesFor); only Odoo's own models merge into the entity already there. With "refresh" the entities
 * linked to `linkId` are updated in place from their file (matched by the model name they had there): each keeps its id,
 * kind, names, description and menu, and its fields keep their ids when the name matches. Returns the specs unchanged
 * when nothing differs.
 */
export function mergeEntities(spec: AppSpec, fresh: { entities: SpecEntity[]; relations: SpecRelation[] }, mode: "copy" | "refresh", linkId = ""): AppSpec {
  return merge(spec, fresh, mode, linkId).spec;
}

function merge(spec: AppSpec, fresh: { entities: SpecEntity[]; relations: SpecRelation[] }, mode: "copy" | "refresh", linkId: string): { spec: AppSpec; renamed: Renamed[] } {
  const idOf = new Map<string, string>();
  const freshKey = new Map(fresh.entities.map((e) => [e.id, modelKey(e)]));
  const renames = mode === "copy" ? renamesFor(spec, fresh.entities) : new Map();
  for (const f of fresh.entities) {
    const existing = mode === "copy"
      ? isNative(f) ? spec.entities.find((e) => isNative(e) && modelKey(e) === modelKey(f)) : undefined
      : spec.entities.find((e) => e.link === linkId && sourceKey(e) === modelKey(f));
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
    const updated: SpecEntity = { ...f, ...renames.get(f.id), id, fields, hints, usedBy: [...new Set([...(existing?.usedBy ?? []), ...f.usedBy.map(target)])].filter((u) => u !== id),
      link: linkId || existing?.link || "",
      ...(existing ? { kind: existing.kind, name: existing.name, description: existing.description || f.description, menu: existing.menu, multiple: existing.multiple || f.multiple } : {}),
      // A renamed linked entity keeps its own model name; the file's is its source.
      ...(existing?.source ? { technicalName: existing.technicalName, source: existing.source } : {}) };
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
  const renamed = [...renames.entries()].map(([id, r]): Renamed => [fresh.entities.find((e) => e.id === id)!.name, r.name]);
  return { spec: JSON.stringify(next) === JSON.stringify(spec) ? spec : next, renamed };
}

/** Copies (or, with `link`, links) the models of an app into the specs. */
export function copyIntoSpec(spec: AppSpec, app: OdooApp, link?: SpecLink): AppSpec {
  return bringIntoSpec(spec, app, link).spec;
}

/** As copyIntoSpec, and the entities that were renamed because their names were taken, to tell the person. */
export function bringIntoSpec(spec: AppSpec, app: OdooApp, link?: SpecLink): { spec: AppSpec; renamed: Renamed[] } {
  const withLink = link ? { ...spec, links: [...spec.links.filter((l) => l.id !== link.id), link] } : spec;
  return merge(withLink, entitiesFromApp(app, link?.id ?? ""), "copy", link?.id ?? "");
}

/** "renamed Equipment → Equipment1, Part → Part1", or "" when nothing was. */
export const renamedText = (renamed: Renamed[]) => (renamed.length ? `renamed ${renamed.map(([a, b]) => `${a} → ${b}`).join(", ")}` : "");

/** What to tell the person after bringing in a file's models. */
export const bringInMessage = (link: boolean, count: number, fileName: string, renamed: Renamed[]) =>
  `${link ? "Linked" : "Copied"} ${count} model${count === 1 ? "" : "s"} from ${fileName}`
  + (renamed.length ? `; ${renamedText(renamed)}, because the names were taken` : "")
  + (link ? ". Each build reads the file again." : ".");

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
    // The file's model name → the built one (they differ for an entity renamed when it was brought in).
    const builtName = new Map(spec.entities.filter((e) => e.link === l.id).map((e) => [sourceKey(e), names.get(e.id)!]));
    const views = source.views.filter((v) => builtName.has(modelById(source, v.modelId)?.name ?? ""));
    if (!views.length) continue;
    const models = source.models.map((m) => ({ ...m, name: builtName.get(m.name) ?? m.name }));
    const part = viewsByName({ ...source, models, views });
    const joined = joinViews(app, { views: part.views, actions: [], menus: [] }, { missingModels: "skip" });
    app = joined.app;
    warnings.push(...joined.warnings);
  }
  return { app, warnings };
}
