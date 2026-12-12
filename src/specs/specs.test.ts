// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { generateAddon } from "../odoo/generateAddon";
import { importOdooFiles } from "../odoo/importOdoo";
import { normalizeApp } from "../odoo/normalize";
import { deserialize } from "../odoo/modelFile";
import { appFilesText, appFromSpec, appModelText, appViewText } from "./appFiles";
import { appFromFile } from "./readModels";
import { validateApp } from "../odoo/validateApp";
import { modelByName, viewOf } from "../odoo/studioModel";
import { exampleSpecs } from "./exampleSpecs";
import { exampleApp } from "../odoo/exampleApp";
import { applyLinkedViews, bringIntoSpec, copyIntoSpec, refreshLinked, renamedText } from "./fromModels";
import { plural, specProblems, specToApp, statusFieldId } from "./buildApp";
import { normalizeSpec, parseSpec } from "./normalizeSpec";
import { STEPS, stepIndex } from "./questions";
import {
  type AppSpec, addEntity, addSpecField, entitiesOf, entityForModel, linkTargets, newSpecRole, setSpecAccess, ownMains, pickNative, pickedNatives, fieldName, newEntity, newSpec, newSpecField, removeEntity, removeLink, removeSpecField, serializeSpec, setScreens, setSpecFieldAccess, specFieldAccessOf, suggestNative, updateEntity,
} from "./specModel";

const model = (spec = exampleSpecs(), name: string) => modelByName(specToApp(spec), name)!;
const fieldNames = (spec: ReturnType<typeof exampleSpecs>, name: string) => model(spec, name).fields.map((f) => f.name);

describe("example specs", () => {
  it("have no problems, and build an app with none", () => {
    expect(specProblems(exampleSpecs())).toEqual([]);
    expect(validateApp(specToApp(exampleSpecs())).map((p) => p.message)).toEqual([]);
  });

  it("build the same app twice", () => {
    const spec = exampleSpecs();
    expect(generateAddon(specToApp(spec))).toEqual(generateAddon(specToApp(normalizeSpec(JSON.parse(serializeSpec(spec))))));
  });

  it("make a model per entity, except Odoo's models used as they are", () => {
    const app = specToApp(exampleSpecs());
    expect(app.models.map((m) => m.name).sort()).toEqual([
      "x_equipment_maintenance.equipment", "x_equipment_maintenance.equipment_category", "x_equipment_maintenance.maintenance_request",
      "x_equipment_maintenance.spare_part", "x_equipment_maintenance.tag"]);
    expect(app.depends).toEqual(["hr", "product"]);
  });

  it("turn lookups into many2one and many2many fields", () => {
    const req = model(undefined, "x_equipment_maintenance.maintenance_request");
    expect(req.fields.find((f) => f.name === "tag_ids")).toMatchObject({ ttype: "many2many", comodel: "x_equipment_maintenance.tag" });
    expect(req.fields.find((f) => f.name === "technician_id")).toMatchObject({ ttype: "many2one", comodel: "hr.employee" });
    expect(model(undefined, "x_equipment_maintenance.equipment").fields.find((f) => f.name === "equipment_category_id"))
      .toMatchObject({ ttype: "many2one", comodel: "x_equipment_maintenance.equipment_category" });
  });

  it("turn master-detail into a required many2one and a one2many", () => {
    const part = model(undefined, "x_equipment_maintenance.spare_part");
    expect(part.fields[0]).toMatchObject({ name: "maintenance_request_id", ttype: "many2one", required: true, ondelete: "cascade" });
    const req = model(undefined, "x_equipment_maintenance.maintenance_request");
    expect(req.fields.find((f) => f.ttype === "one2many")).toMatchObject({ name: "spare_part_ids", string: "Spare parts", inverseName: "maintenance_request_id" });
  });

  it("turn statuses into a status bar with a button per step", () => {
    const app = specToApp(exampleSpecs());
    const req = modelByName(app, "x_equipment_maintenance.maintenance_request")!;
    const state = req.fields.find((f) => f.name === "state")!;
    expect(state.selection.map(([k]) => k)).toEqual(["new", "in_progress", "repaired", "scrapped"]);
    expect(state.default).toBe("new");
    const form = viewOf(app, req.id, "form")!.arch;
    expect(form.statusbarFieldId).toBe(state.id);
    expect(form.buttons.map((b) => [b.string, b.invisible])).toEqual([
      ["In progress", "state != 'new'"], ["Repaired", "state != 'in_progress'"], ["Scrapped", "state != 'repaired'"], ["Back to New", "state == 'new'"]]);
    expect(req.fields.some((f) => f.name === "currency_id")).toBe(true);
  });

  it("build the screens from the hints, and menus by place", () => {
    const app = specToApp(exampleSpecs());
    const req = modelByName(app, "x_equipment_maintenance.maintenance_request")!;
    const field = (id: string) => req.fields.find((f) => f.id === id)?.name;
    expect(field(viewOf(app, req.id, "kanban")!.arch.groupByFieldId)).toBe("state");
    expect(field(viewOf(app, req.id, "calendar")!.arch.dateStartFieldId)).toBe("scheduled_date");
    expect(field(viewOf(app, req.id, "graph")!.arch.measureFieldId)).toBe("repair_cost");
    expect(app.actions.find((a) => a.modelId === req.id)!.viewModes[0]).toBe("kanban");
    const root = app.menus.find((m) => m.parentId === null)!;
    const config = app.menus.find((m) => m.name === "Configuration")!;
    expect(app.menus.filter((m) => m.parentId === root.id).map((m) => m.name)).toEqual(["Equipment", "Maintenance requests", "Configuration"]);
    expect(app.menus.filter((m) => m.parentId === config.id).map((m) => m.name)).toEqual(["Equipment categories", "Tags"]);
    // Spare parts open from their request, so they get no menu.
    expect(app.menus.some((m) => m.name === "Spare parts")).toBe(false);
  });

  it("generate an addon", () => {
    const paths = generateAddon(specToApp(exampleSpecs())).map((f) => f.path);
    expect(paths).toContain("models/x_equipment_maintenance_maintenance_request.py");
    expect(paths).toContain("views/menus.xml");
  });
});

describe("building from specs", () => {
  it("adds a name field when there is no text field, and uses the first text field otherwise", () => {
    let spec = addEntity(newSpec("Fleet"), newEntity("main", "Trip", { fields: [newSpecField({ label: "Distance", type: "float" })] }));
    expect(fieldNames(spec, "x_fleet.trip")).toEqual(["name", "distance"]);
    spec = addEntity(newSpec("Fleet"), newEntity("main", "Trip", { fields: [newSpecField({ label: "Title" })] }));
    const m = model(spec, "x_fleet.trip");
    expect(m.fields.map((f) => f.name)).toEqual(["title"]);
    expect(m.recName).toBe(m.fields[0].id);
    expect(validateApp(specToApp(spec)).map((p) => p.message)).toEqual([]);
  });

  it("extends an Odoo model with the fields asked for", () => {
    const spec = addEntity(addEntity(newSpec("Clubs"), newEntity("main", "Club")),
      newEntity("supporting", "Member", { match: "extend", nativeModel: "res.partner", fields: [newSpecField({ label: "Member since", type: "date" })] }));
    const m = model(spec, "res.partner");
    expect(m).toMatchObject({ extend: true });
    expect(m.fields.map((f) => f.name)).toEqual(["member_since"]);
    expect(specToApp(spec).views.some((v) => v.modelId === m.id)).toBe(false);
  });

  it("points at an entity's model or at an Odoo model", () => {
    let spec = addEntity(newSpec("Library"), newEntity("main", "Book"));
    const book = spec.entities[0];
    spec = addEntity(spec, newEntity("main", "Loan", { fields: [newSpecField({ label: "Book", type: "many2one", target: book.id }),
      newSpecField({ label: "Member", type: "many2one", target: "res.partner", required: true })] }));
    const loan = model(spec, "x_library.loan");
    // Loan has no text field, so a name is added first.
    expect(loan.fields.map((f) => [f.name, f.comodel, f.ondelete])).toEqual([["name", "", "set null"], ["book_id", "x_library.book", "set null"], ["member_id", "res.partner", "restrict"]]);
  });
});

describe("names and links the build makes", () => {
  it("uses a field the user already typed as a lookup's link instead of adding <name>_2", () => {
    let spec = addEntity(newSpec("Providers"), newEntity("main", "Provider", { fields: [newSpecField({ label: "Name", name: "name" }),
      newSpecField({ label: "Service", name: "service_id", type: "many2one", target: "" })] }));
    const provider = spec.entities[0];
    spec = addEntity(spec, newEntity("lookup", "Service", { usedBy: [provider.id] }));
    const m = model(spec, "x_providers.provider");
    expect(m.fields.filter((f) => f.name.startsWith("service_id")).map((f) => [f.name, f.ttype, f.comodel])).toEqual([["service_id", "many2one", "x_providers.service"]]);
    expect(specProblems(spec).map((p) => p.message).join("\n")).not.toContain("would be called");
  });

  it("says when a lookup's link clashes with a field of another kind", () => {
    let spec = addEntity(newSpec("Providers"), newEntity("main", "Provider", { fields: [newSpecField({ label: "Name", name: "name" }),
      newSpecField({ label: "Service", name: "service_id" })] }));
    spec = addEntity(spec, newEntity("lookup", "Service", { usedBy: [spec.entities[0].id] }));
    expect(model(spec, "x_providers.provider").fields.map((f) => f.name)).toContain("service_id_2");
    expect(specProblems(spec).find((p) => p.message.includes('would be called "service_id_2"'))?.step).toBe("lookups");
    expect(validateApp(specToApp(spec)).map((p) => p.message).join("\n")).toContain("looks like a second copy");
  });

  it("writes labels for people and plurals in the name's own case", () => {
    expect(plural("Category")).toBe("Categories");
    expect(plural("EB_SERVICE_CATEGORY")).toBe("EB_SERVICE_CATEGORIES");
    expect(plural("Box")).toBe("Boxes");
    const spec = addEntity(newSpec("Providers"), newEntity("main", "EB_SERVICE_CATEGORY", { fields: [newSpecField({ label: "name", name: "name" }),
      newSpecField({ label: "PHONE", name: "phone", notes: "Checked by a hand-written constraint" })] }));
    const app = specToApp(spec), m = app.models[0];
    expect(m.description).toBe("Eb Service Category");
    expect(app.actions[0].name).toBe("Eb Service Categories");
    expect(m.fields.map((f) => f.string)).toEqual(["Name", "Phone"]);
    // Notes are for developers: a comment in the code, not a tooltip.
    const phone = m.fields.find((f) => f.name === "phone")!;
    expect([phone.help, phone.note]).toEqual(["", "Checked by a hand-written constraint"]);
    expect(generateAddon(app).find((f) => f.path.startsWith("models/x_providers"))!.content)
      .toContain("    # Checked by a hand-written constraint\n    phone = fields.Char(");
  });

  it("takes the keys of a choice field from key=Label", () => {
    const spec = addEntity(newSpec("Slots"), newEntity("main", "Slot", { fields: [newSpecField({ label: "Name", name: "name" }),
      newSpecField({ label: "Day", name: "dayofweek", type: "selection", options: "0=Monday, 1: Tuesday, Wednesday" })] }));
    expect(model(spec, "x_slots.slot").fields.find((f) => f.name === "dayofweek")!.selection)
      .toEqual([["0", "Monday"], ["1", "Tuesday"], ["wednesday", "Wednesday"]]);
  });
});

describe("checks", () => {
  it("ask for the missing answers", () => {
    let spec = newSpec();
    expect(specProblems(spec).map((p) => p.step)).toEqual(["app", "entities"]);
    spec = addEntity({ ...spec, name: "X" }, newEntity("main", "Thing", { fields: [newSpecField({ label: "Kind", type: "selection" }), newSpecField({ label: "Owner", type: "many2one" })],
      screens: ["calendar"] }));
    expect(specProblems(spec).map((p) => p.message)).toEqual([
      "Thing: the choice field Kind needs its choices.", "Thing: say what the field Owner links to.", "Thing has a calendar but no date field."]);
    spec = addEntity(spec, newEntity("lookup", "Colour"));
    expect(specProblems(spec).some((p) => p.step === "lookups")).toBe(true);
  });
});

describe("edits", () => {
  it("removing an entity removes what points at it", () => {
    const spec = exampleSpecs();
    const equipment = spec.entities.find((e) => e.name === "Equipment")!;
    const next = removeEntity(spec, equipment.id);
    expect(next.entities.flatMap((e) => e.fields).some((f) => f.target === equipment.id)).toBe(false);
    expect(next.entities.some((e) => e.usedBy.includes(equipment.id))).toBe(false);
    const req = spec.entities.find((e) => e.name === "Maintenance request")!;
    expect(removeEntity(spec, req.id).relations).toEqual([]);
  });

  it("removing a field clears the hints that use it", () => {
    const spec = exampleSpecs();
    const req = spec.entities.find((e) => e.name === "Maintenance request")!;
    expect(entitiesOf(removeSpecField(spec, req.id, req.hints.measure), "main")[1].hints.measure).toBe("");
  });

  it("keeps the default screen among the screens", () => {
    const spec = exampleSpecs();
    const req = spec.entities.find((e) => e.name === "Maintenance request")!;
    expect(setScreens(spec, req.id, ["list", "form"]).entities.find((e) => e.id === req.id)!.defaultScreen).toBe("list");
  });

  it("names fields from their labels", () => {
    expect(fieldName(newSpecField({ label: "Request date" }))).toBe("request_date");
    expect(fieldName(newSpecField({ label: "Vendor", type: "many2one" }))).toBe("vendor_id");
    expect(fieldName(newSpecField({ label: "Tags", type: "many2many" }))).toBe("tags_ids");
    expect(fieldName(newSpecField({ label: "2nd phone" }))).toBe("x_2nd_phone");
  });

  it("suggests Odoo's own models", () => {
    expect(suggestNative("Vendor")?.model).toBe("res.partner");
    expect(suggestNative("Employees")?.model).toBe("hr.employee");
    expect(suggestNative("Sales order")?.model).toBe("sale.order");
    expect(suggestNative("Booking")).toBeUndefined();
  });
});

describe("files", () => {
  it("round-trip through JSON", () => {
    const spec = updateEntity(exampleSpecs(), exampleSpecs().entities[0].id, {});
    expect(parseSpec(serializeSpec(spec))).toEqual(spec);
  });

  it("read hand-written or AI-written specs defensively", () => {
    const spec = parseSpec(JSON.stringify({ format: "vdoospecs", name: "Gym", entities: [
      { id: "a", kind: "main", name: "Class", fields: [{ label: "Start", type: "datetime" }, { label: "Lines", type: "one2many" }], screens: "calendar, list, nonsense", usedBy: ["zzz"] },
      { id: "a", kind: "weird", name: "Copy" }], relations: [{ masterId: "a", detailId: "missing" }] }));
    expect(spec.entities.map((e) => e.kind)).toEqual(["main", "main"]);
    expect(new Set(spec.entities.map((e) => e.id)).size).toBe(2);
    expect(spec.entities[0].screens).toEqual(["calendar", "list"]);
    expect(spec.entities[0].fields[1].type).toBe("many2many");
    expect(spec.entities[0].usedBy).toEqual([]);
    expect(spec.relations).toEqual([]);
    expect(() => parseSpec("{")).toThrow("valid JSON");
    expect(() => parseSpec(JSON.stringify({ format: "vdoo" }))).toThrow("isn't a vdoo specs file");
  });
});

// .claude/ is git-ignored, so a fresh clone may not have the skill.
const SKILL = ".claude/skills/grill-odoo-specs/SKILL.md";
describe("the grill-odoo-specs skill", () => {
  it.skipIf(!existsSync(SKILL))("asks the same steps as the specs page", () => {
    const skill = readFileSync(SKILL, "utf8");
    for (const step of STEPS) expect(skill, `the skill should have the step "${step.title}"`).toContain(`. ${step.title}`);
  });
});

describe("models and views brought into the specs", () => {
  const source = exampleApp();
  const request = source.models.find((m) => m.name === "x_purchase_request.request")!;

  it("copy each model as an entity: fields, statuses, screens and master-detail lines", () => {
    const spec = copyIntoSpec(newSpec("Requests"), source);
    expect(spec.links).toEqual([]);
    const e = spec.entities.find((x) => x.technicalName === "x_purchase_request.request")!;
    const line = spec.entities.find((x) => x.technicalName === "x_purchase_request.line")!;
    expect(e).toMatchObject({ kind: "main", name: request.description, match: "new", chatter: true, link: "" });
    expect(line.kind).toBe("supporting");
    // The state selection becomes the statuses; one2many lines become a master-detail pair.
    expect(e.statuses).toEqual(request.fields.find((f) => f.name === "state")!.selection.map(([, label]) => label));
    expect(e.fields.some((f) => f.name === "state")).toBe(false);
    expect(spec.relations).toMatchObject([{ masterId: e.id, detailId: line.id }]);
    expect(e.screens).toEqual(expect.arrayContaining(["form", "list", "kanban", "calendar", "pivot", "graph", "search"]));
    // Screen hints point at the copied fields: the calendar's start date.
    expect(e.fields.find((f) => f.id === e.hints.dateStart)?.name).toBe("request_date");
    // Built again, the models have the same fields.
    const built = specToApp(spec);
    for (const m of source.models) {
      const names = modelByName(built, m.name)!.fields.map((f) => f.name);
      expect(names).toEqual(expect.arrayContaining(m.fields.map((f) => f.name).filter((n) => n !== "line_count")));
    }
    expect(validateApp(built)).toEqual([]);
  });

  it("add a model whose name is taken again, renamed Name1, Name2…, with its own lines and links", () => {
    const once = copyIntoSpec(newSpec("Requests"), source);
    const { spec: twice, renamed } = bringIntoSpec(once, source);
    const own = (s: typeof once) => s.entities.filter((e) => e.match === "new");
    expect(own(twice)).toHaveLength(own(once).length * 2);
    expect(renamed).toContainEqual([request.description, `${request.description}1`]);
    expect(renamedText(renamed)).toContain(`${request.description} → ${request.description}1`);
    const copy = twice.entities.find((e) => e.name === `${request.description}1`)!;
    expect(copy).toMatchObject({ technicalName: `${request.name}1`, source: request.name });
    // The copy's lines and links point at the other copies, not at the first ones.
    const line = twice.entities.find((e) => e.technicalName === "x_purchase_request.line1")!;
    expect(twice.relations).toHaveLength(2);
    expect(twice.relations).toContainEqual(expect.objectContaining({ masterId: copy.id, detailId: line.id }));
    const firstIds = new Set(once.entities.map((e) => e.id));
    expect(copy.fields.filter((f) => f.target && firstIds.has(f.target))).toEqual([]);
    // A third time counts on.
    const thrice = copyIntoSpec(twice, source);
    expect(thrice.entities.find((e) => e.technicalName === `${request.name}2`)?.name).toBe(`${request.description}2`);
    // Every copy builds as its own model.
    const built = specToApp(thrice);
    expect(validateApp(built)).toEqual([]);
    expect(modelByName(built, `${request.name}2`)).toBeTruthy();
  });

  it("rename on a taken name in any case, or a taken model, and skip numbers already used", () => {
    let spec = addEntity(newSpec("Requests"), newEntity("main", request.description.toUpperCase()));
    spec = addEntity(spec, newEntity("main", `${request.description}1`));
    const named = bringIntoSpec(spec, { ...source, models: [request], views: [], actions: [], menus: [] });
    expect(named.renamed).toEqual([[request.description, `${request.description}2`]]);
    const byModel = addEntity(newSpec("Requests"), newEntity("main", "Something else", { technicalName: request.name }));
    expect(bringIntoSpec(byModel, { ...source, models: [request], views: [], actions: [], menus: [] }).renamed)
      .toEqual([[request.description, `${request.description}1`]]);
    expect(bringIntoSpec(newSpec("Requests"), source).renamed).toEqual([]);
  });

  it("merge one of Odoo's own models instead of adding it twice", () => {
    const partner = { ...request, id: "partner1", name: "res.partner", extend: true, description: "Contact",
      fields: [{ ...request.fields[0], id: "f_vip001", name: "x_vip", ttype: "boolean" as const, string: "VIP" }] };
    const app = { ...source, models: [partner], views: [], actions: [], menus: [] };
    const once = copyIntoSpec(newSpec("Requests"), app);
    const { spec: twice, renamed } = bringIntoSpec(once, app);
    expect(renamed).toEqual([]);
    expect(twice.entities.filter((e) => e.nativeModel === "res.partner")).toHaveLength(1);
  });

  it("link a file whose model name is taken: the renamed entity follows the file, and gets its views", () => {
    const taken = copyIntoSpec(newSpec("Requests"), source);
    const link = { id: "lnk00002", path: "requests.vdooview", kind: "vdooview" as const, name: "requests.vdooview" };
    const spec = copyIntoSpec(taken, source, link);
    const e = spec.entities.find((x) => x.link === "lnk00002" && x.source === request.name)!;
    expect(e).toMatchObject({ name: `${request.description}1`, technicalName: `${request.name}1` });
    const changed = { ...source, models: source.models.map((m) => (m.id === request.id ? { ...m, fields: [...m.fields, { ...m.fields[0], id: "newf0002", name: "x_urgent", ttype: "boolean" as const, string: "Urgent" }] } : m)) };
    const refreshed = refreshLinked(spec, new Map([["lnk00002", changed]]));
    const after = refreshed.entities.find((x) => x.id === e.id)!;
    expect(after).toMatchObject({ name: e.name, technicalName: e.technicalName, source: request.name });
    expect(after.fields.map((f) => f.name)).toContain("x_urgent");
    // The entities copied first aren't touched by the link.
    expect(refreshed.entities.filter((x) => x.link === "")).toEqual(spec.entities.filter((x) => x.link === ""));
    expect(refreshLinked(refreshed, new Map([["lnk00002", changed]]))).toBe(refreshed);
    const { app, warnings } = applyLinkedViews(specToApp(refreshed), refreshed, new Map([["lnk00002", changed]]));
    expect(warnings, warnings.join("\n")).toEqual([]);
    const form = viewOf(app, modelByName(app, `${request.name}1`)!.id, "form")!.arch;
    expect(form.buttons.map((b) => b.string)).toEqual(viewOf(source, request.id, "form")!.arch.buttons.map((b) => b.string));
    // The source is kept in the file.
    expect(parseSpec(serializeSpec(refreshed)).entities.find((x) => x.id === e.id)?.source).toBe(request.name);
  });

  it("link a file: a build reads it again, keeping the entity's ids and name", () => {
    const link = { id: "lnk00001", path: "requests.vdooview", kind: "vdooview" as const, name: "requests.vdooview" };
    const spec = copyIntoSpec(newSpec("Requests"), source, link);
    const e = spec.entities.find((x) => x.technicalName === request.name)!;
    expect(e.link).toBe("lnk00001");
    const renamed = updateEntity(spec, e.id, { name: "Purchase ask" });
    // The file gains a field.
    const changed = { ...source, models: source.models.map((m) => (m.id === request.id ? { ...m, fields: [...m.fields, { ...m.fields[0], id: "newf0001", name: "x_urgent", ttype: "boolean" as const, string: "Urgent" }] } : m)) };
    const refreshed = refreshLinked(renamed, new Map([["lnk00001", changed]]));
    const after = refreshed.entities.find((x) => x.id === e.id)!;
    expect(after.name).toBe("Purchase ask");
    expect(after.fields.map((f) => f.name)).toContain("x_urgent");
    // Fields already there keep their ids.
    expect(after.fields.find((f) => f.name === "amount")!.id).toBe(e.fields.find((f) => f.name === "amount")!.id);
    expect(refreshLinked(refreshed, new Map([["lnk00001", changed]]))).toBe(refreshed);
    // The linked views replace the default ones the builder makes.
    const { app, warnings } = applyLinkedViews(specToApp(refreshed), refreshed, new Map([["lnk00001", changed]]));
    expect(warnings, warnings.join("\n")).toEqual([]);
    const form = viewOf(app, modelByName(app, request.name)!.id, "form")!.arch;
    expect(form.buttons.map((b) => b.string)).toEqual(viewOf(source, request.id, "form")!.arch.buttons.map((b) => b.string));
    // Stopping the link keeps the entities.
    const unlinked = removeLink(refreshed, "lnk00001");
    expect(unlinked.links).toEqual([]);
    expect(unlinked.entities.every((x) => x.link === "")).toBe(true);
  });

  it("are kept in the file, and a link to nothing is dropped", () => {
    const spec = copyIntoSpec(newSpec("Requests"), source, { id: "lnk00001", path: "../m/requests.vdoomodel", kind: "vdoomodel", name: "requests.vdoomodel" });
    const read = parseSpec(serializeSpec(spec));
    expect(read.links).toEqual(spec.links);
    expect(read.entities.map((e) => e.link)).toEqual(spec.entities.map(() => "lnk00001"));
    const dangling = normalizeSpec({ ...spec, links: [] });
    expect(dangling.entities.every((e) => e.link === "")).toBe(true);
  });
});

describe("Odoo's built-in models first, then links to them", () => {
  it("puts the built-in models step before the main entities", () => {
    expect(stepIndex("native")).toBeLessThan(stepIndex("entities"));
  });
  it("picks an Odoo model once, before the app's own entities, and offers it and earlier main entities as link targets", () => {
    let spec = addEntity(newSpec("Repairs"), newEntity("main", "Request"));
    spec = addEntity(spec, newEntity("main", "Visit"));
    spec = pickNative(pickNative(spec, "res.partner"), "res.partner");
    expect(pickedNatives(spec).map((e) => e.nativeModel)).toEqual(["res.partner"]);
    expect(spec.entities[0].nativeModel).toBe("res.partner");
    const [request, visit] = ownMains(spec);
    expect(linkTargets(spec, request.id).mains.map((e) => e.name)).toEqual(["Request"]);
    expect(linkTargets(spec, visit.id).mains.map((e) => e.name)).toEqual(["Request", "Visit"]);
    expect(linkTargets(spec, visit.id).odoo.map((e) => e.nativeModel)).toEqual(["res.partner"]);
    // A link to the picked contact model builds as a many2one to res.partner, and nothing is written for res.partner itself.
    const contact = entityForModel(spec, "res.partner")!;
    spec = addSpecField(spec, visit.id, newSpecField({ label: "Customer", type: "many2one", target: contact.id }));
    spec = addSpecField(spec, visit.id, newSpecField({ label: "Request", type: "many2one", target: request.id }));
    const app = specToApp(spec);
    expect(app.models.some((m) => m.name === "res.partner")).toBe(false);
    const fields = app.models.find((m) => m.id === visit.id)!.fields;
    expect(fields.find((f) => f.name === "customer_id")?.comodel).toBe("res.partner");
    expect(fields.find((f) => f.name === "request_id")?.comodel).toBe(app.models.find((m) => m.id === request.id)!.name);
    expect(specProblems(spec).filter((p) => p.step === "entities" || p.step === "native")).toEqual([]);
  });
});

describe("roles in the specs", () => {
  it("reads older specs' roles, one per line, as custom roles", () => {
    const spec = normalizeSpec({ format: "vdoospecs", version: 1, roles: "Requester: creates requests\nApprover" });
    expect(spec.roles.map((r) => [r.name, r.description, r.builtin])).toEqual([["Requester", "creates requests", false], ["Approver", "", false]]);
  });

  it("builds custom roles as new groups the module creates, and built-in ones as Odoo's groups", () => {
    const spec = exampleSpecs();
    const app = specToApp(spec);
    expect(app.roles!.map((r) => [r.name, r.ref, r.admin])).toEqual([["Employee", "base.group_user", false], ["Technician", "", true], ["Manager", "", true]]);
    expect(validateApp(app)).toEqual([]);
    const files = generateAddon(app);
    const xml = files.find((f) => f.path === "security/security.xml")!.content;
    expect(xml).toContain('<record id="group_technician" model="res.groups">');
    expect(xml).toContain('<record id="group_manager" model="res.groups">');
    expect(xml).not.toContain('id="group_employee"');
    const manifest = files.find((f) => f.path === "__manifest__.py")!.content;
    expect(manifest).toContain("security/security.xml");
    const csv = files.find((f) => f.path === "security/ir.model.access.csv")!.content;
    expect(csv).toContain(",group_technician,1,1,1,1");
    expect(csv).toContain(",base.group_user,1,1,1,1");
  });

  it("asks for the group of a built-in role, and flags duplicates", () => {
    const spec = { ...exampleSpecs(), roles: [newSpecRole({ name: "Staff", builtin: true, ref: "" }), newSpecRole({ name: "Boss" }), newSpecRole({ name: "boss" })] };
    const messages = specProblems(spec).filter((p) => p.step === "users").map((p) => p.message);
    expect(messages).toEqual(["Staff is one of Odoo's roles: choose its group (e.g. base.group_user).", "There are two roles called boss."]);
  });

  it("builds no roles when there are none", () => {
    expect(specToApp({ ...exampleSpecs(), roles: [] }).roles).toBeUndefined();
  });
});

describe("roles and access in the specs", () => {
  it("builds each role's rights on each entity, with own records as a rule", () => {
    let spec = exampleSpecs();
    const [employee, technician] = spec.roles;
    const request = spec.entities.find((e) => e.name === "Maintenance request")!;
    spec = setSpecAccess(spec, request.id, employee.id, { own: true });
    spec = setSpecAccess(spec, request.id, technician.id, { unlink: false });
    const equipment = spec.entities.find((e) => e.name === "Equipment")!;
    spec = setSpecAccess(spec, equipment.id, employee.id, { create: false, write: false, unlink: false });
    const app = specToApp(spec);
    expect(validateApp(app)).toEqual([]);
    const rights = (entityId: string, roleId: string) => app.models.find((m) => m.id === entityId)!.access!.find((a) => a.roleId === roleId);
    expect(rights(request.id, employee.id)).toEqual({ roleId: employee.id, read: true, write: true, create: true, unlink: true, own: true });
    expect(rights(request.id, technician.id)).toEqual({ roleId: technician.id, read: true, write: true, create: true, unlink: false });
    expect(rights(equipment.id, employee.id)).toEqual({ roleId: employee.id, read: true, write: false, create: false, unlink: false });
    const files = generateAddon(app);
    expect(files.find((f) => f.path === "security/rules.xml")!.content).toContain("[('create_uid', '=', user.id)]");
  });

  it("couples Read with the other rights, and keeps the rights through a save", () => {
    let spec = exampleSpecs();
    const [, technician] = spec.roles, e = spec.entities.find((x) => x.name === "Equipment")!;
    spec = setSpecAccess(spec, e.id, technician.id, { read: false });
    const tech = (x: AppSpec) => x.entities.find((y) => y.id === e.id)!.access!.filter((a) => a.roleId === technician.id);
    expect(tech(spec)).toEqual([{ roleId: technician.id, create: false, read: false, write: false, unlink: false, own: false }]);
    spec = setSpecAccess(spec, e.id, technician.id, { write: true });
    const back = parseSpec(serializeSpec(spec));
    expect(tech(back)).toEqual([{ roleId: technician.id, create: false, read: true, write: true, unlink: false, own: false }]);
  });

  it("flags an entity no role may read on the access step", () => {
    let spec = exampleSpecs();
    const e = spec.entities.find((x) => x.name === "Equipment")!;
    for (const r of spec.roles) spec = setSpecAccess(spec, e.id, r.id, { read: false });
    expect(specProblems(spec).filter((p) => p.step === "access").map((p) => p.message)).toEqual(["No role may read Equipment: tick Read for at least one role."]);
  });
});

describe("field access in the specs", () => {
  /** The example with the status changed only by technicians and managers, and the description hidden from employees. */
  const limited = () => {
    let spec = exampleSpecs();
    const [employee, technician, manager] = spec.roles;
    const request = spec.entities.find((e) => e.name === "Maintenance request")!;
    const description = request.fields.find((f) => f.label === "Description")!;
    spec = setSpecFieldAccess(spec, request.id, statusFieldId(request), employee.id, { change: false });
    spec = setSpecFieldAccess(spec, request.id, description.id, employee.id, { see: false });
    return { spec, employee, technician, manager, request, description };
  };

  it("gives every role the fields of what it may read and change until a field is limited", () => {
    const spec = exampleSpecs(), request = spec.entities.find((e) => e.name === "Maintenance request")!;
    expect(spec.roles.map((r) => specFieldAccessOf(request, statusFieldId(request), r))).toEqual(spec.roles.map(() => ({ see: true, change: true })));
    expect(specToApp(spec).models.flatMap((m) => m.fields).some((f) => f.visibleTo || f.editableBy)).toBe(false);
  });

  it("builds the limits as the fields' Visible to and Editable by, with the status buttons for those who may change it", () => {
    const { spec, technician, manager, request, description } = limited();
    expect(specProblems(spec)).toEqual([]);
    const app = specToApp(spec);
    expect(validateApp(app).map((p) => p.message)).toEqual([]);
    const fields = app.models.find((m) => m.id === request.id)!.fields;
    expect(fields.find((f) => f.id === statusFieldId(request))!.editableBy).toEqual([technician.id, manager.id]);
    expect(fields.find((f) => f.id === description.id)!.visibleTo).toEqual([technician.id, manager.id]);
    const xml = generateAddon(app).find((f) => f.path === "views/x_equipment_maintenance_maintenance_request_views.xml")!.content;
    const groups = "x_equipment_maintenance.group_technician,x_equipment_maintenance.group_manager,base.group_system";
    expect(xml).toMatch(new RegExp(`<button name="action_in_progress"[^>]* groups="${groups}"`));
  });

  it("couples See and Change, forgets a limit set back, and keeps the limits through a save", () => {
    let { spec, employee, request } = limited();
    const state = statusFieldId(request);
    spec = setSpecFieldAccess(spec, request.id, state, employee.id, { see: false });
    expect(specFieldAccessOf(spec.entities.find((e) => e.id === request.id)!, state, employee)).toEqual({ see: false, change: false });
    spec = setSpecFieldAccess(spec, request.id, state, employee.id, { change: true });
    expect(specFieldAccessOf(spec.entities.find((e) => e.id === request.id)!, state, employee)).toEqual({ see: true, change: true });
    expect(spec.entities.find((e) => e.id === request.id)!.fieldAccess!.some((x) => x.fieldId === state)).toBe(false);
    const saved = limited(), back = parseSpec(serializeSpec(saved.spec));
    expect(back.entities.find((e) => e.id === saved.request.id)!.fieldAccess).toEqual(saved.spec.entities.find((e) => e.id === saved.request.id)!.fieldAccess);
  });

  it("flags limits that lock people out or that Odoo refuses", () => {
    let { spec, employee, technician, manager, request } = limited();
    const subject = request.fields.find((f) => f.label === "Subject")!, scheduled = request.fields.find((f) => f.label === "Scheduled date")!;
    spec = setSpecFieldAccess(spec, request.id, statusFieldId(request), technician.id, { see: false });
    spec = setSpecFieldAccess(spec, request.id, subject.id, employee.id, { change: false });
    for (const r of [employee, technician, manager]) spec = setSpecFieldAccess(spec, request.id, scheduled.id, r.id, { see: false });
    const problems = specProblems(spec).filter((p) => p.step === "field-access").map((p) => p.message);
    expect(problems).toContain("Maintenance request's Status must be seen by every role that may read Maintenance request (the status bar and buttons use it).");
    expect(problems).toContain("Employee may create Maintenance requests but not fill in Subject, which is required.");
    // Hidden from every role is allowed: only Settings administrators see it.
    expect(problems.filter((m) => m.startsWith("Nobody"))).toEqual([]);
    expect(specToApp(spec).models.find((m) => m.id === request.id)!.fields.find((f) => f.id === scheduled.id)!.visibleTo).toEqual([]);
  });

  it("lets the only role lose a field: Settings administrators keep it, in the addon and back through an import", () => {
    const user = newSpecRole({ name: "User", builtin: true, ref: "base.group_user" });
    let spec: AppSpec = { ...newSpec("Test"), technicalName: "x_test", roles: [user] };
    spec = addEntity(spec, newEntity("main", "Ticket", { technicalName: "x_test.ticket", fields: [
      newSpecField({ label: "Name", name: "name", required: true }), newSpecField({ label: "Notes", name: "notes", type: "text" }),
      newSpecField({ label: "Cost", name: "cost", type: "float" })] }));
    const ticket = spec.entities[0], [, notes, cost] = ticket.fields;
    spec = setSpecFieldAccess(spec, ticket.id, notes.id, user.id, { see: false });
    spec = setSpecFieldAccess(spec, ticket.id, cost.id, user.id, { change: false });
    expect(specProblems(spec).filter((p) => p.step === "field-access")).toEqual([]);
    const app = specToApp(spec);
    const field = (name: string) => app.models[0].fields.find((f) => f.name === name)!;
    expect(field("notes")).toMatchObject({ visibleTo: [], editableBy: [] });
    expect(field("cost").visibleTo).toBeUndefined();
    expect(field("cost").editableBy).toEqual([]);
    expect(validateApp(app)).toEqual([]);
    const files = generateAddon(app);
    const py = files.find((f) => f.path.startsWith("models/") && f.content.includes("x_test.ticket"))!.content;
    expect(py).toMatch(/notes = fields\.Text\([^)]*groups="base\.group_system"/);
    expect(py).toContain(`"cost": "base.group_system"`);
    const xml = files.filter((f) => f.path.endsWith("_views.xml")).map((f) => f.content).join("\n");
    expect(xml).toContain(`<field name="cost" groups="base.group_system"/>`);
    expect(xml).toContain(`<field name="cost" readonly="True" groups="!base.group_system"/>`);
    // Read back from the addon's code, the limits are the same.
    const back = importOdooFiles(files.map((f) => ({ path: f.path, text: f.content })), null, "x_test").app;
    const backField = (name: string) => back.models.find((m) => m.name === "x_test.ticket")!.fields.find((f) => f.name === name)!;
    expect(backField("notes").visibleTo).toEqual([]);
    expect(backField("cost").editableBy).toEqual([]);
    expect(backField("name").visibleTo).toBeUndefined();
    // And through a .vdoomodel save.
    const normalized = normalizeApp(JSON.parse(JSON.stringify(app)))!;
    const normalizedField = normalized.models[0]!.fields.find((f) => f.name === "cost")!;
    expect(normalizedField.editableBy).toEqual([]);
  });

  it("drops a removed field's limits", () => {
    const { spec, request, description } = limited();
    const next = removeSpecField(spec, request.id, description.id);
    expect(next.entities.find((e) => e.id === request.id)!.fieldAccess!.every((x) => x.fieldId !== description.id)).toBe(true);
  });
});

describe("the app built from the specs, as files", () => {
  it("reads back from its .vdoomodel and .vdooview as the same app, and stays the same through a Studio save", () => {
    const { app } = appFromSpec(exampleSpecs(), new Map());
    const model = appModelText(app), view = appViewText(app, "maintenance.vdoomodel");
    expect(JSON.parse(view).model).toBe("maintenance.vdoomodel");
    const schema = deserialize(model);
    const back = appFromFile({ name: "maintenance.vdooview", text: view }, { name: "maintenance.vdoomodel", schema }).app;
    expect(generateAddon(back)).toEqual(generateAddon(app));
    // Saved again, as Studio does after a change, the files hold the same (their keys may come in another order once),
    // and from then on don't change at all.
    const view2 = appViewText(back, "maintenance.vdoomodel"), model2 = appModelText(back, schema);
    expect(JSON.parse(view2)).toEqual(JSON.parse(view));
    expect(JSON.parse(model2)).toEqual(JSON.parse(model));
    const schema2 = deserialize(model2);
    const again = appFromFile({ name: "maintenance.vdooview", text: view2 }, { name: "maintenance.vdoomodel", schema: schema2 }).app;
    expect(appViewText(again, "maintenance.vdoomodel")).toBe(view2);
    expect(appModelText(again, schema2)).toBe(model2);
    // What a build writes is that form already.
    expect(appFilesText(app, "maintenance.vdoomodel", "maintenance.vdooview")).toEqual({ model: model2, view: view2 });
  });
});
