# vdoo Odoo Apps

Plan an Odoo app before you build it. `.vdoospecs` files open as a step-by-step interview: the app, its users and
roles, which of Odoo's own models it uses, its main entities and their fields, lookups, supporting entities, master and
detail lines, statuses, access per role and per field, and its screens. Each step lists the questions to answer and
what to push back on, and the last step reviews it all.

The file stays a plain JSON text file: Save, Undo and Redo, hot exit and source control work as they do for any file.

## Use

- **File › New File… › Odoo App Specs**, or **vdoo: New Odoo App Specs** in the Command Palette: it asks where to save
  the new file, then opens it at the first step.
- **vdoo: Open the Example App Specs** opens a worked example (an equipment maintenance app).
- Open any `.vdoospecs` file. The `{}` button in the editor title shows the JSON; **Show as App Specs** switches back.

## Build, design the views, export the addon

- **Build the views in Studio** (in the specs' last step, or at the top) writes the app as two files next to the specs:
  `<specs>.vdoomodel` (its models) and `<specs>.vdooview` (its views, actions and menus), then opens the views in
  **Studio**. Linked files are read again first. Building again replaces both files (it asks first).
- **Studio** opens any `.vdooview`, with the models of the `.vdoomodel` it names: forms, lists, kanban, calendar, pivot,
  graph and search views, menus, roles and field access. A change can touch both files; Save writes both, and Undo/Redo
  treat them as one.
- **Export addon…** (in Studio, or **vdoo: Export Odoo Addon…**) writes the generated Odoo module as a folder inside a
  folder you pick. Picking the addon folder itself updates it; files already there are written over, others are left.

Having the AI interview you ("Grill me") is in the vdoo desktop app, which opens the same files.
