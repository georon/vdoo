// Studio for .vdooview files: the views, actions and menus of an Odoo app, with the models of the .vdoomodel the view file
// names. A Studio change can touch both files, so this is a custom document (not a text one): each change is one undo
// step over both, and Save writes both. Hot exit keeps unsaved changes in a backup.
import * as vscode from "vscode";
import { confirm, showPage } from "../../shared/host";
import { relativePath } from "../../../src/odoo/viewFile";
import type { StudioFromWebview, StudioToWebview } from "../webview/studioProtocol";
import { exportAddon, folderOf, nameOf, readText, viewModelPath } from "./files";

interface Texts { viewText: string; modelText: string | null }

class StudioDocument implements vscode.CustomDocument {
  /** What is in the files on disk (after the last save or revert). */
  saved: Texts;
  constructor(readonly uri: vscode.Uri, public modelUri: vscode.Uri | null, public texts: Texts, public error: string | undefined, saved?: Texts) {
    this.saved = saved ?? texts;
  }
  dispose() {}
}

/** Reads the view file and the model file it names. */
async function readDocument(uri: vscode.Uri): Promise<{ modelUri: vscode.Uri | null; texts: Texts; error?: string }> {
  const viewText = await readText(uri);
  const modelPath = viewModelPath(viewText);
  if (!modelPath) return { modelUri: null, texts: { viewText, modelText: null }, error: `${nameOf(uri)} doesn't name the .vdoomodel file with its models.` };
  const modelUri = vscode.Uri.joinPath(folderOf(uri), modelPath);
  try { return { modelUri, texts: { viewText, modelText: await readText(modelUri) } }; }
  catch { return { modelUri, texts: { viewText, modelText: null }, error: `Couldn't read ${modelPath}, the models these views are for. Build the views from the specs again, or fix the path in the file.` }; }
}

export class StudioEditorProvider implements vscode.CustomEditorProvider<StudioDocument> {
  static readonly viewType = "vdoo.studio";

  private readonly changed = new vscode.EventEmitter<vscode.CustomDocumentEditEvent<StudioDocument>>();
  readonly onDidChangeCustomDocument = this.changed.event;
  private readonly panels = new Map<StudioDocument, Set<vscode.WebviewPanel>>();
  private readonly dirty = new Set<string>();
  /** The Studio editor that has the focus, or was the last one to have it. */
  private active: vscode.WebviewPanel | null = null;

  constructor(private readonly context: vscode.ExtensionContext) {}

  /** Whether a view file is open in Studio with unsaved changes (building over it would lose them). */
  isOpenAndDirty(uri: vscode.Uri) { return this.dirty.has(uri.toString()); }

  /** Asks the Studio editor that is showing to export its addon; false when none is open. */
  requestExport(): boolean {
    if (!this.active) return false;
    void this.active.webview.postMessage({ type: "exportRequest" } satisfies StudioToWebview);
    return true;
  }

  async openCustomDocument(uri: vscode.Uri, context: vscode.CustomDocumentOpenContext): Promise<StudioDocument> {
    const disk = await readDocument(uri);
    if (context.backupId) {
      const backup = JSON.parse(await readText(vscode.Uri.parse(context.backupId))) as Texts;
      return new StudioDocument(uri, disk.modelUri, backup, disk.error, disk.texts);
    }
    return new StudioDocument(uri, disk.modelUri, disk.texts, disk.error);
  }

  resolveCustomEditor(document: StudioDocument, panel: vscode.WebviewPanel): void {
    showPage(this.context, panel, "Studio", "studio.js");
    const set = this.panels.get(document) ?? new Set();
    set.add(panel);
    this.panels.set(document, set);
    const post = (message: StudioToWebview) => void panel.webview.postMessage(message);

    const subscription = panel.webview.onDidReceiveMessage(async (message: StudioFromWebview) => {
      switch (message.type) {
        case "ready": post(this.state(document)); return;
        case "edit": this.edit(document, { viewText: message.viewText, modelText: message.modelText }, panel); return;
        case "confirm": post({ type: "confirmed", id: message.id, ok: await confirm(message.message) }); return;
        case "openAsText": await vscode.commands.executeCommand("vscode.openWith", document.uri, "default"); return;
        case "save": await vscode.commands.executeCommand("workbench.action.files.save"); return;
        case "export": await exportAddon(message.name, message.files, document.uri); return;
      }
    });
    if (panel.active || !this.active) this.active = panel;
    const viewState = panel.onDidChangeViewState(() => { if (panel.active) this.active = panel; });
    panel.onDidDispose(() => {
      subscription.dispose(); viewState.dispose(); set.delete(panel);
      if (this.active === panel) this.active = null;
      if (!set.size) { this.panels.delete(document); this.dirty.delete(document.uri.toString()); }
    });
  }

  private state(d: StudioDocument): StudioToWebview {
    return { type: "state", viewName: nameOf(d.uri), viewText: d.texts.viewText, modelName: d.modelUri ? nameOf(d.modelUri) : "",
      modelText: d.texts.modelText, error: d.texts.modelText === null ? d.error : undefined };
  }

  /** Shows the document's texts in its editors, except `except` (the one that made the change shows it already). */
  private show(d: StudioDocument, except?: vscode.WebviewPanel) {
    for (const p of this.panels.get(d) ?? []) if (p !== except) void p.webview.postMessage(this.state(d));
  }

  private setTexts(d: StudioDocument, texts: Texts) {
    d.texts = texts;
    const key = d.uri.toString();
    if (texts.viewText === d.saved.viewText && texts.modelText === d.saved.modelText) this.dirty.delete(key); else this.dirty.add(key);
  }

  private edit(d: StudioDocument, next: Texts, from: vscode.WebviewPanel) {
    const before = d.texts;
    if (next.viewText === before.viewText && next.modelText === before.modelText) return;
    this.setTexts(d, next);
    this.show(d, from);
    this.changed.fire({ document: d, label: "Studio",
      undo: () => { this.setTexts(d, before); this.show(d); },
      redo: () => { this.setTexts(d, next); this.show(d); } });
  }

  async saveCustomDocument(d: StudioDocument): Promise<void> {
    await this.write(d, d.uri, d.texts);
  }

  /** Save As keeps the models where they are: the new view file names them by a path relative to itself. */
  async saveCustomDocumentAs(d: StudioDocument, destination: vscode.Uri): Promise<void> {
    let viewText = d.texts.viewText;
    if (d.modelUri && destination.scheme === "file" && d.modelUri.scheme === "file") {
      const raw = JSON.parse(viewText) as Record<string, unknown>;
      raw.model = relativePath(folderOf(destination).fsPath, d.modelUri.fsPath);
      viewText = `${JSON.stringify(raw, null, 2)}\n`;
    }
    await this.write(d, destination, { ...d.texts, viewText }, false);
  }

  private async write(d: StudioDocument, viewUri: vscode.Uri, texts: Texts, markSaved = true) {
    const encode = (t: string) => new TextEncoder().encode(t);
    if (d.modelUri && texts.modelText !== null && texts.modelText !== d.saved.modelText) await vscode.workspace.fs.writeFile(d.modelUri, encode(texts.modelText));
    await vscode.workspace.fs.writeFile(viewUri, encode(texts.viewText));
    if (markSaved) { d.saved = texts; this.dirty.delete(d.uri.toString()); }
  }

  async revertCustomDocument(d: StudioDocument): Promise<void> {
    const disk = await readDocument(d.uri);
    d.modelUri = disk.modelUri; d.error = disk.error; d.saved = disk.texts;
    this.setTexts(d, disk.texts);
    this.show(d);
  }

  async backupCustomDocument(d: StudioDocument, context: vscode.CustomDocumentBackupContext): Promise<vscode.CustomDocumentBackup> {
    await vscode.workspace.fs.writeFile(context.destination, new TextEncoder().encode(JSON.stringify(d.texts)));
    return { id: context.destination.toString(), delete: () => void vscode.workspace.fs.delete(context.destination).then(undefined, () => undefined) };
  }

  /** Reads the files again after a build wrote them, in the editors that have them open (with no unsaved changes). */
  async reload(uri: vscode.Uri) {
    for (const d of this.panels.keys()) if (d.uri.toString() === uri.toString()) await this.revertCustomDocument(d);
  }
}
