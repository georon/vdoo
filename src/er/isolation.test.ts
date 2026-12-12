// The VS Code extension's ER editor must work without Odoo, Electron or AI: walk every module its webview loads at run
// time (type-only imports aside) and check that none comes from those parts of vdoo.
import { describe, expect, it } from "vitest";
import { deserializeDiagram, emptySchema, newTable, serializeDiagram } from "../model";
import { runtimeModules } from "../runtimeModules";

describe("the VS Code ER editor", () => {
  it("loads no Odoo, Electron or AI code", () => {
    const modules = runtimeModules("vscode/er/webview/main.tsx");
    expect(modules).toContain("src/er/ErEditor.tsx");
    expect(modules).toContain("src/Diagram.tsx");
    expect(modules.filter((m) => /^(src\/odoo\/|src\/specs\/|src\/studio\/|electron\/|src\/ai|src\/AiPanel)/.test(m))).toEqual([]);
  });

  it("keeps the rest of a model file, such as an Odoo module's models, as it was", () => {
    const odoo = { name: "Service providers", technicalName: "eb_serv", models: [{ id: "m1", custom: { keep: [1, 2] } }] };
    const text = JSON.stringify({ format: "vdoomodel", version: 1, name: "x", tables: [], relations: [], odoo, other: "kept" }, null, 2) + "\n";
    const { schema, extra } = deserializeDiagram(text);
    expect(extra).toEqual({ odoo, other: "kept" });
    expect(serializeDiagram(schema, extra)).toBe(text);
    const edited = { ...schema, tables: [newTable(schema)] };
    expect(JSON.parse(serializeDiagram(edited, extra)).odoo).toEqual(odoo);
  });

  it("writes a plain diagram without extra keys", () => {
    const text = serializeDiagram(emptySchema("Shop"));
    expect(JSON.parse(text)).toEqual({ format: "vdoomodel", version: 1, name: "Shop", tables: [], relations: [] });
    expect(deserializeDiagram(text).extra).toEqual({});
  });
});
