// Tests for reading Odoo code and linked vdoo files (electron/import-odoo.cjs). Run with: node --test scripts/test-import-odoo.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { readAddon, linkedPath } = require("../electron/import-odoo.cjs");

test("reads an addon's Python and XML, skipping tests, static files and translations", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vdoo-addon-"));
  const put = (rel, text = "x") => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
  put("__manifest__.py", "{'name': 'X'}");
  put("models/item.py"); put("views/item.xml"); put("views/notes.txt");
  put("tests/test_item.py"); put("static/src/x.xml"); put("i18n/fr.po"); put(".git/config.py");
  assert.deepEqual(readAddon(root).map((f) => f.path), ["__manifest__.py", "models/item.py", "views/item.xml"]);
  assert.equal(readAddon(root)[0].text, "{'name': 'X'}");
});

test("follows links only to vdoo model and view files, next to the linking file", () => {
  const from = path.join(os.tmpdir(), "work", "views", "requests.vdooview");
  assert.equal(linkedPath(from, "requests.vdoomodel"), path.join(os.tmpdir(), "work", "views", "requests.vdoomodel"));
  assert.equal(linkedPath(from, "../models/requests.vdoomodel"), path.join(os.tmpdir(), "work", "models", "requests.vdoomodel"));
  assert.equal(linkedPath(from, "../../secrets.json"), null);
  assert.equal(linkedPath(from, "x.vdoomodel\0.json"), null);
  assert.equal(linkedPath("relative/views.vdooview", "m.vdoomodel"), null);
  assert.equal(linkedPath(from, ""), null);
});
