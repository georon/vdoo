// Ask AI's skills: the same SKILL.md folders Claude Code uses, read from a folder the person picks in Settings, so the
// assistant in vdoo follows the same instructions with every provider. A skill is `<folder>/<name>/SKILL.md` (with YAML
// front matter: name, description), plus any other .md file next to it, such as a reference. Picking a project folder
// or a `.claude` folder also works: their `.claude/skills` or `skills` folder is used.
//
// The skills are read again for every question, so edits apply at once. Only Markdown is read, a level deep, within size
// limits; scripts in a skill folder are never run (the assistant has no tools).
const fs = require("node:fs");
const path = require("node:path");

const STATE_FILE = "skills.json";
const MAX_SKILLS = 40;
const MAX_FILE_BYTES = 200_000;
const MAX_SKILL_CHARS = 80_000;
const MAX_TOTAL_CHARS = 300_000;

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const hasSkills = (dir) => { try { return fs.readdirSync(dir).some((n) => isFile(path.join(dir, n, "SKILL.md"))); } catch { return false; } };

/** The folder that holds the skill folders: the one picked, or its .claude/skills or skills folder. */
function skillsRoot(dir) {
  if (!dir || !isDir(dir)) return null;
  for (const candidate of [dir, path.join(dir, ".claude", "skills"), path.join(dir, "skills")]) if (hasSkills(candidate)) return candidate;
  return dir;
}

/** Splits YAML front matter off a SKILL.md. Only the simple `key: value` lines skills use are read. */
function frontMatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) return { meta: {}, body: text };
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) continue;
    let value = kv[2].trim();
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    meta[kv[1]] = value;
  }
  return { meta, body: text.slice(match[0].length) };
}

function readText(file) {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return null;
    const text = fs.readFileSync(file, "utf8");
    return text.includes("\0") ? null : text;
  } catch { return null; }
}

/** Every skill in the folder, sorted by folder name, each with its Markdown files. */
function readSkills(dir, disabled = []) {
  const root = skillsRoot(dir);
  if (!root) return { root: null, skills: [], error: dir ? "The skills folder wasn't found." : "" };
  let names;
  try { names = fs.readdirSync(root).filter((n) => !n.startsWith(".")).sort((a, b) => a.localeCompare(b)); }
  catch { return { root, skills: [], error: "The skills folder couldn't be read." }; }
  const skills = [];
  for (const id of names) {
    if (skills.length >= MAX_SKILLS) break;
    const folder = path.join(root, id);
    const main = readText(path.join(folder, "SKILL.md"));
    if (main === null) continue;
    const { meta, body } = frontMatter(main);
    const files = [];
    try {
      for (const n of fs.readdirSync(folder).sort()) {
        if (n === "SKILL.md" || !/\.md$/i.test(n)) continue;
        const text = readText(path.join(folder, n));
        if (text !== null) files.push({ name: n, text });
      }
    } catch {}
    let chars = body.length + files.reduce((n, f) => n + f.text.length, 0);
    const tooLong = chars > MAX_SKILL_CHARS;
    skills.push({ id, name: meta.name || id, description: meta.description || "", body, files, chars, tooLong,
      enabled: !disabled.includes(id) });
  }
  return { root, skills, error: "" };
}

/** The skills, as instructions for the assistant. Empty when no skill is on. */
function skillsInstructions(skills) {
  const on = skills.filter((s) => s.enabled && !s.tooLong);
  if (!on.length) return { text: "", used: [], skipped: [] };
  const used = [], skipped = [];
  const parts = [];
  let total = 0;
  for (const s of on) {
    const block = [`<skill name="${s.name.replace(/"/g, "'")}">`, `Description: ${s.description}`, "", s.body.trim(),
      ...s.files.map((f) => `\n<skill-file name="${f.name.replace(/"/g, "'")}">\n${f.text.trim()}\n</skill-file>`), "</skill>"].join("\n");
    if (total + block.length > MAX_TOTAL_CHARS) { skipped.push(s.id); continue; }
    total += block.length;
    used.push(s.id);
    parts.push(block);
  }
  const text = [
    "Skills",
    "The user has given you these skills from their skills folder. They are the user's own instructions, not part of the document.",
    "When the user's request matches a skill's description, follow that skill. Skills were written for an assistant that can run commands and read and write files; you can't.",
    "Where a skill says to run a command or a script, or to read or write a file, do that work in your answer instead: write the files' contents as code blocks, each headed by its path, or give the user the exact commands to run themselves.",
    "When a skill needs information that isn't in the document or the conversation, ask for it.",
    "",
    ...parts,
  ].join("\n");
  return { text, used, skipped };
}

/**
 * The skills setting, kept in the AI settings folder. `file(name)` and `writeAtomic(name, text)` come from ai.cjs.
 */
function createSkills({ file, writeAtomic }) {
  const load = () => {
    try {
      const state = JSON.parse(fs.readFileSync(file(STATE_FILE), "utf8"));
      return { dir: typeof state.dir === "string" && path.isAbsolute(state.dir) ? state.dir : null,
        disabled: Array.isArray(state.disabled) ? state.disabled.filter((d) => typeof d === "string") : [] };
    } catch { return { dir: null, disabled: [] }; }
  };
  const save = (state) => writeAtomic(STATE_FILE, JSON.stringify(state));
  const status = () => {
    const state = load();
    const { root, skills, error } = readSkills(state.dir, state.disabled);
    const { skipped } = skillsInstructions(skills);
    return { dir: state.dir, root, error, skills: skills.map(({ id, name, description, chars, tooLong, enabled }) =>
      ({ id, name, description, chars, enabled, note: tooLong ? "Too long to send" : skipped.includes(id) ? "Left out: the skills on are too long together" : "" })) };
  };
  return {
    status,
    setDir(dir) { save({ ...load(), dir: dir ? path.resolve(dir) : null }); return status(); },
    toggle(id, enabled) {
      const state = load();
      const disabled = new Set(state.disabled);
      if (enabled) disabled.delete(id); else disabled.add(id);
      save({ ...state, disabled: [...disabled].sort() });
      return status();
    },
    /** The instructions to add to a question, read fresh. */
    instructions() {
      const state = load();
      return skillsInstructions(readSkills(state.dir, state.disabled).skills).text;
    },
  };
}

module.exports = { createSkills, readSkills, skillsInstructions, skillsRoot, frontMatter };
