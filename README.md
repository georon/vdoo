# vdoo

A desktop app for designing Odoo apps. Its main job is to write and edit an Odoo app's specs, then build from them the
app's ER diagram and an installable Odoo module. Next to that it is a schema and ER diagram editor, with AI (Claude,
ChatGPT, or any OpenAI-compatible endpoint) to review or change the design. It also has a small tabbed editor for the
text, Markdown and HTML files that sit next to the model.

Repository: [github.com/georon/vdoo](https://github.com/georon/vdoo). Bugs and ideas go to its [issues](https://github.com/georon/vdoo/issues).

## Odoo app specs and modules

- **Specs:** **Studio › New views, step by step** walks you through an app's specs in twelve steps of questions
  (entities and fields, which are Odoo's own models, lookups, master-detail lines, statuses, roles and access, field
  access, screens), with an AI that can grill you on them. Specs are saved as `.vdoospecs`. They can copy or link the models of existing `.vdoomodel` and
  `.vdooview` files, and a build reads linked files again. The same interview is a Claude Code skill,
  [grill-odoo-specs](.claude/skills/grill-odoo-specs/SKILL.md), that writes the `.vdoospecs` file from a chat.
- **From specs to diagram and module:** **Build the views in Studio** turns the specs into the app's models, shown as
  an ER diagram, and its views, actions and menus. Like an addon, they are kept as a `.vdoomodel` (the models, as in
  `models/*.py`) and a `.vdooview` (views, actions and menus, as in `views/*.xml`) that links to it.
- **Roles and access:** roles are Odoo user groups, the module's own or Odoo's. Each role gets create, read, update and
  delete rights on every model, on all records or only the ones its users created. **Field access** limits single
  fields: a role may be kept from seeing a field, or see it read-only. By default a role that may read or update a model
  sees and changes all its fields; the specs step shows one entity at a time and stores only the limits. The module
  hides such a field, shows it read-only, refuses the change on the server, and shows the status buttons only to the
  roles that may change the status. Settings administrators always may.
- **Studio:** designs the Odoo module (models, fields, views, menus, roles and access) and exports it as an installable addon.
  **File › Import an Odoo addon folder** (or single `.py` and `.xml` files) brings existing Odoo code into Studio, with
  a report of anything it can't design. Its groups, access rights, record rules and field `groups=` come in as roles and
  access, and keep their XML ids.
- **Odoo source from vdoo files:** the [vdoo-to-odoo](.claude/skills/vdoo-to-odoo/SKILL.md) skill creates or updates an
  addon's source from `.vdooview`, `.vdoomodel` and `.vdoospecs` files with vdoo's own generator, merging with code
  written by hand. **Settings › Ask AI › Skills folder** gives Ask AI the same skills as Claude Code, with every provider.

## Schema and ER diagrams

- **Diagram:** the model is drawn with Mermaid's `erDiagram`. Click a table to edit its columns, or click a
  relationship line or its label to edit the relationship. Ctrl+scroll or the zoom buttons zoom; **Fit** shows the
  whole diagram, and an opened model that is larger than the window starts fitted. View › Column comments in
  diagram hides the comments in the drawing (they stay in the model), which makes big diagrams much narrower.
- **Table editor:** every column with its data type, primary key (PK), foreign key (FK, with the column it
  references), nullability, uniqueness and comment. Reorder, add or remove columns.
- **Relationship editor:** parent and child tables, cardinality on each side, identifying or not, label, and the
  foreign key column pairs. It can create the FK column for you.
- **Mermaid tab:** the model as Mermaid text. Edit it or paste a diagram and choose Apply. Mermaid has no syntax for
  which column a foreign key uses, so vdoo keeps the keys a relationship already had, reads a label that names the
  FK column (`partner_invoice_id`), and otherwise matches names such as `customer_id`, or `order_id` for `sale_order`.
- **Ask AI:** the assistant sees the current model. When it proposes changes, choose **Apply to diagram**; Ctrl+Z
  undoes it.
- **Files:** models are saved as `.vdoomodel` (JSON; older `.vdoo` files still open). Open `.mmd` Mermaid files too. Export Mermaid, SQL (`CREATE TABLE`
  with keys) or an SVG image. File › Export as PDF (Ctrl+P) saves the active file tab as a PDF: Markdown rendered,
  rich text formatted, plain text as is. Images from the web or from file paths are not included in the PDF.
- **Odoo diagrams:** [odoo_native_tables/](odoo_native_tables/README.md) has ER diagrams of the main Odoo 19 apps,
  generated from the Odoo source.

## Build and run

Needs Node.js 22 or later.

```
npm install --legacy-peer-deps
node node_modules/electron/install.js   # only if Electron's download was skipped
npm run app                             # build, then start the desktop app
```

`npm start` starts it again without rebuilding. `npm run dev` serves the editor in a browser (no AI there).
To build installers for this computer's platform: `npm run dist:win`, `npm run dist:mac` or `npm run dist:linux`.

## VS Code extensions

`vscode/` holds two VS Code extensions, each installed on its own, and the code they share:

| Folder | Extension | Opens |
|---|---|---|
| `vscode/er/` | vdoo ER Diagrams (`vdoo-er`) | `.vdoomodel` files in the ER diagram editor (`src/er/`), without Odoo, Electron or AI |
| `vscode/specs/` | vdoo Odoo Apps (`vdoo-specs`) | `.vdoospecs` files in the specs interview (`src/specs/SpecsView.tsx`), and `.vdooview` files in Studio (`src/studio/`), which builds from the specs and exports the addon; without Electron or AI |
| `vscode/shared/` | — | the document sync between VS Code and a webview, theme, confirm dialogs, vite configs |

Tests (`src/er/isolation.test.ts`, `src/specs/isolation.test.ts`) fail if an extension starts loading code it mustn't.

```
npm run vscode:build     # type-check, then bundle each extension into vscode/<name>/dist
npm run vscode:package   # ...and make vscode/er/vdoo-er.vsix and vscode/specs/vdoo-specs.vsix
code --install-extension vscode/er/vdoo-er.vsix
code --install-extension vscode/specs/vdoo-specs.vsix
```

`vscode:er:build`, `vscode:specs:build`, `vscode:er:package` and `vscode:specs:package` do one of them. To debug one,
open this folder in VS Code and run **Run the ER diagram extension** or **Run the specs extension** (F5). VS Code owns
the document, so Save, Undo and Redo, and source control work as they do for text. Model files with Odoo models open
read-only, and their `odoo` part is never changed. "Grill me" stays in the desktop app.

To add another editor, copy `vscode/specs/`'s shape: a `package.json`, a provider that calls `hostTextDocument`
(`shared/host.ts`), and a webview that calls `useTextDocument` (`shared/bridge.ts`).

## AI providers

Choose one under **Settings**. Claude is the default and uses your Claude subscription through Claude Code: either a
standalone Claude Code install or the copy inside Claude for Windows, signed in once. Credentials stay in Claude Code;
vdoo runs it with every tool disabled. ChatGPT uses "Sign in with ChatGPT"; a custom endpoint takes a base URL, an
optional key (stored with the OS credential store) and a model.

## Odoo connection

**Settings › Odoo** holds the Odoo URL, the admin user (`admin` unless you change it) and, optionally, the database
(left empty, vdoo uses the server's only database). **Test connection** asks for the password and signs in. The
password is never saved: vdoo asks for it each time it connects and uses it for that sign-in only. Addresses must use
https, except on this computer or your local network, where vdoo asks before the first connection.

## Odoo menu: local server and pushing to a remote one

The **Odoo** menu runs your own shell commands, set in **Settings › Local Odoo commands**: **Start local Odoo**,
**Stop local Odoo**, **Install a module…**, **Update a module…** and **Push a module to the remote server…**. The
install, update and push commands take the module name as `{module}` or `$1`, for example
`bash installModule.sh $1` or `bash pushToServer.sh $1`; other `$1`, `$2` … values are asked for each time. vdoo asks
you to approve new commands before saving them, passes values as arguments rather than as shell text, and shows each
command's output. This needs the desktop app.

## Tests

```
npm test            # model, Mermaid, SQL, text-editing and PDF tests, Studio, specs and the Odoo diagrams; Claude Code lookup, file access, Odoo connection and local Odoo command tests
npm run build && npm run smoke              # drives the built app in a hidden window
VDOO_SMOKE_AI=1 npm run smoke               # also asks your AI provider to change the model
```

On Windows, run the tests from a path with a capital drive letter (`C:\projects\vdoo`, as PowerShell and cmd do).
Vitest can't find its runner when the path starts with `c:` (lowercase), as it does in Git Bash.

## Text, rich text and Markdown files

- **Menu bar and toolbar:** File, Edit, Model, Studio, Odoo, Mode and View menus across the top, with a toolbar of
  the common commands below it. The toolbar follows the active tab: diagram tools on the Model tab, the mode switch on
  a file tab.
- **Files pane:** File › Open folder shows the folder as a tree in the left pane (the **Files** tab, next to Tables
  and Mermaid). Sub-folders load when opened. The folder is reopened the next time vdoo starts.
- **Tabs:** every file opens in its own tab; a • marks unsaved changes. The first tab is always the Model tab.
  `.vdoomodel`, `.mmd` and `.mermaid` files open there, `.vdooview` files in Studio's tabs, and everything else gets a
  file tab.
- **Three modes per file tab,** from the Mode menu or the toolbar:
  - **Text:** plain text.
  - **Rich text:** WYSIWYG with a formatting bar (bold, italic, underline, strikethrough, font size, lists,
    alignment, clear formatting). Saved as HTML.
  - **Markdown:** source on the left and a live preview on the right, with a bar that inserts Markdown (headings,
    lists, task lists, quote, link, image, code block, table, rule).
- **Mode follows the file:** `.md` and `.markdown` open as Markdown, `.html` and `.htm` as rich text, anything else
  as text. Switching mode never changes the content, only how it is shown.

| Action | Shortcut |
|---|---|
| New file / New model | Ctrl+N / Ctrl+Shift+N |
| Open file / Open folder | Ctrl+O / Ctrl+Shift+O |
| Save / Save as (the active tab) | Ctrl+S / Ctrl+Shift+S |
| Close tab | Ctrl+W |
| Text / Rich text / Markdown mode | Ctrl+Alt+T / Ctrl+Alt+R / Ctrl+Alt+M |
| Show or hide the sidebar | Ctrl+Shift+B |
| Find in the file (Enter: next match, Shift+Enter: previous) | Ctrl+F |
| Bold / Italic / Link (Markdown) | Ctrl+B / Ctrl+I / Ctrl+K |

Things to know: the page can only read and write inside the folder you opened and the files you picked in a dialog.
Files over 10 MB and binary files are not opened. HTML is sanitized before it is shown, and an HTML file edited as
rich text is saved as the edited body only (its `<head>`, scripts and styles are dropped). The Markdown preview does
not render raw HTML and does not load images from the network.

## Credits

The folder pane, file tabs and the text, rich text and Markdown editors come from Dexed.

The desktop shell and the AI providers (`electron/ai.cjs`, `custom-endpoint.cjs`, `chat-completions.cjs`,
`claude-path.cjs`, `network.cjs`) and the custom endpoint settings come from
[Folio](https://github.com/Forward-Future/folio) (MIT).
