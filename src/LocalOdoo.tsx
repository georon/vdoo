import { useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";
import { readSetting, writeSetting } from "./preferences";

const MODULE_NAME = /^[A-Za-z][A-Za-z0-9_]{0,127}$/;
const LABELS: Record<LocalOdooAction, string> = { start: "Start local Odoo", stop: "Stop local Odoo", install: "Install a module on local Odoo",
  update: "Update a module on local Odoo", push: "Push a module to the remote server" };
const commandsOf = ({ start, stop, install, update, push, cwd }: LocalOdooCommands): LocalOdooCommands => ({ start, stop, install, update, push: push ?? "", cwd });
/** The actions that take a module name. */
const takesModule = (action: LocalOdooAction) => action === "install" || action === "update" || action === "push";
/** The values last given for a command's $N parameters, so the next run starts from them. */
const lastArgs = (action: LocalOdooAction): string[] => {
  try { const v = JSON.parse(readSetting(`vdoo:local-odoo-args:${action}`) ?? "[]"); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
};
const cleanError = (e: unknown) => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "unknown error");

/** Settings › Odoo › Local Odoo commands: the shell commands the Odoo menu runs. */
export function LocalOdooSettings({ local }: { local: VdooLocalOdoo }) {
  const [form, setForm] = useState<LocalOdooCommands | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { void local.status().then((c) => setForm(commandsOf(c))).catch(() => setError("Couldn't read the local Odoo commands.")); }, [local]);
  if (!form) return error ? <p role="alert" className="form-error">{error}</p> : <p className="hint">Reading settings…</p>;
  const field = (key: keyof LocalOdooCommands, label: string, placeholder: string) => <label>{label}
    <textarea rows={key === "cwd" ? 1 : 2} spellCheck={false} maxLength={4000} disabled={busy} placeholder={placeholder} value={form[key]}
      onChange={(e) => { setForm({ ...form, [key]: e.target.value }); setNotice(""); }} /></label>;
  return <form className="odoo-settings local-odoo-settings" onSubmit={async (event) => {
    event.preventDefault(); setNotice(""); setError(""); setBusy(true);
    try {
      const result = await local.save(form);
      if (!result.ok || !result.status) setError(result.error || "Couldn't save the commands.");
      else { setForm(commandsOf(result.status)); setNotice("Saved. Run them from the Odoo menu."); }
    } catch (e) { setError(`Couldn't save the commands: ${cleanError(e)}`); }
    finally { setBusy(false); }
  }}>
    <p className="settings-hint">Shell commands for an Odoo server on this computer, and for pushing a module to your remote server, run from the Odoo menu. They run as you in a login shell
      (bash; cmd on Windows), so ~ and your PATH work. vdoo shows new commands and asks before saving them.</p>
    <div className="local-odoo-fields">
      {field("cwd", "Working folder (optional)", "~/odoo  (empty: your home folder)")}
      {field("start", "Start command", "bash startOdoo.sh   or   python3 odoo-bin -c odoo.conf > odoo.log 2>&1 &")}
      {field("stop", "Stop command", "bash stopOdoo.sh   or   kill $(cat odoo.pid)")}
      {field("install", "Install command ({module}, or $1, is the module name)", "python3 odoo-bin -c odoo.conf -d odoo -i {module} --stop-after-init --no-http")}
      {field("update", "Update command ({module}, or $1, is the module name)", "python3 odoo-bin -c odoo.conf -d odoo -u {module} --stop-after-init --no-http")}
      {field("push", "Push to server command ($1, or {module}, is the module name)", "bash ~/pushToServer.sh $1")}
    </div>
    <p className="settings-hint">A start command should put Odoo in the background (end it with &amp;); vdoo waits 30 seconds at most.
      Use $1, $2 … (bash only) for values vdoo asks for each time you run the command; they reach the shell as arguments, so
      quote them as usual ("$1"). The module name is also in the VDOO_MODULE environment variable.</p>
    <div className="odoo-actions"><button className="btn ghost" disabled={busy}>Save commands</button></div>
    {notice && <p role="status" className="settings-hint">{notice}</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
  </form>;
}

/** Odoo › Start, Stop, Install or Update: runs the saved command and shows its output. Install and Update ask for the module name, and any
 * command with $1, $2 … asks for those values; a command that needs nothing runs straight away. */
export function LocalOdooDialog({ local, action, defaultModule, onSettings, onClose }: { local: VdooLocalOdoo; action: LocalOdooAction;
  defaultModule?: string; onSettings: () => void; onClose: () => void }) {
  const [moduleName, setModuleName] = useState(defaultModule ?? "");
  const [params, setParams] = useState<string[] | null>(null);
  const [args, setArgs] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<LocalOdooRun | null>(null);
  const started = useRef(false);
  useEffect(() => {
    void local.status().then((status) => {
      const wanted = status.params[action];
      const last = lastArgs(action);
      setArgs(wanted.map((_, i) => last[i] ?? ""));
      setParams(wanted);
    }).catch((e) => { setParams([]); setResult({ ok: false, error: cleanError(e) }); });
  }, [local, action]);
  const needsModule = takesModule(action);
  const asks = needsModule || !!params?.length;
  const run = async () => {
    if (!params) return;
    setRunning(true); setResult(null);
    if (params.length) writeSetting(`vdoo:local-odoo-args:${action}`, JSON.stringify(args));
    try { setResult(await local.run(action, needsModule ? moduleName.trim() : undefined, args)); }
    catch (e) { setResult({ ok: false, error: cleanError(e) }); }
    finally { setRunning(false); }
  };
  useEffect(() => { if (params && !asks && !started.current) { started.current = true; void run(); } });
  const validModule = !needsModule || MODULE_NAME.test(moduleName.trim());
  const validArgs = args.every((a) => !/[\r\n]/.test(a) && a.length <= 1000);
  const ready = !!params && validModule && validArgs && !running;
  const verb = action === "install" ? "Install" : action === "update" ? "Update" : action === "push" ? "Push" : "Run";
  const summary = !result ? null
    : result.error ? result.error
    : result.stillRunning ? `The command is still running, so vdoo stopped waiting. ${action === "push" ? "The push may still be going on" : "Odoo may still be starting, installing or updating"}; check its log.`
    : result.errors?.length ? `Odoo reported ${result.errors.length === 1 ? "an error" : `${result.errors.length} errors`}${result.code === 0 ? " (though the command ended normally)" : ""}:`
    : result.unseen ? "The command ended at once without any output, so vdoo can't tell whether it worked. If it runs Odoo in the background (a trailing &) or writes the log to a file, run Odoo in the foreground and let it print, e.g. … --stop-after-init 2>&1 | tee odoo.out.log."
    : result.ok ? "Done." : `The command failed (exit code ${result.code ?? "unknown"}).`;
  return <Modal title={LABELS[action]} wide onClose={onClose} footer={<>
    <button className="btn ghost" onClick={() => { onClose(); onSettings(); }}>Edit commands…</button>
    <span className="spacer" />
    {asks ? <button className="btn primary" disabled={!ready} onClick={() => void run()}>{result ? `${verb} again` : verb}</button>
      : result && <button className="btn ghost" disabled={running} onClick={() => void run()}>Run again</button>}
    <button className="btn ghost" onClick={onClose}>Close</button></>}>
    {!params && <p className="hint">Reading the command…</p>}
    {params && asks && <form className="form-grid" onSubmit={(e) => { e.preventDefault(); if (ready) void run(); }}>
      {needsModule && <label>Module name<input autoFocus spellCheck={false} value={moduleName} disabled={running} placeholder="e.g. x_equipment"
        onChange={(e) => setModuleName(e.target.value)} /></label>}
      {params.map((name, i) => <label key={name}>Parameter {name}<input autoFocus={!needsModule && i === 0} spellCheck={false} value={args[i]}
        disabled={running} maxLength={1000} onChange={(e) => setArgs(args.map((a, j) => (j === i ? e.target.value : a)))} /></label>)}
      <button type="submit" hidden />
    </form>}
    {needsModule && moduleName.trim() && !validModule && <p className="form-error">A module name has letters, digits and underscores, and starts with a letter.</p>}
    {running && <p role="status" className="hint">{action === "push" ? `Pushing ${moduleName.trim()} to the server` : `Running${needsModule ? ` the ${action} of ${moduleName.trim()}` : ""}`}…</p>}
    {summary && <p role={result?.ok && !result.unseen ? "status" : "alert"} className={result?.ok && !result.unseen ? "settings-hint" : "form-error"}>{summary}
      {result?.needsSetup && <> <button className="link" onClick={() => { onClose(); onSettings(); }}>Open Settings</button></>}</p>}
    {!!result?.errors?.length && <div className="code-block"><pre>{result.errors.join("\n")}</pre></div>}
    {result?.output && (result.errors?.length ? <details><summary>Full output</summary><div className="code-block"><pre>{result.output}</pre></div></details>
      : <div className="code-block"><pre>{result.output}</pre></div>)}
  </Modal>;
}
