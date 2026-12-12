// The webview side of a vdoo editor: talks to the extension (shared/host.ts) about the document VS Code holds, follows
// VS Code's theme, and has VS Code ask the editors' confirm questions.
import { useCallback, useEffect, useRef } from "react";
import { setAsk } from "../../src/confirm";
import { applyTheme } from "../../src/theme";
import type { BaseFromWebview, BaseToWebview } from "./protocol";

// acquireVsCodeApi may be called only once per webview.
const api = acquireVsCodeApi<unknown>();

/** Sends a message to the extension. */
export const send = <From extends { type: string } = never>(message: BaseFromWebview | From) => api.postMessage(message);

/** The webview's own state, kept by VS Code while the editor is hidden or VS Code restarts. */
export const getState = <State>() => api.getState() as State | undefined;
export const setState = <State>(state: State) => api.setState(state);

// window.confirm does nothing in a webview, so the editors' questions (src/confirm.ts) are asked by VS Code.
let asked = 0;
const answers = new Map<number, (ok: boolean) => void>();
setAsk((message) => new Promise((resolve) => { const id = ++asked; answers.set(id, resolve); send({ type: "confirm", id, message }); }));
window.addEventListener("message", (event: MessageEvent<BaseToWebview>) => {
  const message = event.data;
  if (message?.type === "confirmed") { answers.get(message.id)?.(message.ok); answers.delete(message.id); }
});

// VS Code marks its theme on <body>; the editors' CSS (and Mermaid's colours) follow <html data-theme>.
const followTheme = () => {
  const c = document.body.classList;
  applyTheme(c.contains("vscode-dark") || (c.contains("vscode-high-contrast") && !c.contains("vscode-high-contrast-light")) ? "dark" : "light", false);
};
followTheme();
new MutationObserver(followTheme).observe(document.body, { attributes: true, attributeFilter: ["class"] });

/**
 * Receives the document's text: `onText` is called at start and whenever the document changes, except for changes this
 * webview made itself (the editor shows those already). Returns `edit`, which sends a new text for the whole document.
 * `onOther` gets the extension's own messages.
 */
export function useTextDocument<To extends { type: string } = never>(onText: (text: string, name: string) => void, onOther?: (message: To) => void) {
  // Texts sent to VS Code that haven't come back yet.
  const pending = useRef<string[]>([]);
  const handlers = useRef({ onText, onOther });
  handlers.current = { onText, onOther };

  useEffect(() => {
    const receive = (event: MessageEvent<BaseToWebview | To>) => {
      const message = event.data as BaseToWebview;
      if (message.type === "confirmed") return; // answered above
      if (message.type !== "update") { handlers.current.onOther?.(event.data as To); return; }
      const at = pending.current.indexOf(message.text);
      if (at >= 0) { pending.current.splice(0, at + 1); return; }
      pending.current = [];
      handlers.current.onText(message.text, message.name);
    };
    window.addEventListener("message", receive);
    send({ type: "ready" });
    return () => window.removeEventListener("message", receive);
  }, []);

  return useCallback((text: string) => { pending.current.push(text); send({ type: "edit", text }); }, []);
}

/** Why an error is shown: a JSON syntax error, or what the reader threw. */
export const errorMessage = (e: unknown) =>
  e instanceof SyntaxError ? `The file isn't valid JSON: ${e.message}` : e instanceof Error ? e.message : String(e);
