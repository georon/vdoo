# vdoo User Guide

vdoo is a desktop app with three tools in one window: a text editor, a model editor (ER diagrams), and an Odoo
designer (Studio) for models and views. An AI assistant works alongside all three. This guide covers what each tool does and where to find its
controls: a menu item, a toolbar button, a tab, or a link.

vdoo is open source; its code and issue tracker are at [github.com/georon/vdoo](https://github.com/georon/vdoo).

In this guide, **Menu › Item** means "open the menu, then choose the item", and **bold** names the button or link to
click.

## Contents

1. [Text editor](#1-text-editor): plain text, rich text and Markdown files
2. [Model editor](#2-model-editor): tables, relationships and the ER diagram
3. [Odoo designer (Studio)](#3-odoo-designer-studio): specs step by step, models, fields, views (form, list, kanban, calendar, pivot, graph, search), menus, importing Odoo code, addon export
4. [Ask AI](#4-ask-ai): an assistant that reviews and designs models
5. [Files and folders](#5-files-and-folders): opening, saving, the Files pane and file types
6. [Settings](#6-settings): theme, AI provider, default folder and Odoo connection
7. [Keyboard shortcuts](#7-keyboard-shortcuts)

### The window at a glance

| Area | Where | What it holds |
|---|---|---|
| Menu bar | Top | **File**, **Edit**, **Model**, **Studio**, **Odoo**, **Mode** and **View** menus |
| Toolbar | Under the menu bar | Common commands. It changes with the active tab. |
| Sidebar | Left | Three tabs: **Files** (folder tree), **Tables** (outline of the model) and **Mermaid** (diagram source). **View › Sidebar** or **Ctrl+Shift+B** shows or hides it. |
| Tabs | Above the work area | The Model tab (◈), the **Studio:** (◧) and **Diagram:** tabs while Odoo views are open, then one tab per text file. A **•** marks unsaved changes. |
| Ask AI panel | Right | The AI assistant. Show or hide it with the **Ask AI** toolbar button or **View › Ask AI**. |
| Theme | **View** menu, or **Settings › Appearance** | **System theme** follows your computer's light or dark setting; **Light theme** and **Dark theme** fix it. vdoo remembers the choice. |
| Status bar | Bottom | Table and relationship counts and any problems for the model or the Odoo module, or the editor mode and file path for a text file. |

---

## 1. Text editor

Every file that isn't a model, views or specs (for example `.txt`, `.md` or `.html`) opens in its own tab in the text
editor. You can have as many open as you like.

### Creating, opening and closing files

| To… | Use |
|---|---|
| Create a new file | **File › New file**, the **New file** button, or **Ctrl+N** |
| Open files | **File › Open file…**, the **Open** button, or **Ctrl+O** (you can pick several) |
| Open a file from a folder | Click it in the sidebar's **Files** tab (see [Files and folders](#5-files-and-folders)) |
| Save / Save as | **File › Save** / **File › Save as…**, the **Save** button, or **Ctrl+S** / **Ctrl+Shift+S** |
| Close the tab | The **×** on the tab, a middle-click on the tab, **File › Close tab**, or **Ctrl+W**. vdoo asks first if there are unsaved changes. |

### The three modes

Each file tab shows its content in one of three modes. Switching modes changes only how the content is shown, never
the content itself. vdoo picks the mode from the file's extension: `.md` and `.markdown` open as Markdown, `.html`
and `.htm` as rich text, and anything else as text.

| Mode | What you get | How to switch |
|---|---|---|
| **Text** | Plain text | **Mode › Text**, the **Text** toolbar button, or **Ctrl+Alt+T** |
| **Rich text** | A formatted editor (what you see is what you get). Saved as HTML. | **Mode › Rich text**, the **Rich text** button, or **Ctrl+Alt+R** |
| **Markdown** | Markdown source on the left and a live preview on the right | **Mode › Markdown**, the **Markdown** button, or **Ctrl+Alt+M** |

### Formatting bars

**Rich text mode** has a formatting bar above the text:

- **B**, **I**, **U** and **S**: bold, italic, underline and strikethrough (Ctrl+B, Ctrl+I, Ctrl+U)
- **A+** and **A−**: bigger and smaller font
- **• List** and **1. List**: bullet and numbered lists
- **Left**, **Center** and **Right**: alignment
- **↶** and **↷**: undo and redo. **Clear** removes formatting.

**Markdown mode** has a bar that inserts Markdown at the cursor or around the selected text:

- **B**, **I**, **S** and **</>**: bold, italic, strikethrough and inline code
- **H1**, **H2** and **H3**: headings
- **• List**, **1. List**, **☑ Task** and **❝ Quote**: lists, task lists and quotes
- **Link** (Ctrl+K), **Image**, **{ }** (code block), **Table** and **―** (horizontal rule)
- **↶** and **↷**: undo and redo

### Find, zoom and PDF

| Feature | How to use it |
|---|---|
| **Find** | **Edit › Find…** or **Ctrl+F** opens a find box. **Enter** goes to the next match, **Shift+Enter** to the previous one, and **Esc** closes it. Find works in text, rich text and Markdown modes. |
| **Zoom the text** | The **−**, **100%** and **+** buttons in the toolbar. Click the percentage to reset it. The zoom applies to every file tab. |
| **Export as PDF** | **File › Export as PDF…**, the **Export PDF** toolbar button, or **Ctrl+P**. The PDF shows the file as it looks in its mode: Markdown rendered, rich text formatted, plain text as is. Images from the web or from file paths aren't included. |
| **Cut, copy, paste, select all** | The **Edit** menu, or the usual Ctrl+X, Ctrl+C, Ctrl+V and Ctrl+A |

> **Good to know:** HTML is cleaned before it's shown. When you save an HTML file edited as rich text, only the edited
> body is kept; its `<head>`, scripts and styles are dropped. The Markdown preview doesn't render raw HTML or load
> images from the web.

---

## 2. Model editor

The model editor designs a database: tables, columns, keys and relationships, drawn as an ER (entity-relationship)
diagram. It always occupies the **first tab** (◈ **Model**). Models are saved as **`.vdoomodel`** files. (Older
`.vdoo` files still open; Save stores them as `.vdoomodel`.) A `.vdoomodel` that holds Odoo models opens in Studio
instead (see the next section).

### Starting a model

| To… | Use |
|---|---|
| Start a new, empty model | **File › New model** or **Ctrl+Shift+N** |
| Open a model | **File › Open file…** and pick a `.vdoomodel` (or older `.vdoo`), `.mmd` or `.mermaid` file, or click one in the **Files** tab |
| Try an example | The **Open an example** link in the sidebar's **Tables** tab (shown while the model is empty) |
| Have AI design one | Ask in the **Ask AI** panel, for example "Design a model for a library", then click **Apply to diagram** |
| Close the model | The **×** on the Model tab. This leaves an empty model, because the first tab is always the Model tab. |

### Tables

| To… | Use |
|---|---|
| Add a table | The **+ Table** toolbar button or **Model › Add table** |
| Edit a table | Click the table in the diagram, or click it in the sidebar's **Tables** tab |

The **table editor** opens as a dialog with:

- **Name**, **Description** (what one row represents) and a **Highlight** colour for the table in the diagram.
- A row for each column, with these settings:
  - **PK** (primary key)
  - **Column** name
  - **Data type**
  - **Null** (whether the column allows NULL)
  - **Unique**
  - **Foreign key** (the column it references)
  - **Comment**
- **↑** and **↓** to reorder columns, **×** to remove one, and **+ Add column** to add one.
- **Referenced by**: the relationships that point at this table. Click one to edit it.
- **Save** (or **Ctrl+Enter**), **Cancel**, and **Delete table**, which asks you to confirm and also removes the table's relationships.

### Relationships

| To… | Use |
|---|---|
| Add a relationship | The **+ Relationship** toolbar button or **Model › Add relationship** |
| Edit a relationship | Click its line or its label in the diagram, or click it in the sidebar's **Tables** tab |

The **relationship editor** has these settings:

- **Referenced table (parent)** and **Referencing table (child)**, each with a cardinality: one, zero or one, zero or more, or one or more.
- A **Label**, such as "places" or "owns".
- **Identifying**: the child's primary key includes the parent's. It is drawn as a solid line.
- **Foreign key columns**: pairs of a child column and the parent column it references. **+ Add column pair** adds a pair. Choosing **+ New column** in the child list creates the foreign key column for you.
- **Save**, **Cancel** and **Delete relationship**.

### The diagram

- **Zoom** with the **−**, **+** and percentage buttons in the bottom-right corner of the diagram, or with Ctrl+scroll.
  **Fit** shows the whole diagram. A model that's larger than the window opens already fitted.
- **View › Column comments in diagram** shows or hides column comments in the drawing. They stay in the model, and
  hiding them makes big diagrams much narrower.

### The sidebar: Tables and Mermaid

- **Tables** tab: an outline of every table (🔑 marks a primary key, ↗ a foreign key) and every relationship. Click
  any item to edit it.
- **Mermaid** tab: the model as Mermaid `erDiagram` text. Edit it or paste a diagram in, then click **Apply**
  (or press **Ctrl+Enter**). **Revert** throws your edits away, and **Copy** copies the text. Applying replaces the
  diagram, and **Ctrl+Z** undoes it.

### Undo, export and saving

| To… | Use |
|---|---|
| Undo / Redo | **Edit › Undo** / **Edit › Redo**, the **Undo** / **Redo** buttons, or **Ctrl+Z** / **Ctrl+Y** (Ctrl+Shift+Z also redoes) |
| Save as `.vdoomodel` | **File › Save** / **Save as…** or **Ctrl+S** / **Ctrl+Shift+S** while the Model tab is active |
| Export Mermaid (`.mmd`) | **File › Export model as Mermaid…** or the toolbar's **Export…** list › **Mermaid (.mmd)** |
| Export SQL (`.sql`) | **File › Export model as SQL…** or **Export…** › **SQL (.sql)**. This writes `CREATE TABLE` statements with their keys. |
| Export an image (`.svg`) | **File › Export model as image (SVG)…** or **Export…** › **Image (.svg)** |
| Turn the model into Odoo models and views | **Studio › Make Odoo views from the model diagram…** (see the next section). The Model tab stays as it is. |

> **Ready-made Odoo diagrams:** the [odoo_native_tables/](odoo_native_tables/README.md) folder has ER diagrams of the
> main Odoo 19 apps. Open any of its `.vdoomodel` files to explore them.

---

## 3. Odoo designer (Studio)

Studio builds an Odoo module without code: its models, fields, views (form, list, kanban, calendar, pivot, graph and
search), menus and actions. It can also import an existing module's Python and XML. It then exports the module as an
**addon** (a module folder) that you install in Odoo, Community or Enterprise.

Like an Odoo addon, a module in vdoo is kept in **two files**:

| File | Holds | In an Odoo addon |
|---|---|---|
| **`.vdoomodel`** | The models and their fields, and the module's settings (name, version, dependencies…) | `models/*.py` and `__manifest__.py` |
| **`.vdooview`** | The views, window actions and menus. It links to its `.vdoomodel`, which it names by a path relative to itself. | `views/*.xml` |

A view file names models and fields by their technical names, as Odoo's XML does, so it still fits its model after the
model changes (for example after you import the Python again). Several view files can link to one model file.

The module opens in **two tabs** next to the Model tab, so you can work on both at the same time:

- **◧ Studio: *name***: the designer. Its tooltip shows the two files.
- **◈ Diagram: *name***: the ER diagram of the tables the module's models create. Click a table to open that model
  in Studio, or click a line to open the field behind it. Zoom and Fit work as in the model editor.

The Model tab and Studio each have their own files, Save, undo history and unsaved-changes dot.

### Starting from specs, step by step

When you aren't sure yet what the module needs, start with its **specs**. **Studio › New views, step by step (specs)…** (also
**File › New Odoo views, step by step…**) opens a **✎ Specs:** tab that interviews you in twelve steps:

| Step | What it settles |
|---|---|
| 1. The app | Name, short description, description, category and Odoo version |
| 2. Users and goals | Who uses it, its roles (one per line, each custom or one of Odoo's built-in groups), the problem it solves, and the Odoo apps it works with |
| 3. Odoo's built-in models | The records Odoo already has that the app uses (contacts, users, employees, products…), as they are or with extra fields |
| 4. Main entities and fields | The few things the app is about, and each one's fields (label, type, links, choices, required) |
| 5. Lookups | The lists users pick from (categories, tags), which entities use them, and whether a record picks one or several |
| 6. Supporting entities | Lines, logs and the like |
| 7. Master and detail | Which records belong to another and show as its lines, and what deleting the master does |
| 8. Statuses and tracking | The steps a record goes through, and the chatter |
| 9. Roles and access | The roles again, and a grid of what each may create, read, update and delete in each entity, on all records or only its own |
| 10. Field access | Fields some roles may not see, or may see but not change, one entity at a time |
| 11. Screens | List, form, kanban, calendar, pivot, graph and search for each entity; the kanban columns, calendar dates and the number to total; the menu it sits in |
| 12. Review and build | A summary, what still needs an answer, and open questions |

- **The questions:** each step lists the questions to answer, and the answers to push back on, beside the inputs.
- **Grill me on this step:** opens **Ask AI**, which asks you those questions one at a time and challenges vague answers.
  Its updated specs come with an **Apply to specs** button, and **Ctrl+Z** undoes it.
- **Progress:** a step gets a ✓ when it is answered, and a count when something needs fixing; **Review and build**
  lists everything left, with links to the steps.
- **Roles** (step 2): one line per role, with what it does and must not do.
  - Tick **Odoo built-in role** for a group Odoo already has (every employee, portal users, public, settings
    administrators, or another group by its id). Leave it unticked for a **custom** role specific to the module.
  - **+ User and Manager** and **+ Every employee (built-in)** add the usual ones. Older specs' roles, typed one per line,
    open as custom roles.
  - **Review and build** lists the roles and what installing the module does with each. Building makes every custom role a
    user group of the module, created when the module installs and given to the administrator. Built-in roles use Odoo's group.
    Each role gets the rights set in step 9.
- **Roles and access** (step 9): the roles list again, and a grid with a row per entity of the app's own. Each role has a
  checkbox for **C**reate, **R**ead, **U**pdate and **D**elete, and **Records**: **All**, or **Own** for only the records its
  users created, with full rights on them. **all**, **read**, **none** and **own** under a role's name set every entity at once.
  Until you change them, a role may do everything with all records, and Odoo's portal and public users may only read. Odoo's
  own models keep Odoo's rights. An entity no role may read is listed as a problem. Building carries the rights into Studio's
  **Roles & access** and the addon's access file and record rules.
- **Field access** (step 10): pick an entity at the top (each shows how many limits it has); its fields then appear in a
  grid with **See** and **Change** under every role that may read it. Everything starts ticked: a role that may read an
  entity sees all its fields, and one that may create or update it changes them all. Untick **See** to hide a field from
  a role, or **Change** to make it read-only for that role. The fields the build adds, such as the **Status**, are listed too,
  and a status that only some roles may change shows its buttons only to them. **Clear the limits** puts an entity back.
  - The last role that sees or changes a field can't be unticked. A user with several roles gets the most any of them allows,
    and Settings administrators always may.
  - **Problems:** hiding the record's name, its status or a field a screen is built around from a role that reads the
    entity, and a required field that a role may create records without being able to fill in.
  - Building sets each field's **Field access** in Studio (Visible to, Editable by), so the module hides the field, makes it
    read-only and refuses the change on the server.
- **Odoo's built-in models first:** step 3 lists Odoo's common models to pick (and takes any other by its technical name).
  A picked model is used as it is, or gets extra fields. Entities that look like one of Odoo's are listed there too.
- **Links (foreign keys):** a field of type *Link to one…* or *Link to several…* points at the Odoo models picked in step 3
  or at a main entity named before the one it is on (or itself, as a parent). **Link to…** under an entity's fields adds such
  a field in one go, named after what it links to. Choosing an Odoo model that isn't picked yet picks it.
- **Start from existing models** (on step 4, **Main entities and fields**): bring in models that already exist, from a
  `.vdoomodel` file or from the model behind a `.vdooview`.
  - **Copy from a file…** turns each model into an entity once: its fields, its `state` choices as statuses, its
    one2many lines as master-detail pairs, its views as screens and its menus. A model the specs already have (by
    technical name) is updated rather than added twice.
  - **Link a file…** does the same and keeps following the file. Its entities show **Linked: *file***, and every build
    reads the file again, so changes made there reach the build. A linked `.vdooview`'s own views replace the default
    ones. Names and descriptions you give a linked entity in the specs are kept. **Stop following** keeps the entities
    as copies. Links are saved relative to the specs file.
- **Build the views in Studio** (on the specs page, in the toolbar, or **Studio › Build the views from the specs**) makes
  the models and views and opens them in Studio, while the specs stay open in their tab:
  - each entity becomes a model;
  - each lookup becomes a many2one field (a many2many for "several") on the entities that use it;
  - each master-detail pair becomes a required many2one on the detail and a one2many (a tab of lines) on the master;
  - statuses become a status bar with a button for each next step, and "Back to" the first one;
  - screens become views, actions and menus, with lookups under **Configuration**.
  
  Build again after changing the specs; the result is the same each time for the same answers (and the same linked
  files). Changes you make in Studio aren't copied back to the specs.
- **Saving:** specs are saved as **`.vdoospecs`** files (JSON). **Studio › Open the example specs** shows a complete
  set, for an equipment maintenance app.

### Creating, opening and closing views

| To… | Use |
|---|---|
| Start step by step | **Studio › New views, step by step (specs)…**; see above |
| Start blank | **Studio › New blank Odoo views…**, then enter the module name, its first model and the Odoo version, and click **Create** |
| Start from the model diagram | **Studio › Make Odoo views from the model diagram…**. Each table becomes a model, each foreign key becomes a many2one field with a one2many back, and every model gets a form, a list and a menu. |
| Start from existing Odoo code | **File › Import an Odoo addon folder…** or **Import Odoo models and views (.py, .xml)…**; see [Importing Odoo code](#importing-odoo-code) |
| Try the example | **Studio › Open the example views** (a Purchase Requests module) |
| Open saved views | **File › Open file…** and pick a `.vdooview` file (its `.vdoomodel` is read too), or a `.vdoomodel` that holds Odoo models, or click one in the **Files** tab |
| Go to the designer / the diagram | Click the tabs, or use **Studio › Open Studio** / **Studio › Open the model diagram** |
| Save | **File › Save** or **Ctrl+S** while either Studio tab is active. The first Save asks where to put the `.vdooview`, and writes the `.vdoomodel` next to it with the same name (asking first if one is already there). After that, Save writes both files in place. While there are no views, actions or menus yet, only the `.vdoomodel` is saved. **Save as…** asks for a new `.vdooview` that links to the same model file. |
| Copy the module's tables to the Model tab | **Studio › Copy the model diagram to the Model tab**. Studio stays open. |
| Close the views | The **×** on the Studio tab, **Studio › Close the views**, or **Ctrl+W** on a Studio tab |

> **Older files:** a `.vdooapp` file (and a `.vdoo` saved with an app inside it) still opens in Studio. Its first Save
> asks for a `.vdooview` name and splits it into a `.vdooview` and a `.vdoomodel`; the old file is left untouched.
> A `.vdooview` whose `.vdoomodel` is missing still opens, with placeholder models; Save writes the model file where the
> view file expects it.

### Studio's navigation

Studio has its own navigation column on the left (the sidebar steps aside while Studio is showing):

| Item | What it opens |
|---|---|
| **⚙ Module settings** | The module's details (its manifest) and a list of its models |
| **☰ Menus & actions** | The menu tree and the window actions |
| **🔒 Roles & access** | The kinds of users (Odoo user groups) and what each may create, read, update and delete in every model |
| ***Model name*** (under **Models**) | The model's **Fields** page. Below it are the model's views (**Form view**, **List view**, **Kanban view** and so on) and **+ Add view ▾** (see [Adding and removing views](#adding-and-removing-views)). A model marked ⊕ extends an existing Odoo model. A red number counts its problems. |
| **+ New model** | Adds a model. Type its description, for example "Equipment". |
| **+ Extend an Odoo model** | Adds fields to an existing Odoo model, such as `res.partner` |
| **</> Generated code** | Every file of the addon, as it will be exported |
| **Export addon…** | Writes the addon folder (see [Exporting the addon](#exporting-the-addon)) |

If the module has problems that would stop Odoo installing it, a **⚠ N problems to fix** bar appears at the top. Click it
to list them, then click a problem to jump to the field concerned.

### Module settings

Here you set the app's **Name**, **Technical name** (the addon's folder name), **Odoo version**, **Version**,
**Summary**, **Category**, **Author**, **License** and **Other modules it needs**. The modules `base`, `mail` and those
of related models are added for you. The **Models** table lists every model: click one to open it, or click **Delete**
to remove it with its fields, views and menus.

### Fields

A model's **Fields** page has:

- **Model settings**: **Description**, **Technical name**, **Default order** (for example `date desc`), **Record
  name**, and **Chatter**, which adds messages, followers, activities and tracked changes.
- **The fields table**: label, technical name, type, required, and whether the field is shown on the **form** or
  **list**. **↑** and **↓** reorder fields, and **×** deletes one from the model and every view.
- **+ Add field**: choose a type from the list, then click the button. The types are Text, Multiline text, Rich text,
  Integer, Decimal, Monetary, Checkbox, Date, Date & time, Selection, Many2one, One2many, Many2many, File and Image.
  New fields aren't placed on the views: drag them there in the Form and List designers.
- **Field properties** (right panel, after you click a field):
  - **Label**, **Technical name** and **Type**
  - For relational fields: **Related model**, **Inverse field** (one2many), and **When the related record is deleted** (many2one)
  - **Currency field** (monetary)
  - **Values** for a selection, added with **+ Add a value**
  - **Required**, **Read-only**, **Indexed** and **Track changes** (Track changes needs the chatter)
  - **Default value** and **Help tooltip**

### Form view designer

Open it from **Form view** under a model. The screen has three parts:

- **Left: the palette.** Click an item to add it at the end, or into the selected group or tab, or drag it onto the
  form.
  - **Components**: **Two columns**, **Group**, **Tabs** and **Separator**
  - **New fields**: one of each field type
  - **Existing fields**: the model's fields that aren't on the form yet
- **Middle: the form**, laid out as Odoo will show it. Click any element to select it. The header has these controls:
  - **+ Button**: adds a header button, such as Submit or Approve.
  - **+ Status bar**: shows a selection field as steps.
  - **+ Smart button**: counts and opens related records.
  - **+** on the tab strip: adds a tab.
- **Right: properties** of the selected element:
  - **Field**: **Label**, **Widget**, **Placeholder** and **Hide the label**, plus the **Invisible**, **Required** and
    **Read-only** conditions. **Delete the field** removes it from the model.
  - **Group / tab**: **Title** and an **Invisible** condition. Groups also have **+ Add a column**.
  - **Header button**: **Label**, **Method name** and **Highlighted (primary)**. **When clicked** can set a field to a
    value, for example move `state` to `approved`. Then come **Ask to confirm**, an **Invisible** condition, and buttons
    to move it.
  - **Smart button**: **Opens the records of** (a one2many or many2many field), **Label** and **Icon**.
  - **Nothing selected**: **Chatter** and **Reset to the default layout**.

**Conditions** (Invisible, Required, Read-only) each offer **Never**, **Always** or **When…**. With **When…**, build the
condition from rows of field, operator and value. **+ Add a condition** adds a row and **×** removes one. You can also
click **Edit as code** to type an Odoo expression such as `state != 'draft'`, and **Use the builder** to go back.
Badges on the form show which elements have conditions.

### List view designer

Open it from **List view** under a model.

- **Left: the palette.** It has the model's **Existing fields** and **New fields**. Drag one onto the list, or click
  it to add a column.
- **Middle: the list's columns.** Click one to select it.
- **Right: properties.**
  - **With no column selected:**
    - **Editing**: **Read-only list** (people open a record to edit it), **Editable, new lines at the bottom**, or
      **Editable, new lines at the top**.
    - **Row colours**: **Red**, **Orange**, **Green**, **Blue**, **Grey** and **Bold**, each applied when a condition
      is true.
    - **Reset to the default columns**.
  - **For a column:**
    - **Label** and **Widget**
    - **Optional column**: people can show or hide it from the list's menu.
    - **Show the total** (number fields)
    - **Invisible (cell)**, plus **Required** and **Read-only** when the list is editable
    - **← Move left** / **Move right →** and **Remove**

### Adding and removing views

A new model starts with a form and a list. To give it another kind of view, click **+ Add view ▾** under the model in
Studio's navigation and choose **Kanban**, **Calendar**, **Pivot**, **Graph** or **Search**. The menu lists only the
types the model doesn't have yet. vdoo then does three things:

- creates the view with a starting layout taken from the model's fields
- ticks it in the model's actions, so the module's menus offer it
- opens its designer

To remove a view, open it and click **Remove this view** at the top of its properties panel. The model's actions stop
offering it, and **Ctrl+Z** brings it back.

The new view types are written for **Odoo 19 and later**. If the module's Odoo version is 17.0 or 18.0, Studio lists
this as a problem.

### Kanban view designer

The kanban shows records as cards in columns, as in Odoo's pipelines.

- **Left: the palette.** Click a field (or drag it onto the first card) to add it as a line on the card. **New
  fields** creates the field and adds it.
- **Middle: the board**, with sample cards in each column. Click a line on a card to select it.
- **Right: properties.**
  - **With nothing selected:**
    - **Columns (group by)**: a selection or many2one field. Dragging a card to another column changes the field.
    - **Show every column, even empty ones**: shows a column for every status even when it has no records.
    - **Quick create in a column**: lets people add a record by typing its name in a column.
    - **Card**: **Title**, **Tags** (a many2many shown as coloured tags), **Priority stars** (a selection) and
      **Assignee avatar** (a many2one to users).
    - **Reset to the default layout** and **Remove this view**.
  - **For a card line:** **Widget**, **↑ Move up** / **↓ Move down**, **Remove**, and the field's own settings.

### Calendar view designer

The calendar places each record on the date in one of its fields.

- **Start**: the date or date-and-time field that places the record. It's required.
- **End**: a second field of the same type, for events that last several days or hours.
- **All day**: a checkbox field; when it's ticked, the event fills the whole day.
- **Colour by**: colours the events by a field, for example the person responsible.
- **Opens on**: **Day**, **Week**, **Month** or **Year**.
- **Quick create**: lets people add a record by clicking a day and typing a name.
- **Popover fields**: the fields shown when someone clicks an event. Use **+ Add a field…** to add one, and **↑**,
  **↓** and **×** to order or remove them.

### Pivot view designer

The pivot is a table of totals, like a spreadsheet pivot table.

- **Rows** and **Columns**: the fields to group by. A date field groups by month. Extra fields open as nested levels in
  Odoo.
- **Measures**: number fields, summed in each cell. With none, the cells count records.

### Graph view designer

- **Chart**: **Bar**, **Line** or **Pie**. **Stacked** stacks the bars or lines.
- **Group by**: the first field is the axis, and a second one splits each bar or line into a series.
- **Measure**: the number field to plot, or **Count of records**.

### Search view designer

Every model gets a search view. Without one of its own, vdoo writes a default one from the list's columns. **+ Add
view › Search** starts from that default and lets you change it.

- **Search in**: the fields that typing in the search box looks in.
- **Filters**: predefined filters for the search panel.
  - **+ Condition filter**: give it a **Label**, then build the condition with the same builder as the form's
    conditions, for example *Status is Submitted*. Use `uid` as the value of a user field for "the current user", as
    in a "My requests" filter. The panel shows the domain Odoo will use.
  - **+ Date filter**: choose a date field, and Odoo offers this month, quarter, year and so on for it.
  - Choosing several filters narrows the results, because each filter is in a group of its own.
- **Group By**: the fields offered under Group By.
- Click a filter in the preview or in the list to edit, move or remove it.

### Menus and actions

**☰ Menus & actions** shows:

- **Menus**: a tree in which the top menu is the module's icon on the Odoo home screen.
  - **+ Top menu** adds a top-level menu, and **+ Submenu under…** adds one under the selected menu.
  - In the right panel, set the menu's **Name**, **Under** (its parent), **Opens** (an action, or nothing for a menu
    that holds submenus) and **Sequence** (lower comes first). **Remove** deletes it.
- **Actions**: one row per window action.
  - Each row has a **Name** and a **Model**.
  - **Views** has a checkbox for each view the action can open: list and form, plus every other view the model has.
  - **Default view** chooses the view the menu opens first, for example the kanban.
  - Each row also has a **Domain**, such as `[('state', '!=', 'done')]`, and a **Context**.
  - An action that opens a kanban or calendar the model doesn't have is listed as a problem, because Odoo can't build
    one by itself.
  - **+ Action** adds an action and **×** deletes one.

### Roles and access rights

**🔒 Roles & access** sets who may do what with the module's records. It is saved in the `.vdoomodel`.

- **Roles:** each role is an Odoo user group.
  - **+ Add role** adds one that the module defines, such as "Approver". **+ User and Manager** adds the usual pair: the
    manager also gets the user's rights and may do everything, the user may do everything but delete. **+ Internal users**
    adds Odoo's own group of every employee who logs in.
  - **Odoo group** makes a role one of Odoo's groups (internal users, portal users, settings administrators, or any
    other by its id, such as `sales_team.group_sale_salesman`) instead of a new one.
  - **Also gets the rights of** lists the other roles whose rights it gets too (a manager is also a user).
  - **Administrator** gives the role to the administrator when the module installs, so you can try the app straight away.
  - **× Remove** deletes a role and its rights.
- **Access rights:** a grid with a row per model and, under each role, a checkbox for **C**reate, **R**ead,
  **U**pdate and **D**elete. Any right comes with Read, so unticking Read clears the row. **all**, **read** and **none**
  under a role's name set every model at once. A user with several roles gets all their rights.
- **Own records only:** the **Records** column under each role is **All** or **Own**. With **Own**, the role's users
  see only the records they created (the record's **Created by**), with full rights on them: create, read, update and
  delete. Untick a right to take it away. Switching back to **All** keeps the rights the role had. **own** under a role's
  name sets every model at once. **+ User and Manager** limits the user to their own records and lets the manager see them all.
  - **Administrators see everything:** a role set to **All**, and Odoo's settings administrators, always see every record.
    The administrator gets the module's new roles when it installs.
- **Field access:** with roles, every field's properties have a **Field access** box. **Visible to** hides the field from
  every role not ticked; **Editable by** shows it to the others read-only, and the module also refuses their changes on the
  server (through the API, imports or buttons that write it), and lets them create a record only with the field empty or
  at its default. Nothing ticked means no limit. Settings administrators always may see and change it. The **Field access**
  table under the rights lists every limited field; click one to open it.
  - **Problems:** a field hidden from some roles that a condition, row colour or filter reads (Odoo refuses that view), a
    required field others can't fill in, and a role that may change a field it can't see.
  - **Export:** `groups=` on the field for **Visible to**. For **Editable by**, the form and list show the field twice, one
    editable copy for the allowed groups and one read-only copy for everyone else, and the model's `create` and `write`
    check who is changing it.
- **Defaults:** the first role starts with every right on every model, later roles start read-only, and a new model
  gives the first role every right and the others Read.
- **Without roles** every internal user may do everything, as before.
- **Problems:** a model no role may read, two roles for the same group, and roles that get each other's rights in a loop
  are listed as problems.
- **Export:** new groups go in `security/security.xml`, under a privilege named after the app (Odoo 19 shows them together
  on the user form). The rights go in `security/ir.model.access.csv`, one line per model and role. A model with a role limited
  to its own records gets record rules in `security/rules.xml`: an "own records" rule (`create_uid = user`) for that role, and an "all records" rule for
  every other role and for settings administrators (Odoo joins a user's rules with "or", so a manager who is also a user still
  sees everything), and the app's top
  menu shows only to its roles. Importing an addon reads its groups and access file back as roles.

### Generated code and exporting

- **</> Generated code** lists every file of the addon: the manifest, Python models, XML views and menus, and access
  rules. Click a file to read it, and click **Copy** to copy its contents. The code updates as you design.

#### Exporting the addon

Use **Export addon…** in Studio's navigation or on the Generated code page, the **Export addon…** toolbar button on
the Studio tab, or **File › Export Odoo addon…** / **Studio › Export Odoo addon…**.

1. Pick a folder, such as your Odoo `addons` path. vdoo writes the addon there in a folder named after its technical
   name. If the module still has problems, vdoo warns you first.
2. In Odoo, update the Apps list and install the module, or run `odoo-bin -i <technical_name>`.

Exporting needs the desktop app. In the browser version, copy the files from **Generated code** instead.

### Importing Odoo code

Existing Odoo code can be brought into Studio, edited there, and saved as a `.vdoomodel` and a `.vdooview`.

| To import… | Use |
|---|---|
| A whole addon | **File › Import an Odoo addon folder…** (also in **Studio**), then pick the folder that holds `__manifest__.py`. vdoo reads the manifest, every `.py` file and every `.xml` file, and skips `tests`, `static`, `i18n` and `migrations`. |
| Some files | **File › Import Odoo models and views (.py, .xml)…**, then pick one or more files: model files (`.py`) and view files (`.xml`). |

If Studio already has views open, vdoo asks whether to **add** the imported models and views to them (OK) or open them
as a **new module** (Cancel). A model that is already there gets the fields it doesn't have yet, and an imported view
replaces the view of the same type for that model.

**What comes in:**

- **Models** (`.py`): each `models.Model` class with its `_name`, `_description`, `_order` and `_rec_name`. A class
  with only `_inherit` extends an Odoo model (⊕). A model with `mail.thread` gets the chatter, and the fields of an
  abstract mixin imported with it are added to the models that inherit it.
- **Fields**: every `fields.Char(…)`, `Many2one(…)`, `Selection(…)` and so on, with their label, required, readonly,
  index, tracking, help, related model, inverse field, `ondelete`, currency field, choices, and a plain default (text,
  number, true or false, today, now, the current user, company or currency). A related selection takes its choices from
  the field it follows.
- **Views** (`.xml`): form, list (or `tree`), kanban, calendar, pivot, graph and search views, with their `invisible`,
  `readonly` and `required` conditions. A form's header buttons, status bar, title, groups, notebook pages and
  separators come in. So do a list's columns, sums, optional columns, inline editing and row colours, and a search
  view's fields, filters and group-bys (a domain becomes the filter's condition).
- **Buttons**: a header button whose Python method only writes one field becomes a button that sets that field. A
  smart button that counts a one2many or many2many becomes a Studio smart button.
- **Window actions and menus**, nested as in the XML, with their actions.

**What is left out** is listed in a report when the import ends, file by file. It covers:

- wizards (`TransientModel`), Python methods (computes, onchanges and actions), SQL constraints, and `Properties` fields;
- inherited views (`inherit_id`), activity and other view types, buttons that open an action, and smart buttons that
  don't count records;
- `attrs` and `states` conditions (Odoo 16 and older);
- filters whose domain uses `ilike`, a dotted path or a computed value;
- the chatter's own fields and filters ("My activities"), which Studio's chatter brings back by itself.

Computed and related fields come in as plain stored fields. A selection whose choices come from a method comes in
empty, and Studio's problem list asks for its choices. A view whose model wasn't imported belongs to another module and
is left out. When you import only XML, the models it names are added with placeholder text fields for you to correct.

#### Running Odoo on this computer

The **Odoo** menu runs your own shell commands for a local Odoo server: **Start local Odoo**, **Stop local Odoo**,
**Install a module…**, **Update a module…** and **Push a module to the remote server…**. Set the commands first in **Settings › Local Odoo commands** (also **Odoo › Local Odoo
commands…**). Each one opens a window that shows the command's output and whether it worked.

- **Install a module…** asks for the module name, filled in with the open module's technical name. It replaces `{module}`
  in the install command, for example `python3 odoo-bin -c odoo.conf -d odoo -i {module} --stop-after-init --no-http`.
  With no `{module}`, the module name is `$1` instead, as in `bash installModule.sh $1`. The name may have only
  letters, digits and underscores.
- **Update a module…** works the same way with the update command, which upgrades a module that is already installed,
  for example `python3 odoo-bin -c odoo.conf -d odoo -u {module} --stop-after-init --no-http` or
  `bash updateOdooModule.sh $1`.
- **Push a module to the remote server…** runs your push script the same way, with the module name as `$1`, for
  example `bash ~/projects/odoo_custom_arch/pushToServer.sh $1`. What it does (copy the addon, upgrade it on the server)
  is up to the script; vdoo shows its output and waits up to 15 minutes.
- **Parameters:** a command that uses `$1`, `$2` … (or `${1}`) asks for those values each time you run it, starting
  from the values you gave last time. A command with no parameters runs straight away. The values reach the shell
  as arguments, not as part of the command, so spaces or symbols in them are passed through as they are; quote them
  in the command as usual (`"$1"`). Write `\$1` for a literal `$1`. Parameters need bash, so they don't work on Windows.
- A start command should put Odoo in the background (end it with `&`). vdoo waits up to 30 seconds for a start
  command, a minute for a stop command and 15 minutes for an install or update, then stops waiting and leaves the command running.
- Only one command runs at a time. Commands run without input, so a script that asks a question (`read`) gets an
  empty answer.

Running commands needs the desktop app.

---

## 4. Ask AI

The **Ask AI** panel on the right is an assistant that can see the model or the Odoo module you're working on. It can review a
design, explain it, or propose a new one.

| To… | Use |
|---|---|
| Show or hide the panel | The **Ask AI** toolbar button or **View › Ask AI**. The **×** in the panel closes it. |
| Choose the provider | The provider list at the top of the panel (Claude, ChatGPT or a custom endpoint), or **Settings › Ask AI** |
| Choose the model | The **Model** list under the message box |
| Ask a question | Type it and click **Send**. Click **Stop** to cancel an answer. |
| Use a suggestion | Click one of the suggested questions, such as "Review this model for problems" or "Normalize this model to 3NF" |
| Start over | The **+** (**New conversation**) button at the top of the panel |
| Be interviewed about app specs | On the **Specs** tab, click **Grill me on this step**, or a suggestion. The AI asks one question at a time and replies with updated specs; click **Apply to specs** to use them. |
| Use the AI's design | Click **Apply to diagram** under a proposed model. It goes into the Model tab, and **Ctrl+Z** undoes it. If you're on a Studio tab, vdoo asks first, and the Odoo views themselves are never changed. |
| Get the Odoo source of a module | On a Studio tab, ask "Write the Odoo addon source for this module". The AI sees the module's models, views, actions and menus, and writes each file as a code block headed by its path. To write the files straight into an addon folder, use Claude Code with the `vdoo-to-odoo` skill (below). |

The first time you use it, the panel walks you through connecting. For Claude, that means **Get Claude Code** and
**Check again**. For ChatGPT it means **Continue with ChatGPT**, and for a custom endpoint, **Open AI settings**.

### Skills

**Settings › Ask AI › Skills folder** points Ask AI at a folder of skills: one folder per skill, each with a `SKILL.md`,
the format Claude Code uses. Choose the folder itself, or a project that has a `.claude/skills` folder (vdoo's own repo
has skills for the specs interview and for writing Odoo addons from vdoo files). Every provider then follows the skills
that are ticked, and edits to a skill apply to the next question. Ask AI can't run the commands a skill names, so it
writes the files in its answer or gives you the commands to run. Untick skills it doesn't need: each one makes every
question longer.

The same folder works in Claude Code, which can also run the skills' scripts:

| Skill | What it does |
|---|---|
| `vdoo-to-odoo` | Creates an addon's source from a `.vdooview` (with its `.vdoomodel`), a `.vdoomodel` or a `.vdoospecs`, or updates an existing addon. vdoo keeps what it generated last time in the addon's `.vdoo/` folder, so code written by hand is kept and changes on both sides are merged. |
| `grill-odoo-specs` | Interviews you about an app and writes the `.vdoospecs` file. |
| `verify-odoo-addon` | Installs a generated addon into a throwaway database on a local Odoo and checks its views and buttons. |

---

## 5. Files and folders

### The Files pane

- **File › Open folder…**, the **Open folder** button, or **Ctrl+Shift+O** opens a folder as a tree in the sidebar's
  **Files** tab. You can also use **View › Files**.
- Click a folder to expand it, and click a file to open it. The **Refresh** and **Open another folder** buttons sit at
  the top of the pane.
- vdoo reopens the same folder the next time it starts.

### Where each file type opens

| File type | Opens in |
|---|---|
| `.vdoomodel` | The Model tab (model editor), or Studio when it holds Odoo models |
| `.vdooview` | The **Studio:** and **Diagram:** tabs, with the `.vdoomodel` it links to |
| `.vdoospecs` | The **Specs:** tab (an Odoo module's specs, answered step by step) |
| `.mmd`, `.mermaid` | The Model tab, read from Mermaid. Saving stores it as a `.vdoomodel` file. |
| `.vdoo`, `.vdooapp` (older) | Like `.vdoomodel` and `.vdooview`. Save stores them under the new types and leaves the old file as it is. |
| `.md`, `.markdown` | A file tab in Markdown mode |
| `.html`, `.htm` | A file tab in rich text mode |
| Anything else (text) | A file tab in text mode |

**What Save does:** it acts on the active tab. On the Model tab it writes `.vdoomodel`; on either Studio tab it writes
the `.vdoomodel` and the `.vdooview`; on the specs tab it writes `.vdoospecs`; and on a file tab it writes the file. vdoo
only saves a file over one of the same type, so a view file never overwrites a model file, or the reverse.

**Limits:** for safety, vdoo only reads and writes inside the folder you opened and the files you picked in a dialog.
The one exception is a link between vdoo files: a `.vdooview` reads the `.vdoomodel` it names, and specs read the files
they follow, and only those vdoo file types can be read that way.
It doesn't open binary files, or files over 10 MB.

**Exiting:** **File › Exit**, or close the window. If anything is unsaved (the model, the Odoo views, the specs or a file), vdoo lists
it and asks before closing.

---

## 6. Settings

Open **File › Settings…** or the **Settings** toolbar button.

| Section | What you can set |
|---|---|
| **Appearance** | The **Theme**: **System** (follows your computer), **Light** or **Dark**. The same choice is in the **View** menu. |
| **Files** | The **Default directory** where the Open and Save dialogs start. **Choose…** sets it and **Clear** removes it. |
| **Ask AI** | The AI provider. **Claude** uses your Claude subscription through Claude Code, and **Check again** re-detects it. **ChatGPT** uses "Sign in with ChatGPT", with **Sign out**. A **custom endpoint** takes a base URL, an optional key (kept in the OS credential store) and a model. **Skills folder** is the folder of skills Ask AI follows, with a tick box per skill (see [Skills](#skills)). |
| **Odoo** | The Odoo **URL** (for example `http://localhost:8069`), the **admin user** and, optionally, the **database**. **Save** stores them, and **Test connection** asks for the password and signs in. The password is never saved. Addresses must use https, except on this computer or your local network, where vdoo asks before connecting the first time. |
| **Local Odoo commands** | The shell commands the **Odoo** menu runs: a **working folder** (empty for your home folder) and the **start**, **stop**, **install**, **update** and **push to server** commands. The install, update and push commands must contain `{module}` or `$1`. Use `$1`, `$2` … for values vdoo asks for each time. **Save commands** shows them in a confirmation window first, because vdoo runs them as you, in a login shell (`bash -lc`, `cmd` on Windows). |

---

## 7. Keyboard shortcuts

| Action | Shortcut |
|---|---|
| New file / New model | Ctrl+N / Ctrl+Shift+N |
| Open file / Open folder | Ctrl+O / Ctrl+Shift+O |
| Save / Save as (the active tab) | Ctrl+S / Ctrl+Shift+S |
| Close tab (or the views, on a Studio tab) | Ctrl+W |
| Undo / Redo | Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z) |
| Export the file tab as PDF | Ctrl+P |
| Find in the file (Enter: next, Shift+Enter: previous, Esc: close) | Ctrl+F |
| Text / Rich text / Markdown mode | Ctrl+Alt+T / Ctrl+Alt+R / Ctrl+Alt+M |
| Show or hide the sidebar | Ctrl+Shift+B |
| Bold / Italic / Underline (rich text) | Ctrl+B / Ctrl+I / Ctrl+U |
| Bold / Italic / Link (Markdown) | Ctrl+B / Ctrl+I / Ctrl+K |
| Apply Mermaid text, or save the table editor | Ctrl+Enter |
| Zoom the diagram | Ctrl+scroll |
