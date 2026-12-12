// The extension side of a vdoo editor: shows a text document that VS Code holds in a webview, and keeps the two in step.
// The webview sends the whole new file text for every change, which is applied as one edit (one undo step); any change
// to the document (undo, redo, the file edited as text or on disk) is sent back to the webview, which shows it.
import * as vscode from "vscode";
import type { BaseFromWebview, BaseToWebview } from "./protocol";

interface Options<From> {
  context: vscode.ExtensionContext;
  document: vscode.TextDocument;
  panel: vscode.WebviewPanel;
  /** The webview page's title. */
  title: string;
  /** The label of the button that says yes in the editor's confirm questions. Default "OK". */
  confirmLabel?: string;
  /** Handles the extension's own messages; the shared ones (see protocol.ts) are handled here. */
  onMessage?: (message: From) => unknown;
}

/** Sets up the webview (dist/webview/webview.js and .css) and the document sync; returns how to send it a message. */
export function hostTextDocument<To extends { type: string } = never, From extends { type: string } = never>(
  { context, document, panel, title, confirmLabel = "OK", onMessage }: Options<From>,
) {
  showPage(context, panel, title);

  const post = (message: BaseToWebview | To) => void panel.webview.postMessage(message);
  const update = () => post({ type: "update", text: document.getText(), name: fileStem(document.uri) });

  const subscriptions = [
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.document.uri.toString() === document.uri.toString() && event.contentChanges.length) update();
    }),
    panel.webview.onDidReceiveMessage(async (message: BaseFromWebview | From) => {
      const shared = message as BaseFromWebview;
      switch (shared.type) {
        case "ready": update(); return;
        case "edit": await replaceText(document, shared.text); return;
        case "confirm": post({ type: "confirmed", id: shared.id, ok: await confirm(shared.message, confirmLabel) }); return;
        case "openAsText": await vscode.commands.executeCommand("vscode.openWith", document.uri, "default"); return;
        case "save": await vscode.commands.executeCommand("workbench.action.files.save"); return;
        default: await onMessage?.(message as From);
      }
    }),
  ];
  panel.onDidDispose(() => subscriptions.forEach((s) => s.dispose()));
  return { post };
}

/** Asks a yes/no question in a VS Code modal; true when the person chose `label`. */
export async function confirm(message: string, label = "OK") {
  return await vscode.window.showWarningMessage(message, { modal: true }, label) === label;
}

/** Replaces the whole text of a document as one edit (one undo step). */
export async function replaceText(document: vscode.TextDocument, text: string) {
  if (text === document.getText()) return;
  const edit = new vscode.WorkspaceEdit();
  edit.replace(document.uri, new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length)), text);
  if (!await vscode.workspace.applyEdit(edit)) void vscode.window.showErrorMessage(`Couldn't change ${fileStem(document.uri)}: VS Code refused the edit.`);
}

/** The file's name without its extension. */
export const fileStem = (uri: vscode.Uri, fallback = "untitled") => (uri.path.split("/").pop() ?? fallback).replace(/\.[^.]*$/, "") || fallback;

/** Shows the extension's webview page in a panel: dist/webview/<script> with dist/webview/webview.css. */
export function showPage(context: vscode.ExtensionContext, panel: vscode.WebviewPanel, title: string, script = "webview.js") {
  const dist = vscode.Uri.joinPath(context.extensionUri, "dist", "webview");
  panel.webview.options = { enableScripts: true, localResourceRoots: [dist] };
  panel.webview.html = page(panel.webview, dist, title, script);
}

function page(webview: vscode.Webview, dist: vscode.Uri, title: string, script: string) {
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const asset = (file: string) => webview.asWebviewUri(vscode.Uri.joinPath(dist, file));
  // Mermaid styles its SVG with inline <style>, so inline styles are allowed; scripts only from the extension's own files.
  const csp = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' ${webview.cspSource}`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `img-src ${webview.cspSource} data: blob:`,
    `font-src ${webview.cspSource} data:`,
  ].join("; ");
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="stylesheet" href="${asset("webview.css")}" />
  <title>${title}</title>
</head>
<body>
  <div id="root"></div>
  <script type="module" nonce="${nonce}" src="${asset(script)}"></script>
</body>
</html>`;
}

/** What a menu passes to a command: a file (Explorer, editor title), a tree item with a uri, or nothing (palette). */
export type Target = vscode.Uri | { uri?: vscode.Uri } | undefined;

/** The file of the editor that is showing: a text editor's document, or the custom editor's tab. */
export function activeUri(): vscode.Uri | undefined {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (input instanceof vscode.TabInputCustom || input instanceof vscode.TabInputText) return input.uri;
  return vscode.window.activeTextEditor?.document.uri;
}

/** Opens the target (or the file showing) with the given editor: a custom editor's viewType, or "default" for text. */
export async function reopen(target: Target, viewType: string) {
  const uri = target instanceof vscode.Uri ? target : target?.uri ?? activeUri();
  if (uri) await vscode.commands.executeCommand("vscode.openWith", uri, viewType);
}

const exists = (uri: vscode.Uri) => vscode.workspace.fs.stat(uri).then(() => true, () => false);

/**
 * Asks where to save a new `base.ext` file (suggested in the first workspace folder, as `base-2.ext`… when the name is
 * taken), creates it empty and opens it with the editor; the editor shows an empty document as a new one.
 *
 * It can't be an untitled document: VS Code empties an untitled document again after every edit a custom text editor
 * makes to it (seen in VS Code 1.10x: the change lands, then the whole text is deleted), so nothing could be added.
 */
export async function createFile(base: string, ext: string, viewType: string, label: string) {
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
  let defaultUri: vscode.Uri | undefined;
  if (folder) {
    let n = 1;
    defaultUri = vscode.Uri.joinPath(folder, `${base}.${ext}`);
    while (await exists(defaultUri)) defaultUri = vscode.Uri.joinPath(folder, `${base}-${++n}.${ext}`);
  }
  const target = await vscode.window.showSaveDialog({ defaultUri, filters: { [label]: [ext] }, saveLabel: "Create", title: `New ${label}` });
  if (!target) return;
  try {
    await vscode.workspace.fs.writeFile(target, new Uint8Array());
    await vscode.commands.executeCommand("vscode.openWith", target, viewType);
  } catch (error) {
    void vscode.window.showErrorMessage(`Couldn't create ${vscode.workspace.asRelativePath(target)}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Opens a sample that ships with the extension (samples/<file>). It is copied to the extension's storage folder and
 * opened from there, so trying things out never changes the extension's own file. Each time it is a fresh copy, unless
 * the copy is open already: then it is just shown, so unsaved changes aren't overwritten. (An untitled document can't
 * be used: a custom editor opens its own, empty copy of one.) With `content`, the copy is written from it instead.
 */
export async function openSample(context: vscode.ExtensionContext, file: string, viewType: string, content?: string) {
  const folder = vscode.Uri.joinPath(context.globalStorageUri, "samples");
  const copy = vscode.Uri.joinPath(folder, file);
  const open = vscode.workspace.textDocuments.some((d) => d.uri.toString() === copy.toString());
  if (!open) {
    await vscode.workspace.fs.createDirectory(folder);
    if (content !== undefined) await vscode.workspace.fs.writeFile(copy, new TextEncoder().encode(content));
    else await vscode.workspace.fs.copy(vscode.Uri.joinPath(context.extensionUri, "samples", file), copy, { overwrite: true });
  }
  await vscode.commands.executeCommand("vscode.openWith", copy, viewType);
}
