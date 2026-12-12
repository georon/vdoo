import * as vscode from "vscode";
import { hostTextDocument } from "../../shared/host";
import { relativePath } from "../../../src/odoo/viewFile";
import type { FromWebview, ToWebview } from "../webview/protocol";
import { buildFromSpecs, folderOf, nameOf, readModelFile } from "./files";
import { StudioEditorProvider } from "./StudioEditorProvider";

/** Shows a .vdoospecs text document as the specs interview (the document sync is in shared/host.ts). */
export class SpecsEditorProvider implements vscode.CustomTextEditorProvider {
  static readonly viewType = "vdoo.specs";

  constructor(private readonly context: vscode.ExtensionContext, private readonly studio: StudioEditorProvider) {}

  resolveCustomTextEditor(document: vscode.TextDocument, panel: vscode.WebviewPanel): void {
    const { post } = hostTextDocument<ToWebview, FromWebview>({
      context: this.context, document, panel, title: "App specs",
      onMessage: async (message) => {
        if (message.type === "notify") {
          const show = message.warning ? vscode.window.showWarningMessage : vscode.window.showInformationMessage;
          void show(message.text);
        } else if (message.type === "bringIn") {
          const file = await pickModelFile(document, message.link);
          if (file) post({ type: "bringInFile", link: message.link, ...file });
        } else if (message.type === "build") {
          const view = await buildFromSpecs(document, (uri) => this.studio.isOpenAndDirty(uri));
          if (!view) return;
          await this.studio.reload(view);
          await vscode.commands.executeCommand("vscode.openWith", view, StudioEditorProvider.viewType);
        }
      },
    });
  }
}

/**
 * Asks for a .vdoomodel or .vdooview file and reads it; for a .vdooview, also the .vdoomodel it names (its models). The
 * path is relative to the specs file, as the desktop app keeps it, so a link works from either.
 */
async function pickModelFile(document: vscode.TextDocument, link: boolean) {
  const folder = document.uri.scheme === "file" ? folderOf(document.uri) : vscode.workspace.workspaceFolders?.[0]?.uri;
  const [uri] = await vscode.window.showOpenDialog({
    defaultUri: folder, canSelectMany: false, openLabel: link ? "Link" : "Copy",
    title: link ? "Link the models of a file to the specs" : "Copy the models of a file into the specs",
    filters: { "vdoo models and views": ["vdoomodel", "vdooview", "vdoo"] },
  }) ?? [];
  if (!uri) return undefined;
  let file;
  try { file = await readModelFile(uri); }
  catch (e) { void vscode.window.showErrorMessage(`Couldn't read ${nameOf(uri)}: ${e instanceof Error ? e.message : String(e)}`); return undefined; }
  const path = document.uri.scheme === "file" && uri.scheme === "file" ? relativePath(folderOf(document.uri).fsPath, uri.fsPath) : uri.fsPath;
  return { ...file, path };
}
