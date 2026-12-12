// The webview of the specs extension: the step-by-step interview (src/specs/SpecsView.tsx) on the .vdoospecs document that
// VS Code holds. Every answer is sent to the extension as the file's new text; the extension sends the text back whenever
// the document changes. "Build the views" has the extension write the models and views next to the specs and open them in
// Studio (studio.tsx). Bringing in the models of a .vdoomodel or .vdooview: the extension picks and reads the file, and
// the models are merged in here. "Grill me" needs the desktop app's AI, so it isn't offered.
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { SpecsView } from "../../../src/specs/SpecsView";
import { type AppSpec, type SpecLink, newSpec, serializeSpec } from "../../../src/specs/specModel";
import { bringInMessage, bringIntoSpec } from "../../../src/specs/fromModels";
import { appFromFile, isViewFileName } from "../../../src/specs/readModels";
import { deserialize } from "../../../src/odoo/modelFile";
import { newId } from "../../../src/odoo/studioModel";
import { parseSpec } from "../../../src/specs/normalizeSpec";
import { type StepId, STEPS } from "../../../src/specs/questions";
import { errorMessage, getState, send, setState, useTextDocument } from "../../shared/bridge";
import { Invalid } from "../../shared/Invalid";
import type { FromWebview, ToWebview } from "./protocol";
import "../../../src/styles.css";
import "../../shared/vscode.css";
import "./specs.css";

type Doc = { status: "loading" } | { status: "error"; message: string } | { status: "ok"; spec: AppSpec };

function read(text: string, name: string): Doc {
  if (!text.trim()) return { status: "ok", spec: newSpec(name === "untitled" ? "" : name) };
  try { return { status: "ok", spec: parseSpec(text) }; }
  catch (e) { return { status: "error", message: `Couldn't read the specs: ${errorMessage(e)}` }; }
}

type UiState = { step: StepId };

const notify = (text: string, warning = false) => send<FromWebview>({ type: "notify", text, warning });

/** The specs with the models of a picked file brought in, or null (and the person told why) when there are none. */
function bringIn(spec: AppSpec, file: Extract<ToWebview, { type: "bringInFile" }>): AppSpec | null {
  const notes = [...file.notes];
  let models: { name: string; schema: ReturnType<typeof deserialize> } | null = null;
  if (file.models) {
    try { models = { name: file.models.name, schema: deserialize(file.models.text) }; }
    catch (e) { notes.push(`Couldn't read ${file.models.name}: ${errorMessage(e)}`); }
  }
  let app;
  try { ({ app } = appFromFile(file, models)); }
  catch (e) { notify(`Couldn't read ${file.name}: ${errorMessage(e)}`, true); return null; }
  if (!app.models.length) { notify(`${file.name} has no models to bring in.`, true); return null; }
  const link: SpecLink | undefined = file.link ? { id: newId(), kind: isViewFileName(file.name) ? "vdooview" : "vdoomodel", name: file.name, path: file.path } : undefined;
  const { spec: next, renamed } = bringIntoSpec(spec, app, link);
  notify([bringInMessage(file.link, app.models.length, file.name, renamed), ...notes].join(" "), notes.length > 0);
  return next;
}

function Main() {
  const [doc, setDoc] = useState<Doc>({ status: "loading" });
  const [step, setStep] = useState<StepId>(() => getState<UiState>()?.step ?? STEPS[0].id);
  const edit = useTextDocument<ToWebview>((text, name) => setDoc(read(text, name)), (message) => {
    if (message.type !== "bringInFile" || doc.status !== "ok") return;
    const next = bringIn(doc.spec, message);
    if (next) change(next);
  });

  function change(spec: AppSpec) { setDoc({ status: "ok", spec }); edit(serializeSpec(spec)); }
  if (doc.status === "loading") return null;
  if (doc.status === "error") return <Invalid title="This file can't be shown as app specs" message={doc.message} />;

  const goTo = (next: StepId) => { setStep(next); setState<UiState>({ step: next }); };
  return <SpecsView spec={doc.spec} onSpec={change} step={step} onStep={goTo} onSave={() => send({ type: "save" })}
    onBuild={() => send<FromWebview>({ type: "build" })}
    onBringIn={(link) => send<FromWebview>({ type: "bringIn", link })} />;
}

createRoot(document.getElementById("root")!).render(<StrictMode><Main /></StrictMode>);
