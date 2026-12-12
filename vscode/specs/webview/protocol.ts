// The specs editor's own messages between the extension (SpecsEditorProvider) and the webview (main.tsx), on top of the
// shared ones in shared/protocol.ts.

export type ToWebview =
  /**
   * A file picked to bring its models into the specs. `path` is relative to the specs file (kept in a link). A .vdooview
   * comes with the .vdoomodel it names, when that could be read; `notes` says what couldn't.
   */
  { type: "bringInFile"; link: boolean; name: string; path: string; text: string; models?: { name: string; text: string }; notes: string[] };

export type FromWebview =
  /** Copy (or link) the models of a .vdoomodel or .vdooview file: the extension asks which, and reads it. */
  | { type: "bringIn"; link: boolean }
  | { type: "notify"; text: string; warning?: boolean }
  /** Build the models and views the specs describe, next to them, and open them in Studio. */
  | { type: "build" };
