import { useEffect, useState } from "react";

/** Settings › Ask AI › Skills folder: the SKILL.md folders Ask AI follows, the same ones Claude Code uses. */
export function SkillsSettings({ ai }: { ai: VdooAi }) {
  const [status, setStatus] = useState<AiSkillsStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: Parameters<VdooAi["skills"]>[0], input?: { id: string; enabled: boolean }) => {
    setError(null);
    try { setStatus(await ai.skills(action, input)); } catch { setError("Couldn't read the skills folder."); }
  };
  useEffect(() => { void run("status"); }, [ai]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!status) return error ? <p role="alert" className="form-error">{error}</p> : <p className="hint">Reading skills…</p>;
  const on = status.skills.filter((s) => s.enabled && !s.note).length;
  const inside = status.root && status.dir && status.root !== status.dir ? status.root.slice(status.dir.length).replace(/^[\\/]/, "") : "";
  return <>
    <div className="settings-row">
      <div className="settings-label"><span>Skills folder</span>
        <small className="settings-path" title={status.dir ?? undefined}>{status.dir ?? "Not set. Ask AI uses only vdoo's own instructions."}</small>
        {status.dir && !status.error && <small>{status.skills.length
          ? `${on} of ${status.skills.length} skill${status.skills.length > 1 ? "s" : ""} on${inside ? `, from ${inside}` : ""}. Every provider follows them.`
          : "No skills found: each skill is a folder with a SKILL.md."}</small>}
      </div>
      <button className="btn ghost" onClick={() => void run("choose")}>{status.dir ? "Change…" : "Choose…"}</button>
      {status.dir && <button className="btn ghost" onClick={() => void run("clear")}>Clear</button>}
    </div>
    {status.error && <p role="alert" className="form-error">{status.error}</p>}
    {status.skills.length > 0 && <ul className="skills-list" aria-label="Skills">
      {status.skills.map((s) => <li key={s.id}>
        <label title={s.description}>
          <input type="checkbox" checked={s.enabled} onChange={(e) => void run("toggle", { id: s.id, enabled: e.target.checked })} />
          <span className="skill-name">{s.name}</span>
          {s.note ? <small className="warn">{s.note}</small> : <small className="skill-desc">{s.description}</small>}
        </label>
      </li>)}
    </ul>}
    {status.skills.length > 0 && <p className="settings-hint">Use the same folder as Claude Code (a project's <code>.claude/skills</code>, or{" "}
      <code>~/.claude/skills</code>) so both follow the same skills. Ask AI can't run the commands a skill names: it writes the files in its answer
      or gives you the commands. Turn off skills it doesn't need; each one makes every question longer.</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
  </>;
}
