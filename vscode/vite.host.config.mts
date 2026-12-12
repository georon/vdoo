// The extension itself, run by VS Code in Node as CommonJS; `vscode` is provided by VS Code.
import { builtinModules } from "node:module";
import { defineConfig } from "vite";

export default defineConfig({
  root: import.meta.dirname,
  build: {
    outDir: "dist",
    emptyOutDir: false,
    target: "node20",
    minify: false,
    lib: { entry: "src/extension.ts", formats: ["cjs"], fileName: () => "extension.cjs" },
    rollupOptions: { external: ["vscode", /^node:/, ...builtinModules] },
  },
});
