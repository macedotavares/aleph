# A field filled from the row above

The backlog's item of 2026-10-19 ("option to automatically fill child's
fields with values from parent": a `#tarefa` under a `#reunião` whose
projecto is CardAvantaj starts with projecto CardAvantaj), with your answers
of 2026-11-14 written under it. A field switched on in its settings fills an
empty value from the row above, once.

## Built, and left (2026-11-14)

Built: the switch (`:FROM_PARENT: t`, `property_definitions.from_parent`,
migration v30, LOAD_VERSION 13, the field's settings row), and the fill
whenever a tag brings the field to a row under a parent holding it or
being one of its values: a tag typed, a child tag on a new row (T7), a
paste of tagged rows. It rides in `addTag`'s receipt (`defaulted`), so one
undo takes it away with the tag (`field-from-parent.ts`,
`field-from-parent.test.ts`, `e2e/field-defaults.spec.ts`).

Left: a tagged row moved under a parent (Tab, a drag, Move to), with the
window's prediction for the first frame below. Two things to settle there
before code: which moves fill (a gesture's move does; an undo's move back
must not, and a merge's rows moving under the row they join may or may
not), and how a step replayed at the key carries its fill to its next undo
(`replayAtKey` sends the ops again and drops the main process's receipts
today).

## What it does

- **Switched on per field**, in the field's settings rows: "Fill from the
  row above", a Switch (D92), off by default. On, the definition's drawer
  writes `:FROM_PARENT: t`; off, nothing (a new key is written only when it
  differs from the default, CLAUDE.md rule 4). projecto turns it on; a Date
  like criada doesn't.
- **When**: whenever an empty field meets a parent with a value, whichever
  comes second:
  - a tag is added to a row under the parent, its fields coming with it
    (a tag typed, a child tag T7 gives, a paste of tagged rows);
  - a tagged row is made, pasted or moved under the parent (Enter under it,
    Tab, a drag, Move to).
- **What it takes**: the parent's values of the same field (the same
  definition), each as the parent holds it: a node by its link, text as
  text. A field that holds one value takes the parent's first.
- **A parent that is itself a value the field takes** is taken: a task
  written on Command Center's page starts with projecto Command Center. A
  node is a value the field takes when the field's values are fixed and the
  node is one of its options, or when some block's value of the field names
  the node already (Command Center is a projecto because tasks name it so).
- **Once**: the value is written in the row's own drawer and kept when the
  parent's value changes later, or the row moves on. A field holding a
  value is never overwritten, and a field × took off the row (hidden) takes
  nothing.
- **Before the defaults**: a tag's fields take the parent's values first,
  and FD4's defaults fill what is still empty.
- **One undo step** with the gesture that made it, as defaults are.

Which parent: the row's place where the gesture happened (the parent it
was made, pasted or moved under). For a tag added to a row standing in
several places, the first of its places outside the Library whose parent
holds a value (or is one) fills it.

## In the file

```org
*** projecto
:PROPERTIES:
:ID: …
:TYPE: text
:FROM_PARENT: t
:END:
```

After `:PART_OF:` in the definition's key order. Emacs reads it as an
ignored property; the values it fills are ordinary drawer lines on the row,
so the file holds the result, never the rule. The index keeps it as
`property_definitions.from_parent` (a migration), which the devices'
document carries with the table's other columns.

## The first frame

Tab and a drag are answered at the key (P4). A filled value lands in the
row's drawer, behind its folded Properties (O1), so the outline doesn't
move; what the row shows at once is its bullet's field mark (`facts.fields`,
from "shown" to "held"). The window predicts it: a row's facts say which of
its empty fields fill from a parent (`facts.fills`), a parent's which of
those fields it holds a value of (`facts.lends`), and a move at the key
whose row fills a field its new parent lends draws the row "held" in the
same commit (`applyOutlineOps`). `outline-edit.test.ts`'s walk gains a field
filled from the parent, and holds the window's prediction to the main
process's read; `row-facts.test.ts` holds the two facts to the reads they
replace.

## States and motion

| State | What shows | Motion |
|---|---|---|
| Switch off | The field's settings row, the Switch off | none |
| Switch on | The Switch on | the Switch's own |
| A row filled | Its bullet's field mark, its Properties holding the value when opened | none: the mark changes in the gesture's commit, as a tick's box does |

## Tests

- `field-from-parent.test.ts`: a tag added under a parent holding the
  field; a tagged row made, moved and pasted under it; a parent that is a
  value (an option, a node another block's value names); a value already
  there kept; a hidden field kept empty; the parent's later change leaving
  the row's value; a single field taking the first; before the defaults.
- `load-version.test.ts`: the corpus gains a definition with
  `:FROM_PARENT: t` (LOAD_VERSION rises); the writer's round trip keeps it.
- `kept-index.test.ts`, `document.test.ts`: a definition switched on.
- e2e: the switch in a field's settings, a task Tabbed under a meeting
  taking its projecto, and undo.
