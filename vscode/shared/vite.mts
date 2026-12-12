// The two builds every vdoo extension makes, run from the project folder (see the vscode:* scripts in package.json).
import { builtinModules } from "node:module";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/** The extension itself, run by VS Code in Node as CommonJS; `vscode` is provided by VS Code. */
export const hostConfig = (root: string) => defineConfig({
  root,
  build: {
    outDir: "dist",
    emptyOutDir: false,
    target: "node20",
    minify: false,
    lib: { entry: "src/extension.ts", formats: ["cjs"], fileName: () => "extension.cjs" },
    // Node's built-ins must stay external, or vite replaces `fs` and the rest with empty stubs.
    rollupOptions: { external: ["vscode", /^node:/, ...builtinModules] },
  },
});

/**
 * The webview: each editor as one script (`inputs` maps script names to entries; webview.js by default), one stylesheet
 * for all of them, and the chunks they share or load on demand (such as Mermaid's).
 */
export const webviewConfig = (root: string, inputs: Record<string, string> = { webview: "webview/main.tsx" }) => defineConfig({
  root,
  base: "./",
  plugins: [react()],
  build: {
    outDir: "dist/webview",
    emptyOutDir: true,
    target: "es2022",
    cssCodeSplit: false,
    chunkSizeWarningLimit: 3000,
    rollupOptions: {
      input: inputs,
      output: { entryFileNames: "[name].js", chunkFileNames: "chunks/[name]-[hash].js", assetFileNames: "webview[extname]" },
    },
  },
});
