# A list's filter, by any criterion a search node has

The backlog's item of 2026-10-20 ("Add text filter to view options"), with
your answers of 2026-10-21 and 2026-11-14 written under it. A list's View
panel filters its rows by any criterion a search node offers, text among
them, kept with the view; a search node's View panel keeps Sort, Group, Show
and Show paths, its criteria all in its query.

## What it does

- **Where**: the View panel of a page or of a row's own list (V1's panel,
  `docs/plans/views.md`), a Filter row under Sort and Group. Its editor is a
  search node's criteria editor, the same component (rule §10): tags,
  fields, relations, text, meaning, tasks, shape, kind and time, combined
  as a search node combines them. Text matches by S5's rule (`search-words.ts`).
- **What shows**: the rows that match, each under its parents up to the
  list's top, so a meeting stays with its matching row under it. A parent
  shown only as a matching row's context is drawn as itself, with its
  other rows left out.
- **Kept with the view**: in the list's drawer, beside `:FILTER:`, after a
  relaunch and on the phone: `:FILTER_QUERY: {"filter":…}`, the query's JSON as
  `:QUERY:` holds a search node's, written only while set. (Taken as: a key
  of its own, since `:QUERY:` makes its block a search node.)
- **A line at the list's top** says it's filtered: "Filtered: 3 of 12 rows",
  with Clear, as the Library's Orphans view says it (D-entry of the view
  chip). The View button carries its dot while a filter is set (V1).
- **Kept current** as rows change, by the search machinery (EA8): the
  filter is a query held to the list's subtree, re-tested on each change
  set's rows (`search-kept.ts` keeps it as it keeps a node's results), and
  a long list is read by window through it (EA10).
- **A row you're typing in** that stops matching stays until you leave it.
- **Completed** (`:FILTER: hide-done`) stays on an outline page's panel as
  it is; whether it becomes the filter's Task criterion is the build's
  call, the file keeping what it has (taken as: it stays its own row, so no
  workspace's file changes).
- **A search node's View panel** keeps Sort, Group, Show and Show paths;
  Completed leaves it, its query's Task: open saying the same. A search node
  whose file holds `:FILTER: hide-done` (none of evalspace's 62) keeps it,
  the panel showing the row only while it is set, to turn it off.

## States and motion

| State | What shows | Motion |
|---|---|---|
| No filter | The Filter row's "None"; every row | none |
| Editing | The criteria editor in the panel, the list answering each change | rows leave and arrive as a search node's results do (D-entries of row presence): a fade, no travel for rows that stay |
| Filtered | The line "Filtered: 3 of 12 rows · Clear" at the list's top, the View button's dot | the line fades in over `quick`; Clear fades it out as the rows come back |
| Typing in a row that stops matching | The row stays | none until the caret leaves; then it leaves with the fade |
| On the phone | The list as filtered, its line | none (the phone draws its rows itself) |

## Tests

- `list-filter.test.ts`: the shown rows equal a whole run of the query over
  the list's subtree, matches and their parents, after each write of a walk.
- `view-drawer`: `:FILTER_QUERY:` written only while set, read back, and Emacs
  ignoring it (the Emacs test, CLAUDE.md rule 4).
- `load-version.test.ts`: the corpus gains a list with `:FILTER_QUERY:`
  (LOAD_VERSION rises); `document.test.ts`: the view row's column.
- e2e: a page filtered by text and by a tag, the line and Clear, a relaunch
  keeping it, a row typed out of the filter staying until left; a search
  node's panel without Completed.

## As built (2026-11-16, autopilot)

- **The keeper** (`services/list-filter.ts`, `ListFilters`): for each
  filtered list a window reads, every row under it (a walk of placements,
  a row placed twice kept once with both parents), the blocks its query
  matches (`retestBlocks` over those rows), and the rows shown. A change
  set re-tests the rows it names under the list, or walks the list again
  when a row moved in or out; the lists whose shown rows changed join its
  `lists`, which every window reads again, so no new change-set field or
  landing was needed. 32 lists kept at most.
- **The reads**: `ChildrenWindowRead.within` names the filtered list; a
  window under it reads its shown rows alone (`ChildRowsWindow.shown`), says
  where the rest sit as `hidden`, the positions P4's rules already step
  round for hidden done tasks, and counts a row's rows as the filter shows
  them. `ListFilterContext` carries the list down the outline, a page's or
  a row's own.
- **The row typed in** is held shown (`hold_filter_row`, sent on the
  editor's focus and blur); a row new to the list stays until the held row
  changes, so Enter makes a row you can type in. Letting go sends the lists
  it changes as a change set of their own (`sendLists`).
- **The editor** is `SearchSetupPanel` with a `source` (load and save the
  view's `where`) and `bare` (no disclosure), in the View panel's Filter
  row, "None" until asked for. A search node's panel has no Filter, and
  Completed only while its file holds one. The Library's view keeps no
  filter. (Replaced 2026-11-25: the Library has one, below.)
- **The phone** (built 2026-11-19): the snapshot carries each filtered
  list's `filter`, its counts and the nodes of the rows it shows under each
  node, which the main process runs from the session's keeper beside the
  search nodes' queries (`filterResults` in `org-sync/snapshot.ts`, a
  clause by meaning reading the vectors the Mac holds). The phone draws a
  list's rows within the nearest filter above them, as `ListFilterContext`
  carries it, a row's bullet opening only on the rows shown under it, and
  the line "Filtered: 3 of 12" under the page's title or an open row.
  `snapshot.test.ts` and the phone's `OutlineTests` hold it.
- Checks: `list-filter.test.ts` (shown rows equal to a fresh build after
  each step of the writer's walk, four filters, and every list whose rows
  changed named), `views.test.ts` (`:FILTER_QUERY:` round trip, an empty group
  writes nothing), `load-version.test.ts` (the corpus gains a `:FILTER_QUERY:`,
  LOAD_VERSION 14), `e2e/view-filter.spec.ts`.

## The panel's layout (2026-11-17, your look)

- It opens wide (640 px) with the filter's editor open: no "None" button
  to ask for it.
- Sort (with its direction), Group and Completed share its first line,
  which wraps where the panel is narrow.
- It stays inside the outline area, clear of the sidebar, and no wider
  than the room it has there (`outlineArea` in `lib/chrome.ts`, the
  placement's boundary in `lib/floating.ts`, read at each placement). In
  a panel under 420 px the label column folds over its controls.
- Filter's label sits on its editor's first line, "Match", within 0.75 px
  from the pixels.
- Checks: `e2e/view-filter.spec.ts` (one line at 1280 px with the sort's
  direction showing, inside the outline area at 1280 and 700 px, the
  label's alignment), and the specs of `views.spec.ts`.

## The Library (2026-11-25)

Planned in `docs/plans/library-filter.md`, built as written; its decisions
in short:

- **Its own nodes alone** (D1): the filter tests the Library's nodes, and a
  node opened in place shows all of its rows. A walk of everything under
  the Library would walk most of the workspace at every Enter inside a page.
- **With Show** (D2): Orphans and the filter keep what both keep. Orphans
  stays unsaved and goes back to All, as before.
- **The chip** (D3): "Filtered: 40 of 1,805" of the Library's nodes,
  "Orphans · Filtered: 2 of 12" of its orphans; its resting sort is never
  named, under a filter too. Every list's chip gives its numbers
  thousands separators.
- **Kept in the settings** (D4, D5): `library.view.where`, the
  `:FILTER_QUERY:` text as one string, so the document between devices keeps
  it whole. `applyLibraryView` brings it into the index at every open.
- **The keeper** (D6, D13): `LibraryFilter` (`services/library-filter.ts`),
  owned by `ListFilters` as `library`: a set of the matching node ids,
  built whole on the search thread from the query joined with "a child of
  the Library", the writes made meanwhile re-tested after; each change set
  then re-tests the ids it names. A large write holds its whole runs back.
- **The window** (D7): cut from the Library's kept order, the nodes the
  filter doesn't show skipped; with no kept order, read by `only`.
- **Typing** (D8): a Library node typed out of the filter stays until it's
  left. No node new to the list is held: the Library takes no rows typed
  into it.
- **The phone** (D9): the snapshot's `filter` names the Library's list
  alone, with `ownRows`, and the phone stops the filter there.
- **Empty states** (D11): the filter's, the orphans' as before, and with
  both on, "No orphans match the filter. Clear it to see them all."

| State | What shows | Motion |
|---|---|---|
| No filter | as before | none |
| Editing | the Library answering each criterion | rows leave and arrive as a re-read brings them, no travel |
| Filtered | "Filtered: 40 of 1,805", the View button's dot | the chip changes in place |
| Filtered with Orphans | "Orphans · Filtered: 2 of 12" | the same |
| None match | the filter's empty state, or the orphans' one | as the other empty states |
| Typing a node out of the filter | it stays | it leaves when you go, without travel |
| A node opened in place | all its rows | as any row's opening |
| On the phone | the matching nodes, the line under the title, each node's rows whole | none |

- Checks: `list-filter.test.ts` ("the Library's filter": its matches and
  rows, a node typed out of it, the search thread's catch-up, and a walk
  for each of four filters held to a fresh build, the Library named
  whenever its nodes changed), `list-kept.test.ts` (the Library read under
  its filter, with Orphans and without, cut from its kept order and equal
  to a whole sort), `list-window.test.ts` (every window under the filter a
  slice of the whole read), `statement-scans.test.ts` (a write's take and
  a window cut read no table whole), `library-view.test.ts` (the settings'
  round trip), `snapshot.test.ts` and the phone's `OutlineTests`
  (`ownRows`), `e2e/view-filter.spec.ts`, and the probe
  `audit/library-filter.spec.ts`.
