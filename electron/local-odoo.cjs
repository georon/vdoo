// Shell commands for an Odoo server on this computer: start it, stop it, install or update a module, and push a module
// to a remote server (the person's own script, e.g. bash pushToServer.sh $1).
//
// The commands are the person's own (Settings › Odoo › Local Odoo commands) and run as them, so the page can't
// slip one in: saving new commands shows them in a native dialog first, and the page can only ask to run one of
// the five by name. The module name is checked before it replaces {module} in the install, update or push command.
//
// A command may use positional parameters ($1 … $9, or ${1}); the page asks for them each time and they reach the
// shell as real arguments (bash -lc 'command' vdoo arg1 arg2), never pasted into the command text, so a value
// can't add shell syntax. In an install, update or push command without {module}, the module name is $1.
//
// Each command runs in a login shell (bash -lc, so ~ and the person's PATH work; cmd.exe on Windows), detached,
// with stdin closed and its output going to a log file, so a command that leaves Odoo running in the background
// (or in the foreground) never ties up vdoo. vdoo waits until the command exits or `timeout` passes, then
// returns the end of the log.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const CONFIG_FILE = "local-odoo.json";
const LOG_FILE = "local-odoo.log";
const ACTIONS = ["start", "stop", "install", "update", "push"];
/** The actions that take a module name. */
const MODULE_ACTIONS = ["install", "update", "push"];
const MAX_COMMAND = 4000;
const MAX_OUTPUT = 16 * 1024;
const TIMEOUT = { start: 30_000, stop: 60_000, install: 15 * 60_000, update: 15 * 60_000, push: 15 * 60_000 };
const MODULE_NAME = /^[A-Za-z][A-Za-z0-9_]{0,127}$/;
const EMPTY = { start: "", stop: "", install: "", update: "", push: "", cwd: "" };
const MAX_ARG = 1000;

/** The highest positional parameter a command uses: 2 for "deploy.sh $1 ${2}". An escaped \$1 doesn't count. */
function paramCount(command) {
  let max = 0;
  for (const m of command.matchAll(/(\\?)\$(?:\{([1-9])\}|([1-9]))/g)) if (!m[1]) max = Math.max(max, Number(m[2] ?? m[3]));
  return max;
}
/** The parameters the page asks for, beyond the module name: install, update or push without {module} takes the module as $1. */
function paramsOf(action, command) {
  const count = paramCount(command);
  const first = MODULE_ACTIONS.includes(action) && !command.includes("{module}") ? 2 : 1;
  return Array.from({ length: Math.max(0, count - first + 1) }, (_, i) => `$${first + i}`);
}

/**
 * The lines of an Odoo log that say an install or update went wrong: ERROR and CRITICAL log lines, and the last line of
 * each traceback (the exception). Odoo can exit with 0 after a module failed to load, so the exit code alone isn't enough.
 */
function odooErrors(output) {
  const lines = String(output || "").split(/\r?\n/), out = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^\S+ \S+ \d+ (ERROR|CRITICAL) /.test(lines[i])) out.push(lines[i].trim());
    else if (/^Traceback \(most recent call last\)/.test(lines[i])) {
      let j = i + 1;
      while (j < lines.length && (/^\s/.test(lines[j]) || !lines[j].trim())) j++;
      if (j < lines.length) out.push(lines[j].trim());
      i = j;
    }
  }
  return [...new Set(out)].slice(0, 12);
}

const validCommand = (text) => typeof text === "string" && text.length <= MAX_COMMAND && !text.includes("\0");
const expandHome = (dir) => (dir === "~" ? os.homedir() : dir.startsWith("~/") ? path.join(os.homedir(), dir.slice(2)) : dir);

/**
 * `file(name)` and `writeAtomic(name, text)` keep the settings (ai.cjs). `confirm(commands)` asks the person to
 * approve new commands and resolves to true if they do. `logPath` is where command output goes.
 */
function createLocalOdoo({ file, writeAtomic, confirm, logPath, platform = process.platform, spawnImpl = spawn }) {
  let running = null; // the action in progress; one command at a time

  function config() {
    try {
      const saved = JSON.parse(fs.readFileSync(file(CONFIG_FILE), "utf8"));
      const out = { ...EMPTY };
      for (const key of Object.keys(EMPTY)) if (validCommand(saved?.[key])) out[key] = saved[key].trim();
      return out;
    } catch { return { ...EMPTY }; }
  }
  const status = () => {
    const saved = config();
    return { ...saved, running, params: Object.fromEntries(ACTIONS.map((key) => [key, paramsOf(key, saved[key])])) };
  };

  async function save(input) {
    const next = { ...EMPTY };
    for (const key of Object.keys(EMPTY)) {
      const value = input?.[key] ?? "";
      if (!validCommand(value)) return { ok: false, error: `The ${key === "cwd" ? "working folder" : `${key} command`} is too long or not text.` };
      next[key] = value.trim();
    }
    for (const key of MODULE_ACTIONS)
      if (next[key] && !next[key].includes("{module}") && !paramCount(next[key]))
        return { ok: false, error: key === "push"
          ? "Put $1 (or {module}) in the push command where the module name goes, e.g. bash ~/pushToServer.sh $1."
          : `Put {module} (or $1) in the ${key} command where the module name goes, e.g. ${key === "update" ? "-u" : "-i"} {module}.` };
    if (platform === "win32" && ACTIONS.some((key) => paramCount(next[key])))
      return { ok: false, error: "$1, $2 … parameters work with bash, not on Windows. Use {module} in the install, update and push commands." };
    if (next.cwd) {
      const dir = expandHome(next.cwd);
      if (!path.isAbsolute(dir)) return { ok: false, error: "The working folder must be a full path, e.g. ~/odoo or /opt/odoo." };
      try { if (!fs.statSync(dir).isDirectory()) throw new Error(); } catch { return { ok: false, error: `There is no folder ${next.cwd}.` }; }
    }
    const saved = config();
    const changed = ACTIONS.filter((key) => next[key] && next[key] !== saved[key]);
    if ((changed.length || next.cwd !== saved.cwd) && !(await confirm(next, changed))) return { ok: false, error: "The commands weren't saved." };
    writeAtomic(CONFIG_FILE, JSON.stringify(next));
    return { ok: true, status: status() };
  }

  function tail() {
    try {
      const text = fs.readFileSync(logPath, "utf8");
      return text.length > MAX_OUTPUT ? "…" + text.slice(-MAX_OUTPUT) : text;
    } catch { return ""; }
  }

  /** Runs one of the saved commands with `args` for its $N parameters. Resolves to { ok, code, output, stillRunning, command }. */
  async function run(action, moduleName, args = []) {
    if (!ACTIONS.includes(action)) return { ok: false, error: "Unknown command." };
    if (running) return { ok: false, error: `vdoo is still running the ${running} command.` };
    const saved = config();
    let command = saved[action];
    if (!command) return { ok: false, error: `There is no ${action} command yet. Add one in Settings › Odoo › Local Odoo commands.`, needsSetup: true };
    const env = { ...process.env };
    const wanted = paramsOf(action, command);
    if (!Array.isArray(args) || args.length !== wanted.length) return { ok: false, error: `The command needs ${wanted.length ? wanted.join(", ") : "no parameters"}.` };
    if (args.some((arg) => typeof arg !== "string" || arg.length > MAX_ARG || /[\0\r\n]/.test(arg)))
      return { ok: false, error: "A parameter is too long or has a line break in it." };
    let positional = args;
    if (MODULE_ACTIONS.includes(action)) {
      if (typeof moduleName !== "string" || !MODULE_NAME.test(moduleName))
        return { ok: false, error: "A module name has letters, digits and underscores, and starts with a letter (e.g. x_equipment)." };
      if (command.includes("{module}")) command = command.replaceAll("{module}", moduleName);
      else positional = [moduleName, ...args];
      env.VDOO_MODULE = moduleName;
    }
    const cwd = saved.cwd ? expandHome(saved.cwd) : os.homedir();
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    const log = fs.openSync(logPath, "w", 0o600);
    const shown = positional.map((arg, i) => `$${i + 1}=${JSON.stringify(arg)}`).join(" ");
    fs.writeSync(log, `$ ${command}${shown ? `   (${shown})` : ""}\n`);
    const windows = platform === "win32";
    let child;
    try {
      child = spawnImpl(windows ? (process.env.ComSpec || "cmd.exe") : "/bin/bash", windows ? ["/d", "/s", "/c", command] : ["-lc", command, "vdoo", ...positional],
        { cwd, env, detached: !windows, windowsHide: true, windowsVerbatimArguments: windows, stdio: ["ignore", log, log] });
    } catch (e) { fs.closeSync(log); return { ok: false, error: `Couldn't run the command: ${e.message}` }; }
    running = action;
    const started = Date.now();
    const result = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ stillRunning: true }), TIMEOUT[action]);
      child.once("error", (e) => { clearTimeout(timer); resolve({ error: e.message }); });
      child.once("exit", (code, signal) => { clearTimeout(timer); resolve({ code, signal }); });
    });
    fs.closeSync(log);
    child.unref?.();
    // A command still going on (Odoo started in the foreground, a long install) keeps the log; the next run starts a new one.
    if (!result.stillRunning) running = null;
    else child.once("exit", () => { running = null; });
    if (result.error) return { ok: false, error: `Couldn't run the command: ${result.error}`, output: tail(), command };
    const output = tail();
    const errors = action === "install" || action === "update" ? odooErrors(output) : [];
    // An install or update that ends at once with no output most likely started Odoo in the background (a trailing &)
    // or wrote its log elsewhere, so vdoo can't tell whether it worked.
    const unseen = (action === "install" || action === "update") && !result.stillRunning && result.code === 0
      && Date.now() - started < 3000 && output.split("\n").filter((l) => l.trim()).length <= 1;
    const ok = (!!result.stillRunning || result.code === 0) && !errors.length;
    return { ok, code: result.code ?? null, stillRunning: !!result.stillRunning, output, command, ...(errors.length ? { errors } : {}), ...(unseen ? { unseen: true } : {}) };
  }

  return { status, save, run };
}

/** Registers the IPC handlers. `dialog` and `getWindow` show the approval for new commands. */
function register(handle, { file, writeAtomic, dialog, getWindow, logPath }) {
  const local = createLocalOdoo({
    file, writeAtomic, logPath,
    confirm: async (next, changed) => {
      const lines = ACTIONS.filter((key) => next[key]).map((key) => `${key === "push" ? "Push to server" : key[0].toUpperCase() + key.slice(1)}${changed.includes(key) ? " (new)" : ""}:\n  ${next[key]}`);
      const { response } = await dialog.showMessageBox(getWindow(), {
        type: "warning", title: "Save local Odoo commands?", message: "vdoo will run these commands as you when you choose them in the Odoo menu.",
        detail: `${lines.join("\n\n")}\n\nIn the folder: ${next.cwd || "your home folder"}`, buttons: ["Save commands", "Cancel"], defaultId: 1, cancelId: 1,
      });
      return response === 0;
    },
  });
  handle("vdoo:local-odoo-status", () => local.status());
  handle("vdoo:local-odoo-save", (_event, input) => local.save(input));
  handle("vdoo:local-odoo-run", (_event, action, moduleName, args) => local.run(action, moduleName, args));
  return local;
}

module.exports = { createLocalOdoo, register, paramCount, paramsOf, odooErrors, MODULE_NAME };
