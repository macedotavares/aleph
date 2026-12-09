# V1 — Sort, filter and group

From `TASKS.md`, Outliner: "Sort, filter and group for outlines and search
nodes" (filed 2026-10-04) and "Hide completed tasks" (filed 2026-10-07),
with your answers of 2026-10-08. One stage: hiding completed tasks is the
first filter.

**Status: planned and shipped 2026-10-09, overnight** (As built, below).

## Your answers

- Sort, filter and group join phase 1, group's headers included, ahead of
  T8's other views (Parked) (2026-10-08).
- A sort is a view, kept as a drawer key on the parent or the search node;
  the file keeps your order, and a drag in a sorted list offers to turn
  the sort off (2026-10-08).
- A group is headed by the value's node as a row in a header's dress
  (caption type, no bullet), keeping the row's click and menu (rule §10); a
  value that isn't a node (text, a number) gets a plain label (2026-10-08).
- Hide completed tasks is a filter on each outline, set on a parent or a
  search node and kept in the file; no app-wide switch (2026-10-08).

## The design

**Where it's set.** "View…" on a row's menu, the page title's, and the
palette's, and a button at the title's top right, shown while the pointer
is over the title, with a dot while a view is on (review, 2026-10-09): a
small panel under the row with Sort (your order, text, date
created, date edited, or a field; ascending or descending), Group (none,
or a field) and Completed (show, hide), and Clear, which takes the whole
view off at once while one is set (review, 2026-10-09). Each change is
saved at once and is one undo step. It applies to the list under that block wherever the
list shows (the row's children, its page) and to a search node's
results. Sort and Group offer the fields that apply to the list's rows:
those their tags bind, inherited ones included, and those a row holds a
value in, with the field set kept in the list (review, 2026-10-09).

**In the file.** Three keys on the block's drawer, after `:QUERY:`, each
written only when set:

```
:SORT: created desc        text, created or edited; or field <key>; desc when high to low
:GROUP: field status       a field, by its drawer key, as :HIDDEN: names one
:FILTER: hide-done
```

A field is named by its drawer key, so a rename moves the key, as it
moves a value's. A key that names no field loads as no sort or no group.

**Showing a list.** The list's rows arrive in your order, each with its
place in the view and its group. The outline draws them in the view's
order, a group's head before its first row. Every edit reads the list in
your order, so a new row's position is always between two neighbours in
the file:

- Enter makes a row after this one in your order; the list shows it where
  the sort puts it.
- Tab indents under the row shown above, in its group.
- A move by hand (Cmd+Shift+↑/↓, a drag within the list) in a sorted list
  asks first: "Turn the sort off?" Yes turns it off (the group and filter
  stay) and moves; no leaves both. Rows dragged in from elsewhere land in
  their sorted place.

**Sorting.** Text compares as it reads (links by their labels, numbers by
value); a field compares its first value: an option by its place among
the field's options, a number as a number, a date by its day, the rest as
text. Rows with no value come last, whichever way the sort runs. Ties keep
your order.

**Grouping.** By a field's first value. Groups follow the value's order
(an option field's options, as listed); the rows with none come last,
under "No <field>". A value that is a node (an option, a mentioned node:
a block with a place, or one several values hold) heads its group as that
node's row, in a header's dress: the caption size, semibold, its bullet
hidden with its column kept, its menu kept, and a click hoists the node
along the list's path, so the trail reads where you came from (review,
2026-10-09). Any other value heads it as a plain label, and equal values
share one group: a value block of the row's own, which every value the app makes
has, is text here.

**Hide completed.** Done tasks (a ticked checkbox, or a tag's task in its
done state) leave the list.

**Saying so.** A row whose list has a view shows a muted chip naming it
("Created ↓ · By status · Done hidden"), the sentence in its tooltip, on
a line of its own under the row's text while the row is open (2026-10-11,
below); on a page and under an open row, on its own line right above the
list, under the Properties (2026-10-11). A click opens View….

## Not in V1

- A view isn't copied with a Duplicate, a copy or a paste.
- One sort key; no grouping by tag; a multi-valued field groups by its
  first value.
- The sidebar's pins and a link's peek show the filter, in your order.

## Tests

- Unit: the drawer round trip, a rename moving the key, sorting and
  grouping with options, hiding done tasks, clearing; the writer's save
  equal to a full render; the kept index equal to a rebuild after a
  view's field went to the trash.
- e2e: a grouped, sorted list and its heads; Tab under the row shown
  above; View… hiding completed tasks, in the file, undone; a move in a
  sorted list asking, then moving.

## As built (2026-10-09)

- Migration v41: `block_views` (sort key, sort field, direction, group
  field, hide done). Loaded from the drawer by `readDrawerView`; written
  by the writer's model, which tracks the fields a view names so a rename
  re-renders the drawer (`viewDrawerValues`); watched by a writer
  trigger; carried by history's restore and the Trash. `settleViews`
  drops a sort or group whose field the file leaves out, at each open.
- `services/views.ts`: `getBlockView`, `setBlockView`, `attachViews` (a
  row's own view, for its chip) and `placeInView` (the filter, then each
  row's `view`: its rank, its group, whether the list is sorted). It runs
  in `getChildren` and on a search node's results, which arrive in the
  view's order since they have none of their own.
- Renderer: `lib/view-rows.ts` lays a list out; `GroupHead` (the node's
  `OutlineItem` with the new `header` decoration, or a label);
  `ViewPanel`; `ViewChip`; `lib/sort-off.ts` and `SortOffDialog` for the
  question; the `setBlockView` undo step.
- Tests: `services/views.test.ts`, `org-writer.test.ts`,
  `kept-index.test.ts`, `e2e/views.spec.ts`.

## Review fixes (2026-10-09)

- R2, the duplicated groups: each row's value is a block of its own, and
  groups were keyed by that block, so every recipe's "4" headed a group of
  one. `placeInView` keys a value by its text unless it is a node.
- R2, the fields that apply: `services/view-fields.ts` (`viewFieldIds`,
  channel `view_field_ids`) reads the list's children and a search node's
  results, then their tags' effective fields and the fields they hold
  values in. `ViewPanel` lists those, and the field already set.
- R2, the View button: `PageViewButton` in the title wrapper, Fluent's
  `options` with a dot in the accent while `isNoView` is false; it opens
  `ViewPanel` with itself as the trigger, so a click toggles. Design-system
  D69 has the dress.
- R2, the head's trail: `GroupHead` calls `onHoist(nodeId, ancestorIds)`,
  the walk a bullet makes, in place of `jumpToBlock`; the title under a
  parent that doesn't hold the node finds no row, and its row-bound
  actions stay off.
- R2, Clear: a `btn btn--ghost` in `.view-panel-footer`, while
  `isNoView` is false; it saves `NO_VIEW`. Your second look (2026-10-09):
  the title's View button stays while a view is on (`.is-on`), and
  "Clear" sits beside the chip too (`ViewChip`), on the row and under the
  title. A label head (equal text values) opens nothing, having no page;
  an option's head hoists as before. Your third look (2026-10-09): Clear
  takes the chip's box, so the two centre together in both places;
  `e2e/views.spec.ts` measures it.

- 2026-10-11 (autopilot), Home, the Library and a day: their titles carry
  the View button and the view's chip too (`SectionTitle` and
  `CalendarTitle` in `Outliner.tsx`). The button sat behind the title's
  menu, which an anchor has none of, and a day's title had only "View…" on
  its right-click. The main process already applied a parent's view to any
  list and the file already carried the keys on any heading; a sort on Home
  is `:SORT: text` in Home's drawer. `e2e/views.spec.ts` holds it.

- 2026-10-11, your look at Home: Home's panel said "Your order" while
  "Created ↓ Clear" sat on its first row. Home had no view; the chip was
  the Tarefas search node's own (`:SORT: created desc`), drawn at the
  row's right, where it read as the page's and pushed the row's tags onto
  a line of their own. A row's chip now has a line of its own under the
  row's text, after its note, in the text column (`.row-view`), and shows
  only while the row is open (`collapsed` false), when its list is on
  screen. The audit of the other places found two more: View… read the
  view once, when it opened, so an undo while it was open left it showing
  the old view, and its next change saved that back (it now reads again on
  the block's, its list's and its results' topics); and a field in the
  trash, which a view keeps until the next open settles it, dropped out of
  the panel's options, so the select fell back to "Your order" or "None"
  (the field the view names keeps its option, by name, `useFieldName`).
  `e2e/views.spec.ts` holds all three.

## What a row shows: `:SHOW:` (2026-10-14)

Two items from `TASKS.md` in one build, at your word of 2026-10-14: "row
details in a sorted list" (Outliner) and "show paths on a search node's
results" (Search).

**Your answers.** The field a list sorts by shows on each row by itself,
muted at the row's end; a "Show" row in View… adds other fields or hides
that one, saved with the view (2026-10-13). A "Show paths" switch in a
search node's View…, off by default, written to its drawer only when on
(2026-10-13). Both in one drawer key, `:SHOW:`, after `:FILTER:`, written
only when it differs from the default (2026-10-14).

**In the file.** A comma-separated list of what each row shows:

```
:SHOW: path, field tempo, field pessoas
:SHOW: none
```

`path` is each result's path; `field <key>` a field, by its drawer key, as
`:GROUP:` names one. The default is no path and the sort's field when the
list sorts by one, and then nothing is written. Once anything differs the
line holds the whole list, so `:SHOW: field pessoas` on a list sorted by
`tempo` shows `pessoas` alone, and `:SHOW: none` on it hides `tempo`. A
key that names no field is dropped at the load, as `:GROUP:`'s is.

**In the index.** Two columns on `block_views` (the first migration after
the baseline): `show_fields`, the shown fields' ids as a JSON list, NULL
for the default; and `show_path`. A list equal to the default is kept as
NULL, at every write, load, restore and settle, so the kept index is what a
load of the file gives.

**On the row.** Each shown field's values at the row's end, after its tags,
muted, as their cells show them (a date "Thursday, 8 October"; an option
or a node by its text), a field's values joined by commas and fields by
" · ", the field's name in the tooltip. A row with no value in a field
shows nothing for it. A decoration of the row (rule §10): `placeInView`
gives each row its `details`, and `OutlineItem` draws them wherever the
list shows, a page, an open row or a search node's results.

**Paths.** With the switch on, each of a search node's results has its path
above it, as a References entry has: its place outside the Library, the
oldest if it has several (`pathParentId`, `buildAncestorPaths`), a crumb
opening that place. The switch is in a search node's View… alone; `:SHOW:
path` on another heading is kept and draws nothing.

**View….** A "Show" row: each shown field as a chip with ×, then a select
of the fields that apply. Under it, on a search node, "Paths" and a switch
(D92: a yes-or-no is a `Switch`). The chip under the row names them:
"Paths", "Shows tempo, pessoas".

**As built (2026-10-14).**

- Types: `BlockView.showFields` (null for the default) and `showPath`;
  `shownFieldIds`, `withShowSettled` and `:SHOW:`'s words
  (`formatViewShow`, `parseViewShow`) in `@aleph/shared`;
  `ViewPlace.details` and `ViewPlace.path`.
- The file: `:SHOW:` read by the parser (`viewShow`), written after
  `:FILTER:`, `SHOW` reserved. `viewDrawerValues` compares the list with the
  default of the sort it writes, a field the file leaves out dropped from
  both, so the save equals a full render.
- The index: migration v2 adds `block_views.show_fields` and `show_path`.
  `writeViewRow` writes a view settled (the load, `setBlockView`, restore);
  `settleViews` drops a trashed field from the list and settles it again.
  The writer's model counts shown fields among a view's, so a rename
  re-renders the drawer.
- A list: `placeInView` gives each row its `details` (`shownDetails`: a
  date's value string, a block value's text, a trashed field none), a list
  that only shows keeping your order; `executeSearchQuery` adds each
  result's `path` with paths on (`pathParentId`, `buildAncestorPaths`).
- Renderer: `RowDetails` in the row's extras, inside `.block-tags` when the
  row has tags; the path in `BlockRowShell`'s `above` slot; View…'s Show row
  (`ShownField` chips, a `Select`) and Paths (`Switch`); `ViewChip`'s
  "Paths" and "Shows …" (`ShownNames`).
- Tests: `services/views.test.ts` (the sort's field by itself, the whole
  list written and read back, `none`, a default list kept null, a rename,
  a non-field refused, a search node's paths), `org-writer.test.ts` and
  `kept-index.test.ts` (shown fields, one trashed), `e2e/views.spec.ts`
  (adding a field and taking the sort's off, in the file, undone; Paths,
  in the file, a crumb opening the place).
- The first look found the details wrapping alone under a tagged row's
  bullet in a narrow window, the text keeping two thirds of the row; they
  sit inside the tags' group since, and wrap with it.

## The View options in line under a page's title (2026-12-09)

Backlog macedotavares/aleph-backlog#73, plan [view-options-in-line.md](./view-options-in-line.md); design-system D147.

**Your answers.** 2026-11-24: in line for a page's title alone (its button and the view's chip open it); a row's chip and menu keep the floating panel; the button looks pressed while open; the options stay open while you click in the rows; the button again, Esc or leaving the page closes them. 2026-12-09, answer 2: the options open right under the title, above the Properties, whether or not the page has Properties.

**How it works.**
- One state for the page (`contexts/PageViewOptions.tsx`, `PageViewOptionsProvider` in `Outliner`): open for one page, shut by an effect when the page changes, so a hoist, Back, a crumb or a jump leaves it closed.
- One renderer, two containers: `ViewOptions` (in `ViewPanel.tsx`) holds the rows; `ViewPanel` floats it, `PageViewCard` (in `components/outliner/PageLines.tsx`) carries it in line, in a `CollapsibleBody` that grows once its contents have loaded. Loading and saving moved to `hooks/useBlockViewSettings.ts`.
- The card sits after the title and its "Made in" line, above the Properties; the view's chip keeps its own line above the list. A chip press with the title scrolled out above sends the page to its top in one frame.
- A key press on the button or chip, and View… from the title's menu (`BlockMenu`'s `openView`), focus the first control once loaded; closing from inside returns focus to the button. Esc on `window` (bubble phase) closes it after a row or a popover has had its turn.

**Tests.** `src/contexts/PageViewOptions.test.tsx` (eight cases), `e2e/view-options-in-line.spec.ts` (14 tests), the inline test in `e2e/view-panel-layout.spec.ts`, and `e2e/pressed-buttons.spec.ts` for the button's pressed look.
