# vdoo ER Diagrams

Design database tables and relationships as entity-relationship diagrams, right in VS Code. Diagrams are saved as
`.vdoomodel` files (plain JSON), so they diff, merge and review like any other source file.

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

Run **vdoo: New ER Diagram** from the Command Palette, or open any `.vdoomodel` file. Choose **+ Table** to add a table and
**+ Relationship** to link two. In the sidebar's Tables tab, **Open an example** loads a small shop schema.

## Odoo models

The vdoo desktop app also designs Odoo modules. Their `.vdoomodel` files open here as a read-only diagram, because the
tables are drawn from the Odoo models. The extension never changes the Odoo part of a file.
