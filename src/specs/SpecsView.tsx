// The specs page: an interview, one step at a time, that gathers what an Odoo app needs before it is designed. Each step
// shows its questions beside the answers; "Grill me" has the AI ask them. The last step builds the app in Studio.
import { useMemo, useState } from "react";
import { ask } from "../confirm";
import { type OdooField, type OdooVersion, type TType, type ViewType, ODOO_GROUPS, ODOO_VERSIONS, VIEW_TYPES, isDate, isGroupable, isNumeric, isViewMode, newId, viewLabel } from "../odoo/studioModel";
import { validateApp } from "../odoo/validateApp";
import { roleXmlIds } from "../odoo/generateAddon";
import { Check, CommitInput, Prop } from "../studio/controls";
import { type StepId, STEPS, stepIndex } from "./questions";
import { type SpecProblem, buildFields, modelNames, specProblems, specToApp, statusFieldId } from "./buildApp";
import {
  type AppSpec, type EntityKind, type NativeMatch, type SpecEntity, type SpecField, type SpecRelation, type SpecRole, type SpecAccess, SPEC_PERMS, accessEntities, fieldLimitCount, newSpecRole, setSpecAccess, setSpecFieldAccess, specAccessOf, specFieldAccessOf,
  MATCHES, MENU_PLACES, NATIVE_MODELS, ODOO_APPS, SPEC_TYPES,
  addEntity, addSpecField, entitiesOf, entityById, entityForModel, fieldName, isNative, kindLabel, linkTargets, nativeModel, newEntity, newSpecField,
  ownMains, pickNative, pickedNatives, removeEntity, removeSpecField, removeLink, setScreens, specTechnicalName, statusKeys, suggestNative, targetLabel,
  updateEntity, updateField,
} from "./specModel";
import "../studio/studio.css";
import "./specs.css";

interface Props {
  spec: AppSpec;
  onSpec: (spec: AppSpec) => void;
  step: StepId;
  onStep: (step: StepId) => void;
  /** Builds the models and views and opens them in Studio. Desktop only: without it the build buttons are hidden. */
  onBuild?: () => void;
  onSave: () => void;
  /** Has the AI interview the user about this step. Without it the "Grill me" button is hidden. */
  onGrill?: (step: StepId) => void;
  /** Copies (or links) the models of a .vdoomodel or .vdooview file into the specs. Desktop only. */
  onBringIn?: (link: boolean) => void;
}

type StepProps = { spec: AppSpec; onSpec: (spec: AppSpec) => void; onBringIn?: (link: boolean) => void };

export function SpecsView({ spec, onSpec, step, onStep, onBuild, onSave, onGrill, onBringIn }: Props) {
  const problems = useMemo(() => specProblems(spec), [spec]);
  const index = stepIndex(step), current = STEPS[index];
  const here = problems.filter((p) => p.step === step);
  const props = { spec, onSpec, onBringIn };
  return <div className="studio specs">
    <nav className="st-nav sp-steps" aria-label="Interview steps">
      <div className="st-app-name">{spec.name.trim() || "New app"}<small>App specs · step {index + 1} of {STEPS.length}</small></div>
      <ol className="st-plain">{STEPS.map((s, n) => {
        const count = problems.filter((p) => p.step === s.id).length;
        const state = count ? "warn" : answered(spec, s.id) ? "done" : "";
        return <li key={s.id}><button className={`st-nav-item${s.id === step ? " active" : ""}`} aria-current={s.id === step ? "step" : undefined} onClick={() => onStep(s.id)}>
          <span className={`sp-num ${state}`} aria-label={state === "done" ? "answered" : state === "warn" ? `${count} to fix` : undefined}>{state === "done" ? "✓" : n + 1}</span>
          <span className="sp-step-title">{s.title}</span>
          {count > 0 && <span className="st-count" title={`${count} to fix`}>{count}</span>}
        </button></li>;
      })}</ol>
      <span className="spacer" />
      <button className="btn ghost" onClick={onSave}>Save specs</button>
      {onBuild && <button className="btn primary st-export" onClick={onBuild}>Build the views in Studio</button>}
    </nav>

    <section className="st-main">
      <div className="st-page sp-page">
        <header className="sp-head">
          <small>Step {index + 1} of {STEPS.length}</small>
          <h2>{current.title}</h2>
          <p className="hint">{current.goal}</p>
        </header>
        <div className="sp-layout">
          <div className="sp-answers">
            {step === "app" && <AppStep {...props} />}
            {step === "users" && <UsersStep {...props} />}
            {step === "native" && <NativeStep {...props} />}
            {step === "entities" && <EntitiesStep {...props} kind="main" />}
            {step === "lookups" && <EntitiesStep {...props} kind="lookup" />}
            {step === "supporting" && <EntitiesStep {...props} kind="supporting" />}
            {step === "master-detail" && <MasterDetailStep {...props} />}
            {step === "workflow" && <WorkflowStep {...props} />}
            {step === "access" && <AccessStep {...props} />}
            {step === "field-access" && <FieldAccessStep {...props} />}
            {step === "screens" && <ScreensStep {...props} />}
            {step === "review" && <ReviewStep {...props} problems={problems} onStep={onStep} onBuild={onBuild} onSave={onSave} />}
          </div>
          {/* Folds away once read; open again on every step. */}
          <details key={step} className="sp-questions" open aria-label="Questions for this step">
            <summary><h3>Questions to answer</h3></summary>
            <ol>{current.questions.map((q) => <li key={q}>{q}</li>)}</ol>
            {current.challenge.length > 0 && <><h4>Push back on</h4><ul>{current.challenge.map((c) => <li key={c}>{c}</li>)}</ul></>}
            {onGrill && <button className="btn ghost" title="The AI asks you these questions one at a time and fills in the answers" onClick={() => onGrill(step)}>Grill me on this step</button>}
            {here.length > 0 && <div className="sp-problems" role="status"><h4>To fix</h4><ul>{here.map((p, i) => <li key={i}>{p.message}</li>)}</ul></div>}
          </details>
        </div>
        <footer className="sp-foot">
          <button className="btn ghost" disabled={index === 0} onClick={() => onStep(STEPS[index - 1].id)}>← {STEPS[index - 1]?.title ?? "Back"}</button>
          <span className="spacer" />
          {index < STEPS.length - 1
            ? <button className="btn primary" onClick={() => onStep(STEPS[index + 1].id)}>{STEPS[index + 1].title} →</button>
            : onBuild && <button className="btn primary" onClick={onBuild}>Build the views in Studio</button>}
        </footer>
      </div>
    </section>
  </div>;
}

const stepNo = (id: StepId) => stepIndex(id) + 1;

/** A step counts as answered once its main question has an answer (problems are shown separately). */
function answered(spec: AppSpec, step: StepId): boolean {
  const owned = spec.entities.filter((e) => e.match !== "use");
  switch (step) {
    case "app": return !!spec.name.trim() && !!spec.summary.trim();
    case "users": return !!(spec.audience.trim() || spec.roles.length);
    case "native": return pickedNatives(spec).length > 0;
    case "entities": return ownMains(spec).some((e) => e.fields.length > 1);
    case "lookups": return entitiesOf(spec, "lookup").length > 0;
    case "supporting": return entitiesOf(spec, "supporting").length > 0;
    case "master-detail": return spec.relations.length > 0;
    case "workflow": return owned.some((e) => e.statuses.length > 1);
    case "access": return spec.roles.length > 0 && spec.entities.some((e) => !!e.access?.length);
    case "field-access": return spec.roles.length > 0 && spec.entities.some((e) => !!e.fieldAccess?.length);
    case "screens": return owned.some((e) => e.screens.length > 2 || e.screens.some((s) => s !== "list" && s !== "form" && s !== "search"));
    case "review": return false;
  }
}

// ── 1. The app ───────────────────────────────────────────────────────────────────────────
const CATEGORIES = ["Custom", "Sales", "Services", "Inventory", "Manufacturing", "Accounting", "Human Resources", "Marketing", "Website", "Productivity", "Administration"];

function AppStep({ spec, onSpec }: StepProps) {
  const set = (patch: Partial<AppSpec>) => onSpec({ ...spec, ...patch });
  return <div className="sp-card">
    <div className="st-form-grid sp-grid-2">
      <Prop label="Name of the app"><CommitInput autoFocus value={spec.name} placeholder="e.g. Equipment Maintenance" onCommit={(name) => set({ name })} /></Prop>
      <Prop label="Technical name" hint="The addon's folder; leave empty to make it from the name.">
        <CommitInput value={spec.technicalName} placeholder={specTechnicalName(spec)} onCommit={(t) => set({ technicalName: t.trim() })} /></Prop>
    </div>
    <Prop label="Short description" hint="One line, shown under the app's name."><CommitInput value={spec.summary} placeholder="e.g. Track equipment and the requests to repair it" onCommit={(summary) => set({ summary })} /></Prop>
    <Prop label="Description" hint="What happens in the app from start to finish.">
      <CommitInput multiline value={spec.description} placeholder="Employees report broken equipment; a technician…" onCommit={(description) => set({ description })} /></Prop>
    <div className="st-form-grid">
      <Prop label="Category"><CommitInput list="sp-categories" value={spec.category} onCommit={(category) => set({ category })} /></Prop>
      <Prop label="Odoo version"><select value={spec.odooVersion} onChange={(e) => set({ odooVersion: e.target.value as OdooVersion })}>
        {ODOO_VERSIONS.map((v) => <option key={v} value={v}>Odoo {v}</option>)}</select></Prop>
      <Prop label="Author"><CommitInput value={spec.author} onCommit={(author) => set({ author })} /></Prop>
    </div>
    <datalist id="sp-categories">{CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
  </div>;
}

// ── 2. Users and goals ───────────────────────────────────────────────────────────────────
function UsersStep({ spec, onSpec }: StepProps) {
  const set = (patch: Partial<AppSpec>) => onSpec({ ...spec, ...patch });
  const known = new Set(ODOO_APPS.map((a) => a.module));
  const others = spec.depends.filter((d) => !known.has(d));
  return <div className="sp-card">
    <Prop label="Who uses the app?"><CommitInput multiline value={spec.audience} placeholder="Every employee reports problems; technicians…" onCommit={(audience) => set({ audience })} /></Prop>
    <RolesEditor spec={spec} onSpec={onSpec} />
    <Prop label="The problem it solves, and how you'll know it works"><CommitInput multiline value={spec.goals} onCommit={(goals) => set({ goals })} /></Prop>
    <fieldset className="st-selection">
      <legend>Odoo apps it works with</legend>
      <div className="sp-checks">{ODOO_APPS.map((a) => <Check key={a.module} label={a.label} checked={spec.depends.includes(a.module)}
        onChange={(on) => set({ depends: on ? [...spec.depends, a.module] : spec.depends.filter((d) => d !== a.module) })} />)}</div>
      <Prop label="Other modules" hint="Technical names, comma-separated.">
        <CommitInput value={others.join(", ")} placeholder="e.g. hr_holidays" onCommit={(v) => set({ depends: [...spec.depends.filter((d) => known.has(d)), ...v.split(",").map((x) => x.trim()).filter(Boolean)] })} /></Prop>
    </fieldset>
  </div>;
}

/** The roles, one per line: a custom role becomes a user group of the module; a built-in one is Odoo's own group. */
function RolesEditor({ spec, onSpec }: StepProps) {
  const set = (r: SpecRole, patch: Partial<SpecRole>) => onSpec({ ...spec, roles: spec.roles.map((x) => (x.id === r.id ? { ...x, ...patch } : x)) });
  const add = (partial: Partial<SpecRole> = {}) => onSpec({ ...spec, roles: [...spec.roles, newSpecRole(partial)] });
  const known = (ref: string) => ODOO_GROUPS.some((g) => g.ref === ref);
  const hasRef = (ref: string) => spec.roles.some((r) => r.builtin && r.ref === ref);
  return <fieldset className="st-selection sp-roles">
    <legend>Roles</legend>
    <p className="hint">One line per kind of user. A <strong>custom</strong> role is a user group of this module, created when the module installs.
      Tick <strong>Odoo built-in role</strong> for a group Odoo already has, such as every internal user.</p>
    {spec.roles.length > 0 && <div className="sp-scroll"><table className="st-table sp-role-table">
      <thead><tr><th>Role</th><th>What it does, and must not do</th><th>Odoo built-in role</th><th>Odoo group</th><th /></tr></thead>
      <tbody>{spec.roles.map((r) => <tr key={r.id}>
        <td><CommitInput aria-label="Role name" value={r.name} placeholder="e.g. Approver" onCommit={(name) => set(r, { name })} /></td>
        <td><CommitInput aria-label={`What ${r.name || "the role"} does`} value={r.description} placeholder="Approves or rejects requests" onCommit={(description) => set(r, { description })} /></td>
        <td className="sp-center"><input type="checkbox" aria-label={`${r.name || "The role"} is an Odoo built-in role`} checked={r.builtin}
          onChange={(e) => set(r, e.target.checked ? { builtin: true, ref: r.ref || "base.group_user" } : { builtin: false, ref: "" })} /></td>
        <td>{r.builtin
          ? <div className="sp-inline">
              <select aria-label={`${r.name} Odoo group`} value={known(r.ref) ? r.ref : "__other"} onChange={(e) => set(r, { ref: e.target.value === "__other" ? "" : e.target.value })}>
                {ODOO_GROUPS.map((g) => <option key={g.ref} value={g.ref}>{g.label}</option>)}
                <option value="__other">Another Odoo group…</option>
              </select>
              {!known(r.ref) && <CommitInput autoFocus aria-label="Odoo group id" className="st-code" value={r.ref} placeholder="sales_team.group_sale_salesman"
                onCommit={(ref) => set(r, { ref: ref.trim() })} />}
            </div>
          : <span className="hint">New group of this module</span>}</td>
        <td className="row-actions"><button className="pill-btn remove" aria-label={`Remove ${r.name || "role"}`}
          onClick={() => onSpec({ ...spec, roles: spec.roles.filter((x) => x.id !== r.id) })}>× Remove</button></td>
      </tr>)}</tbody>
    </table></div>}
    <div className="sp-field-actions">
      <button className="btn ghost small" onClick={() => add()}>+ Add role</button>
      {!spec.roles.length && <button className="btn ghost small" onClick={() => onSpec({ ...spec, roles: [
        newSpecRole({ name: "User", description: "Creates and follows their own records" }),
        newSpecRole({ name: "Manager", description: "Sees and manages every record" })] })}>+ User and Manager</button>}
      {!hasRef("base.group_user") && <button className="btn ghost small" onClick={() => add({ name: "Employee", description: "Every employee who logs in", builtin: true, ref: "base.group_user" })}>+ Every employee (built-in)</button>}
    </div>
  </fieldset>;
}

// ── 3, 5, 6. Entities and their fields ───────────────────────────────────────────────────
const KIND_HELP: Record<EntityKind, { empty: string; placeholder: string }> = {
  main: { empty: "Add the one to three things the app is about.", placeholder: "e.g. Maintenance request" },
  lookup: { empty: "Add the lists users pick from, such as categories, types and tags.", placeholder: "e.g. Equipment category" },
  supporting: { empty: "Add lines, logs and other records the main entities need.", placeholder: "e.g. Request line" },
};

/** Models that already exist (a .vdoomodel, or the models behind a .vdooview) as a starting point: copied, or followed. */
function BringIn({ spec, onSpec, onBringIn }: StepProps) {
  if (!onBringIn) return null;
  const linked = (id: string) => spec.entities.filter((e) => e.link === id).length;
  return <div className="sp-card sp-bring-in">
    <div className="sp-bring-in-head">
      <div><strong>Start from existing models</strong>
        <p className="hint">Take the models and fields of a <code>.vdoomodel</code> file, or of the models behind a <code>.vdooview</code> (with its screens).
          <em> Copy</em> brings them in once. <em>Link</em> follows the file: every build reads it again, and a view file's own views are used.</p></div>
      <div className="sp-bring-in-actions">
        <button className="btn ghost" onClick={() => onBringIn(false)}>Copy from a file…</button>
        <button className="btn ghost" onClick={() => onBringIn(true)}>Link a file…</button>
      </div>
    </div>
    {spec.links.length > 0 && <ul className="sp-links">{spec.links.map((l) => <li key={l.id}>
      <span className="st-tag">{l.kind === "vdooview" ? "Views" : "Model"}</span>
      <span className="sp-link-name" title={l.path}>{l.name || l.path}</span>
      <small>{linked(l.id)} linked {linked(l.id) === 1 ? "entity" : "entities"}</small>
      <span className="spacer" />
      <button className="btn ghost small" title="Keep the entities as copies and stop reading this file" onClick={() => onSpec(removeLink(spec, l.id))}>Stop following</button>
    </li>)}</ul>}
  </div>;
}

function EntitiesStep({ spec, onSpec, kind, onBringIn }: StepProps & { kind: EntityKind }) {
  const [name, setName] = useState("");
  // The Odoo models picked for the app are main entities too, but they are shown (and given fields) in their own step.
  const list = kind === "main" ? ownMains(spec) : entitiesOf(spec, kind);
  const picked = pickedNatives(spec);
  const add = () => {
    const n = name.trim();
    if (!n) return;
    const users = kind === "lookup" ? entitiesOf(spec, "main").slice(0, 1).map((e) => e.id) : [];
    onSpec(addEntity(spec, newEntity(kind, n, { usedBy: users })));
    setName("");
  };
  return <>
    {kind === "main" && <BringIn spec={spec} onSpec={onSpec} onBringIn={onBringIn} />}
    {kind === "main" && <p className="hint">{picked.length
      ? <>Fields can link to the Odoo models picked in step {stepNo("native")} ({picked.map((e) => e.name).join(", ")}) and to the main entities above them: use <em>Link to…</em> under each entity's fields.</>
      : <>No Odoo models are picked yet (step {stepNo("native")}). Fields can still link to the main entities above them with <em>Link to…</em>.</>}</p>}
    {kind === "lookup" && <p className="hint">A lookup is a list that users keep up to date, like categories. A list that never changes is better as a <em>Choice</em> field on the entity.</p>}
    {!list.length && <p className="sp-empty">{KIND_HELP[kind].empty}</p>}
    {list.map((e) => <EntityCard key={e.id} spec={spec} entity={e} onSpec={onSpec} />)}
    <form className="sp-add" onSubmit={(ev) => { ev.preventDefault(); add(); }}>
      <input value={name} placeholder={KIND_HELP[kind].placeholder} aria-label={`New ${kindLabel(kind).toLowerCase()}`} onChange={(ev) => setName(ev.target.value)} />
      <button className="btn primary" type="submit" disabled={!name.trim()}>+ Add {kindLabel(kind).toLowerCase()}</button>
    </form>
  </>;
}

function EntityCard({ spec, entity: e, onSpec }: StepProps & { entity: SpecEntity }) {
  const set = (patch: Partial<SpecEntity>) => onSpec(updateEntity(spec, e.id, patch));
  const suggestion = e.match === "new" ? suggestNative(e.name) : undefined;
  const users = spec.entities.filter((x) => x.kind !== "lookup" && x.id !== e.id);
  return <article className="sp-card sp-entity">
    <header className="sp-entity-head">
      <CommitInput className="sp-entity-name" aria-label="Entity name" value={e.name} onCommit={(name) => set({ name })} />
      <span className="st-tag">{kindLabel(e.kind)}</span>
      {isNative(e) && <span className="st-tag">Odoo: {e.nativeModel || "?"}</span>}
      {e.link && <span className="st-tag sp-linked" title="Its fields, statuses and screens are read again from this file at every build">
        Linked: {spec.links.find((l) => l.id === e.link)?.name ?? "file"}</span>}
      <span className="spacer" />
      <button className="btn ghost small danger-text" onClick={async () => { if (await ask(`Remove ${e.name || "this entity"} and everything that points at it?`)) onSpec(removeEntity(spec, e.id)); }}>Remove</button>
    </header>
    <CommitInput aria-label="Description" className="sp-entity-desc" value={e.description} placeholder="What is it? One sentence." onCommit={(description) => set({ description })} />
    {suggestion && <p className="hint sp-suggest">Odoo already has <strong>{suggestion.label}</strong> (<code>{suggestion.model}</code>). If this is the same thing,{" "}
      <button className="link" onClick={() => set({ match: "use", nativeModel: suggestion.model, fields: [] })}>use Odoo's</button> or{" "}
      <button className="link" onClick={() => set({ match: "extend", nativeModel: suggestion.model, fields: e.fields.filter((f) => fieldName(f) !== "name") })}>add fields to it</button>.</p>}
    {e.kind !== "main" && <div className="st-form-grid">
      <Prop label="Does Odoo already have it?"><MatchSelect entity={e} onChange={set} /></Prop>
      {e.match !== "new" && <Prop label="Odoo model"><NativeInput value={e.nativeModel} onChange={(nativeModel) => set({ nativeModel })} /></Prop>}
    </div>}
    {e.kind === "lookup" && <fieldset className="st-selection">
      <legend>Used by</legend>
      {users.length ? <div className="sp-checks">{users.map((u) => <Check key={u.id} label={u.name || "(unnamed)"} checked={e.usedBy.includes(u.id)}
        onChange={(on) => set({ usedBy: on ? [...e.usedBy, u.id] : e.usedBy.filter((x) => x !== u.id) })} />)}</div>
        : <p className="hint">Add main entities first.</p>}
      <Check label="A record can pick several (tags) instead of one" checked={e.multiple} onChange={(multiple) => set({ multiple })} />
    </fieldset>}
    {e.match === "use" ? <p className="hint">Odoo's <code>{e.nativeModel || "model"}</code> is used as it is, so it needs no fields here.</p>
      : <FieldGrid spec={spec} entity={e} onSpec={onSpec} />}
  </article>;
}

/** Plain-language names for the field types. */
const TYPE_LABELS: Record<TType, string> = {
  char: "Text", text: "Long text", html: "Rich text", integer: "Whole number", float: "Decimal number", monetary: "Amount (money)", boolean: "Checkbox",
  date: "Date", datetime: "Date & time", selection: "Choice", many2one: "Link to one…", one2many: "Lines (master-detail)", many2many: "Link to several…", binary: "File", image: "Image",
};

function FieldGrid({ spec, entity: e, onSpec }: StepProps & { entity: SpecEntity }) {
  const [focus, setFocus] = useState<string | null>(null);
  const set = (f: SpecField, patch: Partial<SpecField>) => onSpec(updateField(spec, e.id, f.id, patch));
  const move = (i: number, by: number) => { const fields = e.fields.slice(); fields.splice(i + by, 0, fields.splice(i, 1)[0]); onSpec(updateEntity(spec, e.id, { fields })); };
  const add = () => { const f = newSpecField(); onSpec(addSpecField(spec, e.id, f)); setFocus(f.id); };
  return <>
    {e.fields.length > 0 && <div className="sp-scroll"><table className="st-table sp-fields">
      <thead><tr><th>Field</th><th>Type</th><th title="For a link: the record it points at (its foreign key)">Links to / choices</th><th title="Must always be filled in">Required</th><th>Technical name</th><th>Notes</th><th /></tr></thead>
      <tbody>{e.fields.map((f, i) => <tr key={f.id}>
        <td><CommitInput autoFocus={focus === f.id} aria-label="Field label" value={f.label} placeholder="Label" onCommit={(label) => set(f, { label })} /></td>
        <td><select aria-label="Field type" value={f.type} onChange={(ev) => set(f, { type: ev.target.value as TType })}>
          {SPEC_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}</select></td>
        <td>{f.type === "many2one" || f.type === "many2many" ? <TargetSelect spec={spec} value={f.target} self={e.id} onChange={(target, next) => onSpec(updateField(next ?? spec, e.id, f.id, { target }))} />
          : f.type === "selection" ? <CommitInput aria-label="Choices" value={f.options} placeholder="Low, Normal, High (or 0=Monday, 1=Tuesday)" title="Separate the choices with commas. To choose what Odoo stores, write key=Label." onCommit={(options) => set(f, { options })} />
          : null}</td>
        <td className="sp-center"><input type="checkbox" aria-label="Required" checked={f.required} onChange={(ev) => set(f, { required: ev.target.checked })} /></td>
        <td><CommitInput aria-label="Technical name" className="st-code" value={f.name} placeholder={fieldName({ ...f, name: "" })} onCommit={(name) => set(f, { name: name.trim() })} /></td>
        <td><CommitInput aria-label="Notes" value={f.notes} placeholder="Help text" onCommit={(notes) => set(f, { notes })} /></td>
        <td className="row-actions">
          <button className="pill-btn" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
          <button className="pill-btn" aria-label="Move down" disabled={i === e.fields.length - 1} onClick={() => move(i, 1)}>↓</button>
          <button className="pill-btn" aria-label={`Remove ${f.label || "field"}`} onClick={() => onSpec(removeSpecField(spec, e.id, f.id))}>×</button>
        </td>
      </tr>)}</tbody>
    </table></div>}
    <div className="sp-field-actions">
      <button className="btn ghost small" onClick={add}>+ Add field</button>
      <LinkAdder spec={spec} entity={e} onAdd={(spec2, f) => { onSpec(addSpecField(spec2, e.id, f)); setFocus(f.id); }} />
    </div>
  </>;
}

/** Adds a link field (a many2one, the foreign key) to a picked Odoo model or an earlier main entity, labelled after it. */
function LinkAdder({ spec, entity: e, onAdd }: { spec: AppSpec; entity: SpecEntity; onAdd: (spec: AppSpec, f: SpecField) => void }) {
  const { odoo, mains } = linkTargets(spec, e.id);
  const unpicked = NATIVE_MODELS.filter((n) => !entityForModel(spec, n.model));
  const link = (target: string, label: string) => onAdd(spec, newSpecField({ label, type: "many2one", target }));
  return <select className="sp-link-add" aria-label="Add a field that links to another record" value="" onChange={(ev) => {
    const v = ev.target.value;
    if (v.startsWith("odoo:")) {
      // An Odoo model not picked yet: pick it for the app (step 3), then link to it.
      const model = v.slice(5), next = pickNative(spec, model), target = entityForModel(next, model)!;
      onAdd(next, newSpecField({ label: target.name, type: "many2one", target: target.id }));
    } else { const t = entityById(spec, v); if (t) link(t.id, t.id === e.id ? `Parent ${t.name}` : t.name); }
  }}>
    <option value="">+ Link to…</option>
    {odoo.length > 0 && <optgroup label="Odoo models picked for the app">{odoo.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.nativeModel})</option>)}</optgroup>}
    {mains.length > 0 && <optgroup label={e.kind === "main" ? "Main entities named before this one" : "Main entities"}>{mains.map((x) =>
      <option key={x.id} value={x.id}>{x.name || "(unnamed)"}{x.id === e.id ? " (itself, as a parent)" : ""}</option>)}</optgroup>}
    {unpicked.length > 0 && <optgroup label="Other Odoo models (picks them for the app)">{unpicked.map((n) =>
      <option key={n.model} value={`odoo:${n.model}`}>{n.label} ({n.model})</option>)}</optgroup>}
  </select>;
}

const OTHER = "__other";

/**
 * What a link field points at (its foreign key): an Odoo model picked for the app, a main entity named before this one,
 * any other Odoo model (which picks it for the app), or, for lookups and supporting entities, any entity of the app.
 */
function TargetSelect({ spec, value, self, onChange }: { spec: AppSpec; value: string; self: string; onChange: (v: string, spec?: AppSpec) => void }) {
  // A target typed as a model name that is picked for the app shows as that pick.
  const shown = entityForModel(spec, value)?.id ?? value;
  const known = !value || !!entityById(spec, value) || !!nativeModel(value);
  const [other, setOther] = useState(!known);
  const { odoo, mains } = linkTargets(spec, self);
  const me = entityById(spec, self);
  const listed = new Set([...odoo, ...mains].map((x) => x.id));
  const rest = spec.entities.filter((x) => !listed.has(x.id) && (me?.kind !== "main" || isNative(me) || x.id === shown));
  const unpicked = NATIVE_MODELS.filter((n) => !entityForModel(spec, n.model));
  if (other) return <div className="sp-inline">
    <CommitInput autoFocus aria-label="Odoo model" className="st-code" value={value} placeholder="model.name" onCommit={(v) => onChange(v.trim())} />
    <button className="pill-btn" title="Choose from the list" aria-label="Choose from the list" onClick={() => setOther(false)}>▾</button>
  </div>;
  return <select aria-label="Links to" value={shown} onChange={(ev) => {
    const v = ev.target.value;
    if (v === OTHER) setOther(true);
    else if (v.startsWith("odoo:")) { const model = v.slice(5), next = pickNative(spec, model); onChange(entityForModel(next, model)!.id, next); }
    else onChange(v);
  }}>
    <option value="">Choose…</option>
    {odoo.length > 0 && <optgroup label="Odoo models picked for the app">{odoo.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.nativeModel})</option>)}</optgroup>}
    {mains.length > 0 && <optgroup label={me?.kind === "main" && !isNative(me) ? "Main entities named before this one" : "Main entities"}>{mains.map((x) =>
      <option key={x.id} value={x.id}>{x.name || "(unnamed)"}{x.id === self ? " (itself)" : ""}</option>)}</optgroup>}
    {rest.length > 0 && <optgroup label="Other entities in this app">{rest.map((x) =>
      <option key={x.id} value={x.id}>{x.name || "(unnamed)"}{x.id === self ? " (itself)" : ""}</option>)}</optgroup>}
    {unpicked.length > 0 && <optgroup label="Other Odoo models (picks them for the app)">{unpicked.map((n) =>
      <option key={n.model} value={`odoo:${n.model}`}>{n.label} ({n.model})</option>)}</optgroup>}
    {/* A known Odoo model typed as a target but not picked for the app: keep it selected. */}
    {shown === value && nativeModel(value) && <option value={value}>{nativeModel(value)!.label} ({value})</option>}
    <option value={OTHER}>Another Odoo model…</option>
  </select>;
}

function MatchSelect({ entity: e, onChange }: { entity: SpecEntity; onChange: (patch: Partial<SpecEntity>) => void }) {
  return <select aria-label={`Does Odoo have ${e.name}?`} value={e.match} onChange={(ev) => {
    const match = ev.target.value as NativeMatch;
    const nativeModel = e.nativeModel || (match !== "new" ? suggestNative(e.name)?.model ?? "" : "");
    // A model of Odoo's already has a name: the "Name" field the entity started with would clash with it.
    const fields = match === "extend" || match === "use" ? e.fields.filter((f) => fieldName(f) !== "name") : e.fields;
    onChange({ match, nativeModel, fields });
  }}>{MATCHES.map((m) => <option key={m.match} value={m.match}>{m.label}</option>)}</select>;
}

function NativeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <><CommitInput list="sp-native" aria-label="Odoo model" className="st-code" value={value} placeholder="res.partner" onCommit={(v) => onChange(v.trim())} />
    <datalist id="sp-native">{NATIVE_MODELS.map((n) => <option key={n.model} value={n.model}>{n.label}</option>)}</datalist></>;
}

// ── 3. Odoo's built-in models ────────────────────────────────────────────────────────────
/** Picks the Odoo models the app uses, before its own entities, so their fields can link to them. */
function NativeStep({ spec, onSpec }: StepProps) {
  const [other, setOther] = useState("");
  const picked = pickedNatives(spec);
  const toggle = async (model: string) => {
    const e = entityForModel(spec, model);
    if (!e) return onSpec(pickNative(spec, model));
    if (e.kind !== "main") return; // A lookup or supporting entity that is Odoo's: removed from its own step.
    const uses = spec.entities.flatMap((x) => x.fields.filter((f) => f.target === e.id || f.target === model).map((f) => `${x.name}: ${f.label || fieldName(f)}`));
    if ((uses.length || e.fields.length) && !await ask(`Stop using ${e.name}?${uses.length ? ` These fields link to it and will need a new target: ${uses.join(", ")}.` : ""}${e.fields.length ? ` Its ${e.fields.length} extra field${e.fields.length > 1 ? "s" : ""} will go.` : ""}`)) return;
    onSpec(removeEntity(spec, e.id));
  };
  const addOther = () => { const m = other.trim(); if (m) { onSpec(pickNative(spec, m)); setOther(""); } };
  // Entities of the app's own that look like one of Odoo's (from older specs, or named before this step).
  const lookalikes = spec.entities.filter((e) => e.match === "new" && suggestNative(e.name) && !picked.some((p) => p.nativeModel === suggestNative(e.name)!.model));
  return <>
    <p className="hint">Pick the records Odoo already has that the app works with. They come first so the app's own entities, in the next step, can link to them.</p>
    <div className="sp-card">
      <div className="sp-screens sp-natives" role="group" aria-label="Odoo's built-in models">{NATIVE_MODELS.map((n) => {
        const on = !!entityForModel(spec, n.model);
        return <button key={n.model} className={`sp-screen${on ? " on" : ""}`} aria-pressed={on} title={`${n.model} (${n.module})`} onClick={() => void toggle(n.model)}>
          {on ? "✓ " : ""}{n.label}</button>;
      })}</div>
      <form className="sp-add" onSubmit={(ev) => { ev.preventDefault(); addOther(); }}>
        <input className="st-code" value={other} placeholder="Another Odoo model, e.g. hr.leave" aria-label="Another Odoo model" onChange={(ev) => setOther(ev.target.value)} />
        <button className="btn ghost" type="submit" disabled={!other.trim()}>+ Use this model</button>
      </form>
    </div>
    {!picked.length && <p className="sp-empty">No Odoo models picked: the app will only have entities of its own.</p>}
    {picked.map((e) => <article key={e.id} className="sp-card sp-entity">
      <header className="sp-entity-head">
        <CommitInput className="sp-entity-name" aria-label="Name in this app" value={e.name} onCommit={(name) => onSpec(updateEntity(spec, e.id, { name }))} />
        <span className="st-tag">Odoo: {e.nativeModel || "?"}</span>
        <span className="spacer" />
        <button className="btn ghost small danger-text" onClick={() => void toggle(e.nativeModel)}>Remove</button>
      </header>
      <div className="st-form-grid">
        <Prop label="Does the app add fields to it?"><select value={e.match} onChange={(ev) => onSpec(updateEntity(spec, e.id, { match: ev.target.value as NativeMatch }))}>
          <option value="use">No, it is used as it is</option><option value="extend">Yes, add the fields below</option></select></Prop>
        <Prop label="Odoo model"><NativeInput value={e.nativeModel} onChange={(nativeModel) => onSpec(updateEntity(spec, e.id, { nativeModel }))} /></Prop>
      </div>
      {e.match === "extend" ? <FieldGrid spec={spec} entity={e} onSpec={onSpec} />
        : <p className="hint">The app's fields can link to it; nothing is added to Odoo's <code>{e.nativeModel}</code>.</p>}
    </article>)}
    {lookalikes.length > 0 && <div className="sp-card">
      <h4>These look like Odoo's own models</h4>
      <ul className="st-plain">{lookalikes.map((e) => { const s = suggestNative(e.name)!; return <li key={e.id}>
        <strong>{e.name}</strong> ({kindLabel(e.kind).toLowerCase()}) may be Odoo's {s.label} (<code>{s.model}</code>):{" "}
        <MatchSelect entity={e} onChange={(patch) => onSpec(updateEntity(spec, e.id, patch))} />
      </li>; })}</ul>
    </div>}
  </>;
}

// ── 7. Master and detail ─────────────────────────────────────────────────────────────────
function MasterDetailStep({ spec, onSpec }: StepProps) {
  const options = spec.entities.filter((e) => e.match !== "use");
  const setRel = (r: SpecRelation, patch: Partial<SpecRelation>) => onSpec({ ...spec, relations: spec.relations.map((x) => (x.id === r.id ? { ...x, ...patch } : x)) });
  const add = (masterId: string, detailId: string) => onSpec({ ...spec, relations: [...spec.relations, { id: newId(), masterId, detailId, label: "", cascade: true }] });
  const details = new Set(spec.relations.map((r) => r.detailId));
  const loose = entitiesOf(spec, "supporting").filter((e) => !details.has(e.id) && e.match !== "use");
  const mains = entitiesOf(spec, "main");
  if (options.length < 2) return <p className="sp-empty">Master-detail needs at least two entities: add supporting entities (step {stepNo("supporting")}) for lines.</p>;
  const pick = (value: string, onChange: (v: string) => void, label: string) => <select aria-label={label} value={value} onChange={(ev) => onChange(ev.target.value)}>
    {options.map((e) => <option key={e.id} value={e.id}>{e.name || "(unnamed)"}</option>)}</select>;
  return <>
    <p className="hint">The detail's records belong to one master record and are shown as lines on the master's form, like the lines of an order.</p>
    {spec.relations.length > 0 && <div className="sp-scroll"><table className="st-table">
      <thead><tr><th>Master</th><th>Detail (the lines)</th><th>Lines are called</th><th>Deleting the master</th><th /></tr></thead>
      <tbody>{spec.relations.map((r) => <tr key={r.id}>
        <td>{pick(r.masterId, (masterId) => setRel(r, { masterId }), "Master")}</td>
        <td>{pick(r.detailId, (detailId) => setRel(r, { detailId }), "Detail")}</td>
        <td><CommitInput aria-label="Lines label" value={r.label} placeholder={entityById(spec, r.detailId)?.name ? `${entityById(spec, r.detailId)!.name}s` : "Lines"} onCommit={(label) => setRel(r, { label })} /></td>
        <td><select aria-label="Deleting the master" value={r.cascade ? "cascade" : "restrict"} onChange={(ev) => setRel(r, { cascade: ev.target.value === "cascade" })}>
          <option value="cascade">deletes its lines</option><option value="restrict">is refused while it has lines</option></select></td>
        <td><button className="pill-btn" aria-label="Remove" onClick={() => onSpec({ ...spec, relations: spec.relations.filter((x) => x.id !== r.id) })}>×</button></td>
      </tr>)}</tbody>
    </table></div>}
    {loose.length > 0 && mains.length > 0 && <div className="sp-card">
      <h4>Do these belong to a main record?</h4>
      <ul className="st-plain sp-loose">{loose.map((e) => <li key={e.id}>
        <span>{e.name}</span> belongs to{" "}
        {mains.map((m) => <button key={m.id} className="btn ghost small" onClick={() => add(m.id, e.id)}>{m.name}</button>)}
      </li>)}</ul>
    </div>}
    <button className="btn ghost small sp-start" onClick={() => add(options[0].id, options[1].id)}>+ Add a master-detail pair</button>
  </>;
}

// ── 8. Statuses and tracking ─────────────────────────────────────────────────────────────
const PRESETS = ["Draft, Submitted, Approved, Done", "New, In progress, Done", "Draft, Confirmed, Cancelled"];

function WorkflowStep({ spec, onSpec }: StepProps) {
  const list = spec.entities.filter((e) => !isNative(e) && e.kind !== "lookup");
  if (!list.length) return <p className="sp-empty">Add main entities first (step {stepNo("entities")}).</p>;
  return <>{list.map((e) => {
    const set = (patch: Partial<SpecEntity>) => onSpec(updateEntity(spec, e.id, patch));
    const keys = statusKeys(e);
    return <article key={e.id} className="sp-card">
      <header className="sp-entity-head"><h3>{e.name}</h3><span className="st-tag">{kindLabel(e.kind)}</span></header>
      <Prop label="Statuses, in order" hint="Comma-separated. Leave empty when records have no steps.">
        <CommitInput value={e.statuses.join(", ")} placeholder="Draft, Submitted, Approved" onCommit={(v) => set({ statuses: v.split(",").map((x) => x.trim()).filter(Boolean) })} /></Prop>
      {!e.statuses.length && <div className="sp-presets">{PRESETS.map((p) => <button key={p} className="btn ghost small" onClick={() => set({ statuses: p.split(", ") })}>{p}</button>)}</div>}
      {keys.length > 1 && <div className="sp-statusbar" aria-label="Status bar preview">{keys.map(([k, label], i) =>
        <span key={k} className={i === 0 ? "on" : ""}>{label}</span>)}</div>}
      {keys.length > 1 && <p className="hint">The form gets a button for each step ({keys.slice(1).map(([, l]) => l).join(", ")}){keys.length > 2 ? `, and "Back to ${keys[0][1]}"` : ""}.</p>}
      <Check label="Chatter: messages, followers, activities and a history of changes" checked={e.chatter} onChange={(chatter) => set({ chatter })} />
    </article>;
  })}</>;
}

// ── 9. Roles and access ──────────────────────────────────────────────────────────────────
/** Each role's create, read, update and delete rights on each of the app's own entities, on all records or only its own. */
function AccessStep({ spec, onSpec }: StepProps) {
  const list = accessEntities(spec);
  const setAll = (role: SpecRole, patch: Partial<Omit<SpecAccess, "roleId">>) =>
    onSpec(list.reduce((s, e) => setSpecAccess(s, e.id, role.id, patch), spec));
  return <>
    <RolesEditor spec={spec} onSpec={onSpec} />
    {!spec.roles.length ? <p className="sp-empty">Add roles above (or in step {stepNo("users")}) to say who may do what. Without roles, every internal user may do everything.</p>
      : !list.length ? <p className="sp-empty">Add main entities first (step {stepNo("entities")}).</p>
      : <div className="sp-card">
        <h4>Access rights</h4>
        <p className="hint">Tick what each role may do with each entity's records: <strong>C</strong>reate, <strong>R</strong>ead, <strong>U</strong>pdate, <strong>D</strong>elete.
          Any right comes with Read. <strong>Records</strong>: <em>All</em>, or <em>Own</em> for only the records its users created, with full rights on them.
          Settings administrators always see every record. Odoo's own models keep the rights Odoo gives them.</p>
        <div className="sp-scroll"><table className="st-table st-access">
          <thead>
            <tr><th rowSpan={2}>Entity</th>{spec.roles.map((r) => <th key={r.id} colSpan={SPEC_PERMS.length + 1} className="st-access-role">{r.name || "(unnamed)"}
              {r.builtin && <small className="hint"> (Odoo)</small>}
              <div className="st-access-all">
                <button className="link small" onClick={() => setAll(r, { create: true, read: true, write: true, unlink: true, own: false })}>all</button>
                <button className="link small" onClick={() => setAll(r, { create: false, read: true, write: false, unlink: false, own: false })}>read</button>
                <button className="link small" onClick={() => setAll(r, { read: false })}>none</button>
                <button className="link small" title="Only the records its users created, with full rights on them" onClick={() => setAll(r, { own: true })}>own</button>
              </div></th>)}</tr>
            <tr>{spec.roles.map((r) => [...SPEC_PERMS.map((p, i) => <th key={r.id + p.perm} className={`st-access-perm${i === 0 ? " first" : ""}`} title={p.label}>{p.short}</th>),
              <th key={r.id + "scope"} className="st-access-scope">Records</th>])}</tr>
          </thead>
          <tbody>{list.map((e) => <tr key={e.id}>
            <td><strong>{e.name || "(unnamed)"}</strong><div><small className="hint">{kindLabel(e.kind)}</small></div></td>
            {spec.roles.map((r) => { const a = specAccessOf(e, r); return [...SPEC_PERMS.map((p, i) =>
              <td key={r.id + p.perm} className={`st-access-cell${i === 0 ? " first" : ""}`}>
                <input type="checkbox" aria-label={`${r.name} may ${p.label.toLowerCase()} ${e.name}`} checked={a[p.perm]}
                  onChange={(ev) => onSpec(setSpecAccess(spec, e.id, r.id, { [p.perm]: ev.target.checked }))} /></td>),
              <td key={r.id + "scope"} className="st-access-scope">
                <select aria-label={`Which ${e.name} records ${r.name} may see`} value={a.own ? "own" : "all"} disabled={!a.read}
                  onChange={(ev) => onSpec(setSpecAccess(spec, e.id, r.id, { own: ev.target.value === "own" }))}>
                  <option value="all">All</option><option value="own">Own</option></select></td>]; })}
          </tr>)}</tbody>
        </table></div>
      </div>}
  </>;
}

// ── 10. Field access ─────────────────────────────────────────────────────────────────────
/**
 * Fields some roles may not see, or see but not change. One entity at a time, picked above the table, so the page stays
 * short: every field starts with the role's rights on the entity, and unticking a box adds a limit.
 */
function FieldAccessStep({ spec, onSpec }: StepProps) {
  const list = accessEntities(spec);
  const built = useMemo(() => buildFields(spec), [spec]);
  const [picked, setPicked] = useState("");
  if (!spec.roles.length) return <p className="sp-empty">Add roles first (step {stepNo("users")} or {stepNo("access")}). Without roles, everyone sees and changes every field.</p>;
  if (!list.length) return <p className="sp-empty">Add main entities first (step {stepNo("entities")}).</p>;
  const e = list.find((x) => x.id === picked) ?? list[0];
  const fields = built.get(e.id) ?? [];
  const readers = spec.roles.filter((r) => specAccessOf(e, r).read), others = spec.roles.filter((r) => !specAccessOf(e, r).read);
  const changes = (r: SpecRole) => { const a = specAccessOf(e, r); return a.create || a.write; };
  const limits = fieldLimitCount(spec, e, fields.map((f) => f.id));
  const origin = (f: OdooField) => f.id === statusFieldId(e) ? "from the statuses" : e.fields.some((x) => x.id === f.id) ? "" : "added by the build";
  return <>
    <div className="sp-card">
      <h4>Entity</h4>
      <div className="sp-screens" role="tablist" aria-label="Entity whose fields to limit">{list.map((x) => {
        const n = fieldLimitCount(spec, x, (built.get(x.id) ?? []).map((f) => f.id));
        return <button key={x.id} role="tab" aria-selected={x.id === e.id} className={`sp-screen${x.id === e.id ? " on" : ""}`} onClick={() => setPicked(x.id)}>
          {x.name || "(unnamed)"}{n > 0 && <span className="st-tag" title={`${n} field limit${n > 1 ? "s" : ""}`}>{n} limit{n > 1 ? "s" : ""}</span>}</button>;
      })}</div>
      <p className="hint">Every field starts ticked: a role that may read {e.name || "the entity"} sees all its fields, and one that may create or update it changes them all.
        Untick <strong>See</strong> to hide a field from a role, or <strong>Change</strong> to make it read-only for that role. The module also refuses those
        changes on the server, and a status button shows only to roles that may change the status. Settings administrators always may:
        untick a field for every role to keep it for them only. A user with several roles gets the most any of them allows.</p>
    </div>
    <div className="sp-card">
      <header className="sp-entity-head"><h3>{e.name || "(unnamed)"}</h3><span className="st-tag">{kindLabel(e.kind)}</span>
        <span className="spacer" />
        {limits > 0 && <button className="link small" onClick={() => onSpec(updateEntity(spec, e.id, { fieldAccess: undefined }))}>Clear the {limits} limit{limits > 1 ? "s" : ""}</button>}</header>
      {!readers.length ? <p className="hint">No role may read {e.name}: set its rights in step {stepNo("access")}.</p>
        : <div className="sp-scroll"><table className="st-table st-access sp-field-access">
          <thead>
            <tr><th rowSpan={2}>Field</th>{readers.map((r) => <th key={r.id} colSpan={2} className="st-access-role">{r.name || "(unnamed)"}
              {!changes(r) && <div><small className="hint">reads only</small></div>}</th>)}</tr>
            <tr>{readers.map((r) => [<th key={r.id + "see"} className="st-access-perm first">See</th>, <th key={r.id + "change"} className="st-access-perm">Change</th>])}</tr>
          </thead>
          <tbody>{fields.map((f) => {
            const fa = readers.map((r) => ({ r, ...specFieldAccessOf(e, f.id, r) }));
            const seeing = fa.filter((x) => x.see).length, changing = fa.filter((x) => x.change).length;
            const set = (r: SpecRole, patch: { see?: boolean; change?: boolean }) => onSpec(setSpecFieldAccess(spec, e.id, f.id, r.id, patch));
            return <tr key={f.id}>
              <td><strong>{f.string || f.name}</strong>{f.required && <span className="hint"> *</span>}
                {!seeing ? <span className="st-tag" title="Only Settings administrators see it">Admins only</span>
                  : !changing && fa.some((x) => changes(x.r)) && <span className="st-tag" title="Only Settings administrators change it; the roles that see it get it read-only">Admins change</span>}
                <div><small className="hint"><code>{f.name}</code>{origin(f) && ` · ${origin(f)}`}</small></div></td>
              {fa.map(({ r, see, change }) => [
                <td key={r.id + "see"} className="st-access-cell first">
                  <input type="checkbox" aria-label={`${r.name} may see ${f.string || f.name}`} checked={see} onChange={(ev) => set(r, { see: ev.target.checked })} /></td>,
                <td key={r.id + "change"} className="st-access-cell">
                  {changes(r) ? <input type="checkbox" aria-label={`${r.name} may change ${f.string || f.name}`} checked={change} onChange={(ev) => set(r, { change: ev.target.checked })} />
                    : <span className="hint" title={`${r.name} may not create or update ${e.name}`}>—</span>}</td>]) }
            </tr>;
          })}</tbody>
        </table></div>}
      {others.length > 0 && <p className="hint">{others.map((r) => r.name).join(", ")} may not read {e.name} at all (step {stepNo("access")}).</p>}
    </div>
  </>;
}

// ── 11. Screens ───────────────────────────────────────────────────────────────────────────
function ScreensStep({ spec, onSpec }: StepProps) {
  const fields = useMemo(() => buildFields(spec), [spec]);
  const list = spec.entities.filter((e) => !isNative(e));
  if (!list.length) return <p className="sp-empty">Add main entities first (step {stepNo("entities")}).</p>;
  return <>{list.map((e) => {
    const set = (patch: Partial<SpecEntity>) => onSpec(updateEntity(spec, e.id, patch));
    const hint = (k: keyof SpecEntity["hints"], v: string) => set({ hints: { ...e.hints, [k]: v } });
    const all = fields.get(e.id) ?? [];
    const toggle = (t: ViewType, on: boolean) => onSpec(setScreens(spec, e.id, on ? [...e.screens, t] : e.screens.filter((x) => x !== t)));
    const has = (t: ViewType) => e.screens.includes(t);
    const modes = e.screens.filter(isViewMode);
    const pick = (k: keyof SpecEntity["hints"], label: string, ok: (f: OdooField) => boolean, none: string) =>
      <Prop label={label}><select value={all.some((f) => f.id === e.hints[k]) ? e.hints[k] : ""} onChange={(ev) => hint(k, ev.target.value)}>
        <option value="">{none}</option>{all.filter(ok).map((f) => <option key={f.id} value={f.id}>{f.string}</option>)}</select></Prop>;
    return <article key={e.id} className="sp-card">
      <header className="sp-entity-head"><h3>{e.name}</h3><span className="st-tag">{kindLabel(e.kind)}</span></header>
      <div className="sp-screens" role="group" aria-label={`Screens of ${e.name}`}>{VIEW_TYPES.map((t) =>
        <button key={t.type} className={`sp-screen${has(t.type) ? " on" : ""}`} aria-pressed={has(t.type)} onClick={() => toggle(t.type, !has(t.type))}>
          <span aria-hidden="true">{t.icon}</span>{t.label}</button>)}</div>
      <div className="st-form-grid">
        <Prop label="Opens first"><select value={e.defaultScreen} disabled={modes.length < 2} onChange={(ev) => { const v = ev.target.value; if (isViewMode(v)) set({ defaultScreen: v }); }}>
          {(modes.length ? modes : ["list" as const]).map((m) => <option key={m} value={m}>{viewLabel(m)}</option>)}</select></Prop>
        <Prop label="Menu"><select value={e.menu} onChange={(ev) => set({ menu: ev.target.value as SpecEntity["menu"] })}>
          {MENU_PLACES.map((m) => <option key={m.place} value={m.place}>{m.label}</option>)}</select></Prop>
        {(has("kanban") || has("pivot") || has("graph")) && pick("groupBy", has("kanban") ? "Kanban columns / group by" : "Group by",
          (f) => (has("kanban") ? f.ttype === "selection" || f.ttype === "many2one" : isGroupable(f.ttype)), "Odoo chooses")}
        {has("calendar") && pick("dateStart", "Calendar date", (f) => isDate(f.ttype), "Odoo chooses")}
        {has("calendar") && pick("dateStop", "Calendar end date", (f) => isDate(f.ttype) && f.id !== e.hints.dateStart, "None")}
        {(has("pivot") || has("graph")) && pick("measure", "Number to total", (f) => isNumeric(f.ttype), "Count of records")}
      </div>
    </article>;
  })}</>;
}

// ── 12. Review and build ─────────────────────────────────────────────────────────────────
function ReviewStep({ spec, onSpec, problems, onStep, onBuild, onSave }: StepProps & { problems: SpecProblem[]; onStep: (s: StepId) => void; onBuild?: () => void; onSave: () => void }) {
  const app = useMemo(() => specToApp(spec), [spec]);
  const appProblems = useMemo(() => validateApp(app), [app]);
  const names = useMemo(() => modelNames(spec), [spec]);
  const groupIds = useMemo(() => roleXmlIds(app), [app]);
  return <>
    <div className="sp-card">
      <h3>{spec.name || "New app"} <small className="hint">{specTechnicalName(spec)} · Odoo {spec.odooVersion}</small></h3>
      {spec.summary && <p>{spec.summary}</p>}
      <div className="sp-scroll"><table className="st-table sp-review">
        <thead><tr><th>Entity</th><th>Kind</th><th>Model</th><th>Fields</th><th>Screens</th><th>Menu</th></tr></thead>
        <tbody>{spec.entities.map((e) => <tr key={e.id}>
          <td><strong>{e.name}</strong>{e.statuses.length > 1 && <small> · {e.statuses.join(" → ")}</small>}</td>
          <td>{kindLabel(e.kind)}</td>
          <td><code>{names.get(e.id)}</code>{e.match === "use" ? <small> (Odoo's, as it is)</small> : e.match === "extend" ? <small> (Odoo's, plus fields)</small> : null}</td>
          <td>{e.match === "use" ? "—" : e.fields.map((f) => f.label || fieldName(f)).join(", ")}</td>
          <td>{isNative(e) ? "—" : e.screens.map(viewLabel).join(", ")}</td>
          <td>{isNative(e) ? "—" : MENU_PLACES.find((m) => m.place === e.menu)?.label}</td>
        </tr>)}</tbody>
      </table></div>
      {spec.relations.length > 0 && <p className="hint">Lines: {spec.relations.map((r) => `${targetLabel(spec, r.detailId)} under ${targetLabel(spec, r.masterId)}`).join("; ")}.</p>}
    </div>
    <div className="sp-card">
      <h4>Roles</h4>
      {spec.roles.length ? <>
        <table className="st-table sp-review">
          <thead><tr><th>Role</th><th>Kind</th><th>Odoo group</th><th>When the module installs</th></tr></thead>
          <tbody>{spec.roles.map((r) => <tr key={r.id}>
            <td><strong>{r.name || "(unnamed)"}</strong>{r.description && <small> · {r.description}</small>}</td>
            <td>{r.builtin ? "Odoo built-in" : "Custom"}</td>
            <td><code>{r.builtin ? r.ref : `${specTechnicalName(spec)}.${groupIds.get(r.id) ?? ""}`}</code></td>
            <td>{r.builtin ? "Already in Odoo: used as it is" : "Created, and given to the administrator"}</td>
          </tr>)}</tbody>
        </table>
        <p className="hint">What each role may do with each entity is set in step {stepNo("access")}, <button className="link" onClick={() => onStep("access")}>Roles and access</button>;
          Studio's <strong>Roles & access</strong> shows the same after building.</p>
        {(() => {
          const limited = app.models.flatMap((m) => m.fields.filter((f) => f.visibleTo || f.editableBy).map((f) => `${m.description}: ${f.string || f.name}`));
          return <p className="hint">{limited.length ? <>Fields with limits ({limited.length}): {limited.join("; ")}.</> : "No field limits: every role sees and changes every field of what it may read and update."}{" "}
            Set them in step {stepNo("field-access")}, <button className="link" onClick={() => onStep("field-access")}>Field access</button>.</p>;
        })()}
      </> : <p className="hint">No roles: every internal user may do everything. Add them in step {stepNo("users")}.</p>}
    </div>
    {problems.length > 0 ? <div className="sp-card sp-problems">
      <h4>{problems.length} answer{problems.length > 1 ? "s" : ""} to check</h4>
      <ul>{problems.map((p, i) => <li key={i}><button className="link" onClick={() => onStep(p.step)}>{STEPS[stepIndex(p.step)].title}</button>: {p.message}</li>)}</ul>
    </div> : <p className="sp-ok">✓ Every step is answered.</p>}
    <p className="hint">Building makes {app.models.length} model{app.models.length === 1 ? "" : "s"}, {app.views.length} views and {app.menus.length} menus
      {appProblems.length ? `; Studio will list ${appProblems.length} thing${appProblems.length > 1 ? "s" : ""} to fix before the addon installs.` : ", ready to export as an addon."}</p>
    <Prop label="Open questions" hint="Anything still to decide, for the next interview."><CommitInput multiline value={spec.openQuestions} onCommit={(openQuestions) => onSpec({ ...spec, openQuestions })} /></Prop>
    <div className="sp-actions">
      {onBuild && <button className="btn primary" onClick={onBuild}>Build the views in Studio</button>}
      <button className={`btn ${onBuild ? "ghost" : "primary"}`} onClick={onSave}>Save specs (.vdoospecs)</button>
    </div>
  </>;
}
