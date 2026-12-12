// For tests: every module of the project that a file loads at run time (type-only imports aside), as paths relative to
// the project folder. The VS Code extensions' tests use it to check that their webviews load no Odoo, Electron or AI code.
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve, relative } from "node:path";

const ROOT = process.cwd(); // vitest runs from the project folder
const IMPORT = /^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\s+from\s+)?["']([^"']+)["']/gm;

/** `entry` is relative to the project folder. Only relative imports are followed; CSS files are listed, not read. */
export function runtimeModules(entry: string) {
  const seen = new Set<string>(), queue = [resolve(ROOT, entry)];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const [, spec] of readFileSync(file, "utf8").matchAll(IMPORT)) {
      if (!spec.startsWith(".")) continue;
      const base = resolve(dirname(file), spec);
      const found = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((p) => existsSync(p) && !p.endsWith("/") && /\.(tsx?|css)$/.test(p));
      if (found && !found.endsWith(".css")) queue.push(found);
    }
  }
  return [...seen].map((f) => relative(ROOT, f));
}
