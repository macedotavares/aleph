# FD — The fields stage

From `TASKS.md`: Properties & tags, "Default values and system variables in
properties", "Turn a mention into a field value" and "Types on blocks";
Search, "Clauses relative to the search node"; Org file & data integrity,
"Should a property value keep children?". With your answers of 2026-10-05,
08 and 09. The roadmap names one stage and asks its plan to split it:
five, each its own commit, smallest first.

**Status: planned and shipped 2026-10-09, overnight.** Each stage's state is under it.

## FD1 — A mention into a field value

*2026-11-24:* a field whose values are nodes is a Free field with Values · Nodes, where this section says Search result ([one-field-type-for-writing.md](./one-field-type-for-writing.md)).

Your answer (2026-10-08): Aleph guesses nothing. Right-click a pill, and
the menu lists the fields of the row's tags that accept its node (the row
"Rebrand para a [[Lardo]]", tagged #projeto, offers Cliente, a Search
result over #empresa); picking one sets the value, and the pill stays in
the text.

- **Which fields accept a node**: a field the row has, from its tags or its
  own, that is a Search result with no source (any node), a Search result
  whose source finds the node, or a field with fixed options among which
  the node is one. A field already holding the node isn't offered.
- **The entries**: "Set as Cliente", one per field, after Edit label.
- **Setting**: a field with several values gains it, last; a field with one
  value has it replaced. One undo step.

**FD1 shipped 2026-10-09.** `services/field-mentions.ts`
(`fieldsTakingNode`: the row's fields, a Search result's sources run, a
fixed field's options read as its cells resolve them); the pill's menu
entries from `hooks/useFieldMention.ts`, read when the menu opens on a
pill. Tests: `field-mentions.test.ts`, `e2e/field-mention.spec.ts`.

## FD2 — "This node" in clauses

Your answer (2026-10-08): any clause that takes a node can take "this
node" (the block the search node sits under) or "this node's parent"; in a
tag's template, each tagged block's copy finds its own results.

- **The node picker** of every clause that takes a node (the relation
  clauses, a field's value) offers "This node" and "This node's parent"
  first.
- **In the query**, a node is named by id; these two by words,
  `{"this": "node"}` and `{"this": "parent"}`, so a template's copy keeps
  them, and each copy reads them from where it sits.
- **When it runs**, "this node" is the search node's parent (its first
  place), "this node's parent" that block's parent. A search node with no
  parent finds nothing for the clause.

**FD2 shipped 2026-10-09.** The words are `"this"` and `"this-parent"`
where an id would be (a relation's `target`, a value's `refBlockId`;
`THIS_NODE`, `resolveThisNodes` in `@aleph/shared`), resolved by
`executeSearchQuery`. A tag's Template copies a search node with its query
(`template-broadcast.ts`, `deepCopySubtree`), an untitled one too; a copy
follows its source's kind (`setBlockKind`) and query (`setSearchQuery`)
while it holds what the source held. Tests: `this-node.test.ts`,
`e2e/this-node.spec.ts`.

## FD3 — A clause on what a block holds

Your answer (2026-10-08): a search clause on what a block holds (a code
block, a link, a number, a date), backed by `blocks.type`, written at each
save and at load so a kept index still equals a rebuild. The code-block
clause becomes one of its kinds.

- **The kinds**: code (a code block), link (its text holds a link, to a
  node or to the web), number (its text is a number), date (its text holds
  a date link or a timestamp).
- **`blocks.type`** holds the text's kind (link, number, date), worked out
  from the text whenever the text is written, at load and at each edit. A
  code block's kind stays its `:KIND:`.
- **The clause** is the Kind clause's list, which gains the three; the
  stored `{"kind": "block-kind", "is": "code"}` keeps working. Its sense
  and its kind are two selects, "Kind [is | is not] [a date]", as the Date
  clause splits its field and its op (review, 2026-10-09; one select held
  the twelve combinations before).

**FD3 shipped 2026-10-09.** Migration v42: two triggers on `blocks` (after
an insert, after the text or kind changes) set `type` from the text, in
SQL, so every path that writes a block's text keeps it, the load
included, and a kept index equals a rebuild; one backfill when the
triggers arrive; a partial index on `type`. A day link is read by its
label ("Friday, 9 October"), which the @ menu and the picker write: a link
to a day relabelled by hand reads as a link. `Block.type` is the
`ContentKind`. Tests: `content-kind.test.ts`.

## FD4 — Defaults and system fields

Your answer (2026-10-08): Created and Last edited are live, read-only
fields read from `:CREATED:` and `:UPDATED:`, never written twice; any
field can have a default, a fixed value or Today for a date, written when
the tag is added, and editable.

- **System fields** are two types a definition can take: Created and Last
  edited. A field of either shows the block's time, read only, and writes
  no value: the drawer already has it.
- **A default** is a definition's setting row, Default: for a date, None or
  Today; for a checkbox, None, Yes or No; for fixed options, None or one of
  them; for text and numbers, a typed value. Kept as `:DEFAULT:` on the definition, written only when
  set (`today`, an option as its link, or the text).
- **When it applies**: a tag added to a block (by #, the menu, a paste, a
  template) writes each of the tag's fields' defaults the block has no
  value for. The value is an ordinary value from then on.

**Revised 2026-10-13** ([`system-variables.md`](./system-variables.md)):
Created and Last edited are no longer types. A Date field is set by You or
by a system variable (`:SET_BY: created`), and a Date's default copies one
(Today, Now, Block created).

**FD4 shipped 2026-10-09.** Types `created` and `edited` (shared
`isSystemFieldType`): a read-only cell (`PropertyField`), no Multi or
Default row, left out of the property clause. Migration v43:
`property_definitions.default_value`, from and to `:DEFAULT:`.
`services/field-defaults.ts` (`applyFieldDefaults`) runs in `addTag`, over
the tag's fields and those it inherits, and returns the values it wrote
in the receipt, which undo removes. A paste of Org with tags adds them
without `addTag`, so it writes no defaults. The Default row
(`PropertySettingsRows`). Tests: `field-defaults.test.ts`,
`e2e/field-defaults.spec.ts`.

## FD5 — A value keeps children

Your answer (2026-10-08 and 09): shape (a), a value grows children. A
value shared by several blocks is a clone, and the rules for clones in an
outline apply as they are (one full heading, link lines elsewhere).

- **On screen**: a value's row takes children as any row does: Enter at
  its end makes a child once it has one, Tab under it, its bullet opens
  them.
- **In the file**: under the holder's heading, before its own children, a
  heading for the value, `:KIND: value`, holding the value's children; the
  value stays on its drawer line. A value several blocks share is written
  in full under the first holder and as a link line under the others.
- **At load**: a `:KIND: value` heading is the value block named by the
  holder's drawer line; its children are its children.

**FD5 shipped 2026-10-09.** `VALUE_HEADING_KIND` in `@aleph/org`; the
writer's model works out each holder's value headings
(`setValueHeadings`: a value block with children and no placement, under
its first live holder by id) and the serializer writes them before the
holder's children (`writeBlock`), the heading's own lines cached as any
heading's. The load inserts the heading's block unplaced, with no kind,
and places its children under it. Library filing counts a live block's
values as live, so their children are. Shift+Enter on a value is refused
only on a Date, and opens the row on the child it makes (review fix,
2026-10-09: a value's children start folded, so the first child landed
hidden and never took the caret). Tab and Shift+Tab on a value, and
Shift+Tab on a value's first row, ring the bell and move nothing (your
answer of 2026-10-09: a field's values are a set, and those keys would
change the field's data); deeper rows indent and outdent as anywhere. In
a block's Properties table, Shift+Tab on a value keeps going back to the
field's name, the table's own gesture, and rings only where there is no
name to go to. Every other no-op indent, outdent or move rings too (your
third look, same day; the list is in TASKS.md's Status). Tests: `value-children.test.ts`, `org-writer.test.ts`,
`kept-index.test.ts`, `e2e/value-children.spec.ts`.

**FD shipped 2026-10-09**, its five stages.

## Tests

Each stage: its service, the file round trip where it writes, the writer
test where it reads a new table, the kept index where it keeps a state,
and an e2e of the gesture.
