// The file work of the specs extension: reading .vdoomodel/.vdooview files (picked or linked from the specs), building
// the app the specs describe into a .vdoomodel and a .vdooview, and writing a generated Odoo addon to a folder.
import * as vscode from "vscode";
import { confirm, fileStem, replaceText } from "../../shared/host";
import { relativePath, resolvePath } from "../../../src/odoo/viewFile";
import { deserialize } from "../../../src/odoo/modelFile";
import type { OdooApp } from "../../../src/odoo/studioModel";
import { parseSpec } from "../../../src/specs/normalizeSpec";
import { serializeSpec } from "../../../src/specs/specModel";
import { specProblems } from "../../../src/specs/buildApp";
import { appFromFile } from "../../../src/specs/readModels";
import { appFilesText, appFromSpec } from "../../../src/specs/appFiles";

export const readText = async (uri: vscode.Uri) => new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
const writeText = (uri: vscode.Uri, text: string) => vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(text));
const exists = (uri: vscode.Uri) => vscode.workspace.fs.stat(uri).then(() => true, () => false);
export const nameOf = (uri: vscode.Uri) => uri.path.split("/").pop() ?? uri.path;
export const folderOf = (uri: vscode.Uri) => vscode.Uri.joinPath(uri, "..");
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The .vdoomodel a .vdooview names, relative to the view file ("" for none or unreadable). */
export function viewModelPath(viewText: string) {
  try { const raw = JSON.parse(viewText) as { model?: unknown }; return typeof raw.model === "string" ? raw.model : ""; } catch { return ""; }
}

/** A .vdoomodel or .vdooview file's text; for a .vdooview, also its .vdoomodel's when it can be read (else a note). */
export async function readModelFile(uri: vscode.Uri) {
  const text = await readText(uri);
  const notes: string[] = [];
  let models: { name: string; text: string } | undefined;
  const modelPath = /\.vdooview$/i.test(uri.path) ? viewModelPath(text) : "";
  if (modelPath) {
    const modelUri = vscode.Uri.joinPath(folderOf(uri), modelPath);
    try { models = { name: nameOf(modelUri), text: await readText(modelUri) }; }
    catch { notes.push(`Couldn't read ${modelPath}, the models of ${nameOf(uri)}: its views were used without them.`); }
  }
  return { name: nameOf(uri), text, models, notes };
}

/** What each file the specs link to holds, by link id; `notes` says which couldn't be read (their entities stay as they are). */
async function readLinked(specUri: vscode.Uri, links: { id: string; path: string; name: string }[]) {
  const linked = new Map<string, OdooApp>(), notes: string[] = [];
  for (const l of links) {
    const uri = vscode.Uri.file(resolvePath(folderOf(specUri).fsPath, l.path));
    try {
      const file = await readModelFile(uri);
      const models = file.models ? { name: file.models.name, schema: deserialize(file.models.text) } : null;
      linked.set(l.id, appFromFile(file, models).app);
      notes.push(...file.notes);
    } catch (e) { notes.push(`Couldn't read ${l.name || l.path} (${message(e)}): its entities were built as they are.`); }
  }
  return { linked, notes };
}

/**
 * "Build the views": the app the specs describe, written next to the specs as <specs>.vdoomodel and <specs>.vdooview,
 * then opened in Studio. Linked entities are updated from their files first (a change to the specs, one undo step).
 * Returns the view file, or undefined when nothing was built.
 */
export async function buildFromSpecs(document: vscode.TextDocument, isOpenAndDirty: (uri: vscode.Uri) => boolean): Promise<vscode.Uri | undefined> {
  if (document.uri.scheme !== "file") { void vscode.window.showWarningMessage("Save the specs first: the models and views are written next to them."); return; }
  let spec;
  try { spec = parseSpec(document.getText() || "{}"); }
  catch (e) { void vscode.window.showErrorMessage(`Couldn't read the specs: ${message(e)}`); return; }
  const problems = specProblems(spec);
  if (problems.length && !await confirm(`${problems.length} answer${problems.length > 1 ? "s need" : " needs"} checking (see Review and build). Build the views anyway? You can fix the rest in Studio.`, "Build anyway")) return;

  const folder = folderOf(document.uri), base = fileStem(document.uri, "app");
  const modelUri = vscode.Uri.joinPath(folder, `${base}.vdoomodel`), viewUri = vscode.Uri.joinPath(folder, `${base}.vdooview`);
  if (isOpenAndDirty(viewUri)) { void vscode.window.showWarningMessage(`${nameOf(viewUri)} has unsaved changes in Studio. Save or close it, then build again.`); return; }
  const taken = (await Promise.all([modelUri, viewUri].map(exists))).some(Boolean);
  if (taken && !await confirm(`Replace ${nameOf(viewUri)} and ${nameOf(modelUri)}? Changes made to them in Studio since the last build are lost.`, "Replace")) return;

  const { linked, notes } = await readLinked(document.uri, spec.links);
  const built = appFromSpec(spec, linked);
  if (built.spec !== spec) await replaceText(document, serializeSpec(built.spec));
  let previous = null;
  try { previous = taken ? deserialize(await readText(modelUri)) : null; } catch { /* a new diagram, then */ }
  try {
    const texts = appFilesText(built.app, nameOf(modelUri), nameOf(viewUri), previous);
    await writeText(modelUri, texts.model);
    await writeText(viewUri, texts.view);
  } catch (e) { void vscode.window.showErrorMessage(`Couldn't write the models and views: ${message(e)}`); return; }
  const { app } = built;
  const all = [...notes, ...built.warnings];
  const summary = `Built ${app.models.length} models, ${app.views.length} views and ${app.menus.length} menus into ${nameOf(viewUri)} and ${nameOf(modelUri)}.`;
  void (all.length ? vscode.window.showWarningMessage(`${summary} ${all.join(" ")}`) : vscode.window.showInformationMessage(summary));
  return viewUri;
}

// ── Export ────────────────────────────────────────────────────────────────────────────────
// The same checks as the desktop app's export (electron/addon.cjs): only plain relative paths inside the addon folder.
const MODULE = /^[a-z][a-z0-9_]*$/;
const SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;
const MAX_FILES = 500;
const MAX_BYTES = 20 * 1024 * 1024;

/** Throws unless `files` is a list of { path, content } with safe relative paths. */
export function checkAddonFiles(name: string, files: { path: string; content: string }[]) {
  if (!MODULE.test(name)) throw new Error("The technical name may contain only lowercase letters, digits and underscores.");
  if (!files.length || files.length > MAX_FILES) throw new Error("There is nothing to export.");
  let total = 0;
  const seen = new Set<string>();
  for (const f of files) {
    if (typeof f.path !== "string" || typeof f.content !== "string") throw new Error("A file of the addon is malformed.");
    if (!f.path.split("/").every((p) => SEGMENT.test(p) && p !== "." && p !== "..")) throw new Error(`Refusing to write "${f.path}".`);
    if (seen.has(f.path)) throw new Error(`"${f.path}" appears twice.`);
    seen.add(f.path);
    total += new TextEncoder().encode(f.content).length;
  }
  if (total > MAX_BYTES) throw new Error("The addon is too large.");
}

/** Writes the generated addon as the folder `name` inside a folder the person picks. */
export async function exportAddon(name: string, files: { path: string; content: string }[], near: vscode.Uri) {
  try { checkAddonFiles(name, files); }
  catch (e) { void vscode.window.showErrorMessage(`Couldn't export: ${message(e)}`); return; }
  const [picked] = await vscode.window.showOpenDialog({
    canSelectFiles: false, canSelectFolders: true, canSelectMany: false, openLabel: "Export here",
    title: `Choose where to put the ${name} addon folder`, defaultUri: near.scheme === "file" ? folderOf(near) : vscode.workspace.workspaceFolders?.[0]?.uri,
  }) ?? [];
  if (!picked) return;
  // Choosing the addon folder itself (to update it) means its parent.
  let root = picked;
  if (nameOf(picked) === name && await exists(vscode.Uri.joinPath(picked, "__manifest__.py"))) root = folderOf(picked);
  const dir = vscode.Uri.joinPath(root, name);
  const filled = await vscode.workspace.fs.readDirectory(dir).then((entries) => entries.length > 0, () => false);
  if (filled && !await confirm(`${dir.fsPath} already exists. The addon's files are written over the ones there; other files in the folder are left alone.`, "Replace files")) return;
  try {
    for (const f of files) await writeText(vscode.Uri.joinPath(dir, ...f.path.split("/")), f.content);
  } catch (e) { void vscode.window.showErrorMessage(`Couldn't export: ${message(e)}`); return; }
  const shown = vscode.workspace.asRelativePath(dir, true);
  const choice = await vscode.window.showInformationMessage(`Exported ${files.length} files to ${shown}.`, "Reveal in Explorer");
  if (choice) await vscode.commands.executeCommand("revealInExplorer", vscode.Uri.joinPath(dir, "__manifest__.py"));
}

