// The ER editor's own messages between the extension (ErEditorProvider) and the webview (main.tsx), on top of the shared
// ones in shared/protocol.ts.
import type { ExportKind } from "../../../src/er/ErEditor";

export type ToWebview =
  /** A vdoo menu in VS Code asked for an export; the webview answers with an "export" message. */
  | { type: "exportRequest"; kind: ExportKind };

export type FromWebview =
  | { type: "export"; kind: ExportKind; content: string };
