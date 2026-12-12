// The vdoo panel in the Activity Bar: what vdoo can do, and the diagrams (.vdoomodel files) in the workspace.
import * as vscode from "vscode";
import { ErEditorProvider } from "./ErEditorProvider";

export const DIAGRAM_GLOB = "**/*.{vdoomodel,vdoo}";
const EXCLUDE = "**/{node_modules,.git,dist,release}/**";

type Item = { kind: "group"; id: "actions" | "diagrams" } | { kind: "action"; label: string; icon: string; command: string; tooltip: string }
  | { kind: "file"; uri: vscode.Uri } | { kind: "empty"; label: string };

const ACTIONS: Item[] = [
  { kind: "action", label: "New ER Diagram", icon: "new-file", command: "vdoo.newErDiagram", tooltip: "A new, empty diagram" },
  { kind: "action", label: "Open the Sample", icon: "book", command: "vdoo.openSample", tooltip: "The example shop diagram (Ctrl+Alt+Shift+D)" },
  { kind: "action", label: "Open a Diagram File…", icon: "folder-opened", command: "vdoo.openDiagramFile", tooltip: "Pick a .vdoomodel file" },
];

export class VdooView implements vscode.TreeDataProvider<Item> {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;

  constructor(context: vscode.ExtensionContext) {
    const watcher = vscode.workspace.createFileSystemWatcher(DIAGRAM_GLOB, false, true, false);
    context.subscriptions.push(watcher, watcher.onDidCreate(() => this.refresh()), watcher.onDidDelete(() => this.refresh()),
      vscode.workspace.onDidChangeWorkspaceFolders(() => this.refresh()), this.changed);
  }

  refresh() { this.changed.fire(); }

  async getChildren(item?: Item): Promise<Item[]> {
    if (!item) return [{ kind: "group", id: "actions" }, { kind: "group", id: "diagrams" }];
    if (item.kind !== "group") return [];
    if (item.id === "actions") return ACTIONS;
    if (!vscode.workspace.workspaceFolders?.length) return [{ kind: "empty", label: "Open a folder to see its diagrams" }];
    const files = await vscode.workspace.findFiles(DIAGRAM_GLOB, EXCLUDE, 500);
    files.sort((a, b) => vscode.workspace.asRelativePath(a).localeCompare(vscode.workspace.asRelativePath(b)));
    return files.length ? files.map((uri) => ({ kind: "file" as const, uri })) : [{ kind: "empty", label: "No .vdoomodel files in this workspace" }];
  }

  getTreeItem(item: Item): vscode.TreeItem {
    switch (item.kind) {
      case "group": {
        const t = new vscode.TreeItem(item.id === "actions" ? "Actions" : "Diagrams in this workspace", vscode.TreeItemCollapsibleState.Expanded);
        t.contextValue = `vdoo.${item.id}`;
        return t;
      }
      case "action": {
        const t = new vscode.TreeItem(item.label);
        t.iconPath = new vscode.ThemeIcon(item.icon);
        t.tooltip = item.tooltip;
        t.command = { command: item.command, title: item.label };
        return t;
      }
      case "file": {
        const t = new vscode.TreeItem(item.uri);
        t.description = vscode.workspace.asRelativePath(vscode.Uri.joinPath(item.uri, ".."), true);
        t.tooltip = vscode.workspace.asRelativePath(item.uri, true);
        t.contextValue = "vdoo.diagramFile";
        t.command = { command: "vscode.openWith", title: "Open", arguments: [item.uri, ErEditorProvider.viewType] };
        return t;
      }
      case "empty": {
        const t = new vscode.TreeItem(item.label);
        t.iconPath = new vscode.ThemeIcon("info");
        return t;
      }
    }
  }
}
