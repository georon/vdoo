// vdoo Odoo Apps for VS Code: .vdoospecs files open in the step-by-step specs interview (a text document, so saving, undo
// and redo, hot exit and source control work as for any text file), and the .vdooview files built from them open in
// Studio, which designs the views and exports the Odoo addon.
import * as vscode from "vscode";
import { type Target, createFile, openSample, reopen } from "../../shared/host";
import { SpecsEditorProvider } from "./SpecsEditorProvider";
import { StudioEditorProvider } from "./StudioEditorProvider";

export function activate(context: vscode.ExtensionContext) {
  const viewType = SpecsEditorProvider.viewType;
  // A new, empty specs file, saved where the person says; the interview starts at its first step.
  const newSpecs = () => createFile("app", "vdoospecs", viewType, "Odoo App Specs");
  const studio = new StudioEditorProvider(context);
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(viewType, new SpecsEditorProvider(context, studio),
      { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.window.registerCustomEditorProvider(StudioEditorProvider.viewType, studio,
      { webviewOptions: { retainContextWhenHidden: true }, supportsMultipleEditorsPerDocument: true }),
    vscode.commands.registerCommand("vdoo.studio.export", () => {
      if (!studio.requestExport()) void vscode.window.showInformationMessage("Open a .vdooview in Studio first: there is no addon to export.");
    }),
    vscode.commands.registerCommand("vdoo.studio.openAsText", (target?: Target) => reopen(target, "default")),
    vscode.commands.registerCommand("vdoo.studio.openInStudio", (target?: Target) => reopen(target, StudioEditorProvider.viewType)),
    vscode.commands.registerCommand("vdoo.specs.new", newSpecs),
    vscode.commands.registerCommand("vdoo.specs.newFile", newSpecs), // File › New File… lists it as "Odoo App Specs"
    // samples/example-maintenance.vdoospecs, the desktop app's example (src/specs/isolation.test.ts keeps them the same).
    vscode.commands.registerCommand("vdoo.specs.openSample", () => openSample(context, "example-maintenance.vdoospecs", viewType)),
    vscode.commands.registerCommand("vdoo.specs.openAsText", (target?: Target) => reopen(target, "default")),
    vscode.commands.registerCommand("vdoo.specs.openAsSpecs", (target?: Target) => reopen(target, viewType)),
  );
}

export function deactivate() {}
