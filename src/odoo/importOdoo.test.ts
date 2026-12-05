// @vitest-environment jsdom
// Importing Odoo code into Studio: the Python reader, models, manifests, domains, XML views and menus, whole addons
// (including one vdoo generated, which must come back as it was), and the .vdooview helpers.
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { logicalLines, parsePy } from "./pyLiteral";
import { importManifest, importPython } from "./importPython";
import { importXml } from "./importXml";
import { importOdooFiles } from "./importOdoo";
import { domainToCondition } from "./conditions";
import { generateAddon } from "./generateAddon";
import { exampleApp } from "./exampleApp";
import { normalizeApp } from "./normalize";
import { validateApp } from "./validateApp";
import { relativePath, resolvePath, viewsByName } from "./viewFile";
import { type OdooApp, PERMS, addRole, modelByName, removeRole, setAccess, setOwn, updateRole, viewOf } from "./studioModel";

const MODELS_PY = `# -*- coding: utf-8 -*-
from odoo import api, fields, models, _


class EquipmentTag(models.Model):
    _name = 'x_equipment.tag'
    _description = "Tag"

    name = fields.Char(required=True)


class Equipment(models.Model):
    _name = "x_equipment.item"
    _description = "Equipment"
    _inherit = ["mail.thread", "mail.activity.mixin", "x_equipment.serial.mixin"]
    _order = "name desc"

    name = fields.Char(string=_("Name"), required=True, tracking=True)
    notes = fields.Text("Notes", help="Anything "
                        "worth knowing")
    cost = fields.Monetary(currency_field="currency_id")
    currency_id = fields.Many2one("res.currency", default=lambda self: self.env.company.currency_id)
    owner_id = fields.Many2one('res.partner', 'Owner', required=True)
    user_id = fields.Many2one("res.users", default=lambda self: self.env.user, ondelete="cascade")
    state = fields.Selection([
        ("draft", "Draft"),   # first
        ("done", "Done"),
    ], default="draft", group_expand=True)
    bought = fields.Date(default=fields.Date.context_today)
    tag_ids = fields.Many2many("x_equipment.tag", string="Tags")
    age = fields.Integer(compute="_compute_age")
    props = fields.Properties()
    kind = fields.Selection(selection="_kinds")
    broken = fields.Boolean(default=False, index=True)

    def action_done(self):
        self.write({"state": "done"})
        return True

    def _compute_age(self):
        for rec in self:
            rec.age = 1


class SerialMixin(models.AbstractModel):
    _name = "x_equipment.serial.mixin"
    _description = "Serial"
    serial = fields.Char()


class Wizard(models.TransientModel):
    _name = "x_equipment.wizard"


class Partner(models.Model):
    _inherit = "res.partner"
    equipment_count = fields.Integer()


class NotAModel:
    name = "x"
`;

describe("the Python reader", () => {
  it("reads calls, literals, translations and leaves the rest as raw text", () => {
    expect(parsePy(`fields.Char(_("Name"), size=64, required=True, default=lambda self: self.env.user, selection=[("a", "A"), ('b', 'B')])`)).toEqual({
      k: "call", fn: "fields.Char", args: [{ k: "str", v: "Name" }],
      kwargs: { size: { k: "num", v: 64 }, required: { k: "bool", v: true }, default: { k: "raw", v: "lambda self: self.env.user" },
        selection: { k: "list", items: [{ k: "tuple", items: [{ k: "str", v: "a" }, { k: "str", v: "A" }] }, { k: "tuple", items: [{ k: "str", v: "b" }, { k: "str", v: "B" }] }] } },
    });
    expect(parsePy(`{'name': "X", 'depends': ['base'], 'n': -1.5, 'x': None}`)).toMatchObject({ k: "dict" });
    expect(parsePy(`"a" 'b' r"\\d"`)).toEqual({ k: "str", v: "ab\\d" });
    expect(parsePy(`a + b`)).toEqual({ k: "raw", v: "a + b" });
  });

  it("joins a statement over several lines and drops comments", () => {
    const lines = logicalLines(`a = f(1,\n      2)  # two\n\n"""doc\nstring"""\nclass X:\n    b = 3\n`);
    expect(lines.map((l) => [l.indent, l.text])).toEqual([[0, "a = f(1,\n      2)"], [0, '"""doc\nstring"""'], [0, "class X:"], [4, "b = 3"]]);
    expect(lines[2].line).toBe(6);
  });
});

describe("importing Python models", () => {
  const result = importPython(MODELS_PY, "models/equipment.py");
  const item = result.models.find((m) => m.name === "x_equipment.item")!;
  const field = (name: string) => item.fields.find((f) => f.name === name);

  it("reads the model and its fields as Studio keeps them", () => {
    expect(result.models.map((m) => m.name)).toEqual(["x_equipment.tag", "x_equipment.item", "res.partner"]);
    expect(item).toMatchObject({ description: "Equipment", extend: false, chatter: true, order: "name desc" });
    expect(field("name")).toMatchObject({ ttype: "char", string: "Name", required: true, tracking: true });
    expect(field("notes")).toMatchObject({ ttype: "text", string: "Notes", help: "Anything worth knowing" });
    expect(field("cost")).toMatchObject({ ttype: "monetary", currencyField: "currency_id" });
    expect(field("currency_id")).toMatchObject({ ttype: "many2one", comodel: "res.currency", default: "currency" });
    // A required many2one without an ondelete is "restrict", as Odoo makes it.
    expect(field("owner_id")).toMatchObject({ comodel: "res.partner", string: "Owner", required: true, ondelete: "restrict" });
    expect(field("user_id")).toMatchObject({ default: "user", ondelete: "cascade" });
    expect(field("state")).toMatchObject({ ttype: "selection", selection: [["draft", "Draft"], ["done", "Done"]], default: "draft" });
    expect(field("bought")?.default).toBe("today");
    expect(field("tag_ids")).toMatchObject({ ttype: "many2many", comodel: "x_equipment.tag", string: "Tags" });
    expect(field("broken")).toMatchObject({ default: "false", index: true });
    expect(field("props")).toBeUndefined();
  });

  it("reports what it can't keep, and keeps extensions and mixins apart", () => {
    const text = result.warnings.map((w) => w.message).join("\n");
    expect(text).toMatch(/x_equipment\.item\.age is computed/);
    expect(text).toMatch(/fields\.Properties isn't supported/);
    expect(text).toMatch(/kind: its choices come from a method/);
    expect(text).toMatch(/x_equipment\.wizard is a wizard/);
    expect(text).toMatch(/Python methods vdoo doesn't design \(_compute_age\)/);
    expect(result.models.find((m) => m.name === "res.partner")).toMatchObject({ extend: true, fields: [{ name: "equipment_count" }] });
    expect(result.mixins.map((m) => m.name)).toEqual(["x_equipment.serial.mixin"]);
    expect(result.groupExpand).toEqual(["x_equipment.item/state"]);
    expect(result.writes["x_equipment.item"]).toEqual({ action_done: { field: "state", value: "done" } });
  });

  it("gives a model the fields of the mixins it inherits", () => {
    const app = importOdooFiles([{ path: "models/equipment.py", text: MODELS_PY }], null, "x_equipment").app;
    expect(modelByName(app, "x_equipment.item")!.fields.some((f) => f.name === "serial")).toBe(true);
    expect(modelByName(app, "x_equipment.serial.mixin")).toBeUndefined();
  });

  it("reads a manifest", () => {
    expect(importManifest(`# comment\n{\n  'name': "Equipment",\n  'version': '19.0.1.2.0',\n  'depends': ['base', 'mail'],\n  'license': 'LGPL-3',\n  'application': True,\n}`))
      .toEqual({ name: "Equipment", version: "19.0.1.2.0", depends: ["base", "mail"], license: "LGPL-3", application: true,
        summary: undefined, category: undefined, author: undefined });
    expect(importManifest("not a dict")).toBeNull();
  });
});

describe("domains as search filter conditions", () => {
  it("reads comparisons, | and & and !", () => {
    expect(domainToCondition("[('state', '=', 'draft')]")).toBe("state == 'draft'");
    expect(domainToCondition("[('user_id', '=', uid), ('amount', '>=', 100)]")).toBe("user_id == uid and amount >= 100");
    expect(domainToCondition("['|', ('a', '=', 1), ('b', '!=', False)]")).toBe("a == 1 or b");
    expect(domainToCondition("[('done', '=', False), '|', ('a', 'in', ['x', 'y']), ('b', '<', 2)]")).toBe("not done and (a in ['x', 'y'] or b < 2)");
    expect(domainToCondition("['!', ('a', '=', 1)]")).toBe("not (a == 1)");
  });
  it("leaves out what a condition can't hold", () => {
    expect(domainToCondition("[('name', 'ilike', 'x')]")).toBeNull();
    expect(domainToCondition("[('stage_id.done', '=', False)]")).toBeNull();
    expect(domainToCondition("[('date', '<', context_today())]")).toBeNull();
    expect(domainToCondition("[]")).toBeNull();
  });
});

const VIEWS_XML = `<?xml version="1.0" encoding="utf-8"?>
<odoo>
  <record id="view_item_form" model="ir.ui.view">
    <field name="name">x_equipment.item.form</field>
    <field name="model">x_equipment.item</field>
    <field name="arch" type="xml">
      <form>
        <header>
          <button name="action_done" type="object" string="Done" class="oe_highlight" invisible="state == 'done'"/>
          <button name="%(some_action)d" type="action" string="Open"/>
          <field name="state" widget="statusbar"/>
        </header>
        <sheet>
          <div class="oe_button_box" name="button_box">
            <button name="action_view_tags" type="object" icon="fa-tag"><field name="tag_count" widget="statinfo" string="Tags"/></button>
          </div>
          <div class="oe_title"><h1><field name="name" placeholder="Name"/></h1></div>
          <group string="Main">
            <group><field name="owner_id" required="1"/><field name="state" invisible="1"/></group>
            <group><field name="cost" readonly="state == 'done'"/><field name="notes" attrs="{'invisible': [('state', '=', 'done')]}"/></group>
          </group>
          <notebook>
            <page string="Notes"><field name="notes" nolabel="1"/></page>
          </notebook>
          <separator string="End"/>
        </sheet>
        <chatter/>
      </form>
    </field>
  </record>
  <record id="view_item_tree" model="ir.ui.view">
    <field name="model">x_equipment.item</field>
    <field name="arch" type="xml">
      <tree editable="bottom" decoration-danger="state == 'draft'">
        <field name="name"/>
        <field name="cost" sum="Total" optional="show"/>
        <field name="currency_id" column_invisible="1"/>
      </tree>
    </field>
  </record>
  <record id="view_item_search" model="ir.ui.view">
    <field name="model">x_equipment.item</field>
    <field name="arch" type="xml">
      <search>
        <field name="name"/>
        <filter name="draft" string="Draft" domain="[('state', '=', 'draft')]"/>
        <filter name="mine" string="Mine" domain="[('owner_id.user_ids', 'in', [uid])]"/>
        <filter name="bought" string="Bought" date="bought"/>
        <filter name="activities" string="My activities" domain="[('activity_user_id', '=', uid)]"/>
        <group><filter name="by_state" string="Status" context="{'group_by': 'state'}"/></group>
      </search>
    </field>
  </record>
  <record id="view_partner_form" model="ir.ui.view">
    <field name="model">res.partner</field>
    <field name="inherit_id" ref="base.view_partner_form"/>
    <field name="arch" type="xml"><field name="email" position="after"><field name="equipment_count"/></field></field>
  </record>
  <record id="action_items" model="ir.actions.act_window">
    <field name="name">Equipment</field>
    <field name="res_model">x_equipment.item</field>
    <field name="view_mode">tree,form,activity</field>
  </record>
</odoo>`;

const MENUS_XML = `<odoo>
  <menuitem id="menu_root" name="Equipment" sequence="5">
    <menuitem id="menu_items" action="x_equipment.action_items" sequence="1"/>
  </menuitem>
  <menuitem id="menu_settings" name="Settings" parent="base.menu_custom" action="base.action_res_users"/>
</odoo>`;

describe("importing XML views, actions and menus", () => {
  const part = importXml([{ path: "views/item.xml", text: VIEWS_XML }, { path: "views/menus.xml", text: MENUS_XML }], "x_equipment");
  const view = (type: string) => part.views.find((v) => v.type === type)!.arch as Record<string, unknown>;

  it("reads a form: header, status bar, title, groups, a notebook and modifiers", () => {
    const form = view("form");
    expect(form).toMatchObject({ statusbarFieldId: "state", titleFieldId: "name",
      buttons: [{ string: "Done", method: "action_done", primary: true, invisible: "state == 'done'", setField: null }],
      smartButtons: [{ string: "Tags", icon: "fa-tag", countField: "tag_count", method: "action_view_tags" }] });
    const body = form.body as Record<string, unknown>[];
    expect(body.map((n) => n.kind)).toEqual(["group", "notebook", "separator"]);
    expect(JSON.stringify(body[0])).toContain('"fieldId":"owner_id","string":"","widget":"","placeholder":"","nolabel":false,"invisible":"","readonly":"","required":"True"');
    expect(JSON.stringify(body[0])).toContain('"readonly":"state == \'done\'"');
    // invisible="1" is a helper field Studio adds itself.
    expect(JSON.stringify(body[0])).not.toContain('"fieldId":"state"');
    expect(JSON.stringify(body[1])).toContain('"nolabel":true');
  });

  it("reads a list, a search view and an action, and says what it left out", () => {
    expect(view("list")).toMatchObject({ editable: "bottom", decorations: { danger: "state == 'draft'" },
      columns: [{ fieldId: "name" }, { fieldId: "cost", sum: true, optional: "show" }] });
    expect(view("search")).toMatchObject({ fieldIds: ["name"], groupByFieldIds: ["state"],
      filters: [{ label: "Draft", kind: "condition", expr: "state == 'draft'" }, { label: "Bought", kind: "date", dateFieldId: "bought" }] });
    expect(part.actions).toMatchObject([{ name: "Equipment", model: "x_equipment.item", viewModes: ["list", "form"] }]);
    const text = part.warnings.map((w) => w.message).join("\n");
    expect(text).toMatch(/header buttons that open an action/);
    expect(text).toMatch(/attrs or states/);
    expect(text).toMatch(/"Mine" uses a domain vdoo can't edit/);
    expect(text).toMatch(/Inherited views \(such as view_partner_form\)/);
    expect(text).not.toMatch(/My activities/);
  });

  it("nests menus and finds their actions by XML id, with or without the module's name", () => {
    const root = part.menus.find((m) => m.name === "Equipment")!;
    const items = part.menus.find((m) => m.parentId === root.id)!;
    expect(root).toMatchObject({ parentId: null, actionId: null, sequence: 5 });
    expect(items).toMatchObject({ name: "Equipment", sequence: 1, actionId: part.actions[0].id });
    expect(part.warnings.map((w) => w.message).join("\n")).toMatch(/sits under base\.menu_custom/);
  });

  it("brings a whole addon together, matching buttons and smart buttons to the Python", () => {
    const py = MODELS_PY.replace('tag_ids = fields.Many2many("x_equipment.tag", string="Tags")',
      'tag_ids = fields.Many2many("x_equipment.tag", string="Tags")\n    tag_count = fields.Integer(compute="_compute_tag_count")');
    const { app, warnings } = importOdooFiles([{ path: "__manifest__.py", text: "{'name': 'Equipment', 'depends': ['mail', 'stock']}" },
      { path: "models/equipment.py", text: py }, { path: "views/item.xml", text: VIEWS_XML }, { path: "views/menus.xml", text: MENUS_XML }], null, "x_equipment");
    expect(app).toMatchObject({ technicalName: "x_equipment", name: "Equipment", depends: ["stock"] });
    const item = modelByName(app, "x_equipment.item")!;
    const form = viewOf(app, item.id, "form")!.arch;
    const state = item.fields.find((f) => f.name === "state")!;
    expect(form.buttons[0].setField).toEqual({ fieldId: state.id, value: "done" });
    expect(form.smartButtons).toEqual([expect.objectContaining({ fieldId: item.fields.find((f) => f.name === "tag_ids")!.id, string: "Tags" })]);
    // The smart button's count field is Studio's to write.
    expect(item.fields.some((f) => f.name === "tag_count")).toBe(false);
    expect(warnings.some((w) => /tag_count/.test(w.message))).toBe(false);
    expect(app.menus).toHaveLength(2);
  });

  it("adds a model and fields that an XML file alone names, and says so", () => {
    const { app, warnings } = importOdooFiles([{ path: "item.xml", text: VIEWS_XML }], null, "x_equipment");
    const item = modelByName(app, "x_equipment.item")!;
    expect(item.fields.map((f) => f.name)).toEqual(expect.arrayContaining(["name", "owner_id", "cost", "state"]));
    expect(item.fields.every((f) => f.ttype === "char")).toBe(true);
    expect(warnings.map((w) => w.message).join("\n")).toMatch(/x_equipment\.item isn't in the model file/);
  });
});

describe("an addon vdoo generated", () => {
  /** Ids differ between the two; everything else should be the same. */
  const comparable = (app: OdooApp) => {
    const a = normalizeApp(app)!;
    const byName = viewsByName(a);
    const strip = (v: unknown) => JSON.parse(JSON.stringify(v, (k, x) => (k === "id" ? undefined : x)));
    return {
      module: { ...a, models: undefined, views: undefined, actions: undefined, menus: undefined },
      // Odoo makes a required many2one without an ondelete "restrict", so the generator leaves it out.
      models: strip([...a.models].sort((x, y) => x.name.localeCompare(y.name)).map((m) => ({ ...m, fields: m.fields.map((f) => (f.ttype === "many2one" && f.required && f.ondelete === "set null" ? { ...f, ondelete: "restrict" } : f)) }))),
      views: Object.fromEntries(byName.views.map((v) => [`${v.model}/${v.type}`, strip(v.arch)])),
      actions: strip(byName.actions),
      menus: a.menus.map((m) => [m.name, m.sequence, a.menus.find((p) => p.id === m.parentId)?.name, a.actions.find((x) => x.id === m.actionId)?.name]),
    };
  };

  it("imports back as the app it came from", () => {
    const app = exampleApp();
    const files = generateAddon(app).map((f) => ({ path: f.path, text: f.content }));
    const { app: back, warnings } = importOdooFiles(files, null, app.technicalName);
    expect(warnings).toEqual([]);
    const a = comparable(app), b = comparable(back);
    // The generator gives every model a search view; the example's line model has none of its own.
    delete b.views["x_purchase_request.line/search"];
    expect(b).toEqual(a);
  });

  it("can be added to the open app instead of opening a new one", () => {
    const base = exampleApp();
    const { app } = importOdooFiles([{ path: "models/equipment.py", text: MODELS_PY }], base, "x_equipment");
    expect(app.technicalName).toBe(base.technicalName);
    expect(app.models.map((m) => m.name)).toEqual([...base.models.map((m) => m.name), "x_equipment.tag", "x_equipment.item", "res.partner"]);
    expect(app.views).toEqual(base.views);
  });
});

// The Odoo source the user develops against, when it is on this computer: a real addon must import into an app that
// validates and generates.
const MAINTENANCE = `${process.env.HOME}/projects/odoo/addons/maintenance`;
describe.skipIf(!existsSync(MAINTENANCE))("a real Odoo addon (maintenance)", () => {
  it("imports into an app with no problems", () => {
    const files: { path: string; text: string }[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) { if (!/^(static|i18n|tests)$/.test(name)) walk(full); }
        else if (/\.(py|xml)$|^ir\.model\.access\.csv$/.test(name)) files.push({ path: relative(MAINTENANCE, full), text: readFileSync(full, "utf8") });
      }
    };
    walk(MAINTENANCE);
    const { app } = importOdooFiles(files, null, "x_maintenance_copy");
    expect(app.models.map((m) => m.name)).toEqual(expect.arrayContaining(["maintenance.equipment", "maintenance.request", "maintenance.team"]));
    expect(app.views.length).toBeGreaterThan(15);
    expect(validateApp(app)).toEqual([]);
    expect(generateAddon(app).length).toBeGreaterThan(5);
  });
});

describe("paths between linked files", () => {
  it("are relative to the linking file's folder", () => {
    expect(relativePath("/a/b", "/a/b/m.vdoomodel")).toBe("m.vdoomodel");
    expect(relativePath("/a/b", "/a/c/m.vdoomodel")).toBe("../c/m.vdoomodel");
    expect(relativePath("C:\\work\\views", "C:\\work\\models\\m.vdoomodel")).toBe("../models/m.vdoomodel");
    expect(relativePath("C:\\work", "D:\\m.vdoomodel")).toBe("D:\\m.vdoomodel");
    expect(resolvePath("/a/b", "../c/m.vdoomodel")).toBe("/a/c/m.vdoomodel");
    expect(resolvePath("/a/b", "/x/m.vdoomodel")).toBe("/x/m.vdoomodel");
    expect(resolvePath("C:\\work\\views", "../models/m.vdoomodel")).toBe("C:\\work\\models\\m.vdoomodel");
  });
});

describe("roles and access rights", () => {
  /** The example app with a User, a Manager who also gets the user's rights, and Odoo's portal users. */
  const withRoles = () => {
    const user = addRole(exampleApp(), "User"), manager = addRole(user.app, "Manager"), portal = addRole(manager.app, "Portal users", "base.group_portal");
    let app = updateRole(portal.app, manager.role.id, { implies: [user.role.id] });
    for (const m of app.models.filter((x) => !x.extend)) for (const p of PERMS) {
      app = setAccess(app, m.id, manager.role.id, p.perm, true);
      app = setAccess(app, m.id, user.role.id, p.perm, p.perm !== "unlink");
    }
    app = setAccess(app, app.models[0].id, portal.role.id, "read", true);
    return app;
  };
  /** Roles and rights by name, so apps with different ids compare. */
  const rights = (app: OdooApp) => {
    const roles = app.roles ?? [], name = (id: string) => roles.find((r) => r.id === id)?.name;
    return {
      roles: roles.map((r) => ({ name: r.name, ref: r.ref, admin: r.admin, implies: r.implies.map(name) })).sort((a, b) => a.name.localeCompare(b.name)),
      access: Object.fromEntries(app.models.filter((m) => !m.extend).map((m) => [m.name,
        (m.access ?? []).map((a) => ({ ...a, roleId: name(a.roleId) })).sort((a, b) => a.roleId!.localeCompare(b.roleId!))])),
    };
  };

  it("keeps the old rule (every internal user may do everything) without roles", () => {
    const csv = generateAddon(exampleApp()).find((f) => f.path === "security/ir.model.access.csv")!.content;
    expect(csv.trim().split("\n").slice(1).every((l) => l.endsWith(",base.group_user,1,1,1,1"))).toBe(true);
    expect(generateAddon(exampleApp()).some((f) => f.path === "security/security.xml")).toBe(false);
  });

  it("writes the groups and one access line per model and role", () => {
    const app = withRoles(), files = generateAddon(app);
    const xml = files.find((f) => f.path === "security/security.xml")!.content;
    expect(xml).toContain('model="res.groups.privilege"');
    expect(xml).toContain('<record id="group_manager" model="res.groups">');
    expect(xml).toContain("(4, ref('base.group_user')), (4, ref('group_user'))");
    expect(xml).toContain("ref('base.user_admin')");
    expect(xml).not.toContain("group_portal\" model");
    const csv = files.find((f) => f.path === "security/ir.model.access.csv")!.content;
    const t = app.models[0].name.replace(/\./g, "_");
    expect(csv).toContain(`access_${t}_user,${app.models[0].name}.user,model_${t},group_user,1,1,1,0`);
    expect(csv).toContain(`access_${t}_manager,${app.models[0].name}.manager,model_${t},group_manager,1,1,1,1`);
    expect(csv).toContain(`model_${t},base.group_portal,1,0,0,0`);
    // The groups load before the rights that name them, and the top menu shows to the roles.
    const manifest = files.find((f) => f.path === "__manifest__.py")!.content;
    expect(manifest.indexOf("security/security.xml")).toBeLessThan(manifest.indexOf("security/ir.model.access.csv"));
    expect(files.find((f) => f.path === "views/menus.xml")!.content).toContain('groups="group_user,group_manager,base.group_portal"');
    expect(validateApp(app)).toEqual([]);
  });

  it("imports back with the same roles and rights", () => {
    const app = withRoles();
    const files = generateAddon(app).map((f) => ({ path: f.path, text: f.content }));
    const { app: back, warnings } = importOdooFiles(files, null, app.technicalName);
    expect(warnings).toEqual([]);
    expect(rights(back)).toEqual(rights(app));
  });

  it("flags a model nobody may read, and roles that get their own rights", () => {
    let app = withRoles();
    const [user, manager, portal] = app.roles!;
    for (const r of [user, manager, portal]) app = setAccess(app, app.models[0].id, r.id, "read", false);
    app = updateRole(app, user.id, { implies: [manager.id] });
    const problems = validateApp(app).map((p) => p.message);
    expect(problems.some((m) => m.startsWith("No role may read"))).toBe(true);
    expect(problems.some((m) => m.includes("also gets its own rights"))).toBe(true);
  });

  it("removes a role with its rights", () => {
    const app = withRoles(), [user] = app.roles!;
    const next = removeRole(app, user.id);
    expect(next.roles!.map((r) => r.name)).toEqual(["Manager", "Portal users"]);
    expect(next.roles![0].implies).toEqual([]);
    expect(next.models.every((m) => !(m.access ?? []).some((a) => a.roleId === user.id))).toBe(true);
  });
});

describe("own records only", () => {
  /** The example app with a User limited to the records they created, and a Manager who sees them all. */
  const limited = () => {
    const user = addRole(exampleApp(), "User"), manager = addRole(user.app, "Manager");
    let app = updateRole(manager.app, manager.role.id, { implies: [user.role.id] });
    for (const m of app.models.filter((x) => !x.extend)) {
      for (const p of PERMS) app = setAccess(app, m.id, manager.role.id, p.perm, true);
      app = setOwn(app, m.id, user.role.id, true);
    }
    return { app, user: user.role };
  };

  it("gives a role limited to its own records full rights on them", () => {
    const { app, user } = limited();
    expect(app.models.filter((m) => !m.extend).map((m) => m.access!.find((a) => a.roleId === user.id)))
      .toEqual(app.models.filter((m) => !m.extend).map(() => ({ roleId: user.id, read: true, write: true, create: true, unlink: true, own: true })));
    const csv = generateAddon(app).find((f) => f.path === "security/ir.model.access.csv")!.content;
    expect(csv).toContain(",group_user,1,1,1,1");
  });

  it("writes a created-by rule for the limited role, and all-records rules for the others and the administrators", () => {
    const { app } = limited();
    expect(validateApp(app)).toEqual([]);
    const files = generateAddon(app), rules = files.find((f) => f.path === "security/rules.xml")!.content;
    const t = app.models[0].name.replace(/\./g, "_");
    expect(rules).toContain(`<record id="rule_${t}_user_own" model="ir.rule">`);
    expect(rules).toContain("[('create_uid', '=', user.id)]");
    expect(rules).toContain(`<record id="rule_${t}_manager_all" model="ir.rule">`);
    expect(rules).toContain(`<record id="rule_${t}_system_all" model="ir.rule">`);
    const manifest = files.find((f) => f.path === "__manifest__.py")!.content;
    expect(manifest.indexOf("security/ir.model.access.csv")).toBeLessThan(manifest.indexOf("security/rules.xml"));
  });

  it("goes back to all records with the rights it had", () => {
    const { app, user } = limited();
    const all = app.models.reduce((a, m) => setOwn(a, m.id, user.id, false), app);
    expect(all.models[0].access!.find((a) => a.roleId === user.id)).toEqual({ roleId: user.id, read: true, write: true, create: true, unlink: true });
    expect(generateAddon(all).some((f) => f.path === "security/rules.xml")).toBe(false);
  });

  it("imports back as own records", () => {
    const { app } = limited();
    const files = generateAddon(app).map((f) => ({ path: f.path, text: f.content }));
    const { app: back, warnings } = importOdooFiles(files, null, app.technicalName);
    expect(warnings).toEqual([]);
    const scopes = (a: OdooApp) => a.models.filter((m) => !m.extend).map((m) => ({ model: m.name,
      own: (m.access ?? []).filter((x) => x.own).map((x) => a.roles!.find((r) => r.id === x.roleId)!.name) })).sort((x, y) => x.model.localeCompare(y.model));
    expect(scopes(back)).toEqual(scopes(app));
  });
});

describe("field access", () => {
  /** The example app with a User and an Admin; only the Admin may change the amount, and only the Admin sees the notes. */
  const gated = () => {
    const user = addRole(exampleApp(), "User"), admin = addRole(user.app, "Admin");
    let app = admin.app;
    for (const m of app.models.filter((x) => !x.extend)) for (const p of PERMS) app = setAccess(app, m.id, user.role.id, p.perm, true);
    const request = app.models[0];
    app = { ...app, models: app.models.map((m) => (m.id !== request.id ? m : { ...m, fields: m.fields.map((f) =>
      f.name === "amount" ? { ...f, editableBy: [admin.role.id] } : f.name === "notes" ? { ...f, visibleTo: [admin.role.id] } : f) })) };
    return { app, user: user.role, admin: admin.role };
  };
  const file = (app: OdooApp, path: string) => generateAddon(app).find((f) => f.path === path)!.content;
  const access = (app: OdooApp) => app.models.flatMap((m) => m.fields.filter((f) => f.visibleTo || f.editableBy).map((f) => ({ field: `${m.name}.${f.name}`,
    visibleTo: f.visibleTo?.map((id) => app.roles!.find((r) => r.id === id)!.name), editableBy: f.editableBy?.map((id) => app.roles!.find((r) => r.id === id)!.name) })));

  it("limits who sees a field with groups, Settings administrators included", () => {
    const { app } = gated();
    expect(validateApp(app)).toEqual([]);
    expect(file(app, "models/x_purchase_request_request.py")).toContain(`groups="${app.technicalName}.group_admin,base.group_system")`);
  });

  it("checks changes on the server, and makes the field read-only for the other roles in the views", () => {
    const { app } = gated();
    const py = file(app, "models/x_purchase_request_request.py"), groups = `${app.technicalName}.group_admin,base.group_system`;
    expect(py).toContain("from odoo import _, api, fields, models\nfrom odoo.exceptions import AccessError");
    expect(py).toContain(`    _${app.technicalName}_edit_groups = {\n        "amount": "${groups}",\n    }`);
    expect(py).toContain("    def write(self, vals):");
    expect(py).toContain("    @api.model_create_multi\n    def create(self, vals_list):");
    expect(py).toContain("if self.env.su:");
    const xml = file(app, "views/x_purchase_request_request_views.xml");
    expect(xml).toContain(`<field name="amount" readonly="state != 'draft'" groups="${groups}"/>`);
    expect(xml).toContain(`<field name="amount" readonly="True" groups="!${app.technicalName}.group_admin,!base.group_system"/>`);
    expect(xml).toContain(`<field name="amount" sum="Total" readonly="True" groups="!${app.technicalName}.group_admin,!base.group_system"/>`);
    // The line model has no limited field, so it keeps the plain create and write.
    expect(file(app, "models/x_purchase_request_line.py")).not.toContain("AccessError");
  });

  it("shows the buttons that set a limited field only to the roles that may change it", () => {
    let { app, admin } = gated();
    app = { ...app, models: app.models.map((m, i) => (i ? m : { ...m, fields: m.fields.map((f) => (f.name === "state" ? { ...f, editableBy: [admin.id] } : f)) })) };
    const xml = file(app, "views/x_purchase_request_request_views.xml"), groups = `${app.technicalName}.group_admin,base.group_system`;
    for (const method of ["action_submit", "action_approve", "action_reject", "action_draft"]) expect(xml).toMatch(new RegExp(`<button name="${method}"[^>]* groups="${groups}"`));
    // The button methods import back as before; the groups follow from the field.
    const { app: back, warnings } = importOdooFiles(generateAddon(app).map((f) => ({ path: f.path, text: f.content })), null, app.technicalName);
    expect(warnings).toEqual([]);
    expect(viewOf(back, modelByName(back, "x_purchase_request.request")!.id, "form")!.arch.buttons.map((b) => b.method)).toEqual(["action_submit", "action_approve", "action_reject", "action_draft"]);
  });

  it("imports back with the same field access and no doubled fields", () => {
    const { app } = gated();
    const files = generateAddon(app).map((f) => ({ path: f.path, text: f.content }));
    const { app: back, warnings } = importOdooFiles(files, null, app.technicalName);
    expect(warnings).toEqual([]);
    expect(access(back)).toEqual(access(app));
    // The read-only copies of the amount are left out: the form and the list show it once, as before.
    const amounts = (a: OdooApp, type: "form" | "list") => {
      const m = modelByName(a, "x_purchase_request.request")!;
      return (JSON.stringify(viewOf(a, m.id, type)!.arch).match(new RegExp(`"fieldId":"${m.fields.find((f) => f.name === "amount")!.id}"`, "g")) ?? []).length;
    };
    for (const type of ["form", "list"] as const) expect(amounts(back, type)).toBe(1);
  });

  it("flags a hidden field a condition reads, and a required field others can't fill in", () => {
    let { app, admin } = gated();
    app = { ...app, models: app.models.map((m, i) => (i ? m : { ...m, fields: m.fields.map((f) =>
      f.name === "state" ? { ...f, visibleTo: [admin.id] } : f.name === "partner_id" ? { ...f, required: true, editableBy: [admin.id] } : f) })) };
    const problems = validateApp(app).map((p) => p.message);
    expect(problems.some((m) => m.includes(".state is visible only to some roles"))).toBe(true);
    expect(problems.some((m) => m.includes(".partner_id is required but only Admin may change it"))).toBe(true);
  });

  it("forgets a removed role on the fields", () => {
    const { app, admin } = gated();
    const next = removeRole(app, admin.id);
    expect(next.models.flatMap((m) => m.fields).some((f) => f.visibleTo?.length || f.editableBy?.length)).toBe(false);
  });

  it("warns about field groups that aren't roles of the module", () => {
    const py = `from odoo import fields, models\n\nclass T(models.Model):\n    _name = "x_t.t"\n    secret = fields.Char(groups="base.group_no_one")\n`;
    const { app, warnings } = importOdooFiles([{ path: "models/t.py", text: py }], null, "x_t");
    expect(app.models[0].fields.find((f) => f.name === "secret")!.visibleTo).toBeUndefined();
    expect(warnings.map((w) => w.message).join("\n")).toMatch(/base\.group_no_one, which isn't a role/);
  });
});

describe("groups with their own XML ids", () => {
  it("keeps a group's XML id that vdoo wouldn't make from its name, so the export updates the same group", () => {
    const app = exampleApp(), t = app.models[0].name.replace(/\./g, "_");
    const files = [...generateAddon(app).filter((f) => !f.path.startsWith("security/")).map((f) => ({ path: f.path, text: f.content })),
      { path: "security/security.xml", text: `<odoo><record id="group_x_admin" model="res.groups"><field name="name">Administrator</field></record></odoo>` },
      { path: "security/ir.model.access.csv", text: `id,name,model_id:id,group_id:id,perm_read,perm_write,perm_create,perm_unlink\na,a,model_${t},group_x_admin,1,1,1,1\n` }];
    const { app: back } = importOdooFiles(files, null, app.technicalName);
    expect(back.roles!.map((r) => [r.name, r.xmlId])).toEqual([["Administrator", "group_x_admin"]]);
    const out = generateAddon(normalizeApp(JSON.parse(JSON.stringify(back)))!);
    expect(out.find((f) => f.path === "security/security.xml")!.content).toContain('<record id="group_x_admin" model="res.groups">');
    expect(out.find((f) => f.path === "security/ir.model.access.csv")!.content).toContain(",group_x_admin,1,1,1,1");
  });
});
