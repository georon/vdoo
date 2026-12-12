// Reads the models (and views) a .vdoomodel or .vdooview file holds, to bring them into the specs or open them. Pure: the
// desktop app and the VS Code extension each read the files themselves and pass their text in.
import type { Schema } from "../model";
import { schemaToApp } from "../odoo/convert";
import { deserialize } from "../odoo/modelFile";
import { type OdooApp, newApp } from "../odoo/studioModel";
import { joinViews, parseViews } from "../odoo/viewFile";

export interface TextFile { name: string; text: string }

export const isViewFileName = (name: string) => /\.vdooview$/i.test(name);
const stem = (name: string) => name.replace(/\.(vdoomodel|vdooview|vdooapp|vdoo)$/i, "");

/** The .vdoomodel a .vdooview names (relative to the view file), or "" for none. Throws when it isn't a view file. */
export const viewModelPath = (text: string) => parseViews(text).model;

/**
 * The app in a file: a .vdoomodel's Odoo models (a plain diagram becomes models, as "Make Odoo views from the model
 * diagram" does), or a .vdooview's views joined to the models of `models`, the .vdoomodel it names, when it could be
 * read. `notes` says what couldn't be used. Throws when the file can't be read.
 */
export function appFromFile(file: TextFile, models?: { name: string; schema: Schema } | null): { app: OdooApp; notes: string[] } {
  if (!isViewFileName(file.name)) {
    const schema = deserialize(file.text);
    return { app: schema.odoo ?? schemaToApp(schema, schema.name), notes: [] };
  }
  const part = parseViews(file.text);
  const base = models?.schema.odoo ?? { ...newApp(part.name || stem(file.name)), models: [], views: [], actions: [], menus: [] };
  const joined = joinViews({ ...base, views: [], actions: [], menus: [] }, part);
  return { app: joined.app, notes: joined.warnings };
}
