// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { generateAddon } from "../odoo/generateAddon";
import { validateApp } from "../odoo/validateApp";
import { modelByName, viewOf } from "../odoo/studioModel";
import { exampleSpecs } from "./exampleSpecs";
import { exampleApp } from "../odoo/exampleApp";
import { applyLinkedViews, copyIntoSpec, refreshLinked } from "./fromModels";
import { specProblems, specToApp } from "./buildApp";
import { normalizeSpec, parseSpec } from "./normalizeSpec";
import { STEPS } from "./questions";
import {
  addEntity, entitiesOf, fieldName, newEntity, newSpec, newSpecField, removeEntity, removeLink, removeSpecField, serializeSpec, setScreens, suggestNative, updateEntity,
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

  it("copy into an entity already there instead of adding a second one", () => {
    const once = copyIntoSpec(newSpec("Requests"), source);
    const twice = copyIntoSpec(once, source);
    expect(twice.entities.map((e) => e.id)).toEqual(once.entities.map((e) => e.id));
    expect(twice.relations).toHaveLength(1);
    expect(twice).toBe(once);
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
