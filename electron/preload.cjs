// Minimal bridge between the vdoo page and the desktop shell.
const { contextBridge, ipcRenderer } = require("electron");

const subscribe = (channel, callback) => {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld("vdooDesktop", {
  pendingFile: () => ipcRenderer.invoke("vdoo:pending-file"),
  save: (request) => ipcRenderer.invoke("vdoo:save", request),
  chooseSavePath: (request) => ipcRenderer.invoke("vdoo:choose-save-path", request),
  /** Reads a .vdoomodel or .vdooview that a document links to, by its path relative to that document. */
  readLinked: (from, ref) => ipcRenderer.invoke("vdoo:read-linked", from, ref),
  /** Asks for .py/.xml files ("files") or an addon folder ("folder") and returns their text. Null when cancelled. */
  importOdoo: (mode) => ipcRenderer.invoke("vdoo:import-odoo", mode),
  openLink: (url) => ipcRenderer.invoke("vdoo:open-link", url),
  close: () => ipcRenderer.invoke("vdoo:close"),
  setTheme: (theme) => ipcRenderer.invoke("vdoo:set-theme", theme),
  onOpenFile: (callback) => subscribe("vdoo:open-file", callback),
  onCloseRequested: (callback) => subscribe("vdoo:close-requested", callback),
  edit: (command) => ipcRenderer.invoke("vdoo:edit", command),
  exportPdf: (request) => ipcRenderer.invoke("vdoo:export-pdf", request),
  /** Writes a generated Odoo addon as a folder where the user picks. Null when cancelled. */
  exportAddon: (request) => ipcRenderer.invoke("vdoo:export-addon", request),
  files: {
    workspace: () => ipcRenderer.invoke("vdoo:files-workspace"),
    chooseFolder: () => ipcRenderer.invoke("vdoo:files-choose-folder"),
    list: (dir) => ipcRenderer.invoke("vdoo:files-list", dir),
    pick: () => ipcRenderer.invoke("vdoo:files-pick"),
    read: (file) => ipcRenderer.invoke("vdoo:files-read", file),
    write: (request) => ipcRenderer.invoke("vdoo:files-write", request),
    defaultDir: () => ipcRenderer.invoke("vdoo:files-default-dir"),
    chooseDefaultDir: () => ipcRenderer.invoke("vdoo:files-choose-default-dir"),
    clearDefaultDir: () => ipcRenderer.invoke("vdoo:files-clear-default-dir"),
  },
  odoo: {
    status: () => ipcRenderer.invoke("vdoo:odoo-status"),
    save: (input) => ipcRenderer.invoke("vdoo:odoo-save", input),
    /** Signs in with the saved URL and user. The password is used for this call only. */
    connect: (password) => ipcRenderer.invoke("vdoo:odoo-connect", password),
  },
  /** Shell commands for an Odoo server on this computer (Settings › Odoo › Local Odoo commands). */
  localOdoo: {
    status: () => ipcRenderer.invoke("vdoo:local-odoo-status"),
    save: (input) => ipcRenderer.invoke("vdoo:local-odoo-save", input),
    run: (action, moduleName, args) => ipcRenderer.invoke("vdoo:local-odoo-run", action, moduleName, args),
  },
  ai: {
    status: () => ipcRenderer.invoke("vdoo:ai-status"),
    signInChatGPT: () => ipcRenderer.invoke("vdoo:ai-chatgpt-signin"),
    signOutChatGPT: () => ipcRenderer.invoke("vdoo:ai-chatgpt-signout"),
    chatgptWelcomeSeen: () => ipcRenderer.invoke("vdoo:ai-chatgpt-welcome-seen"),
    chatgptModels: () => ipcRenderer.invoke("vdoo:ai-chatgpt-models"),
    recheckClaude: () => ipcRenderer.invoke("vdoo:ai-claude-recheck"),
    customEndpoint: (action, input) => ipcRenderer.invoke("vdoo:ai-custom-endpoint", action, input),
    customModels: () => ipcRenderer.invoke("vdoo:ai-custom-models"),
    ask: (request) => ipcRenderer.invoke("vdoo:ai-ask", request),
    cancel: (id) => ipcRenderer.invoke("vdoo:ai-cancel", id),
    /** The skills folder Ask AI reads (Settings › Ask AI): "status", "choose", "clear" or "toggle" ({ id, enabled }). */
    skills: (action, input) => ipcRenderer.invoke("vdoo:ai-skills", action, input),
    /** Called with { id, type: "delta" | "done" | "error", text?, message?, code?, link? } for every answer. */
    onEvent: (callback) => subscribe("vdoo:ai-event", callback),
  },
});
