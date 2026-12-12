// An Odoo app as its two files: the models (.vdoomodel, with the diagram of its tables) and the views, actions and menus
// (.vdooview, which names the .vdoomodel). And the app built from the specs, with its linked files read. Pure, so the
// VS Code extension can use it; the desktop app does the same in App.tsx.
import { type Schema, emptySchema } from "../model";
import { appToSchema } from "../odoo/convert";
import { deserialize, serialize } from "../odoo/modelFile";
import type { OdooApp } from "../odoo/studioModel";
import { serializeViews } from "../odoo/viewFile";
import { specToApp } from "./buildApp";
import { applyLinkedViews, refreshLinked } from "./fromModels";
import type { AppSpec } from "./specModel";
import { appFromFile } from "./readModels";

/** The .vdoomodel text of an app. `previous` (the file's diagram) keeps the tables' colours. */
export const appModelText = (app: OdooApp, previous?: Schema | null) =>
  serialize({ ...emptySchema(app.name), ...appToSchema(app, previous ?? undefined), odoo: app });

/** The .vdooview text of an app; `modelPath` is the .vdoomodel, relative to the view file. */
export const appViewText = (app: OdooApp, modelPath: string) => serializeViews(app, modelPath);

/**
 * Both files of an app, as Studio will write them again: read back once, so the keys are in the order Studio saves them
 * in, and a first change in Studio doesn't rewrite the whole file.
 */
export function appFilesText(app: OdooApp, modelName: string, viewName: string, previous?: Schema | null) {
  const model = appModelText(app, previous), view = appViewText(app, modelName);
  const schema = deserialize(model);
  const back = appFromFile({ name: viewName, text: view }, { name: modelName, schema }).app;
  return { model: appModelText(back, schema), view: appViewText(back, modelName) };
}

/**
 * The models and views the specs describe. Linked entities are updated from their files first (`linked` maps link ids
 * to what each file holds), so `spec` is the specs to keep (the same object when nothing changed), and a linked
 * .vdooview's own views replace the default ones. `warnings` lists what the linked views couldn't use.
 */
export function appFromSpec(spec: AppSpec, linked: Map<string, OdooApp>): { spec: AppSpec; app: OdooApp; warnings: string[] } {
  const source = refreshLinked(spec, linked);
  const { app, warnings } = applyLinkedViews(specToApp(source), source, linked);
  return { spec: source, app, warnings };
}
