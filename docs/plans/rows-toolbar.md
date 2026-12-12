# The rows' toolbar

Backlog macedotavares/aleph-backlog#112, from your Inbox of 2026-11-27
("Bulk actions: when multiple rows are selected, a toolbar (similar to text
selection's) appears with actions that can affect them all at once": tags,
the fields they share, move, delete, "etc. (what else?)"), and your answer
of 2026-11-30 to the last (C): tags, the fields the rows share, Move to,
Delete, Duplicate, Indent and Outdent, Remove a tag, and Tick done.

**Status: planned 2026-12-09; part 1 built the same day** (cloud,
`claude/ecstatic-hamilton-n6gj8c`). Parts 2 and 3 built 2026-12-12, on your
answers of that day (Decided, parts 2 and 3).

## What exists

A selection of rows (O3, `docs/plans/o3-selection-batch.md`) already runs,
each as one undo step:

- **Keys** (`useSelectionActions`, `components/outliner/canvasHooks.ts`):
  Backspace or Delete, Cmd+↑/↓ (move), Tab and Shift+Tab, Cmd+Enter (the
  tasks: all plain become tasks, open ones are ticked, all done lose their
  box), Cmd+D (Duplicate), Shift+↑/↓ (grow or shrink).
- **The row's menu**, opened on a selected row: Move N blocks to…,
  Duplicate N blocks, Delete N blocks, Put N blocks under a new row, Add
  tag to N blocks (`lib/selected-tag-targets.ts`: a tag chosen on a
  selected row lands on every selected block). A tag chip's × on a selected
  row takes the tag off every selected block that has it
  (`remove_tag_from_blocks`).
- `SelectionContext`'s `SelectionActions`: delete, move to, duplicate, the
  selected block ids and the selected rows' places.

What is new: the toolbar, a button for each of these, Tick done as a write
of its own (below), and, in part 3, setting a field across the rows.

## Decided (the cloud's, 2026-12-09; each yours to change)

- **When it shows**: two or more rows selected, however the selection was
  made (a sweep, Cmd+click, Shift+click, Shift+↑/↓). Not while a sweep or a
  drag runs. One selected row shows none: its menu and its keys are there,
  and Space opens its file (#146). The text selection's toolbar shows for a
  mouse selection alone; a selection of rows is made to act on, by mouse or
  by keys alike.
- **Where**: on the floating toolbar's surface (D86, `FloatingToolbar`),
  centred over the first selected row on screen, flipping below it near
  the top of the view, following it as the page scrolls. A first row the
  window leaves out hands it to the next one shown.
- **The buttons, in order**: Move to… (`folder_arrow_right`), Duplicate
  (`square_multiple`), Indent (`text_indent_increase_ltr`), Outdent
  (`text_indent_decrease_ltr`), Tick done (`checkmark`, while a selected
  row is an open task), a rule, Delete (`delete`). Icons with their names
  and keys in the tooltips, as the other two toolbars. Part 2 adds Add tag
  and Remove a tag after Move to…; part 3 the shared fields.
- **What each runs**: what its keys or the menu run, the same write, one
  undo step, refused where they refuse (a value row has no indent, a
  Library entry asks before it goes). Move to… opens the menu's Move N
  blocks to… picker over the toolbar. Delete asks what the menu asks.
- **Tick done**: every selected open task ticked, one undo step, the rows
  not tasks and the tasks done left alone. Cmd+Enter's toggle stays as it
  is; the button does the one thing its name says.
- **States and motion**: in with the overlays' pop, from the row's edge it
  stands on; out at once when the selection drops under two rows, on a
  press that leaves (Move to…'s picker takes its place; Delete's ask), or
  when the sweep or a drag starts. A button's hover and press are
  `ToolbarButton`'s. The toolbar's buttons never take the focus, so the
  selection holds through a press.

## Parts

1. **The toolbar over what a selection does today** (built 2026-12-09):
   Move to…, Duplicate, Indent, Outdent, Tick done, Delete.
   `components/outliner/RowsToolbar.tsx`, in both shells;
   `hooks/useTickSelected.ts` for Tick done. Tests:
   `e2e/rows-toolbar.spec.ts`. The efficiency catalogue gains "Tick done,
   a selection" (Tick done is the one new write); the other buttons run
   writes the catalogue already measures by their keys.
2. **Tags** (built 2026-12-12). Add tag (`tag`) and Remove tag
   (`tag_dismiss`) follow Move to…. Add tag opens the tag picker over the
   toolbar (`PickerPopover`, the tags that match, then "Create #…" for a
   name no tag has); the tag lands on every selected block that lacks it,
   in one call, `add_tag_to_blocks` (`addTagToBlocks`, `services/tag-edits.ts`),
   recorded as a run of `addTag` commands, one undo step. A tag picked on a
   selected row's own tag input goes the same way (`hooks/useTagBlocks.ts`).
   Remove tag lists the tags any selected row carries, each with its count
   ("2 of 3"), read in one call (`selection_facts`,
   `services/selection-fields.ts`), and takes the one picked off the rows
   that carry it (`remove_tag_from_blocks`, recorded as a run of `removeTag`
   commands, which the undo puts back in one call). Its button is always
   there: knowing whether a selected row carries a tag would read the index
   at every change of the selection, so an empty picker says "These nodes
   have no tags." instead.
3. **Fields the rows share** (built 2026-12-12). Set property (`text_field`)
   follows Remove tag, always there for the same reason. Its picker lists the
   properties from `selection_facts`, each with its value beside it: the one
   every row holds, "Mixed", or "Empty", and "· 2 of 3" when not every row
   has it. A property picked opens the value picker in its place
   (`lib/field-value-items.ts`): Yes and No for a Boolean, the day typed
   words name for a Date (today with nothing typed), the options or nodes a
   property that keeps to a pick takes, and otherwise what is typed (a number
   for a Number) then the values in use. The value is set by one service,
   `set_field_on_blocks` (`setFieldOnBlocks`, `services/selection-fields.ts`):
   on each block that has the property, its values go and the one set takes
   their place; a block without it is skipped. A value's node that lived in
   it alone goes to the Trash, as a removed value's does. Its receipt holds
   each block's values as they were, and its undo, `undo_set_field_on_blocks`,
   puts them back. Both run in LONG steps from `LONG_ROWS` blocks. The window
   records it as one `setFieldOnBlocks` command (`hooks/useSetField.ts`), and
   Repeat (#144, part 2) calls the same function with the property and the
   value it remembers.

   **States and motion** (parts 2 and 3): the three buttons are
   `ToolbarButton`s, with its hover and press. A press puts the button's
   picker in the toolbar's place, as Move to… does: the toolbar goes at once
   and the picker comes in with the overlays' pop (`PortaledAutocomplete`).
   Set property's second step, the value, replaces its first in place, with
   no motion of its own. A pick or Escape closes the picker at once; the
   rows change with their own motion (a chip's arrival or leaving, a value's
   row). The toast for a partial set comes and goes as every toast does.

## Decided, parts 2 and 3 (your answers of 2026-12-12)

1. **Remove a tag** lists every tag any selected row carries, each with how
   many of the selected rows carry it.
2. **The fields offered** are any field one selected row has: a value of
   it, or a tag of the row that gives it. A field a formula or a variable
   sets is no one's to fill, and is left out; so is a field the row hides.
3. **A field whose rows hold different values** shows "Mixed". Setting a
   value replaces every row's values of that field with the one set, as one
   undo step.
4. **A selected row that lacks the field** is skipped. When one is, a toast
   says how many changed, in the copy guide's word for a count: "Set Due on
   4 of 6 nodes".

And the answer of 2026-11-30: the toolbar carries tags, add and remove.

## Not in this plan

The phone: it has no selection of rows. A toolbar over a selection that
spans two lists: each button acts as its keys do, on the rows they reach.
