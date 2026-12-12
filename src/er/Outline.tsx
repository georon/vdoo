import type { ReactNode } from "react";
import { type Schema, CARDINALITY, foreignKeysOf, tableById } from "../model";
import { highlight } from "../ColorPicker";

const DEFAULT_HINT = <>Add a table with <strong>+ Table</strong>, paste Mermaid in the Mermaid tab, or ask AI to design a schema.</>;

/** The sidebar's list of tables and relationships; each opens its editor. `hint` is shown when there are no tables. */
export function Outline({ schema, onTable, onRelation, onExample, hint = DEFAULT_HINT }: { schema: Schema; onTable: (id: string) => void; onRelation: (id: string) => void; onExample: () => void; hint?: ReactNode }) {
  if (!schema.tables.length) return <div className="outline empty">
    <p>{hint}</p>
    <button className="btn ghost" onClick={onExample}>Open an example</button>
  </div>;
  return <div className="outline">
    <h3>Tables</h3>
    <ul>{schema.tables.map((t) => {
      const fks = foreignKeysOf(schema, t);
      return <li key={t.id}><button className="outline-item" style={t.color ? { background: highlight(t.color) } : undefined} onClick={() => onTable(t.id)}>
        <strong>{t.name}</strong>
        <span className="outline-cols">{t.columns.map((c) => <span key={c.id} className={c.pk ? "is-pk" : fks.has(c.id) ? "is-fk" : ""}>
          {c.pk ? "🔑 " : fks.has(c.id) ? "↗ " : ""}{c.name}<small> {c.type}</small></span>)}</span>
      </button></li>;
    })}</ul>
    <h3>Relationships</h3>
    {schema.relations.length ? <ul>{schema.relations.map((r) => {
      const p = tableById(schema, r.parent), c = tableById(schema, r.child);
      return <li key={r.id}><button className="outline-item" onClick={() => onRelation(r.id)}>
        <strong>{p?.name} → {c?.name}</strong>
        <small>{r.label ? `${r.label} · ` : ""}{CARDINALITY[r.parentCard].toLowerCase()} to {CARDINALITY[r.childCard].toLowerCase()}</small>
      </button></li>;
    })}</ul> : <p className="hint">None yet. Use + Relationship.</p>}
  </div>;
}
