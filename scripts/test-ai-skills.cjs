// Ask AI's skills folder: which skills are found, how they are turned into instructions, and the saved setting.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createSkills, readSkills, skillsInstructions, skillsRoot, frontMatter } = require("../electron/ai-skills.cjs");
const { chatRequest, claudePrompt } = require("../electron/ai-prompt.cjs");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "vdoo-skills-test-"));
const skill = (root, id, front, body = "Do the thing.", extra = {}) => {
  fs.mkdirSync(path.join(root, id), { recursive: true });
  fs.writeFileSync(path.join(root, id, "SKILL.md"), `---\n${front}\n---\n\n${body}\n`);
  for (const [name, text] of Object.entries(extra)) fs.writeFileSync(path.join(root, id, name), text);
};

test("reads the front matter of a skill", () => {
  const { meta, body } = frontMatter('---\nname: my-skill\ndescription: "Use when: quoted"\nuser-invocable: true\n---\nBody\n');
  assert.deepStrictEqual(meta, { name: "my-skill", description: "Use when: quoted", "user-invocable": "true" });
  assert.strictEqual(body, "Body\n");
  assert.deepStrictEqual(frontMatter("No front matter").meta, {});
});

test("finds skills in the folder, its .claude/skills or its skills folder", () => {
  const project = tmp();
  try {
    const inner = path.join(project, ".claude", "skills");
    skill(inner, "b-skill", "name: b\ndescription: Second");
    skill(inner, "a-skill", "name: a\ndescription: First", "Steps.", { "reference.md": "Ref", "run.sh": "rm -rf /" });
    fs.mkdirSync(path.join(inner, "not-a-skill"));
    assert.strictEqual(skillsRoot(project), inner);
    assert.strictEqual(skillsRoot(inner), inner);
    const { skills } = readSkills(project, ["b-skill"]);
    assert.deepStrictEqual(skills.map((s) => [s.id, s.name, s.enabled]), [["a-skill", "a", true], ["b-skill", "b", false]]);
    assert.deepStrictEqual(skills[0].files.map((f) => f.name), ["reference.md"]); // Markdown only: scripts are never read
    assert.strictEqual(readSkills(path.join(project, "missing")).error, "The skills folder wasn't found.");
  } finally { fs.rmSync(project, { recursive: true, force: true }); }
});

test("turns the skills that are on into instructions, within the limits", () => {
  const root = tmp();
  try {
    skill(root, "on", "name: on-skill\ndescription: Use for X", "Follow these steps.", { "reference.md": "The mapping." });
    skill(root, "off", "name: off-skill\ndescription: Use for Y");
    skill(root, "huge", "name: huge\ndescription: Big", "x".repeat(90_000));
    const { skills } = readSkills(root, ["off"]);
    const { text, used } = skillsInstructions(skills);
    assert.deepStrictEqual(used, ["on"]);
    assert.match(text, /<skill name="on-skill">\nDescription: Use for X\n\nFollow these steps\./);
    assert.match(text, /<skill-file name="reference.md">\nThe mapping\.\n<\/skill-file>/);
    assert.doesNotMatch(text, /off-skill|huge/);
    assert.match(text, /you can't/); // tells the assistant it has no tools
    assert.strictEqual(skillsInstructions([]).text, "");
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("saves the folder and the skills turned off", () => {
  const state = tmp(), root = tmp();
  try {
    skill(root, "one", "name: one\ndescription: The first");
    const file = (n) => path.join(state, n);
    const writeAtomic = (n, text) => fs.writeFileSync(file(n), text);
    const skills = createSkills({ file, writeAtomic });
    assert.deepStrictEqual(skills.status(), { dir: null, root: null, error: "", skills: [] });
    assert.strictEqual(skills.instructions(), "");
    const set = skills.setDir(root);
    assert.strictEqual(set.dir, root);
    assert.deepStrictEqual(set.skills.map((s) => [s.id, s.enabled, s.note]), [["one", true, ""]]);
    assert.match(skills.instructions(), /<skill name="one">/);
    assert.strictEqual(skills.toggle("one", false).skills[0].enabled, false);
    assert.strictEqual(createSkills({ file, writeAtomic }).instructions(), ""); // remembered
    assert.strictEqual(skills.toggle("one", true).skills[0].enabled, true);
    assert.strictEqual(skills.setDir(null).dir, null);
  } finally { fs.rmSync(state, { recursive: true, force: true }); fs.rmSync(root, { recursive: true, force: true }); }
});

test("every provider's prompt carries the skills after vdoo's instructions", () => {
  const document = { name: "x", text: "erDiagram", truncated: false, recognized: false };
  const messages = [{ role: "user", content: "hi" }];
  const plain = chatRequest("m", document, messages).instructions;
  assert.strictEqual(chatRequest("m", document, messages, "Skills\n<skill>").instructions, `${plain}\n\nSkills\n<skill>`);
  assert.strictEqual(claudePrompt(document, messages, "Skills\n<skill>").system, `${plain}\n\nSkills\n<skill>`);
  assert.strictEqual(claudePrompt(document, messages).system, plain);
});
