// Reading Odoo code for Studio's import: .py and .xml files the person picks, or a whole addon folder (its manifest,
// models and views). Only text is returned; the page parses it (src/odoo/importOdoo.ts) and nothing is ever run.
//
// Also reads the files one vdoo document links to: a .vdooview names its .vdoomodel and specs name the .vdoomodel and
// .vdooview files they copy from, as paths relative to the linking file. Only those vdoo file types can be read this way.
const fs = require("node:fs");
const path = require("node:path");

const MAX_FILE = 4 * 1024 * 1024;
const MAX_FILES = 600;
const MAX_TOTAL = 40 * 1024 * 1024;
const MAX_DEPTH = 6;
/** Folders of an addon that hold no models or views vdoo can use. */
const SKIP_DIRS = new Set(["static", "i18n", "i18n_extra", "tests", "test", "migrations", "upgrades", "node_modules", "__pycache__", ".git", "doc", "docs"]);
const CODE = /\.(py|xml)$|(^|[\\/])ir\.model\.access\.csv$/i;
const LINKABLE = /\.(vdoomodel|vdooview|vdooapp|vdoo)$/i;

/** The .py and .xml files of an addon folder, with paths relative to it. Throws when there are too many. */
function readAddon(root) {
  const files = [];
  let total = 0;
  const walk = (dir, depth) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) { if (depth < MAX_DEPTH && !SKIP_DIRS.has(entry.name) && !entry.name.startsWith(".")) walk(full, depth + 1); continue; }
      if (!entry.isFile() || !CODE.test(entry.name)) continue;
      const size = fs.statSync(full).size;
      if (size > MAX_FILE) continue;
      if (files.length >= MAX_FILES || (total += size) > MAX_TOTAL) throw new Error("That folder has too many files to import. Pick an addon folder (the one with __manifest__.py).");
      files.push({ path: path.relative(root, full).split(path.sep).join("/"), text: fs.readFileSync(full, "utf8") });
    }
  };
  walk(root, 0);
  return files;
}

/** The file a link points at: `ref` relative to the folder of `from` (or absolute). Only vdoo documents. */
function linkedPath(from, ref) {
  if (typeof from !== "string" || !path.isAbsolute(from) || typeof ref !== "string" || !ref || ref.length > 4096 || ref.includes("\0")) return null;
  const target = path.resolve(path.dirname(from), ref);
  return LINKABLE.test(target) ? target : null;
}

function register(handle, { dialog, getWindow, startDir, allowFile }) {
  /** mode "files": .py and .xml files; mode "folder": an addon folder. Null when cancelled. */
  handle("vdoo:import-odoo", async (_event, mode) => {
    const start = startDir();
    const folder = mode === "folder";
    const result = await dialog.showOpenDialog(getWindow(), {
      title: folder ? "Import an Odoo addon folder" : "Import Odoo models and views", buttonLabel: "Import",
      properties: folder ? ["openDirectory"] : ["openFile", "multiSelections"],
      ...(folder ? {} : { filters: [{ name: "Odoo models and views", extensions: ["py", "xml", "csv"] }] }),
      ...(start ? { defaultPath: start } : {}),
    });
    if (result.canceled || !result.filePaths.length) return null;
    if (folder) {
      const root = result.filePaths[0];
      const files = readAddon(root);
      if (!files.some((f) => /\.py$/i.test(f.path)) && !files.some((f) => /\.xml$/i.test(f.path))) throw new Error("That folder has no Odoo .py or .xml files.");
      return { name: path.basename(root), files };
    }
    const picked = result.filePaths.filter((f) => CODE.test(f));
    const files = picked.map((f) => {
      if (fs.statSync(f).size > MAX_FILE) throw new Error(`${path.basename(f)} is too large to import.`);
      return { path: path.basename(f), text: fs.readFileSync(f, "utf8") };
    });
    // Single files usually come from models/ or views/ of an addon: the addon's folder names the module.
    const dir = path.dirname(picked[0] ?? "");
    const addon = /^(models|views|data|wizards?|report)$/i.test(path.basename(dir)) ? path.basename(path.dirname(dir)) : path.basename(dir);
    return { name: addon, files };
  });

  handle("vdoo:read-linked", (_event, from, ref) => {
    const target = linkedPath(from, ref);
    if (!target) return { error: "That link doesn't point at a vdoo model or view file." };
    try {
      const stat = fs.statSync(target);
      if (!stat.isFile() || stat.size > 20 * 1024 * 1024) return { error: "That file is too large or isn't a regular file." };
      allowFile(target);
      return { path: target, name: path.basename(target), text: fs.readFileSync(target, "utf8") };
    } catch { return { error: `There is no file ${ref} next to ${path.basename(from)}.`, missing: true, path: target, name: path.basename(target) }; }
  });
}

module.exports = { register, readAddon, linkedPath };
