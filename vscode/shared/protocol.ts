// The messages every vdoo editor's webview and its extension exchange about the text document VS Code holds. Each
// extension adds its own messages to these (see er/webview/protocol.ts).

export type BaseToWebview =
  /** The document's text, at start and after every change to it. `name` is the file name without its extension. */
  | { type: "update"; text: string; name: string }
  /** The answer to a "confirm" message. */
  | { type: "confirmed"; id: number; ok: boolean };

export type BaseFromWebview =
  | { type: "ready" }
  /** The whole new text of the document. */
  | { type: "edit"; text: string }
  /** Asks the person a yes/no question in a VS Code modal (window.confirm does nothing in a webview). */
  | { type: "confirm"; id: number; message: string }
  | { type: "openAsText" }
  /** Saves the document, as File › Save would. */
  | { type: "save" };
