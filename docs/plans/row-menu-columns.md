# The row menu in two columns

Planned and built 2026-12-16 against main at 3e30c27b, for backlog item
macedotavares/aleph-backlog#1625. It came from your question in a cloud
session ("My right-click context menu is getting huge. I though about turning
it into a multi-column panel instead of vertical-only."), Claude's answer
(two columns with fixed meanings, Delete alone at the bottom), and your "do
it".

Desktop only. It changes how the row's right-click menu is drawn, and
nothing else: the entries, their order in the palette and in `/`, what each
does, the files and the index stay as they are.

## What is there today

- `blockMenuEntries` (`packages/desktop/src/components/BlockContextMenu.tsx`)
  builds one list of entries in groups, a divider between groups: the pill
  under the pointer, a web link's own, what the block holds, what it is,
  where it sits, where to see it, the surface's own entries, and Delete
  (your ask of 2026-10-09). The menu draws it as one column, and the palette
  and `/` read the same list (K1, `docs/plans/command-palette.md`).
- A plain row offers 19 entries. On Linux at 1×, in a 1280 × 720 window, the
  menu was 200 × 702 px: taller than the room under a row near the top, so
  it scrolled and hid 127 px of entries behind its fade (D87).

## The decision

- **Two columns, each with a fixed meaning.**
  - Left, what changes the block: what it holds, what it is, where it sits.
  - Right, where to see it: View…, the Open entries, Pin, Show in graph,
    Connect…, History, Copy link.
  - An entry is always in the same column, so where it sits can be learned.
- **Across both columns:** what is under the pointer leads (a pill's Edit
  label and its "Set as" entries, a web link's own). The surface's own
  entries (Restore, Rename file…, Add to fields) and Delete close the menu.
- **Columns of equal width**, as wide as the wider needs, with a 1 px rule
  (`--rule`) down the middle of the gap between them. The dividers between
  groups stay where they were, inside each column.
- **No column headings.** The two columns' entries name what each column is
  for, and a heading would add a row and words to each.
- **One column when only one side has entries**, as on quick capture's
  menu (what the row holds, and Delete). That menu draws as it did before.
- **One column in a window under 560 px wide.** A two-column menu is about
  375 px wide, so there it would cover most of the window. The right column
  then goes under the left, with a divider where they meet, and the list
  scrolls as before.
- **The list stays one.** `blockMenuLayout` returns the groups by part
  (`lead`, `change`, `see`, `end`). `blockMenuEntries` flattens them in the
  order the list had, so the palette and `/` don't change.

Measured after the change, at the same window: the menu is 373 × 451 px and
every entry shows, at 1280 × 720 and at 1440 × 900.

## States and motion

- **Open, close and placement** are `ContextMenu`'s: the menu grows from the
  pointer and leaves back towards it (D29), and `float` places it within
  the window (D87). A wider menu near the window's right edge is shifted
  left by `float`'s `shift`, as any overlay is.
- **An entry's states** don't change: hover wash, destructive red, disabled
  at 40% keeping its look under the pointer (D107), the key on the right.
- **Tab order** is the drawing's order: the leading entries, the left
  column, the right column, then the closing entries. The menu has no arrow
  keys of its own, before or after this change.
- **Too tall for the window** (a short window, or a narrow one): it scrolls
  and fades as before (D87). The columns scroll together.

## Not in this item

- Shorter rows: the three "Open in…" entries as one row of three targets,
  and the "Turn into" entries as one row of kinds. Each would change what
  the palette lists, so each needs its own item.
- Typing to filter the open menu.
- The menu rows as one component (#1601, D8): this keeps
  `.block-context-menu-item` as it is.

## The design-system row owed

`docs/design-system.md` takes a row for this once #1624's note closes: that
note asks other sessions to leave rows D158 onward alone while the Mac works
the formula queue. The row:

> **The row menu in two columns** | ✅ built 2026-12-16 (backlog #1625) |
> [`plans/row-menu-columns.md`](./plans/row-menu-columns.md). No new
> primitive, and no new token. `.block-context-menu-columns` is a grid of
> two equal columns with a gap of `2 × --space-2 + 1px`, and a `--rule`
> line down the middle of the gap. Under 560 px of window it is one column,
> the second under the first, with a divider between them.

## Tests

- Unit, `src/components/BlockContextMenu.test.ts`:
  - which part draws each group;
  - that the one list keeps its order;
  - two columns when both sides have entries, one when a surface offers
    one side only.
- E2E, `e2e/row-menu-groups.spec.ts`. At 1280 × 720:
  - the two columns sit side by side, tops level;
  - Delete runs across both columns, under them;
  - every entry shows, with nothing to scroll;
  - a pill's Edit label runs across both columns.

  At 520 px wide, the right column is under the left, and the groups read
  in order. The spec's group list lacked Bring back on…, Put under a new
  row and Unwrap (added 2026-12-09), so its first test could not pass once
  those shipped. It has them now.

## As built

As planned. The cloud's run is in `docs/cloud-runs.md`, 2026-12-16.
