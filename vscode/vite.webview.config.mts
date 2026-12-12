// The webview: the ER editor as one script, its stylesheet, and the chunks Mermaid loads on demand.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  plugins: [react()],
  build: {
    outDir: "dist/webview",
    emptyOutDir: true,
    target: "es2022",
    cssCodeSplit: false,
    chunkSizeWarningLimit: 3000,
    rollupOptions: {
      input: "webview/main.tsx",
      output: { entryFileNames: "webview.js", chunkFileNames: "chunks/[name]-[hash].js", assetFileNames: "webview[extname]" },
    },
  },
});
