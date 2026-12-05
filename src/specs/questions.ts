// The interview: the steps that gather an Odoo app's specs, in order, with the questions to ask at each one. The specs
// page shows them beside the answers, the AI asks them in "grill me" mode, and the grill-odoo-specs skill
// (.claude/skills/grill-odoo-specs/SKILL.md) lists the same steps for chat agents. Keep the three in step.

export type StepId = "app" | "users" | "native" | "entities" | "lookups" | "supporting" | "master-detail" | "workflow" | "access" | "field-access" | "screens" | "review";

export interface Step {
  id: StepId;
  title: string;
  /** One line under the title: what this step settles. */
  goal: string;
  /** What to ask, in order. The first is the main question; the rest dig deeper. */
  questions: string[];
  /** Answers to push back on: vague or risky ones a good interviewer challenges. */
  challenge: string[];
}

export const STEPS: Step[] = [
  {
    id: "app", title: "The app", goal: "Its name and what it is for, in one line and in a paragraph.",
    questions: [
      "What is the app called? Pick the name users will see on the Odoo home screen.",
      "In one line, what does it do? (This becomes the short description.)",
      "Describe it in a paragraph: what happens in it from start to finish?",
      "Which Odoo version will it run on? (vdoo writes Odoo 19 views.)",
      "Which category does it belong to in the Apps list (Sales, Inventory, Human Resources, Services…)?",
    ],
    challenge: [
      "A name that is a whole department (\"Operations\") rather than a job (\"Equipment maintenance\").",
      "A one-liner with \"and\" in it twice: it is probably two apps.",
    ],
  },
  {
    id: "users", title: "Users and goals", goal: "Who uses it, what each kind of user does, and which Odoo apps it must work with.",
    questions: [
      "Who will use the app? List the kinds of users, for example requesters, approvers and managers.",
      "What does each kind of user do in it, and what must they not be able to do?",
      "Is each role one Odoo already has (every employee, portal users) or one specific to this module (Approver, Technician)? The module creates its own roles when it installs.",
      "What problem does it solve today, and how will you know it works?",
      "Which Odoo apps does it have to work with (Contacts, Sales, Inventory, Employees…)?",
    ],
    challenge: [
      "\"Everyone does everything\": ask who approves, who only reads, and who sees the totals.",
      "A goal you can't check, such as \"better tracking\": ask what number or report would prove it.",
    ],
  },
  {
    id: "native", title: "Odoo's built-in models", goal: "The records Odoo already has that the app uses, picked first so the app's own entities can link to them.",
    questions: [
      "Which of Odoo's records does the app deal with: contacts (customers, vendors), users, employees, products, projects, invoices…?",
      "For each one: is Odoo's record fine as it is, or do you need extra fields on it?",
      "If you need extra fields, what are they? (Label and type, as for any field.)",
      "Is anything you were going to build the same as one of these? (A separate model is right only when the rules or the people differ.)",
    ],
    challenge: [
      "A new \"Customer\" or \"Vendor\" entity: Odoo's contacts (res.partner) already are both.",
      "A new \"Product\" or \"Employee\": copying them loses prices, stock and HR data that Odoo already has.",
      "A text field for a person's name (\"assigned to\", \"approved by\"): link to Odoo's users or employees instead.",
    ],
  },
  {
    id: "entities", title: "Main entities and fields", goal: "The few things the app is about, and what is recorded for each.",
    questions: [
      "What are the main things the app keeps track of? (Usually one to three, e.g. Purchase request, Equipment, Booking.)",
      "For each one: what do you write down about it? Give each field a label and a type (text, number, amount, date, choice, checkbox, file, link to something else).",
      "Which fields point at one of Odoo's models picked in the last step, or at a main entity named before this one (a link, or foreign key)?",
      "Which fields must always be filled in?",
      "For a choice field, what are the choices?",
      "What identifies a record when you look it up: its name, a reference number, a title?",
    ],
    challenge: [
      "A field holding a list (\"items\", \"attendees\"): that is a separate entity, handled in the lines step.",
      "A text field that names another thing (\"vendor name\"): it should link to that thing instead (Odoo's contacts, or another entity).",
      "An amount without a currency, or a quantity without a unit.",
    ],
  },
  {
    id: "lookups", title: "Lookups", goal: "The short lists users pick from: categories, types, tags, stages.",
    questions: [
      "Which fields are picked from a list rather than typed? (Category, type, location, tags…)",
      "Is the list fixed forever (make it a choice field) or will users add to it (make it a lookup)?",
      "Which entities use each lookup?",
      "Can a record pick one value or several (tags)?",
      "Does a lookup need more than a name, such as a code, a colour or an active flag?",
    ],
    challenge: [
      "A choice field whose choices change every quarter: make it a lookup that managers maintain.",
      "A lookup Odoo already has (countries, units, users): point at Odoo's.",
    ],
  },
  {
    id: "supporting", title: "Supporting entities", goal: "Everything else the main entities need: lines, logs, history, attachments.",
    questions: [
      "Does a main record have lines or items under it (request lines, order items, checklist steps)?",
      "Do you keep a history or log of something (visits, readings, payments)?",
      "What fields does each of these need?",
      "Are any of these the same as an Odoo model?",
    ],
    challenge: [
      "Lines that are really separate documents with their own approval: they may be a main entity.",
    ],
  },
  {
    id: "master-detail", title: "Master and detail", goal: "Which records belong to another and show as its lines.",
    questions: [
      "Which records belong to another record and only make sense inside it (lines of a request)?",
      "What should the lines be called on the master's form (Lines, Items, Steps)?",
      "When a master record is deleted, should its lines go too, or should the delete be refused?",
    ],
    challenge: [
      "A detail that can exist on its own or move between masters: it is a plain link (a many2one field), not master-detail.",
    ],
  },
  {
    id: "workflow", title: "Statuses and tracking", goal: "The steps a record goes through, and what is tracked.",
    questions: [
      "Does a record move through steps (Draft, Submitted, Approved, Done)? List them in order.",
      "Who moves it from each step to the next?",
      "Can it go back a step, or be cancelled or rejected?",
      "Do people need to discuss it, follow it, schedule activities on it, and see who changed what (the chatter)?",
    ],
    challenge: [
      "More than about seven steps: some are probably sub-states or separate checks.",
      "A status that nobody sets (\"Overdue\"): it is a filter on a date, not a step.",
    ],
  },
  {
    id: "access", title: "Roles and access", goal: "Who may create, read, update and delete each entity's records, and whether only their own.",
    questions: [
      "For each role and each entity: may it create records, read them, update them, delete them?",
      "Should a role see every record, or only the ones its users created (their own)?",
      "Who must see everything: managers, administrators?",
      "Is any role missing, now that you go through the entities? (Add it here or in Users and goals.)",
    ],
    challenge: [
      "Everyone may delete everything: ask who really deletes, and whether archiving is enough.",
      "A role that sees only its own records but must approve other people's: it needs to see them all.",
      "An entity no role may read: nobody can open it.",
    ],
  },
  {
    id: "field-access", title: "Field access", goal: "Fields some roles may not see, or may see but not change. Every other field follows the role's rights on its entity.",
    questions: [
      "Is there a field some role must not see at all (costs, salaries, internal notes)?",
      "Is there a field a role may see but must not change (an approval, a status, a validated flag)? Who may change it?",
      "Does a status move only when certain roles press the buttons? Limit the status field to them: the buttons then show only to them.",
      "Does anyone who creates records have to fill in a field they may not change? Then it needs a default, or that role can't create.",
    ],
    challenge: [
      "Hiding a field from a role that still needs it to do its job (an approver who can't see the amount).",
      "A required field that the people who create the records may not fill in.",
      "Limiting a field for a role every user has (Internal users): a user with several roles gets the most any of them allows.",
    ],
  },
  {
    id: "screens", title: "Screens", goal: "How each entity is shown: list, form, kanban board, calendar, pivot, graph, search.",
    questions: [
      "How do people look for records: a list, a board of cards by status (kanban), or a calendar?",
      "For a kanban board: what are the columns (a status or a lookup)?",
      "For a calendar: which date does a record sit on, and does it have an end date?",
      "Which numbers do managers want to total or chart (pivot and graph), and by what?",
      "Where should each entity appear in the menu: the main menu, under Configuration, or nowhere (opened from its master)?",
      "Which screen opens first?",
    ],
    challenge: [
      "A calendar on an entity without a date, or a kanban without a status or lookup to group by.",
      "A lookup in the main menu: it usually belongs under Configuration.",
    ],
  },
  {
    id: "review", title: "Review and build", goal: "Check the answers, note what is still open, and build the app.",
    questions: [
      "Is anything still undecided? Note it as an open question.",
      "Read the summary: is every entity, field and screen there?",
    ],
    challenge: [],
  },
];

export const stepById = (id: StepId) => STEPS.find((s) => s.id === id)!;
export const stepIndex = (id: StepId) => STEPS.findIndex((s) => s.id === id);
