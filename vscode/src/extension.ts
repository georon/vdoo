// The vdoo ER diagram editor for VS Code: .vdoomodel files open in a webview that draws and edits the diagram. VS Code keeps
// the file as a text document, so saving, undo and redo, hot exit and source control work as they do for any text file.
import * as vscode from "vscode";
import { ErEditorProvider } from "./ErEditorProvider";

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(ErEditorProvider.viewType, new ErEditorProvider(context),
      { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.commands.registerCommand("vdoo.newErDiagram", newDiagram),
    vscode.commands.registerCommand("vdoo.openAsText", (uri?: vscode.Uri) => reopen(uri, "default")),
    vscode.commands.registerCommand("vdoo.openAsDiagram", (uri?: vscode.Uri) => reopen(uri, ErEditorProvider.viewType)),
  );
}

export function deactivate() {}

/** The file of the editor that is showing: a text editor's document, or the custom editor's tab. */
function activeUri(): vscode.Uri | undefined {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (input instanceof vscode.TabInputCustom || input instanceof vscode.TabInputText) return input.uri;
  return vscode.window.activeTextEditor?.document.uri;
}

async function reopen(uri: vscode.Uri | undefined, viewType: string) {
  const target = uri ?? activeUri();
  if (target) await vscode.commands.executeCommand("vscode.openWith", target, viewType);
}

/** Opens an empty, unsaved diagram; the first change gives it content and Save asks where to put it. */
async function newDiagram() {
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
  const taken = new Set(vscode.workspace.textDocuments.map((d) => d.uri.path.split("/").pop()));
  let n = 1, name = "diagram.vdoomodel";
  while (taken.has(name)) name = `diagram-${++n}.vdoomodel`;
  const uri = folder ? vscode.Uri.joinPath(folder, name).with({ scheme: "untitled" }) : vscode.Uri.parse(`untitled:${name}`);
  await vscode.commands.executeCommand("vscode.openWith", uri, ErEditorProvider.viewType);
}
