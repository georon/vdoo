// The vdoo ER diagram editor for VS Code: .vdoomodel files open in a webview that draws and edits the diagram. VS Code keeps
// the file as a text document, so saving, undo and redo, hot exit and source control work as they do for any text file.
import * as vscode from "vscode";
import { ErEditorProvider } from "./ErEditorProvider";
import { VdooView } from "./VdooView";

type ExportKind = "mermaid" | "sql" | "svg";

export function activate(context: vscode.ExtensionContext) {
  const editors = new ErEditorProvider(context);
  const view = new VdooView(context);
  const exportDiagram = (kind: ExportKind) => {
    if (!editors.requestExport(kind)) void vscode.window.showInformationMessage("Open an ER diagram first: there is nothing to export.");
  };

  // The vdoo item in the status bar opens a quick list of everything vdoo can do.
  const status = vscode.window.createStatusBarItem("vdoo.menu", vscode.StatusBarAlignment.Left, 0);
  status.name = "vdoo";
  status.text = "$(type-hierarchy) vdoo";
  status.tooltip = "vdoo ER diagrams: new, sample, open, export";
  status.command = "vdoo.showMenu";
  status.show();

  context.subscriptions.push(
    status,
    vscode.window.registerCustomEditorProvider(ErEditorProvider.viewType, editors,
      { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.window.registerTreeDataProvider("vdoo.diagrams", view),
    vscode.commands.registerCommand("vdoo.refreshDiagrams", () => view.refresh()),
    vscode.commands.registerCommand("vdoo.openDiagramFile", openDiagramFile),
    vscode.commands.registerCommand("vdoo.exportMermaid", () => exportDiagram("mermaid")),
    vscode.commands.registerCommand("vdoo.exportSql", () => exportDiagram("sql")),
    vscode.commands.registerCommand("vdoo.exportSvg", () => exportDiagram("svg")),
    vscode.commands.registerCommand("vdoo.showMenu", showMenu),
    vscode.commands.registerCommand("vdoo.newErDiagram", newDiagram),
    vscode.commands.registerCommand("vdoo.newErDiagramFile", newDiagram), // File › New File… lists it as "ER Diagram"
    vscode.commands.registerCommand("vdoo.openSample", () => openSample(context)),
    vscode.commands.registerCommand("vdoo.openAsText", (target?: Target) => reopen(target, "default")),
    vscode.commands.registerCommand("vdoo.openAsDiagram", (target?: Target) => reopen(target, ErEditorProvider.viewType)),
  );
}

export function deactivate() {}

/** Whether the editor that is showing is a vdoo ER diagram. */
const onDiagram = () => {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  return input instanceof vscode.TabInputCustom && input.viewType === ErEditorProvider.viewType;
};

/** The status bar's menu: every vdoo command, with the diagram's own (export, JSON) when one is showing. */
async function showMenu() {
  type Pick = vscode.QuickPickItem & { command?: string };
  const items: Pick[] = [
    { label: "$(new-file) New ER Diagram", command: "vdoo.newErDiagram" },
    { label: "$(book) Open the Sample ER Diagram", description: "Ctrl+Alt+Shift+D", command: "vdoo.openSample" },
    { label: "$(folder-opened) Open a Diagram File…", command: "vdoo.openDiagramFile" },
    { label: "$(type-hierarchy) Show the vdoo Panel", command: "workbench.view.extension.vdoo" },
  ];
  if (onDiagram()) items.push(
    { label: "This diagram", kind: vscode.QuickPickItemKind.Separator },
    { label: "$(export) Export as Mermaid (.mmd)…", command: "vdoo.exportMermaid" },
    { label: "$(export) Export as SQL (.sql)…", command: "vdoo.exportSql" },
    { label: "$(export) Export as Image (.svg)…", command: "vdoo.exportSvg" },
    { label: "$(json) Show the File as JSON", command: "vdoo.openAsText" },
  );
  const pick = await vscode.window.showQuickPick(items, { title: "vdoo", placeHolder: "Choose a vdoo command" });
  if (pick?.command) await vscode.commands.executeCommand(pick.command);
}

async function openDiagramFile() {
  const picked = await vscode.window.showOpenDialog({
    canSelectMany: true, filters: { "vdoo ER diagrams": ["vdoomodel", "vdoo"] }, openLabel: "Open as ER Diagram",
    defaultUri: vscode.workspace.workspaceFolders?.[0]?.uri,
  });
  for (const uri of picked ?? []) await vscode.commands.executeCommand("vscode.openWith", uri, ErEditorProvider.viewType);
}

/** The file of the editor that is showing: a text editor's document, or the custom editor's tab. */
function activeUri(): vscode.Uri | undefined {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (input instanceof vscode.TabInputCustom || input instanceof vscode.TabInputText) return input.uri;
  return vscode.window.activeTextEditor?.document.uri;
}

/** What a menu passes to a command: a file (Explorer, editor title), an item of the vdoo panel, or nothing (palette). */
type Target = vscode.Uri | { uri?: vscode.Uri } | undefined;

async function reopen(target: Target, viewType: string) {
  const uri = target instanceof vscode.Uri ? target : target?.uri ?? activeUri();
  if (uri) await vscode.commands.executeCommand("vscode.openWith", uri, viewType);
}

/** An unsaved document named `base.vdoomodel` (or `base-2`…, when that name is open already), in the first workspace folder. */
function untitledUri(base: string) {
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
  const taken = new Set(vscode.workspace.textDocuments.map((d) => d.uri.path.split("/").pop()));
  let n = 1, name = `${base}.vdoomodel`;
  while (taken.has(name)) name = `${base}-${++n}.vdoomodel`;
  return folder ? vscode.Uri.joinPath(folder, name).with({ scheme: "untitled" }) : vscode.Uri.parse(`untitled:${name}`);
}

/** Opens an empty, unsaved diagram; the first change gives it content and Save asks where to put it. */
async function newDiagram() {
  await vscode.commands.executeCommand("vscode.openWith", untitledUri("diagram"), ErEditorProvider.viewType);
}

/**
 * Opens the sample that ships with the extension (samples/example-shop.vdoomodel). It is copied to the extension's storage
 * folder and opened from there, so trying things out never changes the extension's own file. Each time it is a fresh
 * copy, unless the copy is open already: then it is just shown, so unsaved changes aren't overwritten. (An untitled
 * document can't be used: the diagram editor opens its own, empty copy of one.)
 */
async function openSample(context: vscode.ExtensionContext) {
  const folder = vscode.Uri.joinPath(context.globalStorageUri, "samples");
  const copy = vscode.Uri.joinPath(folder, "example-shop.vdoomodel");
  const open = vscode.workspace.textDocuments.some((d) => d.uri.toString() === copy.toString());
  if (!open) {
    await vscode.workspace.fs.createDirectory(folder);
    await vscode.workspace.fs.copy(vscode.Uri.joinPath(context.extensionUri, "samples", "example-shop.vdoomodel"), copy, { overwrite: true });
  }
  await vscode.commands.executeCommand("vscode.openWith", copy, ErEditorProvider.viewType);
}
