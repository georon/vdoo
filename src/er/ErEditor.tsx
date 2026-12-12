// The ER diagram editor on its own, without Odoo, files or AI: the VS Code extension shows it in a webview. The host keeps
// the document, its undo history and saving; every change comes back through onChange as a whole new schema.
import { useEffect, useMemo, useRef, useState } from "react";
import { type Schema, newTable, tableById, validate } from "../model";
import { fromMermaid, toMermaid } from "../mermaid";
import { toSql } from "../sql";
import { EXAMPLE } from "../example";
import { Diagram } from "../Diagram";
import { TableEditor } from "../TableEditor";
import { RelationEditor } from "../RelationEditor";
import { Outline } from "./Outline";
import { Source } from "./Source";
import { CollapseButton, SidebarRail } from "./SidebarRail";

export type ExportKind = "mermaid" | "sql" | "svg";

/** What the editor remembers between sessions of the same file (the host stores it). */
export interface ErUiState { sidebar: boolean; tab: "tables" | "source"; comments: boolean }
export const DEFAULT_UI: ErUiState = { sidebar: true, tab: "tables", comments: true };

interface Props {
  schema: Schema;
  onChange: (next: Schema) => void;
  onExport: (kind: ExportKind, content: string) => void;
  /** Set when the diagram can't be edited here, with the reason shown above it. */
  readOnly?: string;
  ui?: ErUiState;
  onUi?: (ui: ErUiState) => void;
  /** Asks for an export from outside the editor (a VS Code menu); each new `seq` exports once. */
  exportRequest?: { kind: ExportKind; seq: number } | null;
}

type Editing = { kind: "table"; id: string } | { kind: "relation"; id: string | null } | null;

export function ErEditor({ schema, onChange, onExport, readOnly, ui: initialUi = DEFAULT_UI, onUi, exportRequest }: Props) {
  const [editing, setEditing] = useState<Editing>(null);
  const [ui, setUiState] = useState(initialUi);
  const [notice, setNotice] = useState("");
  const svg = useRef("");
  const problems = useMemo(() => validate(schema), [schema]);
  const setUi = (patch: Partial<ErUiState>) => { const next = { ...ui, ...patch }; setUiState(next); onUi?.(next); };

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  // The document can change under an open dialog (undo, or the file edited as text): close it if its table is gone.
  useEffect(() => {
    if (editing?.kind === "table" && !tableById(schema, editing.id)) setEditing(null);
    if (editing?.kind === "relation" && editing.id && !schema.relations.some((r) => r.id === editing.id)) setEditing(null);
  }, [schema, editing]);

  const blocked = () => { if (readOnly) setNotice(readOnly); return !!readOnly; };
  const addTable = () => {
    if (blocked()) return;
    const t = newTable(schema);
    onChange({ ...schema, tables: [...schema.tables, t] });
    setEditing({ kind: "table", id: t.id });
  };
  const applyMermaid = (text: string) => {
    if (readOnly) return readOnly;
    try { onChange({ ...fromMermaid(text, schema), name: schema.name }); setNotice("Applied to the diagram. Undo with Ctrl+Z."); return null; }
    catch (e) { return e instanceof Error ? e.message : "Couldn't read that diagram."; }
  };
  const openTable = (id: string) => { if (!blocked()) setEditing({ kind: "table", id }); };
  const openRelation = (id: string) => { if (!blocked()) setEditing({ kind: "relation", id }); };
  const exportAs = (kind: ExportKind) => {
    const content = kind === "mermaid" ? toMermaid(schema).text : kind === "sql" ? toSql(schema) : svg.current;
    if (!content) { setNotice("There is no diagram to export yet."); return; }
    onExport(kind, content);
  };
  const exported = useRef(0);
  useEffect(() => {
    if (!exportRequest || exportRequest.seq === exported.current) return;
    exported.current = exportRequest.seq;
    exportAs(exportRequest.kind);
  });
  const selected = editing?.kind === "table" ? { kind: "table" as const, id: editing.id }
    : editing?.kind === "relation" && editing.id ? { kind: "relation" as const, id: editing.id } : null;
  const sideTab = (id: ErUiState["tab"], label: string) =>
    <button role="tab" aria-selected={ui.tab === id} className={ui.tab === id ? "active" : ""} onClick={() => setUi({ tab: id })}>{label}</button>;

  return <div className="app er-editor">
    <div className="toolbar">
      <button className="btn primary" disabled={!!readOnly} onClick={addTable}>+ Table</button>
      <button className="btn ghost" disabled={!!readOnly || !schema.tables.length} onClick={() => setEditing({ kind: "relation", id: null })}>+ Relationship</button>
      <select className="btn ghost" aria-label="Export" value="" onChange={(e) => { const v = e.target.value; e.target.value = ""; if (v) exportAs(v as ExportKind); }}>
        <option value="" disabled hidden>Export…</option><option value="mermaid">Mermaid (.mmd)</option><option value="sql">SQL (.sql)</option><option value="svg">Image (.svg)</option>
      </select>
      <span className="spacer" />
      <label className="er-check"><input type="checkbox" checked={ui.comments} onChange={(e) => setUi({ comments: e.target.checked })} /> Column comments</label>
    </div>
    {readOnly && <div className="er-banner" role="note">{readOnly}</div>}

    <div className="workspace">
      {/* Collapsed, the sidebar is a thin strip, like VS Code's own: its tab names, and an arrow to open it again. */}
      {!ui.sidebar && <SidebarRail tabs={[{ id: "tables", label: "Tables" }, { id: "source", label: "Mermaid" }]}
        onOpen={(tab) => setUi({ sidebar: true, ...(tab ? { tab } : {}) })} />}
      {ui.sidebar && <aside className="sidebar">
        <div className="tabs" role="tablist" aria-label="Sidebar">{sideTab("tables", "Tables")}{sideTab("source", "Mermaid")}
          <CollapseButton onClick={() => setUi({ sidebar: false })} /></div>
        {ui.tab === "tables"
          ? <Outline schema={schema} onTable={openTable} onRelation={openRelation}
            hint={<>Add a table with <strong>+ Table</strong>, or paste Mermaid in the Mermaid tab.</>}
            onExample={() => { if (!blocked()) onChange({ ...fromMermaid(EXAMPLE), name: schema.name }); }} />
          : <Source schema={schema} onApply={applyMermaid} />}
      </aside>}

      <main className="main">
        <div className="canvas">
          <Diagram schema={schema} selected={selected} comments={ui.comments} onSvg={(s) => { svg.current = s; }}
            onTable={openTable} onRelation={openRelation} emptyHint="Add a table, or paste Mermaid in the Mermaid tab." />
        </div>
        <div className="statusbar">
          <span>{schema.tables.length} tables · {schema.relations.length} relationships</span>
          {problems.length > 0 && <span className="warn" title={problems.join("\n")}>{problems.length} problem{problems.length > 1 ? "s" : ""}: {problems[0]}</span>}
        </div>
        {notice && <div className="toast" role="status">{notice}</div>}
      </main>
    </div>

    {editing?.kind === "table" && tableById(schema, editing.id) && <TableEditor key={editing.id} schema={schema} tableId={editing.id} onSave={onChange}
      onOpenRelation={(id) => setEditing({ kind: "relation", id })} onClose={() => setEditing(null)} />}
    {editing?.kind === "relation" && <RelationEditor key={editing.id ?? "new"} schema={schema} relationId={editing.id} onSave={onChange}
      onOpenTable={(id) => setEditing({ kind: "table", id })} onClose={() => setEditing(null)} />}
  </div>;
}
