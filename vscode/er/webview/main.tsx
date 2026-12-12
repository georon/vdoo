// The webview of the VS Code extension: the ER editor drawing the .vdoomodel document that VS Code holds. Every change is
// sent to the extension as the file's new text; the extension sends the text back whenever the document changes.
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { type Schema, deserializeDiagram, emptySchema, serializeDiagram } from "../../../src/model";
import { ErEditor, type ErUiState, type ExportKind, DEFAULT_UI } from "../../../src/er/ErEditor";
import { errorMessage, getState, send, setState, useTextDocument } from "../../shared/bridge";
import { Invalid } from "../../shared/Invalid";
import type { FromWebview, ToWebview } from "./protocol";
import "../../../src/styles.css";
import "../../shared/vscode.css";
import "./er.css";

type Doc =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; schema: Schema; extra: Record<string, unknown> };

function read(text: string, name: string): Doc {
  if (!text.trim()) return { status: "ok", schema: emptySchema(name), extra: {} };
  try { return { status: "ok", ...deserializeDiagram(text) }; }
  catch (e) { return { status: "error", message: errorMessage(e) }; }
}

/** Why a file can't be edited here: the tables of an Odoo module's model file are drawn from its Odoo models. */
function readOnlyReason(extra: Record<string, unknown>) {
  const odoo = extra.odoo as { name?: unknown; technicalName?: unknown } | undefined;
  if (!odoo || typeof odoo !== "object") return undefined;
  const name = typeof odoo.name === "string" && odoo.name ? odoo.name : typeof odoo.technicalName === "string" ? odoo.technicalName : "an Odoo module";
  return `These tables are drawn from the Odoo models of ${name}, so they are read-only here. Edit the models in the vdoo app's Studio.`;
}

function Main() {
  const [doc, setDoc] = useState<Doc>({ status: "loading" });
  const [exportRequest, setExportRequest] = useState<{ kind: ExportKind; seq: number } | null>(null);
  const edit = useTextDocument<ToWebview>((text, name) => setDoc(read(text, name)), (message) => {
    if (message.type === "exportRequest") setExportRequest((r) => ({ kind: message.kind, seq: (r?.seq ?? 0) + 1 }));
  });

  if (doc.status === "loading") return null;
  if (doc.status === "error") return <Invalid title="This file can't be shown as an ER diagram" message={doc.message} />;

  const { schema, extra } = doc;
  const change = (next: Schema) => {
    setDoc({ status: "ok", schema: next, extra });
    edit(serializeDiagram(next, extra));
  };
  return <ErEditor schema={schema} onChange={change} readOnly={readOnlyReason(extra)}
    onExport={(kind, content) => send<FromWebview>({ type: "export", kind, content })}
    ui={getState<{ ui: ErUiState }>()?.ui ?? DEFAULT_UI} onUi={(ui) => setState({ ui })} exportRequest={exportRequest} />;
}

createRoot(document.getElementById("root")!).render(<StrictMode><Main /></StrictMode>);
