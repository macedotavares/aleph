# The rows' toolbar

Backlog macedotavares/aleph-backlog#112, from your Inbox of 2026-11-27
("Bulk actions: when multiple rows are selected, a toolbar (similar to text
selection's) appears with actions that can affect them all at once": tags,
the fields they share, move, delete, "etc. (what else?)"), and your answer
of 2026-11-30 to the last (C): tags, the fields the rows share, Move to,
Delete, Duplicate, Indent and Outdent, Remove a tag, and Tick done.

**Status: planned 2026-12-09; part 1 built the same day** (cloud,
`claude/ecstatic-hamilton-n6gj8c`). Parts 2 and 3 wait on the questions
below.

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
2. **Tags.** Add tag opens the tag picker over the toolbar; the tag lands
   on every selected block (`selected-tag-targets`). Remove a tag lists the
   tags the selected rows carry, each with how many carry it, and takes the
   one picked off every one of them (`remove_tag_from_blocks`, which
   already runs in LONG steps).
3. **Fields the rows share.** A picker of the fields, then the value, set
   on every selected row in one undo step, in LONG steps past `LONG_ROWS`.

## Questions before parts 2 and 3

1. Remove a tag: the tags any selected row carries (with a count), or only
   those every selected row carries?
2. Which fields count as shared: those every selected row has a value for
   or a tag gives it, or any field one of them has?
3. A field whose rows hold different values: show "Mixed" and replace all
   with the one set, or add the value beside each row's own (for a field
   that takes several)?
4. A value set on a row that has no such field yet: does it gain the field
   (as typing `field::` on it would), or is the row left out?

## Not in this plan

The phone: it has no selection of rows. A toolbar over a selection that
spans two lists: each button acts as its keys do, on the rows they reach.
