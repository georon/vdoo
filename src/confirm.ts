// Asks the person to confirm something, such as discarding changes. The desktop app uses the browser's dialog; the VS Code
// extension's webview can't show one, so it replaces this with a dialog from VS Code.
let impl: (message: string) => Promise<boolean> = async (message) => window.confirm(message);

export const ask = (message: string) => impl(message);
export const setAsk = (next: (message: string) => Promise<boolean>) => { impl = next; };
