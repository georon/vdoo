// Messages between Studio's webview (studio.tsx) and the extension (StudioEditorProvider). Studio edits two files at
// once (the .vdooview it was opened on and the .vdoomodel it names), so it doesn't use the shared text-document sync.
import type { BaseFromWebview } from "../../shared/protocol";

export type StudioToWebview =
  /**
   * Both files' texts: at start, and after undo, redo or revert. `modelText` is null when the .vdoomodel can't be read
   * (`error` says why). The webview's own edits aren't sent back.
   */
  | { type: "state"; viewName: string; viewText: string; modelName: string; modelText: string | null; error?: string }
  | { type: "confirmed"; id: number; ok: boolean }
  /** A command asked for the export; the webview answers with an "export" message. */
  | { type: "exportRequest" };

export type StudioFromWebview =
  | Extract<BaseFromWebview, { type: "ready" | "confirm" | "openAsText" | "save" }>
  /** Studio changed the app: both files' new texts (one undo step). */
  | { type: "edit"; viewText: string; modelText: string }
  /** The generated addon, to write to a folder the person picks. */
  | { type: "export"; name: string; files: { path: string; content: string }[] };
