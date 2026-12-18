# New since you last looked

Backlog macedotavares/aleph-backlog#132, from the brainstorm of 2026-11-26
and your "yes but maybe just highlight the rows": a search node's rows that
are new since you last looked are marked lightly, in place. The filing left
to the plan what "since you last looked" means and where that moment is
kept, since the files hold no view state like it.

**Status: planned 2026-12-09; the desktop half built the same day** (cloud,
`claude/ecstatic-hamilton-n6gj8c`). The phone's half waits for the Mac.

## What it is

You open a search node, read its rows, and leave. The next time you open
it, the rows that joined its results while you were away have a light
wash, in their place in the list. Nothing moves to the top, and the next
look clears the wash.

## Decided (the cloud's, 2026-12-09; each yours to change)

- **A look** is the time a search node's results are on screen: its page
  open, or its row open (expanded) on another page. The look ends when they
  leave the screen: you leave the page, fold the row, close the tab or the
  window, or quit. "Since you last looked" means since the end of the last
  look.
- **New** means a result that wasn't among the results when the last look
  ended. That covers a row made since, an older row tagged or edited into
  the query, and a row that left the results and came back. A row that
  joins while you are looking is new too, and takes the wash as it
  arrives.
- **The first look** at a node marks nothing, since there is no last look
  to measure from.
- **What is kept**: for each search node, the ids of its results at the end
  of the last look, in the window's local storage
  (`aleph:search-seen:<node id>`). This is transient view state, like a
  row's fold, so it stays out of the files, `.aleph/` and the index. All
  windows on a computer share it. Each computer, and the phone, keeps its
  own. The ids are written as the results show, and not only when the look
  ends, since a quit reaches no `pagehide` that writes them (found on the Mac,
  2026-12-18); storage reaches the disk some seconds after a write, so a quit
  within those seconds of a first look keeps nothing.
- **A long list**: past 5,000 results, nothing is kept and nothing is
  marked. A light mark doesn't help on a list that long, and the store
  stays small.
- **The mark**: History's "added" mark, the row's line on `--accent-wash`
  with `--radius-sm` (design-system D62, `is-history-added`), so new looks the
  same wherever Aleph shows it. A selected row shows the selection instead.
  It is a decoration on the row primitive (`BlockRowShell`, rule §10),
  keyed off the row's parent being a search node whose look marks it, as
  `useHistoryMark` keys History's marks.
- **A past version in view** (History) is no look: its results are the
  past's.

## States and motion

- No look yet, or the row is not new: the row as it is.
- New: the wash, from the moment the row shows. A row that arrives during
  the look fades in with the wash, by the row's own arrival motion.
- Leaving and coming back: the wash is gone from the rows you saw. A row
  that joined after you left takes it.
- The wash itself never animates: it appears with the row and goes with
  the next look.

## Parts

1. **The desktop** (built 2026-12-09):
   - `lib/new-results.ts`: the looks in progress, the kept ids, and
     whether a row is new. Held by `lib/new-results.test.ts`.
   - `hooks/useNewResultsLook.ts`: starts a look where a search node's
     results show (`usePageRows` for its page, `useRowStructure` for its
     open row), keeps the look's ids in step with the results, and ends it.
   - `BlockRowShell` reads the mark (`useNewResultMark`) and gives the row
     `is-new-result`.
   - Tests: `e2e/new-since-you-looked.spec.ts`.
2. **The phone** (built 2026-12-18): the same rule in the phone's own row
   drawing, with its own store in the app's defaults
   (`aleph:search-seen:<node id>`, `NewResults.swift`). A look is the search
   node's page on screen: the page reads the last look's ids as it appears and
   keeps its results as they show, so a result that arrives while it is open is
   marked too. The mark is the accent wash on the row (`Ink.newWash`), and a
   tap leaves the page, which ends the look. Not built: a search node's row
   opened under another page (the desktop marks those). Tests:
   `OutlineTests.swift`; seen in the simulator in both themes.

## Questions

1. **Across devices**: should a look on the phone count as a look on the
   Mac, and the other way round? The plan keeps each device's own last
   look, since keeping one moment for all of them means writing to the
   folder at every look, and the folder syncs.
2. **The mark**: History's "added" wash, as planned, or something lighter
   such as a dot by the bullet?
3. **Clearing**: should a row's wash also go once you click into it or
   edit it, before the look ends? The plan keeps it until the next look.

## Not in this plan

- A count of new rows on the search node's row or in the sidebar.
- Marking new children under a page that isn't a search node.
