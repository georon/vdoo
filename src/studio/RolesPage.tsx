// Roles & access: the kinds of users of the module (Odoo user groups) and what each may do with every model's records:
// create, read, update and delete. They are saved in the .vdoomodel and exported as security/security.xml (the groups)
// and security/ir.model.access.csv (the rights).
import { ask } from "../confirm";
import { useState } from "react";
import {
  type OdooApp, type OdooRole, type Perm, ODOO_GROUPS, PERMS, accessOf, addRole, removeRole, rolesOf,
  adminsOnly, fieldEditableBy, fieldVisibleTo, hasFieldAccess, setAccess, setOwn, updateRole,
} from "../odoo/studioModel";
import { roleXmlIds } from "../odoo/generateAddon";
import { CommitInput } from "./controls";

const SUGGESTED = ["User", "Manager"];

export function RolesPage({ app, onApp, onOpen, onOpenField }: { app: OdooApp; onApp: (app: OdooApp) => void; onOpen: (modelId: string) => void;
  onOpenField?: (modelId: string, fieldId: string) => void }) {
  const roles = rolesOf(app);
  const ids = roleXmlIds(app);
  const models = app.models.filter((m) => !m.extend);
  const extended = app.models.filter((m) => m.extend);
  const [name, setName] = useState("");
  const add = (n: string, ref = "") => { if (n.trim()) onApp(addRole(app, n.trim(), ref).app); };
  const setOwnAll = (role: OdooRole, own: boolean) => {
    let next = app;
    for (const m of models) next = setOwn(next, m.id, role.id, own);
    onApp(next);
  };
  // A role's rights on every model at once: all of them, read only, or none.
  const setAll = (role: OdooRole, perms: Perm[]) => {
    let next = app;
    for (const m of models) for (const p of PERMS) next = setAccess(next, m.id, role.id, p.perm, perms.includes(p.perm));
    onApp(next);
  };

  return <div className="st-page st-roles">
    <h2>Roles & access</h2>
    <p className="hint">The kinds of users of the module, and what each may do with the records of every model. Each role is an Odoo user group:
      one the module adds, or one Odoo already has. {roles.length ? "" : "With no roles, every internal user may create, read, update and delete everything."}</p>

    <h3>Roles</h3>
    {roles.length > 0 && <table className="st-table">
      <thead><tr><th>Role</th><th>Odoo group</th><th title="Gets the rights of these roles too, as a manager is also a user">Also gets the rights of</th>
        <th title="The administrator gets the role when the module installs">Administrator</th><th /></tr></thead>
      <tbody>{roles.map((r) => {
        const others = roles.filter((x) => x.id !== r.id);
        return <tr key={r.id}>
          <td><CommitInput aria-label="Role name" value={r.name} onCommit={(n) => onApp(updateRole(app, r.id, { name: n }))} /></td>
          <td><select aria-label={`${r.name} group`} value={ODOO_GROUPS.some((g) => g.ref === r.ref) || !r.ref ? r.ref : "__other"} onChange={(e) => {
            const ref = e.target.value === "__other" ? "base.group_" : e.target.value;
            onApp(updateRole(app, r.id, ref ? { ref, implies: [], admin: false } : { ref, admin: true }));
          }}>
            <option value="">A new group of this module</option>
            <optgroup label="Odoo's own groups">{ODOO_GROUPS.map((g) => <option key={g.ref} value={g.ref}>{g.label}</option>)}</optgroup>
            <option value="__other">Another Odoo group…</option>
          </select>
            {r.ref && !ODOO_GROUPS.some((g) => g.ref === r.ref) && <CommitInput aria-label="Odoo group id" className="st-code" value={r.ref} placeholder="module.group_name"
              onCommit={(ref) => onApp(updateRole(app, r.id, { ref: ref.trim() }))} />}
            <div><small className="hint"><code>{ids.get(r.id)}</code></small></div></td>
          <td>{r.ref ? <span className="hint">Odoo's group: unchanged</span>
            : others.length ? others.map((o) => <label key={o.id} className="st-check-inline">
              <input type="checkbox" checked={r.implies.includes(o.id)} onChange={(e) =>
                onApp(updateRole(app, r.id, { implies: e.target.checked ? [...r.implies, o.id] : r.implies.filter((x) => x !== o.id) }))} /> {o.name}</label>)
              : <span className="hint">—</span>}</td>
          <td className="sp-center">{r.ref ? <span className="hint">—</span>
            : <input type="checkbox" aria-label={`The administrator gets ${r.name}`} checked={r.admin} onChange={(e) => onApp(updateRole(app, r.id, { admin: e.target.checked }))} />}</td>
          <td className="row-actions"><button className="pill-btn remove" aria-label={`Remove ${r.name}`} onClick={async () => {
            if (await ask(`Remove the role ${r.name} and its rights on every model?`)) onApp(removeRole(app, r.id));
          }}>× Remove</button></td>
        </tr>;
      })}</tbody>
    </table>}
    <form className="st-add-field" onSubmit={(e) => { e.preventDefault(); add(name); setName(""); }}>
      <input value={name} placeholder="New role, e.g. Approver" aria-label="New role" onChange={(e) => setName(e.target.value)} />
      <button className="btn ghost" type="submit" disabled={!name.trim()}>+ Add role</button>
      {!roles.length && <button type="button" className="btn ghost" title="A User who sees only their own records, and a Manager who also gets the user's rights and sees every record"
        onClick={() => {
          const user = addRole(app, SUGGESTED[0]), manager = addRole(user.app, SUGGESTED[1]);
          let next = updateRole(manager.app, manager.role.id, { implies: [user.role.id] });
          // The manager may do everything with every record; the user may do everything with the records they created.
          for (const m of models) {
            for (const p of PERMS) next = setAccess(next, m.id, manager.role.id, p.perm, true);
            next = setOwn(next, m.id, user.role.id, true);
          }
          onApp(next);
        }}>+ User and Manager</button>}
      <button type="button" className="btn ghost" disabled={roles.some((r) => r.ref === "base.group_user")} title="Every employee who logs in"
        onClick={() => add("Internal users", "base.group_user")}>+ Internal users</button>
    </form>

    {roles.length > 0 && <>
      <h3>Access rights</h3>
      <p className="hint">Tick what each role may do with each model's records: <strong>C</strong>reate, <strong>R</strong>ead, <strong>U</strong>pdate, <strong>D</strong>elete.
        Any right comes with Read. A user with several roles gets all their rights.
        <strong> Records</strong> set to <em>Own</em> limits a role to the records its users created, with full rights on them; <em>All</em> lets it see every record.
        Settings administrators always see every record.</p>
      <div className="st-scroll"><table className="st-table st-access">
        <thead>
          <tr><th rowSpan={2}>Model</th>{roles.map((r) => <th key={r.id} colSpan={PERMS.length + 1} className="st-access-role">{r.name || "(unnamed)"}
            <div className="st-access-all">
              <button className="link small" onClick={() => setAll(r, PERMS.map((p) => p.perm))}>all</button>
              <button className="link small" onClick={() => setAll(r, ["read"])}>read</button>
              <button className="link small" onClick={() => setAll(r, [])}>none</button>
              <button className="link small" title="Full rights on the records its users created, on every model" onClick={() => setOwnAll(r, true)}>own</button>
            </div></th>)}</tr>
          <tr>{roles.map((r) => [...PERMS.map((p, i) => <th key={r.id + p.perm} className={`st-access-perm${i === 0 ? " first" : ""}`} title={p.label}>{p.short}</th>),
            <th key={r.id + "scope"} className="st-access-scope" title="Which records: all of them, or only those its users created (with full rights on them)">Records</th>])}</tr>
        </thead>
        <tbody>{models.map((m) => <tr key={m.id}>
          <td><button className="link" onClick={() => onOpen(m.id)}>{m.description || m.name}</button><div><small className="hint"><code>{m.name}</code></small></div></td>
          {roles.map((r) => { const a = accessOf(m, r.id); return [...PERMS.map((p, i) =>
            <td key={r.id + p.perm} className={`st-access-cell${i === 0 ? " first" : ""}`}>
              <input type="checkbox" aria-label={`${r.name} may ${p.label.toLowerCase()} ${m.description || m.name}`} checked={a[p.perm]}
                onChange={(e) => onApp(setAccess(app, m.id, r.id, p.perm, e.target.checked))} /></td>),
            <td key={r.id + "scope"} className="st-access-scope">
              <select aria-label={`Which ${m.description || m.name} records ${r.name} may see`} value={a.own ? "own" : "all"} disabled={!a.read}
                onChange={(e) => onApp(setOwn(app, m.id, r.id, e.target.value === "own"))}>
                <option value="all">All</option><option value="own">Own</option></select></td>]; })}
        </tr>)}</tbody>
      </table></div>
      {!models.length && <p className="hint">The module has no models of its own yet.</p>}
      {extended.length > 0 && <p className="hint">Models the module only adds fields to ({extended.map((m) => m.name).join(", ")}) keep the rights Odoo gives them.</p>}

      <h3>Field access</h3>
      <p className="hint">Fields only some roles may see or change. Set them in a field's properties, under <strong>Field access</strong>.
        A field others may see but not change is read-only for them, and the module refuses their changes on the server too.
        Settings administrators always may.</p>
      {(() => {
        const limited = app.models.flatMap((m) => m.fields.filter((f) => hasFieldAccess(app, f)).map((f) => ({ m, f })));
        const names = (rs: { name: string }[]) => (rs.length ? rs.map((r) => r.name).join(", ") : <span className="hint">everyone</span>);
        return limited.length ? <table className="st-table">
          <thead><tr><th>Model</th><th>Field</th><th>Visible to</th><th>Editable by</th></tr></thead>
          <tbody>{limited.map(({ m, f }) => <tr key={m.id + f.id}>
            <td>{m.description || m.name}</td>
            <td>{onOpenField ? <button className="link" onClick={() => onOpenField(m.id, f.id)}>{f.string || f.name}</button> : f.string || f.name}
              <div><small className="hint"><code>{f.name}</code></small></div></td>
            <td>{adminsOnly(f.visibleTo) ? "Settings administrators only" : names(fieldVisibleTo(app, f))}</td>
            <td>{adminsOnly(f.editableBy) ? "Settings administrators only" : names(fieldEditableBy(app, f))}</td>
          </tr>)}</tbody>
        </table> : <p className="hint">No field is limited yet.</p>;
      })()}
    </>}
  </div>;
}

