// Imports existing Odoo code into Studio: an addon folder (its __manifest__.py, models/*.py and views/*.xml) or single
// .py and .xml files. Python models become the .vdoomodel side and XML views, actions and menus the .vdooview side.
import { type ImportWarning, applyMixins, importManifest, importPython, mergeModels } from "./importPython";
import { importXml } from "./importXml";
import { fieldAccessFromGroups, importSecurity } from "./importSecurity";
import { joinViews } from "./viewFile";
import { type OdooApp, type OdooModel, MODULE_NAME, newApp, slug, titleCase } from "./studioModel";
import { smartCountField } from "./generateAddon";

export interface ImportedFile { path: string; text: string }
export interface ImportResult { app: OdooApp; warnings: ImportWarning[]; models: number; views: number; menus: number }

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;
/** Python files that hold no models: tests, migrations, controllers and the package's own __init__. */
const SKIP_PY = /(^|[\\/])(tests?|migrations|upgrades|controllers|populate)[\\/]|__init__\.py$/;

/**
 * Brings the files into `base` (the app open in Studio), or into a new app named after the addon when there is none.
 * Models with the same technical name are merged; views replace the app's view of the same model and type.
 */
type Raw = Record<string, unknown>;

/** A related selection gets the choices of the field it follows (`list_id.state` → the list's state), when that was imported. */
function relatedChoices(models: OdooModel[], related: Record<string, string>, warnings: ImportWarning[]): OdooModel[] {
  const find = (model: string, path: string[]): OdooModel["fields"][number] | undefined => {
    const f = models.find((m) => m.name === model)?.fields.find((x) => x.name === path[0]);
    return !f || path.length === 1 ? f : find(f.comodel, path.slice(1));
  };
  return models.map((m) => ({ ...m, fields: m.fields.map((f) => {
    const path = related[`${m.name}/${f.name}`];
    if (!path || f.selection.length) return f;
    const target = find(m.name, path.split("."));
    if (target?.ttype === "selection" && target.selection.length) return { ...f, selection: target.selection };
    warnings.push({ file: "models", message: `${m.name}.${f.name} follows ${path}, whose choices weren't imported, so the selection is empty. Add the choices in Studio.` });
    return f;
  }) }));
}

/**
 * Fills in what the XML alone can't say, from the Python: a header button whose method writes one field sets that
 * field; a smart button points at the one2many it counts (its count field, which Studio adds itself, leaves the
 * model); a kanban grouped by a field with group_expand shows every column. Views are still by name here.
 */
function linkToPython(app: OdooApp, views: Raw[], groupExpand: Set<string>, writes: Record<string, Record<string, { field: string; value: string }>>, warnings: ImportWarning[]) {
  const dropCounts = new Map<string, Set<string>>();
  const out = views.map((v) => {
    const model = app.models.find((m) => m.name === v.model);
    const arch = v.arch as Raw;
    if (v.type === "kanban" && model && groupExpand.has(`${model.name}/${arch.groupByFieldId}`)) return { ...v, arch: { ...arch, expandGroups: true } };
    if (v.type !== "form") return v;
    const buttons = (arch.buttons as Raw[]).map((b) => {
      const w = writes[String(v.model)]?.[String(b.method)];
      return w ? { ...b, setField: { fieldId: w.field, value: w.value } } : b;
    });
    const smartButtons = (arch.smartButtons as Raw[]).flatMap((sb) => {
      const counted = model?.fields.find((f) => (f.ttype === "one2many" || f.ttype === "many2many") && smartCountField(f) === sb.countField);
      if (!counted || !model) {
        warnings.push({ file: "views", message: `${String(v.model)}: the smart button "${String(sb.string)}" runs ${String(sb.method)}, which vdoo can't design, so it was left out.` });
        return [];
      }
      dropCounts.set(model.name, (dropCounts.get(model.name) ?? new Set()).add(String(sb.countField)));
      return [{ id: sb.id, string: sb.string, icon: sb.icon, fieldId: counted.name }];
    });
    return { ...v, arch: { ...arch, buttons, smartButtons } };
  });
  // The count fields were computed in Python; Studio writes them again for its smart buttons, so the warning goes too.
  for (const [model, counts] of dropCounts) for (const count of counts) {
    const i = warnings.findIndex((w) => w.message.startsWith(`${model}.${count} is computed`));
    if (i >= 0) warnings.splice(i, 1);
  }
  const models = app.models.map((m) => {
    const drop = dropCounts.get(m.name);
    return drop ? { ...m, fields: m.fields.filter((f) => !(f.ttype === "integer" && drop.has(f.name))) } : m;
  });
  return { app: { ...app, models }, views: out };
}

export function importOdooFiles(files: ImportedFile[], base: OdooApp | null, addonName: string): ImportResult {
  const warnings: ImportWarning[] = [];
  const manifestFile = files.find((f) => /^__(manifest|openerp)__\.py$/.test(fileName(f.path)));
  const manifest = manifestFile ? importManifest(manifestFile.text) : null;
  if (manifestFile && !manifest) warnings.push({ file: manifestFile.path, message: "The manifest couldn't be read, so the module's settings were left as they were." });
  const technical = MODULE_NAME.test(addonName) ? addonName : `x_${slug(addonName || "imported")}`;

  let app: OdooApp = base ?? { ...newApp(manifest?.name || titleCase(technical)), models: [], views: [], actions: [], menus: [] };
  if (!base) app = { ...app, technicalName: technical };
  if (manifest) {
    const depends = manifest.depends.filter((d) => d !== "base" && d !== "mail");
    app = { ...app, name: base ? app.name : manifest.name || app.name, summary: app.summary || manifest.summary || "",
      version: base ? app.version : manifest.version?.replace(/^\d+\.\d+\.(?=\d+\.\d+)/, "") || app.version, category: app.category === "Custom" && manifest.category ? manifest.category : app.category,
      author: app.author || manifest.author || "", license: manifest.license && !base ? manifest.license : app.license,
      depends: [...new Set([...app.depends, ...depends])] };
  }

  let imported: OdooModel[] = [], mixins: OdooModel[] = [];
  const inherits: Record<string, string[]> = {};
  const groupExpand = new Set<string>(), writes: Record<string, Record<string, { field: string; value: string }>> = {};
  const related: Record<string, string> = {};
  for (const f of files.filter((x) => /\.py$/i.test(x.path) && x !== manifestFile && !SKIP_PY.test(x.path))) {
    const result = importPython(f.text, f.path);
    warnings.push(...result.warnings);
    imported = mergeModels(imported, result.models);
    mixins = mergeModels(mixins, result.mixins);
    for (const [name, list] of Object.entries(result.inherits)) inherits[name] = [...new Set([...(inherits[name] ?? []), ...list])];
    result.groupExpand.forEach((g) => groupExpand.add(g));
    Object.assign(related, result.relatedSelections);
    for (const [model, methods] of Object.entries(result.writes)) writes[model] = { ...writes[model], ...methods };
  }
  imported = relatedChoices(applyMixins(imported, mixins, inherits), related, warnings);
  const count = imported.length;
  app = { ...app, models: mergeModels(app.models, imported) };

  const xml = files.filter((x) => /\.xml$/i.test(x.path));
  const part = importXml(xml, technical);
  warnings.push(...part.warnings);
  const fixed = linkToPython(app, part.views, groupExpand, writes, warnings);
  app = fixed.app;
  part.views = fixed.views;
  // Views of models that neither the Python nor the open app defines belong to other modules (often inherited ones): with
  // models to go by they are left out; an import of XML alone keeps them, on placeholder models.
  const joined = joinViews(app, part, { missingModels: app.models.length ? "skip" : "add" });
  warnings.push(...joined.warnings.map((message) => ({ file: "views", message })));
  // Groups and access rights, once the models are in, become roles and each model's rights.
  const secured = fieldAccessFromGroups(importSecurity(joined.app, files, technical, warnings), technical, warnings);
  return { app: secured, warnings, models: count, views: part.views.length, menus: part.menus.length };
}
