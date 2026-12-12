// The Studio webview: the desktop app's Studio (src/studio/StudioView.tsx) on a .vdooview and the .vdoomodel it names.
// The extension sends both files' texts; every change is sent back as both files' new texts, one undo step in VS Code.
import { StrictMode, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Schema } from "../../../src/model";
import { StudioView, type StudioPage } from "../../../src/studio/StudioView";
import type { OdooApp } from "../../../src/odoo/studioModel";
import { validateApp } from "../../../src/odoo/validateApp";
import { generateAddon } from "../../../src/odoo/generateAddon";
import { deserialize } from "../../../src/odoo/modelFile";
import { appFromFile, viewModelPath } from "../../../src/specs/readModels";
import { appModelText, appViewText } from "../../../src/specs/appFiles";
import { ask } from "../../../src/confirm";
import { errorMessage, getState, send, setState } from "../../shared/bridge";
import { Invalid } from "../../shared/Invalid";
import type { StudioFromWebview, StudioToWebview } from "./studioProtocol";
import "../../../src/styles.css";
import "../../shared/vscode.css";
import "./specs.css";

const post = (message: StudioFromWebview) => send<StudioFromWebview>(message);

type Doc =
  | { status: "loading" }
  | { status: "error"; title: string; message: string }
  /** `modelPath`: the .vdoomodel as the view file names it; `schema`: that file's diagram, whose table colours are kept. */
  | { status: "ok"; app: OdooApp; schema: Schema; modelPath: string };

function read(m: Extract<StudioToWebview, { type: "state" }>): Doc {
  if (m.modelText === null) return { status: "error", title: "The models of these views can't be read", message: m.error ?? "" };
  try {
    const schema = deserialize(m.modelText);
    const { app } = appFromFile({ name: m.viewName, text: m.viewText }, { name: m.modelName, schema });
    return { status: "ok", app, schema, modelPath: viewModelPath(m.viewText) };
  } catch (e) { return { status: "error", title: "These views can't be shown in Studio", message: errorMessage(e) }; }
}

function Main() {
  const [doc, setDoc] = useState<Doc>({ status: "loading" });
  const [page, setPage] = useState<StudioPage | null>(() => getState<{ page: StudioPage }>()?.page ?? null);
  const current = useRef(doc);
  current.current = doc;

  const exportAddon = async () => {
    const d = current.current;
    if (d.status !== "ok") return;
    const problems = validateApp(d.app);
    if (problems.length && !await ask(`The module has ${problems.length} problem${problems.length > 1 ? "s" : ""}, so Odoo may refuse to install it. Export anyway?`)) return;
    post({ type: "export", name: d.app.technicalName, files: generateAddon(d.app) });
  };

  useEffect(() => {
    // The listener reads the latest document through `current`, so it is added once.
    const receive = (event: MessageEvent<StudioToWebview>) => {
      const m = event.data;
      if (m.type === "state") setDoc(read(m));
      else if (m.type === "exportRequest") void exportAddon();
    };
    window.addEventListener("message", receive);
    post({ type: "ready" });
    return () => window.removeEventListener("message", receive);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const problems = useMemo(() => (doc.status === "ok" ? validateApp(doc.app) : []), [doc]);
  if (doc.status === "loading") return null;
  if (doc.status === "error") return <Invalid title={doc.title} message={doc.message} />;

  const change = (app: OdooApp) => {
    setDoc({ ...doc, app });
    post({ type: "edit", viewText: appViewText(app, doc.modelPath), modelText: appModelText(app, doc.schema) });
  };
  return <StudioView app={doc.app} onApp={change} problems={problems} onExport={() => void exportAddon()} page={page}
    onPage={(p) => { setPage(null); setState({ page: p }); }} />;
}

createRoot(document.getElementById("root")!).render(<StrictMode><Main /></StrictMode>);
