# Select All on a windowed page

TASKS.md, Outliner: "On a windowed page (200 top-level rows or more, VZ1
stage 3), Select All, the progressive expand and collapse (Cmd+Opt+→/←),
a selection's actions and the undo wash reach the mounted rows, which are
the rows around the view. Cmd+A on the Library then Delete would delete a
window's worth, which is what the user would see selected."

Your answer, 2026-10-18: before VZ3, its own PR: the top level now, and
VZ3's nested windows then extend it to every depth. On the continuous
calendar, Select All covers the day the caret is in, every row of it,
mounted or not; with no caret it selects nothing. The autopilot plans and
builds it (TASKS.md, Next up, your answers of 2026-10-18).

## What's in the way

The visible-rows model (`lib/visible-rows.ts`, VZ1 stage 2) holds a row's
facts once the row registers, from `BlockRowShell`, with its element. A
list registers its keys, mounted or not, so the model knows every
top-level key of a windowed page, and nothing else about the ones the
window left out. Every selection read goes through `model.visible()`,
the rows on screen: Select All's ladder (`widenedSelection`), the
top-most selected rows each action acts on (`topMostSelected`), the
moves, the bell.

## The shape

- **A list can carry its rows' facts.** `useRowList(rank, keys, facts)`:
  the page's list (`OutlinerInner`) gives the facts of each of its
  entries, as the row would register them, from the same pure reads the
  row makes (`getBlockRole`, `defaultsFor`; `lib/row-facts.ts`). The model
  keeps them with the list.
- **`model.known()`**: the walk of `visible()` with the listed rows that
  aren't mounted and whose list gave their facts, each with no element
  (`KnownRow`, `el: null`), at its place in its list. `visible()`,
  `all()`, `focusables()` and the keyboard stay what is on screen.
- **Selection reads `known()`**: Select All's ladder and its last step
  (every row of the page), the top-most selected rows, and through them
  delete, Move to…, copy and cut, Duplicate, the task cycle, indent,
  outdent and the moves. Each acts on a row's facts and fetches its
  siblings from the main process already; where one touched a row's
  element (the bell, a scroll into view), an unmounted row has none, and
  the bell rings on the page's first row on screen instead.
- **A selected row that mounts** shows selected: the selection holds its
  key. Its open children mount unselected, as the children of a row
  opened after a selection do today; an action on the row takes them with
  it.
- **The continuous calendar.** A day stays open (`stayOpen`) and is no row
  to select. Select All's ladder stops at the day the caret is in: the
  step past its rows' lists selects every row of that day (they render
  whole, VZ2), and a further press selects nothing more. With no caret
  and nothing selected, Select All selects nothing.

Stays on mounted rows, by the item's own note: the undo wash (it marks
elements) and the progressive expand and collapse, which read the rows'
boxes for the levels in view. Collapse all (TASKS.md, 2026-10-18) reaches
unmounted rows already, through the main process.

## States and motion

No new UI. The selection's fill on rows that mount as the view reaches
them shows at once, as a selected row's does (D32).

## Tests

- `visible-rows.test.ts`: `known()` emits a listed row with facts and no
  element at its place; `visible()` leaves it out; a mounted row wins over
  its list's facts.
- `e2e/windowed-outline.spec.ts`: on a page of 400 rows, Cmd+A twice from
  a row selects every row, the last one selected once scrolled to; Delete
  takes the 400 into the Trash and one undo brings them back; Copy puts
  every row on the clipboard.
- `e2e/continuous-calendar.spec.ts`: Select All from a row covers that
  day's rows and no other day's; with no caret, nothing.

## Limits

- Rows under an unmounted top-level row are known to the model only once
  they mount; VZ3's nested windows extend this to every depth, as your
  answer says.
