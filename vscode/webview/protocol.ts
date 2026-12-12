// Messages between the extension (ErEditorProvider) and the webview (main.tsx).
import type { ExportKind } from "../../src/er/ErEditor";

export type ToWebview =
  /** The document's text, at start and after every change to it. `name` is the file name without its extension. */
  | { type: "update"; text: string; name: string }
  | { type: "confirmed"; id: number; ok: boolean };

export type FromWebview =
  | { type: "ready" }
  /** The whole new text of the document. */
  | { type: "edit"; text: string }
  | { type: "export"; kind: ExportKind; content: string }
  | { type: "confirm"; id: number; message: string }
  | { type: "openAsText" };
