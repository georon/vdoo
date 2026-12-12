import * as vscode from "vscode";
import type { FromWebview, ToWebview } from "../webview/protocol";

const EXPORTS = {
  mermaid: { ext: "mmd", label: "Mermaid" },
  sql: { ext: "sql", label: "SQL" },
  svg: { ext: "svg", label: "SVG image" },
} as const;

/**
 * Shows a .vdoomodel text document as an ER diagram. The webview sends the whole new file text for every change, which
 * is applied as one edit (one undo step); any change to the document (undo, redo, the file edited as text or on disk)
 * is sent back to the webview, which draws it.
 */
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
    const dist = vscode.Uri.joinPath(this.context.extensionUri, "dist", "webview");
    panel.webview.options = { enableScripts: true, localResourceRoots: [dist] };
    panel.webview.html = page(panel.webview, dist);

    const post = (message: ToWebview) => void panel.webview.postMessage(message);
    const update = () => post({ type: "update", text: document.getText(), name: fileStem(document.uri) });

    const subscriptions = [
      vscode.workspace.onDidChangeTextDocument((event) => {
        if (event.document.uri.toString() === document.uri.toString() && event.contentChanges.length) update();
      }),
      panel.webview.onDidReceiveMessage(async (message: FromWebview) => {
        switch (message.type) {
          case "ready": update(); break;
          case "edit": await replaceText(document, message.text); break;
          case "export": await exportFile(document, message.kind, message.content); break;
          case "confirm": {
            const choice = await vscode.window.showWarningMessage(message.message, { modal: true }, "Discard");
            post({ type: "confirmed", id: message.id, ok: choice === "Discard" });
            break;
          }
          case "openAsText": await vscode.commands.executeCommand("vscode.openWith", document.uri, "default"); break;
        }
      }),
    ];
    if (panel.active || !this.active) this.active = panel;
    subscriptions.push(panel.onDidChangeViewState(() => { if (panel.active) this.active = panel; }));
    panel.onDidDispose(() => { subscriptions.forEach((s) => s.dispose()); if (this.active === panel) this.active = null; });
  }
}

async function replaceText(document: vscode.TextDocument, text: string) {
  if (text === document.getText()) return;
  const edit = new vscode.WorkspaceEdit();
  edit.replace(document.uri, new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length)), text);
  if (!await vscode.workspace.applyEdit(edit)) void vscode.window.showErrorMessage(`Couldn't change ${fileStem(document.uri)}: VS Code refused the edit.`);
}

async function exportFile(document: vscode.TextDocument, kind: keyof typeof EXPORTS, content: string) {
  const { ext, label } = EXPORTS[kind];
  const name = `${fileStem(document.uri)}.${ext}`;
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

const fileStem = (uri: vscode.Uri) => (uri.path.split("/").pop() ?? "diagram").replace(/\.[^.]*$/, "") || "diagram";

function page(webview: vscode.Webview, dist: vscode.Uri) {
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
  <title>ER diagram</title>
</head>
<body>
  <div id="root"></div>
  <script type="module" nonce="${nonce}" src="${asset("webview.js")}"></script>
</body>
</html>`;
}
