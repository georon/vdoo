# vdoo ER Diagrams

Design database tables and relationships as entity-relationship diagrams, right in VS Code. Diagrams are saved as
`.vdoomodel` files (plain JSON), so they diff, merge and review like any other source file.

Source code, issues and the vdoo desktop app: [github.com/georon/vdoo](https://github.com/georon/vdoo).

## Features

- **Visual editor for `.vdoomodel` files.** Tables, columns (type, primary key, unique, nullable, comment) and
  relationships with cardinality and foreign-key columns. Click a table or a line in the diagram to edit it.
- **Mermaid in, Mermaid out.** The Mermaid tab shows the diagram as `erDiagram` text. Paste or edit Mermaid there and
  choose Apply to redraw.
- **Export** to Mermaid (`.mmd`), SQL `CREATE TABLE` statements (`.sql`) or an SVG image.
- **Works like a text file.** Save, Undo/Redo, Revert, hot exit and source control are VS Code's own. Use the `{}` button
  in the editor title to see the JSON, and the diagram button to switch back.
- Follows your VS Code colour theme, light or dark.

## Getting started

To see it straight away, press **Ctrl+Alt+Shift+D** (**Cmd+Alt+Shift+D** on macOS). This opens the sample diagram that
comes with the extension: a small shop with customers, addresses, orders, products and order items. You get your own
copy, so change it as you like: the shortcut opens a fresh copy each time, unless the copy is still open (then it just
switches to it). To keep your changes, use **File › Save As…** to save it somewhere of your own.

To start your own, run **vdoo: New ER Diagram** from the Command Palette, or open any `.vdoomodel` file. Choose
**+ Table** to add a table and **+ Relationship** to link two.

## Where to find vdoo

VS Code doesn't let extensions add menus to its main menu bar, so vdoo is in these places:

- **The vdoo panel.** Click the vdoo icon in the Activity Bar (the bar on the far left). Its **Actions** are New ER
  Diagram, Open the Sample and Open a Diagram File…. Below them, **Diagrams in this workspace** lists every `.vdoomodel`
  file; click one to open it.
- **The vdoo menu of an open diagram.** In the editor's title bar, top right. It has the same actions plus Export as
  Mermaid, SQL or SVG, and Show the File as JSON.
- **vdoo in the status bar.** Bottom left. Click it for a quick list of every vdoo command. The export commands are
  included when a diagram is showing.
- **File › New File… › ER Diagram** starts a new diagram.
- **Right-click a `.vdoomodel` file** in the Explorer to open it as an ER diagram or as JSON.
- **The Command Palette** (Ctrl+Shift+P): type `vdoo`.

## Keyboard shortcuts

| Shortcut | Command |
| --- | --- |
| **Ctrl+Alt+Shift+D** (macOS: **Cmd+Alt+Shift+D**) | vdoo: Open the Sample ER Diagram |
| **Ctrl+S** | Save the diagram |
| **Ctrl+Z** / **Ctrl+Shift+Z** | Undo / redo the last change to the diagram |
| **Ctrl+Enter** in the Mermaid tab | Apply the Mermaid text to the diagram |
| **Ctrl+mouse wheel** over the diagram | Zoom |

To change the sample shortcut, open **File › Preferences › Keyboard Shortcuts** and search for `vdoo`.

## Odoo models

The vdoo desktop app also designs Odoo modules. Their `.vdoomodel` files open here as a read-only diagram, because the
tables are drawn from the Odoo models. The extension never changes the Odoo part of a file.

## Source code and feedback

The extension is part of vdoo, which is open source (MIT): [github.com/georon/vdoo](https://github.com/georon/vdoo). Report a bug or ask for a
feature in its [issues](https://github.com/georon/vdoo/issues). The extension's own code is in the
[`vscode/`](https://github.com/georon/vdoo/tree/main/vscode) folder.
