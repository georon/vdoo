// Tests for the local Odoo commands (electron/local-odoo.cjs), run in a real shell. Run with: node --test scripts/test-local-odoo.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createLocalOdoo, paramsOf } = require("../electron/local-odoo.cjs");

function setup({ approve = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vdoo-local-odoo-"));
  const file = (name) => path.join(dir, name);
  const asked = [];
  const local = createLocalOdoo({
    file, logPath: file("run.log"),
    writeAtomic: (name, contents) => fs.writeFileSync(file(name), contents),
    confirm: async (next, changed) => { asked.push(changed); return approve; },
  });
  return { dir, local, asked };
}

test("starts with no commands and asks to set them up", async () => {
  const { local } = setup();
  assert.deepEqual(local.status(), { start: "", stop: "", install: "", update: "", push: "", cwd: "", running: null, params: { start: [], stop: [], install: [], update: [], push: [] } });
  const result = await local.run("start");
  assert.equal(result.ok, false);
  assert.equal(result.needsSetup, true);
});

test("saves only commands the person approves", async () => {
  const declined = setup({ approve: false });
  const no = await declined.local.save({ start: "echo hi", stop: "", install: "", cwd: "" });
  assert.equal(no.ok, false);
  assert.equal(declined.local.status().start, "");

  const { local, asked } = setup();
  assert.equal((await local.save({ start: "echo hi", stop: "", install: "", cwd: "" })).ok, true);
  assert.deepEqual(asked, [["start"]]);
  // Saving the same commands again doesn't ask.
  assert.equal((await local.save({ start: "echo hi", stop: "", install: "", cwd: "" })).ok, true);
  assert.equal(asked.length, 1);
});

test("rejects an install command without {module} and a missing folder", async () => {
  const { local } = setup();
  assert.match((await local.save({ start: "", stop: "", install: "odoo -i x", cwd: "" })).error, /\{module\}/);
  assert.match((await local.save({ start: "", stop: "", install: "", cwd: "/no/such/folder/here" })).error, /no folder/);
  assert.match((await local.save({ start: "", stop: "", install: "", cwd: "relative/dir" })).error, /full path/);
});

test("runs a command in the working folder and returns its output", { skip: process.platform === "win32" }, async () => {
  const { dir, local } = setup();
  await local.save({ start: "pwd; echo started", stop: "echo bye >&2; exit 3", install: "echo installing {module} $VDOO_MODULE", cwd: dir });
  const start = await local.run("start");
  assert.equal(start.ok, true);
  assert.match(start.output, new RegExp(`${fs.realpathSync(dir)}\\nstarted`));
  const stop = await local.run("stop");
  assert.equal(stop.ok, false);
  assert.equal(stop.code, 3);
  assert.match(stop.output, /bye/);
  const install = await local.run("install", "x_equipment");
  assert.equal(install.ok, true);
  assert.match(install.output, /installing x_equipment x_equipment/);
});

test("refuses a module name that could carry shell syntax", async () => {
  const { local } = setup();
  await local.save({ start: "", stop: "", install: "echo {module}", cwd: "" });
  for (const name of ["x; rm -rf ~", "$(id)", "a b", "", "1abc", "x`id`"]) {
    const result = await local.run("install", name);
    assert.equal(result.ok, false, name);
    assert.equal(result.output, undefined, name);
  }
  assert.equal((await local.run("deploy")).ok, false);
});

test("a background process doesn't keep vdoo waiting", { skip: process.platform === "win32" }, async () => {
  const { dir, local } = setup();
  await local.save({ start: "sleep 30 & echo $! > pid; echo launched", stop: "", install: "", cwd: dir });
  const began = Date.now();
  const result = await local.run("start");
  assert.equal(result.ok, true);
  assert.ok(Date.now() - began < 5000, "returned while the background process runs");
  try { process.kill(Number(fs.readFileSync(path.join(dir, "pid"), "utf8")), "SIGTERM"); } catch {}
});

test("finds the $N parameters a command asks for", () => {
  assert.deepEqual(paramsOf("start", "bash startOdoo.sh"), []);
  assert.deepEqual(paramsOf("start", "bash startOdoo.sh $1 ${2}"), ["$1", "$2"]);
  assert.deepEqual(paramsOf("stop", "echo \\$1 $2"), ["$1", "$2"]); // $2 counts, so $1 is asked for too
  assert.deepEqual(paramsOf("stop", "echo \\$1"), []);
  // Install takes the module as {module}, or else as $1.
  assert.deepEqual(paramsOf("install", "odoo -d $1 -i {module}"), ["$1"]);
  assert.deepEqual(paramsOf("install", "bash installModule.sh $1 $2"), ["$2"]);
});

test("passes parameters as arguments, never as shell code", { skip: process.platform === "win32" }, async () => {
  const { local } = setup();
  assert.equal((await local.save({ start: 'printf "[%s]" "$1" "$2"', stop: "", install: "bash -c 'echo mod=$0 db=$1' \"$1\" \"$2\"", cwd: "" })).ok, true);
  assert.deepEqual(local.status().params, { start: ["$1", "$2"], stop: [], install: ["$2"], update: [], push: [] });
  const start = await local.run("start", undefined, ["a b", "$(echo pwned); `id`"]);
  assert.equal(start.ok, true);
  assert.match(start.output, /\[a b\]\[\$\(echo pwned\); `id`\]/);
  const install = await local.run("install", "x_equipment", ["odoo19"]);
  assert.match(install.output, /mod=x_equipment db=odoo19/);
  // The wrong number of values, or a line break, is refused before anything runs.
  assert.match((await local.run("start", undefined, ["only one"])).error, /needs \$1, \$2/);
  assert.match((await local.run("start", undefined, ["a\nb", "c"])).error, /line break/);
  assert.match((await local.run("start")).error, /needs/);
});

test("an install command may use $1 instead of {module}", async () => {
  const { local } = setup();
  assert.equal((await local.save({ start: "", stop: "", install: "bash installModule.sh $1", cwd: "" })).ok, true);
});

test("updates a module with the module name as {module} or $1", { skip: process.platform === "win32" }, async () => {
  const { local } = setup();
  assert.match((await local.save({ start: "", stop: "", install: "", update: "odoo -u x", cwd: "" })).error, /update command/);
  await local.save({ start: "", stop: "", install: "", update: "echo updating $1 $VDOO_MODULE $2", cwd: "" });
  assert.deepEqual(local.status().params.update, ["$2"]);
  const update = await local.run("update", "x_equipment", ["extra"]);
  assert.equal(update.ok, true);
  assert.match(update.output, /updating x_equipment x_equipment extra/);
  assert.equal((await local.run("update", "x; id", ["extra"])).ok, false);
});

test("pushes a module with a script that takes the module name as $1", { skip: process.platform === "win32" }, async () => {
  const { dir, local, asked } = setup();
  const script = path.join(dir, "pushToServer.sh");
  fs.writeFileSync(script, 'echo "pushing $1 ($#)"\n');
  assert.match((await local.save({ start: "", stop: "", install: "", update: "", push: `bash ${script}`, cwd: "" })).error, /\$1/);
  assert.equal((await local.save({ start: "", stop: "", install: "", update: "", push: `bash ${script} "$1"`, cwd: "" })).ok, true);
  assert.deepEqual(asked.at(-1), ["push"]);
  // The module name is $1, so the dialog asks for nothing else.
  assert.deepEqual(local.status().params.push, []);
  const push = await local.run("push", "x_equipment", []);
  assert.equal(push.ok, true);
  assert.match(push.output, /pushing x_equipment \(1\)/);
  // A module name can't carry shell syntax.
  assert.equal((await local.run("push", "x; rm -rf ~", [])).ok, false);
});

const { odooErrors } = require("../electron/local-odoo.cjs");

test("odooErrors finds Odoo's ERROR and CRITICAL lines and the exception of a traceback", () => {
  const log = [
    "2026-12-10 10:00:00,000 123 INFO odoo odoo.modules.loading: loading 1 modules...",
    "2026-12-10 10:00:01,000 123 ERROR odoo odoo.modules.registry: Failed to load registry",
    "Traceback (most recent call last):",
    '  File "odoo/models.py", line 1, in _check_order',
    "    raise ValueError(...)",
    "ValueError: Invalid field 'eb_services' on model 'eb_serv_providers.eb_service_providers'",
    "2026-12-10 10:00:02,000 123 CRITICAL odoo odoo.service.server: Failed to initialize database `odoo`.",
  ].join("\n");
  assert.deepEqual(odooErrors(log), [
    "2026-12-10 10:00:01,000 123 ERROR odoo odoo.modules.registry: Failed to load registry",
    "ValueError: Invalid field 'eb_services' on model 'eb_serv_providers.eb_service_providers'",
    "2026-12-10 10:00:02,000 123 CRITICAL odoo odoo.service.server: Failed to initialize database `odoo`.",
  ]);
  assert.deepEqual(odooErrors("2026-12-10 10:00:00,000 1 INFO odoo x: Modules loaded.\n2026-12-10 10:00:00,000 1 WARNING odoo x: deprecated"), []);
});

test("an install that exits 0 after Odoo logged an error, or that hid its output, isn't reported as done", { skip: process.platform === "win32" }, async () => {
  const { dir, local } = setup();
  await local.save({ start: "", stop: "", install: "echo '2026-12-10 10:00:01,000 1 ERROR odoo x: Failed to load {module}'",
    update: "sleep 0.1 {module} > /dev/null 2>&1 &", cwd: dir });
  const install = await local.run("install", "x_equipment");
  assert.equal(install.ok, false);
  assert.deepEqual(install.errors, ["2026-12-10 10:00:01,000 1 ERROR odoo x: Failed to load x_equipment"]);
  const update = await local.run("update", "x_equipment");
  assert.equal(update.ok, true);
  assert.equal(update.unseen, true);
});
