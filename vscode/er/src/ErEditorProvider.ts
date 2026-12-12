import * as vscode from "vscode";
import { fileStem, hostTextDocument } from "../../shared/host";
import type { FromWebview, ToWebview } from "../webview/protocol";

const EXPORTS = {
  mermaid: { ext: "mmd", label: "Mermaid" },
  sql: { ext: "sql", label: "SQL" },
  svg: { ext: "svg", label: "SVG image" },
} as const;

/** Shows a .vdoomodel text document as an ER diagram (the document sync is in shared/host.ts). */
export class ErEditorProvider implements vscode.CustomTextEditorProvider {
  static readonly viewType = "vdoo.erDiagram";

  /** The diagram editor that has the focus, or was the last one to have it; null when none is open. */
  private active: vscode.WebviewPanel | null = null;

  constructor(private readonly context: vscode.ExtensionContext) {}

  /** Asks the diagram that is showing to export itself; false when no diagram editor is open. */
  requestExport(kind: keyof typeof EXPORTS): boolean {
    if (!this.active) return false;
    void this.active.webview.postMessage({ type: "exportRequest", kind } satisfies ToWebview);
    return true;
  }

  resolveCustomTextEditor(document: vscode.TextDocument, panel: vscode.WebviewPanel): void {
    hostTextDocument<ToWebview, FromWebview>({
      context: this.context, document, panel, title: "ER diagram", confirmLabel: "Discard",
      onMessage: (message) => message.type === "export" && exportFile(document, message.kind, message.content),
    });
    if (panel.active || !this.active) this.active = panel;
    const viewState = panel.onDidChangeViewState(() => { if (panel.active) this.active = panel; });
    panel.onDidDispose(() => { viewState.dispose(); if (this.active === panel) this.active = null; });
  }
}

async function exportFile(document: vscode.TextDocument, kind: keyof typeof EXPORTS, content: string) {
  const { ext, label } = EXPORTS[kind];
  const name = `${fileStem(document.uri, "diagram")}.${ext}`;
  const folder = document.uri.scheme === "file" ? vscode.Uri.joinPath(document.uri, "..") : vscode.workspace.workspaceFolders?.[0]?.uri;
  const target = await vscode.window.showSaveDialog({
    defaultUri: folder ? vscode.Uri.joinPath(folder, name) : undefined, filters: { [label]: [ext] }, saveLabel: `Export ${label}`,
  });
  if (!target) return;
  try {
    await vscode.workspace.fs.writeFile(target, new TextEncoder().encode(content));
    const open = await vscode.window.showInformationMessage(`Exported ${vscode.workspace.asRelativePath(target)}.`, "Open");
    if (open) await vscode.commands.executeCommand("vscode.open", target);
  } catch (error) {
    void vscode.window.showErrorMessage(`Couldn't export ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
