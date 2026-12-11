interface SchemaFile { path: string; name: string; text: string }

interface VdooDesktop {
  pendingFile(): Promise<SchemaFile | null>;
  /** Saves to `file` when given (and of that kind), else asks where. `confirmReplace` asks before replacing a file that is there. */
  save(request: { text: string; file?: string | null; suggestedName: string; kind: SaveKind; confirmReplace?: boolean }): Promise<{ path: string; name: string } | null>;
  /** Asks where to save a new model or view file without writing it. Null when cancelled. */
  chooseSavePath(request: { kind: "vdoomodel" | "vdooview" | "vdoospecs"; suggestedName: string }): Promise<string | null>;
  readLinked(from: string, ref: string): Promise<SchemaFile | { error: string; missing?: boolean; path?: string; name?: string }>;
  importOdoo(mode: "files" | "folder"): Promise<{ name: string; files: { path: string; text: string }[] } | null>;
  openLink(url: string): Promise<void>;
  close(): Promise<void>;
  /** View › Theme: the window frame and native controls follow it (Electron's nativeTheme). */
  setTheme(theme: "system" | "light" | "dark"): Promise<void>;
  onOpenFile(callback: (file: SchemaFile) => void): () => void;
  onCloseRequested(callback: () => void): () => void;
  /** Runs an Edit menu command on whatever has the focus. */
  edit(command: EditCommand): Promise<void>;
  /** Renders a self-contained HTML page to PDF and saves it where the user picks. Null when the dialog is cancelled. */
  exportPdf(request: { html: string; suggestedName: string }): Promise<{ path: string; name: string } | null>;
  /** Writes a generated Odoo addon as the folder `name` inside a directory the user picks. Null when cancelled. */
  exportAddon(request: { name: string; files: { path: string; content: string }[] }): Promise<{ path: string; count: number } | null>;
  files: VdooFiles;
  ai: VdooAi;
  odoo: VdooOdoo;
  localOdoo: VdooLocalOdoo;
}

type SaveKind = "vdoomodel" | "vdooview" | "vdoospecs" | "mermaid" | "sql" | "svg";

type EditCommand = "undo" | "redo" | "cut" | "copy" | "paste" | "selectAll";

interface DirEntry { name: string; path: string; isDir: boolean }

/** Only folders and files the user picked in a dialog can be listed, read or written. */
interface VdooFiles {
  /** The folder that was open last time, if it still exists. */
  workspace(): Promise<string | null>;
  chooseFolder(): Promise<string | null>;
  list(dir: string): Promise<DirEntry[]>;
  /** Shows the Open dialog; returns the chosen paths (none when cancelled). */
  pick(): Promise<string[]>;
  read(file: string): Promise<SchemaFile | { error: string }>;
  /** Saves to `file`, or asks where when there is none. Null when the dialog is cancelled. */
  write(request: { text: string; file?: string | null; suggestedName: string }): Promise<{ path: string; name: string } | null>;
  /** Where the Open and Save dialogs start (Settings › Default directory), or null when not set. */
  defaultDir(): Promise<string | null>;
  /** Asks for the default directory; returns the one now in effect (unchanged when cancelled). */
  chooseDefaultDir(): Promise<string | null>;
  clearDefaultDir(): Promise<null>;
}

interface AiStatus {
  custom: CustomEndpointStatus;
  chatgpt: { connected: boolean; email: string; name: string; welcomeSeen: boolean; encrypted: boolean };
  claude: { installed: boolean; loggedIn: boolean; version?: string; subscription?: boolean; authMethod?: string };
}

interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

interface AiEvent {
  id: string;
  type: "delta" | "done" | "error";
  text?: string;
  message?: string;
  code?: string;
  link?: string;
}

interface VdooAi {
  status(): Promise<AiStatus>;
  signInChatGPT(): Promise<{ ok: boolean; status?: AiStatus["chatgpt"]; error?: string }>;
  signOutChatGPT(): Promise<AiStatus["chatgpt"]>;
  chatgptWelcomeSeen(): Promise<boolean>;
  chatgptModels(): Promise<{ ok: boolean; models?: { id: string; name: string }[]; error?: string; code?: string }>;
  recheckClaude(): Promise<AiStatus["claude"]>;
  customEndpoint(action: "save" | "check" | "remove", input?: { baseUrl: string; key: string }): Promise<{ ok: boolean; status?: CustomEndpointStatus; error?: string }>;
  customModels(): Promise<{ ok: boolean; models?: ProviderModel[]; error?: string }>;
  ask(request: { id: string; provider: "chatgpt" | "claude" | "custom"; model: string; document: { name: string; text: string; truncated: boolean; recognized: boolean };
    messages: AiMessage[] }): Promise<boolean>;
  cancel(id: string): Promise<boolean>;
  skills(action: "status" | "choose" | "clear" | "toggle", input?: { id: string; enabled: boolean }): Promise<AiSkillsStatus>;
  onEvent(callback: (event: AiEvent) => void): () => void;
}

interface AiSkill { id: string; name: string; description: string; chars: number; enabled: boolean; note: string }
/** `dir` is the folder picked; `root` the folder the skills were found in (it may be its .claude/skills). */
interface AiSkillsStatus { dir: string | null; root: string | null; error: string; skills: AiSkill[] }

interface ProviderModel { id: string; name: string; contextLength: number | null }

interface CustomEndpointStatus { configured: boolean; baseUrl: string; hasKey: boolean }

interface OdooStatus { configured: boolean; url: string; user: string; database: string }

/** What the server reported after a sign-in. */
interface OdooConnection { version: string; database: string; user: string; login: string; uid: number; isAdmin: boolean }

interface VdooOdoo {
  status(): Promise<OdooStatus>;
  /** An empty user means admin; an empty database means the server's only one. */
  save(input: { url: string; user: string; database: string }): Promise<{ ok: boolean; status?: OdooStatus; error?: string }>;
  /** Signs in with the saved URL and user. The password is used for this call and not kept. */
  connect(password: string): Promise<{ ok: boolean; connection?: OdooConnection; error?: string }>;
}

type LocalOdooAction = "start" | "stop" | "install" | "update" | "push";

/**
 * The saved commands; `install`, `update` and `push` (send a module to a remote server) hold {module} (or $1) where the
 * module name goes. An empty cwd means the home folder.
 */
interface LocalOdooCommands { start: string; stop: string; install: string; update: string; push: string; cwd: string }

/** Which command is running, and the $N parameters each command asks for (e.g. ["$1", "$2"]). */
interface LocalOdooStatus extends LocalOdooCommands { running: LocalOdooAction | null; params: Record<LocalOdooAction, string[]> }

interface LocalOdooRun {
  ok: boolean; error?: string; needsSetup?: boolean; code?: number | null; stillRunning?: boolean; output?: string; command?: string;
  /** Install or update: the ERROR and CRITICAL lines, and exceptions, in Odoo's output. */
  errors?: string[];
  /** Install or update ended at once with no output: the command most likely runs Odoo in the background, so the result is unknown. */
  unseen?: boolean;
}

interface VdooLocalOdoo {
  status(): Promise<LocalOdooStatus>;
  /** New or changed commands are shown in a native dialog and saved only if the person approves them. */
  save(input: LocalOdooCommands): Promise<{ ok: boolean; status?: LocalOdooStatus; error?: string }>;
  /** Runs a saved command with `args` for its $N parameters; resolves when it exits (or, if it keeps going, after a while) with the end of its output. */
  run(action: LocalOdooAction, moduleName?: string, args?: string[]): Promise<LocalOdooRun>;
}

interface Window {
  vdooDesktop?: VdooDesktop;
}
