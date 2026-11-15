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
  relaunch and on the phone: `:WHERE: {"filter":…}`, the query's JSON as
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
  whose file holds `:FILTER: hide-done` (none of showoff's 62) keeps it,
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
- `view-drawer`: `:WHERE:` written only while set, read back, and Emacs
  ignoring it (the Emacs test, CLAUDE.md rule 4).
- `load-version.test.ts`: the corpus gains a list with `:WHERE:`
  (LOAD_VERSION rises); `document.test.ts`: the view row's column.
- e2e: a page filtered by text and by a tag, the line and Clear, a relaunch
  keeping it, a row typed out of the filter staying until left; a search
  node's panel without Completed.
