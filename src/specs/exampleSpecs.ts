// Answered specs for an equipment maintenance app: every step of the interview is used. Opened from
// Studio › Open the example specs, and used by the tests.
import { type AppSpec, newEntity, newSpec, newSpecField as f } from "./specModel";
import { lookupFieldId, statusFieldId } from "./buildApp";

export function exampleSpecs(): AppSpec {
  const category = newEntity("lookup", "Equipment category", { description: "Kinds of equipment, such as laptops, printers and vehicles." });
  const tag = newEntity("lookup", "Tag", { description: "Free labels on requests.", multiple: true });
  const technician = newEntity("lookup", "Technician", { description: "The employee who does the repair.", match: "use", nativeModel: "hr.employee", fields: [] });

  const equipment = newEntity("main", "Equipment", {
    description: "A machine or device the company owns and maintains.",
    // Odoo's Maintenance app has equipment too, but this app keeps its own simpler model.
    match: "similar", nativeModel: "maintenance.equipment",
    fields: [
      f({ label: "Name", name: "name", required: true }),
      f({ label: "Serial number" }),
      f({ label: "Location" }),
      f({ label: "Purchase date", type: "date" }),
      f({ label: "Cost", type: "monetary" }),
      f({ label: "Vendor", type: "many2one", target: "res.partner" }),
    ],
    screens: ["kanban", "list", "form", "search"], defaultScreen: "kanban", chatter: true,
  });
  const scheduled = f({ label: "Scheduled date", type: "datetime" });
  const cost = f({ label: "Repair cost", type: "monetary" });
  const request = newEntity("main", "Maintenance request", {
    description: "A request to repair or service a piece of equipment.",
    fields: [
      f({ label: "Subject", name: "name", required: true }),
      f({ label: "Equipment", type: "many2one", target: equipment.id, required: true }),
      f({ label: "Requested by", type: "many2one", target: "res.users" }),
      f({ label: "Request date", type: "date" }),
      scheduled,
      f({ label: "Priority", type: "selection", options: "Low, Normal, High" }),
      cost,
      f({ label: "Description", type: "text" }),
    ],
    statuses: ["New", "In progress", "Repaired", "Scrapped"], chatter: true,
    screens: ["kanban", "list", "form", "calendar", "pivot", "graph", "search"], defaultScreen: "kanban",
  });
  request.hints = { groupBy: statusFieldId(request), dateStart: scheduled.id, dateStop: "", measure: cost.id };
  category.usedBy = [equipment.id];
  tag.usedBy = [request.id];
  technician.usedBy = [request.id];
  equipment.hints = { groupBy: lookupFieldId(category, equipment), dateStart: "", dateStop: "", measure: "" };

  const part = newEntity("supporting", "Spare part", {
    description: "A part used in a repair.",
    fields: [
      f({ label: "Product", type: "many2one", target: "product.product", required: true }),
      f({ label: "Quantity", type: "float" }),
      f({ label: "Notes" }),
    ],
    screens: ["list", "form"], menu: "none",
  });

  // Who may do what: employees report and follow their own requests and only read the rest; technicians may do
  // everything but delete equipment; managers (not listed) may do everything.
  const EMPLOYEE = "r1a2b3c4", TECHNICIAN = "r2a2b3c4";
  const rights = (roleId: string, c: boolean, r: boolean, w: boolean, d: boolean, own = false) => ({ roleId, create: c, read: r, write: w, unlink: d, own });
  request.access = [rights(EMPLOYEE, true, true, true, true, true)];
  for (const e of [equipment, category, tag, part]) e.access = [rights(EMPLOYEE, false, true, false, false)];
  equipment.access!.push(rights(TECHNICIAN, true, true, true, false));

  return {
    ...newSpec("Equipment Maintenance"),
    technicalName: "x_equipment_maintenance",
    summary: "Track equipment and the requests to repair it",
    description: "Employees report broken equipment. A technician schedules the repair, records the parts used and its cost, and marks it repaired or scrapped. Managers see costs by equipment and category.",
    category: "Services", author: "vdoo",
    audience: "Every employee can report a problem. Technicians plan and do the repairs. The maintenance manager watches costs.",
    roles: [
      { id: EMPLOYEE, name: "Employee", description: "Reports problems and follows their requests", builtin: true, ref: "base.group_user" },
      { id: TECHNICIAN, name: "Technician", description: "Schedules and records repairs", builtin: false, ref: "" },
      { id: "r3a2b3c4", name: "Manager", description: "Sees every request and the cost reports", builtin: false, ref: "" },
    ],
    goals: "No broken equipment forgotten; know what each machine costs to keep running.",
    depends: ["hr", "product"],
    entities: [equipment, request, category, tag, technician, part],
    relations: [{ id: "a1b2c3d4", masterId: request.id, detailId: part.id, label: "Spare parts", cascade: true }],
    openQuestions: "Should scrapped equipment be archived automatically?",
  };
}
