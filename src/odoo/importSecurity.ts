// Reads an addon's security for Studio's import: the user groups it defines (res.groups records in its XML) and its
// access rights (security/ir.model.access.csv), as the app's roles and each model's rights. The reverse of
// roleXmlIds() and accessCsv() in generateAddon.ts: an addon vdoo exported imports back with the same roles.
import { type ImportWarning } from "./importPython";
import { type OdooAccess, type OdooApp, type OdooRole, ODOO_GROUPS, newId, slug, titleCase } from "./studioModel";
import { roleXmlIds, tableName } from "./generateAddon";

interface GroupRecord { xmlId: string; name: string; implies: string[]; admin: boolean }
interface AccessRow { model: string; group: string; read: boolean; write: boolean; create: boolean; unlink: boolean }

const kids = (el: Element) => [...el.children];
const attr = (el: Element, name: string) => el.getAttribute(name) ?? "";
const refs = (expr: string) => [...expr.matchAll(/ref\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]);

/** The res.groups records of an XML file. */
function groupsOf(xml: string): GroupRecord[] {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) return [];
  return [...doc.getElementsByTagName("record")].filter((r) => attr(r, "model") === "res.groups").map((r) => {
    const field = (name: string) => kids(r).find((f) => f.tagName === "field" && attr(f, "name") === name);
    const users = field("user_ids") ?? field("users");
    return { xmlId: attr(r, "id"), name: field("name")?.textContent?.trim() ?? "", implies: refs(attr(field("implied_ids") ?? r, "eval")),
      admin: !!users && refs(attr(users, "eval")).includes("base.user_admin") };
  });
}

interface RuleRecord { xmlId: string; model: string; domain: string; groups: string[] }

/** The ir.rule records of an XML file. */
function rulesOf(xml: string): RuleRecord[] {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) return [];
  return [...doc.getElementsByTagName("record")].filter((r) => attr(r, "model") === "ir.rule").map((r) => {
    const field = (name: string) => kids(r).find((f) => f.tagName === "field" && attr(f, "name") === name);
    const groups = field("groups");
    return { xmlId: attr(r, "id"), model: attr(field("model_id") ?? r, "ref"), domain: (field("domain_force")?.textContent ?? "").replace(/\s+/g, " ").trim(),
      groups: groups ? refs(attr(groups, "eval")) : [] };
  });
}
/** The field an "own records" domain compares with the user: [('user_id', '=', user.id)]. */
const ownField = (domain: string) => /^\[\s*\(\s*['"]([a-z_][a-z0-9_]*)['"]\s*,\s*['"]=['"]\s*,\s*user\.id\s*\)\s*,?\s*\]$/.exec(domain)?.[1];
const isAll = (domain: string) => /^\[\s*\(\s*1\s*,\s*['"]=['"]\s*,\s*1\s*\)\s*,?\s*\]$/.test(domain) || domain === "" || domain === "[]";

/** One CSV line split into its cells (quoted cells may hold commas). */
function cells(line: string): string[] {
  const out: string[] = [];
  let cur = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') quoted = false; else cur += c; }
    else if (c === '"') quoted = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

/** The lines of an ir.model.access.csv. */
function accessRows(csv: string): AccessRow[] {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const head = cells(lines[0]);
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const at = { model: col("model_id:id", "model_id/id"), group: col("group_id:id", "group_id/id"), read: col("perm_read"), write: col("perm_write"),
    create: col("perm_create"), unlink: col("perm_unlink") };
  if (at.model < 0 || at.read < 0) return [];
  const yes = (row: string[], i: number) => i >= 0 && /^(1|true|yes)$/i.test(row[i] ?? "");
  return lines.slice(1).map(cells).map((row) => ({ model: row[at.model] ?? "", group: at.group >= 0 ? row[at.group] ?? "" : "",
    read: yes(row, at.read), write: yes(row, at.write), create: yes(row, at.create), unlink: yes(row, at.unlink) }));
}

/** What vdoo writes for an app without roles: every internal user may do everything. */
const isDefault = (rows: AccessRow[]) => rows.every((r) => r.group === "base.group_user" && r.read && r.write && r.create && r.unlink);

/**
 * Puts the addon's groups and access rights into the app as roles and model rights. An app with roles already keeps
 * them, and roles for the same group are matched. Rights on models the app doesn't have are left out.
 */
export function importSecurity(app: OdooApp, files: { path: string; text: string }[], module: string, warnings: ImportWarning[]): OdooApp {
  const local = (ref: string) => (module && ref.startsWith(`${module}.`) ? ref.slice(module.length + 1) : ref);
  const groups = files.filter((f) => /\.xml$/i.test(f.path)).flatMap((f) => groupsOf(f.text)).map((g) => ({ ...g, xmlId: local(g.xmlId) }));
  const rows = files.filter((f) => /(^|\/)ir\.model\.access\.csv$/i.test(f.path)).flatMap((f) => accessRows(f.text)).map((r) => ({ ...r, model: local(r.model), group: local(r.group) }));
  // Groups without access rights (XML picked on its own) say nothing about who may do what.
  if (!rows.length || (!groups.length && isDefault(rows))) return app;

  // Roles by group XML id: those the app has, then the addon's groups, then Odoo's groups the rights name.
  const roles: OdooRole[] = (app.roles ?? []).map((r) => ({ ...r }));
  const byGroup = new Map([...roleXmlIds(app)].map(([id, xml]) => [xml, roles.find((r) => r.id === id)!]));
  const role = (xml: string, make: () => OdooRole) => { let r = byGroup.get(xml); if (!r) { r = make(); roles.push(r); byGroup.set(xml, r); } return r; };
  for (const g of groups) role(g.xmlId, () => {
    const name = g.name || titleCase(g.xmlId.replace(/^group_/, ""));
    // Keep the group's own XML id when vdoo wouldn't make the same one from the name, so the export updates that group.
    return { id: newId(), name, ref: "", implies: [], admin: g.admin, ...(g.xmlId !== `group_${slug(name)}` ? { xmlId: g.xmlId } : {}) };
  });
  for (const g of groups) {
    const r = byGroup.get(g.xmlId)!;
    r.implies = [...new Set([...r.implies, ...g.implies.map(local).flatMap((x) => (x !== g.xmlId && byGroup.has(x) && !byGroup.get(x)!.ref ? [byGroup.get(x)!.id] : []))])];
  }
  const odooName = (ref: string) => ODOO_GROUPS.find((g) => g.ref === ref)?.label.replace(/\s*\(.*$/, "") ?? titleCase(ref.split(".").pop()!.replace(/^group_/, ""));

  const access = new Map<string, OdooAccess[]>();
  let global = 0;
  for (const row of rows) {
    if (!row.group) { global++; continue; }
    const model = app.models.find((m) => !m.extend && `model_${tableName(m.name)}` === row.model);
    if (!model) continue;
    const r = role(row.group, () => ({ id: newId(), name: odooName(row.group), ref: row.group.includes(".") ? row.group : `${module}.${row.group}`, implies: [], admin: false }));
    const list = access.get(model.id) ?? [];
    const prev = list.find((a) => a.roleId === r.id);
    const next = { roleId: r.id, read: row.read || !!prev?.read, write: row.write || !!prev?.write, create: row.create || !!prev?.create, unlink: row.unlink || !!prev?.unlink };
    access.set(model.id, [...list.filter((a) => a.roleId !== r.id), next]);
  }
  if (global) warnings.push({ file: "security/ir.model.access.csv", message: `${global} access right${global > 1 ? "s apply" : " applies"} to everyone (no group), which vdoo's roles don't have, so ${global > 1 ? "they were" : "it was"} left out.` });
  let models = app.models.map((m) => (m.extend ? m : { ...m, access: [...(m.access ?? []).filter((a) => !access.get(m.id)?.some((x) => x.roleId === a.roleId)), ...(access.get(m.id) ?? [])] }));

  // Record rules: "own records" ones limit their roles; "all records" ones are what vdoo writes for everyone else.
  const rules = files.filter((f) => /\.xml$/i.test(f.path)).flatMap((f) => rulesOf(f.text));
  for (const rule of rules) {
    const model = models.find((m) => !m.extend && `model_${tableName(m.name)}` === local(rule.model));
    if (!model || isAll(rule.domain)) continue;
    // Only "records the user created" maps to a role's Own; any other rule is left out with a note.
    const roleIds = rule.groups.map((g) => byGroup.get(local(g))?.id).filter((x): x is string => !!x);
    if (ownField(rule.domain) !== "create_uid" || !roleIds.length) {
      warnings.push({ file: "security", message: `${model.name}: the record rule ${rule.xmlId} (${rule.domain.length > 60 ? rule.domain.slice(0, 60) + "…" : rule.domain}) isn't "records the user created" for a role, so it was left out.` });
      continue;
    }
    models = models.map((m) => (m.id !== model.id ? m : { ...m, access: (m.access ?? []).map((a) => (roleIds.includes(a.roleId) ? { ...a, own: true } : a)) }));
  }
  return { ...app, roles, models };
}

/**
 * Turns the group XML ids importPython put on fields (`groups=` and vdoo's edit-groups attribute) into the app's roles.
 * Settings administrators are left out, since vdoo always adds them; a group that is no role of the app is reported and
 * left out, so the field is less limited than in the addon. Entries that are already role ids are kept.
 */
export function fieldAccessFromGroups(app: OdooApp, module: string, warnings: ImportWarning[]): OdooApp {
  const local = (ref: string) => (module && ref.startsWith(`${module}.`) ? ref.slice(module.length + 1) : ref);
  const byGroup = new Map([...roleXmlIds(app)].map(([id, xml]) => [xml, id]));
  const roleIds = new Set((app.roles ?? []).map((r) => r.id));
  let changed = false;
  const models = app.models.map((m) => ({ ...m, fields: m.fields.map((f) => {
    if (!f.visibleTo?.some((x) => !roleIds.has(x)) && !f.editableBy?.some((x) => !roleIds.has(x))) return f;
    changed = true;
    const resolve = (list: string[] | undefined, what: string) => {
      const out: string[] = [];
      let admins = false;
      for (const x of list ?? []) {
        if (roleIds.has(x)) { out.push(x); continue; }
        if (x === "base.group_system") { admins = true; continue; }
        const id = byGroup.get(local(x)) ?? byGroup.get(x);
        if (id) out.push(id);
        else warnings.push({ file: "models", message: `${m.name}.${f.name}: ${what} the group ${x}, which isn't a role of the module, so that limit was left out. Add the group as a role and set the field's access again.` });
      }
      // Settings administrators alone: the field is theirs only.
      return out.length ? [...new Set(out)] : admins && list!.every((x) => x === "base.group_system") ? [] : undefined;
    };
    return { ...f, visibleTo: resolve(f.visibleTo, "only visible to"), editableBy: resolve(f.editableBy, "only editable by") };
  }) }));
  return changed ? { ...app, models } : app;
}
