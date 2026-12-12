// The desktop app's .vdoomodel files: the ER diagram (model.ts) plus, for an Odoo module, its models and settings.
import { type Schema, deserializeDiagram, serializeDiagram } from "../model";
import { normalizeApp } from "./normalize";

/** A .vdoomodel file: the diagram, plus the Odoo models and module settings without views, actions and menus. */
export function serialize(schema: Schema) {
  if (!schema.odoo) return serializeDiagram(schema);
  const { views: _v, actions: _a, menus: _m, ...models } = schema.odoo;
  return serializeDiagram(schema, { odoo: models });
}

/**
 * Reads a .vdoomodel file, or an older .vdoo or .vdooapp (format "vdoo", which kept an app's views in the same file),
 * keeping only fields vdoo knows. Throws on anything that isn't one.
 */
export function deserialize(text: string): Schema {
  const { schema, extra } = deserializeDiagram(text);
  const odoo = extra.odoo === undefined ? null : normalizeApp(extra.odoo);
  return { ...schema, ...(odoo ? { odoo } : {}) };
}
