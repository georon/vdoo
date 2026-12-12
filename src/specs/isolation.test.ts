// The VS Code specs extension must work without Electron or AI: walk every module its webview and its extension load at
// run time and check that none comes from those parts of vdoo. (Odoo's model code is fine: it is plain TypeScript.)
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { runtimeModules } from "../runtimeModules";
import { exampleSpecs } from "./exampleSpecs";
import { parseSpec } from "./normalizeSpec";
import { specProblems } from "./buildApp";

const DESKTOP_OR_AI = /^(electron\/|src\/ai|src\/AiPanel|src\/AiMarkdown|src\/specs\/specAi|src\/App\.tsx|src\/LocalOdoo|src\/odoo\/(local|remote|import))/;

describe("the VS Code specs editor", () => {
  it("loads no Electron or AI code in its webview", () => {
    const modules = runtimeModules("vscode/specs/webview/main.tsx");
    expect(modules).toContain("src/specs/SpecsView.tsx");
    expect(modules.filter((m) => DESKTOP_OR_AI.test(m))).toEqual([]);
  });

  it("loads no Electron or AI code in Studio's webview", () => {
    const modules = runtimeModules("vscode/specs/webview/studio.tsx");
    expect(modules).toContain("src/studio/StudioView.tsx");
    expect(modules.filter((m) => DESKTOP_OR_AI.test(m))).toEqual([]);
  });

  it("loads no Electron, AI or React code in the extension itself", () => {
    const modules = runtimeModules("vscode/specs/src/extension.ts");
    expect(modules).toContain("vscode/shared/host.ts");
    expect(modules.filter((m) => DESKTOP_OR_AI.test(m) || m.endsWith(".tsx"))).toEqual([]);
  });

  it("ships the desktop app's example as its sample", () => {
    // Ids are made afresh each time, so the sample is compared without them. To refresh it after the example changes,
    // write serializeSpec(exampleSpecs()) to the file.
    const sample = parseSpec(readFileSync("vscode/specs/samples/example-maintenance.vdoospecs", "utf8"));
    const withoutIds = (value: unknown) => JSON.parse(JSON.stringify(value, (key, v) => (/^(id|.*Id|usedBy|target|link|hints)$/.test(key) ? undefined : v)));
    expect(withoutIds(sample)).toEqual(withoutIds(exampleSpecs()));
    expect(specProblems(sample)).toEqual([]);
  });
});
