// The webview of the VS Code extension: the ER editor drawing the .vdoomodel document that VS Code holds. Every change is
// sent to the extension as the file's new text; the extension sends the text back whenever the document changes.
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { type Schema, deserializeDiagram, emptySchema, serializeDiagram } from "../../src/model";
import { ErEditor, type ErUiState, type ExportKind, DEFAULT_UI } from "../../src/er/ErEditor";
import { setAsk } from "../../src/confirm";
import { applyTheme } from "../../src/theme";
import type { FromWebview, ToWebview } from "./protocol";
import "../../src/styles.css";
import "./vscode.css";

const vscode = acquireVsCodeApi<{ ui: ErUiState }>();
const send = (message: FromWebview) => vscode.postMessage(message);

// window.confirm does nothing in a webview, so the editors' "Discard the changes?" questions are asked by VS Code.
let asked = 0;
const answers = new Map<number, (ok: boolean) => void>();
setAsk((message) => new Promise((resolve) => { const id = ++asked; answers.set(id, resolve); send({ type: "confirm", id, message }); }));

// VS Code marks its theme on <body>; the editor's CSS and Mermaid's colours follow <html data-theme>.
const followTheme = () => {
  const c = document.body.classList;
  applyTheme(c.contains("vscode-dark") || (c.contains("vscode-high-contrast") && !c.contains("vscode-high-contrast-light")) ? "dark" : "light", false);
};
followTheme();
new MutationObserver(followTheme).observe(document.body, { attributes: true, attributeFilter: ["class"] });

type Doc =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; schema: Schema; extra: Record<string, unknown> };

function read(text: string, name: string): Doc {
  if (!text.trim()) return { status: "ok", schema: emptySchema(name), extra: {} };
  try { return { status: "ok", ...deserializeDiagram(text) }; }
  catch (e) { return { status: "error", message: e instanceof SyntaxError ? `The file isn't valid JSON: ${e.message}` : e instanceof Error ? e.message : String(e) }; }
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
  // Texts sent to VS Code that haven't come back yet: when they do, the diagram already shows them.
  const pending = useRef<string[]>([]);
  const [exportRequest, setExportRequest] = useState<{ kind: ExportKind; seq: number } | null>(null);

  useEffect(() => {
    const receive = (event: MessageEvent<ToWebview>) => {
      const message = event.data;
      if (message.type === "confirmed") { answers.get(message.id)?.(message.ok); answers.delete(message.id); return; }
      if (message.type === "exportRequest") { setExportRequest((r) => ({ kind: message.kind, seq: (r?.seq ?? 0) + 1 })); return; }
      if (message.type !== "update") return;
      const at = pending.current.indexOf(message.text);
      if (at >= 0) { pending.current.splice(0, at + 1); return; }
      pending.current = [];
      setDoc(read(message.text, message.name));
    };
    window.addEventListener("message", receive);
    send({ type: "ready" });
    return () => window.removeEventListener("message", receive);
  }, []);

  if (doc.status === "loading") return null;
  if (doc.status === "error") return <div className="er-invalid">
    <h2>This file can't be shown as an ER diagram</h2>
    <p>{doc.message}</p>
    <button className="btn primary" onClick={() => send({ type: "openAsText" })}>Open it as text</button>
  </div>;

  const { schema, extra } = doc;
  const change = (next: Schema) => {
    const text = serializeDiagram(next, extra);
    pending.current.push(text);
    setDoc({ status: "ok", schema: next, extra });
    send({ type: "edit", text });
  };
  return <ErEditor schema={schema} onChange={change} readOnly={readOnlyReason(extra)}
    onExport={(kind, content) => send({ type: "export", kind, content })}
    ui={vscode.getState()?.ui ?? DEFAULT_UI} onUi={(ui) => vscode.setState({ ui })} exportRequest={exportRequest} />;
}

createRoot(document.getElementById("root")!).render(<StrictMode><Main /></StrictMode>);
