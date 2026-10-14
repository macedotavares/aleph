# Live search results

Asked for 2026-09-26: search nodes update by themselves when something
changes, in real time. Today they catch up on a reload. The example was an
open task that was done and got unticked, on the same screen as a search
for open tasks. It covers every change, tasks being one of them.

## Why results go stale today

A search node runs its query again when its own query changes
(`search:<id>`) or when something bumps the whole graph (`bump()` with no
topic). A tick, a keystroke, a tag, a move and most other writes bump
narrower topics (`block:<id>`, `children:<parent>`), so a search node on
screen never hears about them.

## The signal

Every write in the main process asks the flusher to rewrite the org file
(`ctx.requestOrgSync()`). That call is the one place that knows the graph
moved, whoever moved it: a component, history replay, the typing autosave,
or a write path added later. `requestOrgSync` now also sends
`aleph:graph-changed` to the window, once per burst in the same tick.

The renderer's data service turns it into a `graph-changed` topic bump,
with a short settle (50 ms) so a batch or an undo of many steps runs each
search once. `useSearchResults` listens to it, and only for a block with a
query: every `OutlineItem` calls the hook, and a plain row keeps to its own
`search:<id>` topic, which nothing else bumps. A refresh that returns the
same rows sets no state.

### Collapsed search nodes (2026-09-26, follow-up)

A collapsed search node shows no rows, and search results carry no task
state, so it shows no "2/5" count either. Running it after every write,
the typing autosave included, bought nothing. It listens to a second
topic, `graph-settled`, bumped once the writes have paused for a second,
and runs at once when it opens, so the rows it shows are current. The
sidebar's pinned tree follows the same rule: its chevron still appears
when a collapsed pinned search starts finding something.

Since 2026-10-14 (TASKS.md, Search, your answer of 2026-10-13), a node on
screen twice, a pin that is also a row on Home, shares one run: a run is
kept for its node and query at the writes it saw (`graph-changed`'s
version), while in flight and for two seconds after. So opening a node no
write has touched since it ran shows that run, which is current.

## Rows that stop matching under you (decided 2026-09-26, user)

Live results would pull a row out of the list the moment an edit inside the
search node stops it matching: tick it in an "open tasks" list, remove its
tag, retype the word the search looks for. The caret goes with it, and a
tick by mistake vanishes before it can be undone where it happened.

**Decided: it leaves when you move on.** While the last click or focus
landed inside the search node, a result that stops matching stays where it
was, struck through if ticked, and leaves at the next click or focus
outside that search node. Changes made anywhere else show at once, rows
that start matching show at once, and a node deleted or trashed leaves at
once. A changed query drops held rows at once. The alternatives were
"at once" (fully live) and "until the view reloads" (O8b's Q2, which this
replaces).

- **Inside** is the search node's row and everything under it (the
  `.outline-item` wrapper), or the whole page when the search node is
  hoisted. The sidebar's pinned tree holds nothing.
- **Menus, pickers and dialogs count as neither.** They render in portals on
  `document.body`, outside the app's `#root`, so a click in the right-click
  menu of a result keeps the row inside.
- **A held row stays fresh.** It is fetched again through `getBlockRow`,
  which returns nothing for a trashed node, so a delete from inside the
  search node still removes the row.

## Tests

- **Unit:** an open search node runs after every write; a collapsed one
  runs only on `graph-settled`, and at once when it opens; a row with no
  query never runs.
- **E2E:** unticking a task elsewhere on the screen adds it to an "open
  tasks" search with no reload; a ticked result stays struck through while
  the user is inside the search node, and leaves at the next click outside;
  text typed outside a search adds the row at once, and typed inside it
  stays until the user moves on; a pinned search shows its chevron once
  typing stops, and opens current.

## Docs

SPEC §6.7 (search nodes) loses the "until the view reloads" sentence; the
O8b plan notes that Q2 is replaced; `TASKS.md` records the item.
