# O3 — Selection model & batch operations

Roadmap: Part 3, Stage O3 (M). Source items: `docs/archive/fixes-and-improvements.md`
lines 137–138 (batch operations), 194 (auto-scroll), 228–230 (Cmd+drag,
Cmd+click, Shift+click).

Ships as its own PR.

---

## What exists

- **Marquee** (`useMarqueeSelection`, `components/outliner/canvasHooks.ts`):
  a drag from whitespace, or out of a row's text, selects the rows it
  crosses. Escape or a plain click clears.
- **Keyboard on a selection** (`useSelectionActions`): Backspace/Delete
  removes every selected row (a clone's placement, a value, or the block),
  Cmd+↑/↓ moves them, each as one history batch.
- **Batch tagging**: the row menu's "Add tag to N blocks".
- `SelectionContext` holds a set of row keys (placement ids, or
  `value:<id>`), and nothing else.

## What this stage adds

### Gestures

| Gesture | Result |
|---|---|
| Cmd+click a row | Toggles that row. With nothing selected and a row being edited, that row joins first, so Cmd+click reads "this one too". |
| Shift+click a row | Selects every visible row from the anchor to it, across nesting levels, in the order they appear. |
| Cmd+drag | A marquee that adds to the selection. Plain drag still replaces it. |
| Drag near the top or bottom edge | The view scrolls, and the marquee keeps selecting as rows pass under it. |

The **anchor** is the row Shift+click measures from: the last Cmd+clicked
row, else the first row a marquee took, else the row being edited. With no
anchor, Shift+click selects just the clicked row.

A Cmd or Shift click on a link, a tag, a bullet or a button keeps that
element's own behaviour (Cmd+click on a URL opens it). Shift+click inside
the row being edited keeps extending the text selection.

### Batch operations

All act on the **top-most** selected rows: a row whose ancestor row is
also selected travels with that ancestor, so it is never moved or deleted
twice. Each operation is one history batch, so one Cmd+Z undoes it.

- **Delete**: Backspace/Delete (exists), and the menu's Delete, which reads
  "Delete N blocks" on a multi-selection.
- **Indent** (Tab): each run of selected siblings goes to the end of the
  nearest unselected sibling above it. A run with no such sibling stays.
  A reference clone as the target is made a local wrapper first, as
  single-row Tab does.
- **Outdent** (Shift+Tab): each run moves to just after its parent, in
  order. Rows at the top of the view, and rows inside a calendar day,
  stay, as with single-row Shift+Tab.
- **Move to…**: the menu's entry reads "Move N blocks to…" and opens the
  `move to…` picker, leaving out every selected block and its descendants.
  Rows go to the end of the destination, in order.

The rows keep their placement ids through a move, so the selection stays
on them afterwards.

## Shape of the code

- `SelectionContext` gains an anchor and a registered set of actions, so a
  row's menu can call the batch versions (the shell owns the container the
  actions need).
- `lib/selection-rows.ts`: the DOM reads, kept in one place — visible rows
  in order, a range between two keys, the top-most selected rows, a row's
  parent row.
- `lib/edge-scroll.ts`: the edge-zone speed, shared by the marquee and
  DnD's existing auto-scroll (which computes the same thing inline today).
- The batch operations live beside the existing ones in
  `useSelectionActions`.

## Verification

- Cmd+click three rows across two levels; Shift+click a range; Cmd+drag
  to add a second group
- Indent, outdent, move and delete the mixed selection; one Cmd+Z restores
  each
- A selected parent and child: the child moves with the parent, once
- Marquee dragged past the bottom edge scrolls and keeps selecting
- e2e in `e2e/selection.spec.ts`
