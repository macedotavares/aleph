# A field filled from the row above

The backlog's item of 2026-10-19 ("option to automatically fill child's
fields with values from parent": a `#tarefa` under a `#reunião` whose
projecto is CardAvantaj starts with projecto CardAvantaj), with your answers
of 2026-11-14 written under it. A field switched on in its settings fills an
empty value from the row above, once.

## Built (2026-11-14 and 2026-11-16)

The first part, 2026-11-14 (85d3c47c): the switch (`:FROM_PARENT: t`,
`property_definitions.from_parent`, migration v30, LOAD_VERSION 13, the
field's settings row), and the fill whenever a tag brings the field to a
row under a parent holding it or being one of its values: a tag typed, a
child tag on a new row (T7), a paste of tagged rows. It rides in
`addTag`'s receipt (`defaulted`), so one undo takes it away with the tag.

The second part, 2026-11-16: a row a gesture puts under a new parent.

- **Which moves fill** (your answer of 2026-11-15): every forward gesture
  that puts a row under a new parent: Tab, Shift+Tab, a drag, a merge's
  rows joining the row above, Move to…, a selection's moves, a cut's rows
  pasted back in, a node pasted as a clone. An undo's move back fills
  nothing, since undo restores the exact state before. One undo takes the
  move and its fill together.
- **How an undo names the fill** (Claude's, 2026-11-16). A gesture's move
  carries a token the window makes (`withFillTokens` in `@aleph/shared`,
  `MoveOp.fill`; `recordMovePlacement` for the main process's way), and the
  fill's values take ids made from it (`fillValueId`: a UUID of version 8
  hashed from the token, the row, the field and the value's place), a
  private value's copy too. The step keeps the token. Its undo's move back
  carries it as `unfill`, and the main process takes away exactly the
  values with those ids, whatever else the field holds. Its redo carries it
  as `fill` again, so the values come back with the same ids. Nothing waits
  on the main process's answer, so an undo pressed before the move's answer
  arrives still takes the fill. A paste keeps one token in its receipt
  (`PasteReceipt.fill`).
- **The first frame** (your answer of 2026-11-16): below.

In `field-from-parent.ts` (`fillOnMove`, `unfillOnMove`, `moveFilling`),
`outline-edit.ts`'s `applyMove`, `paste-rows.ts`, the history's
`movePlacement` command and `replayOps`.

## What it does

- **Switched on per field**, in the field's settings rows: "Fill from the
  parent" (named "Fill from the row above" until 2026-11-24, 0157ff44), a
  Switch (D92), off by default. On, the definition's drawer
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
move; what the row shows is its bullet's disc (`facts.fields`, from
"shown" to "held").

**Your answer, 2026-11-16: the disc a moment after.** The row moves in
the first frame, and its disc follows when the main process's write
answers, with the change set, as a tag typed onto a row fills its field.
The prediction this section first planned stays out: two new facts on
every row a list reads (`fills`, `lends`), the second changing when
another row's value starts naming a node, and the page's own node held by
the window, which nothing holds today. It can go on top later.

A list a view sorts or groups by the filled field places the row by its
value. The window reads such a list ahead from the main process
(`previewOutlineEdit`), and the read-ahead makes the fill, so the row
lands where it stays, its disc with it.

## States and motion

| State | What shows | Motion |
|---|---|---|
| Switch off | The field's settings row, the Switch off | none |
| Switch on | The Switch on | the Switch's own |
| A row filled | Its bullet's field mark, its Properties holding the value when opened | none: the mark changes in the gesture's commit, as a tick's box does |

## Tests

As built, 2026-11-16: `field-from-parent.test.ts` (a Tab, its undo and
redo with the same ids; a page that is a value, the main process's way; a
move within one parent and an undo's move back fill nothing; a later
move's undo leaves an earlier move's fill; a field taken off; a cut's row
pasted back and a clone pasted, with the paste's undo and redo);
`outline-edit.test.ts` (the walk, status switched on, its gestures' moves
carrying tokens, the disc landing with the change set; a Tab into a list
sorted by status, read ahead with its fill); `history-store.test.ts` (a
move's undo and redo, the main process's way and at the key);
`outline-edits.test.ts` (the token rule); `e2e/field-defaults.spec.ts` (a
task Tabbed under a meeting, its disc, undo and redo). The plan as written
before them:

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
