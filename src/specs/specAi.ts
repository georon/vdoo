// What the AI sees while the specs tab is open: the interview's steps and questions, where the user is, and the specs as
// JSON. electron/ai-prompt.cjs tells the AI to grill the user and to answer with a ```vdoospecs block, which AiMarkdown
// offers to apply.
import { type StepId, STEPS, stepIndex } from "./questions";
import { type AppSpec, serializeSpec } from "./specModel";

/** The first line the prompt recognizes specs by. */
export const SPECS_MARK = "vdoo app specs";

export function specDocument(spec: AppSpec, step: StepId, name: string) {
  const steps = STEPS.map((s, i) => [`${i + 1}. ${s.title}: ${s.goal}`, ...s.questions.map((q) => `   - ${q}`),
    ...(s.challenge.length ? ["   Push back on:", ...s.challenge.map((c) => `   - ${c}`)] : [])].join("\n")).join("\n");
  const current = STEPS[stepIndex(step)];
  const text = `${SPECS_MARK} (.vdoospecs)\nCurrent step: ${stepIndex(step) + 1}. ${current.title}\n\nInterview steps:\n${steps}\n\nSpecs JSON:\n${serializeSpec(spec)}`;
  return { name, text, truncated: false, recognized: false };
}

/** The question that starts the interview at a step. */
export const grillPrompt = (step: StepId) => {
  const i = stepIndex(step);
  return `Grill me on step ${i + 1}, ${STEPS[i].title}. Ask me one question at a time.`;
};

export const SPEC_SUGGESTIONS = (step: StepId) => [grillPrompt(step), "Grill me from the start: step 1, The app", "Review the specs for gaps and contradictions"];
