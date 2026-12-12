import { webviewConfig } from "../shared/vite.mts";

// The specs interview, and Studio for the .vdooview files built from them.
export default webviewConfig(import.meta.dirname, { webview: "webview/main.tsx", studio: "webview/studio.tsx" });
