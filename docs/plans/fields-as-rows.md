# Fields written as rows in the file (backlog, Org file & data integrity)

**Not planned yet.** This is the planner's brief, written 2026-11-24 from the
decision of the same day. A planner (fable, high) replaces it with the plan;
the plan goes to Miguel before any code (Ask first). Examples are invented.

## The decision

Miguel, 2026-11-24: "what if we stopped using org-mode drawers to store
property tables, and instead reserved those for *system meta* information like
created id, dates, origin, location, etc.? properties would live on the file as
a regular node, so all its behaviours would be naturally consistent, the
adaptations and compromises we made to accommodate certain features inside
drawers wouldn't be needed anymore." Then: "let's do it now then. plan it and
place it next up in the backlog." And, on how to weigh it: "don't push it back
because it's a lot of work. ground your feedback on what's best for Aleph and
its users."

**Outcome:** a field's values are written in the file as rows under the node
that holds them, and its drawer keeps only Aleph's own data (id, times,
origin, where it was made, kind), so a value behaves as any row: rows under
it, a note, its own times, clones.

**Order** (his answer, 2026-11-24): after EA15b part 4b's last two runs and
after one type for writing in a field ([one-field-type-for-writing.md](./one-field-type-for-writing.md)),
whose plan is written against today's format. This plan assumes that merge has
landed: no Search result type; a Free field's Values choice is Freeform,
Fixed options or Nodes (`:VALUES: nodes`); a node made in a Nodes cell lives in
its field. EA15's other parts and its budgets follow, measured on the new
format ([roadmap.md](../roadmap.md), EA15).

## What the drawer costs today

- A typed value is written as a link to a node that has no heading anywhere
  (`:age: [[id:…][13]]`). Emacs can't follow it.
- A value has no times of its own. A stopgap (63e63717,
  `org-sync/unheaded-time.ts`) dates it from its id; an edit's time is lost at
  the next read of its file.
- A value with rows under it is written twice: on the drawer line, and as a
  `:KIND: value` heading under its first holder (FD5).
- A drawer line is one line: no note, no several lines; pictures go in as
  file links on the line.
- Keys are slugs, with `@` and part of an id on a clash or an Org word
  (`status@01a20b1d`); further values go on `:key+:` lines.
- Values aren't rows, so every list, picker and count needs its own rule for
  them (79514871 was one: the lists of nodes edited last read rows alone).

## What the change gives users

- A value is a row in the file and in the app: rows under it, a note,
  pictures, its own times, clones, dragged in and out. Properties shown as an
  outline become literal.
- The value-time bug goes at its root: each value carries `:CREATED:` and
  `:UPDATED:`, and exact edit times survive every read.
- In Emacs or any editor, a field reads as text: its name as written, accents
  and spaces kept, its value visible.
- The special cases for values go from the code: drawer value lines, `+`
  lines, slug keys, value headings, nodes with no place.

## The downsides said to him, with mitigations

| Downside | Mitigation to plan |
|---|---|
| Org's property tools stop seeing fields: column view, property matches in the agenda and sparse trees, org-ql, mobile Org apps that read properties. The main loss. | The elisp companion `ref:` links already need builds column view from field headings. |
| A Date field's agenda line becomes its own heading, with its node in the path; today the agenda line is the node itself (his 2026-10-08 choice of timestamps was for the agenda). | A field's name and value on one heading line, so the agenda reads "due <date>" under its node. |
| More text: about 5 lines a value, where today it's 1. | Measure bytes and load at 100k and 1M blocks; keep a field and its single value on one heading so the block count stays the same. |
| Field headings sit among a node's children in Emacs. | Fields first, recognisable by their form. |
| Value headings carry an `:ID:`, so org-roam lists them. | None needed. |
| Properties added the Org way (C-c C-x p, other Org tools' files) land in the drawer, which becomes Aleph's own. | A rule: a key Aleph doesn't own loads as a field and is written back as a field heading; on an import, with the user's approval. |

## Decisions it reverses

- O5 (2026-09-25, [o5-value-serialization.md](./o5-value-serialization.md)):
  a value with words beside a mention written whole on its drawer line.
- FD5 (2026-10-09, [fields.md](./fields.md)): a value with rows written as a
  `:KIND: value` heading under its first holder, the value on the drawer line.
- The drawer keys' naming rules (2026-10-11, 2026-11-07; spec, "Property
  values").
- In part, 2026-10-08: Date values as Org timestamps in the drawer, for the
  agenda. The timestamps stay; they move to the heading.
- The value-time stopgap (63e63717) becomes unnecessary once each value has
  its own drawer.

## What the plan must settle

- **The shape**: (a) a field heading under the holder, each value a heading
  under it; (b) one heading per value carrying its field's name
  (`** due :: <2026-11-24 Mon>`), several values as repeated headings, a
  value's rows under its heading; (c) a description list in the holder's body
  (native Org, keeps the agenda's line, but list items aren't headings, so it
  misses "a value is a row"). Test each in batch Emacs (`emacs --batch -Q`):
  the agenda line for a Date value, folding, what org-id and org-roam see,
  what column view could do with a helper. Recommend one.
- **How a field heading is told from a content row**, robust to hand edits
  and to `::` typed in ordinary text: a marker in its drawer, a form, or both.
- **What the drawer keeps**, and keys Aleph doesn't own.
- **Values that are nodes elsewhere** (a link row under the field, by
  [exact-clones.md](./exact-clones.md)'s rules), a value with words around a
  mention, pictures and files, Date values and the agenda, Fixed options,
  Nodes values, values shared by several holders (one heading per `:ID:`
  across the folder, CLAUDE.md rule 3).
- **Order**: fields before content children; what a hand-edited file with
  fields after children loads as.
- **The index**: the derived tables search, filters, kept lists and the Graph
  read; whether a value gains a placement, and what that changes for the
  Library, orphans, References, Cloned in, the lists of nodes edited last,
  trails and the Graph's edges by field.
- **Renames** (rule §12, the labels' catch-up), tags' Fields bindings,
  templates, required fields, `:HIDDEN:`, inherited fields, Fill from the
  parent, defaults.
- **Size and speed** against the target (1,000,000 blocks, every gesture a
  quarter second or less, [efficiency-audit.md](../efficiency-audit.md)):
  bytes and the load at 100k and 1M, today and in the new shape, on grown
  workspaces ([ea15-the-budgets.md](./ea15-the-budgets.md)'s recipe), the
  measuring lock held while timing.
- **The conversion**: a one-off script, never product code, run with him, dry
  run first; `LOAD_VERSION`; what an old build does with converted files and
  how to stop it; History's versions from before.
- **The phone's snapshot** and the shared document between devices.
- **States and motion** for anything the user sees change (CLAUDE.md, step 6).
- **Stage or item**: a roadmap stage (with `0.phase.stage` and its tag) or a
  backlog item, and the parts it splits into, each leaving the app whole.
- Open questions go to him as decision briefs (his global rules, "Explaining
  decisions"): what's decided and why now, what he sees today and what each
  option changes, one concrete scenario, each option's gains and costs for
  him and for development, and the recommendation with its deciding reason.
