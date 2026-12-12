# Page tabs and the card view: Layout's other two values

Backlog macedotavares/aleph-backlog#49 (page tabs) and #1583 (the card
view). Your answer of 2026-12-12: both in Phase 1, as values of the Layout
setting the document view built (#133, `docs/plans/document-view.md`); the
card view is "a grid of cards, one per child node".

**Status: built 2026-12-12** (desktop). The phone reads the layout in its
snapshot already and draws the outline for both, as it does for Document;
its drawing waits with the document view's part 5.

## What exists

- `BlockView.layout` (`@aleph/shared`, `types/view.ts`): `outline |
  document | tabs | cards`, written as `:LAYOUT:` in the node's drawer, a
  view of the node like Sort and Group, so it is in the file. `tabs` and
  `cards` already round-trip through the drawer, the index (migration v54)
  and the snapshot; until this plan they were drawn as the outline
  (`BUILT_LAYOUTS`).
- View…'s Layout row, a segmented control, with Outline and Document.
- The document's dress, a decoration of `OutlineItem` keyed off a context
  (`DocumentLayoutContext`), the model for the two here (rule §10).
- The window tabs' strip, `TabStrip` in `TabBar.tsx` (D73, D135): one tab
  primitive, its motion and its fill.
- A view's Show setting: the fields each row shows at its end, worked out
  in the main process (`placeInView`, `ViewPlace.details`) and drawn by
  `RowDetails`.

## Decided (the session's, 2026-12-12, from the from-scratch design; each yours to change)

### Both

- **One setting, both places.** Tabs and Cards are two more segments of
  Layout in View…, after Document. A layout applies to the node's own page
  and to the node opened as a row, as Document does. The chip under the
  title names it ("Tabs", "Cards"). The Library keeps no Layout row.
- **A node's direct children take the dress.** Each tab's panel and each
  card is the child's own `OutlineItem`, decorated through a context
  (`ListLayoutContext`): no second renderer. The rows under a card or a
  tab's panel are ordinary rows again.
- **Sort, filter and group still apply.** Tabs and cards come in the view's
  order. A group's head spans the grid's width above its cards; tabs leave
  groups out and keep the view's order.

### Tabs (#49)

- **The strip** lists every child in the view's order, each by its text
  (emoji included), and ends in **+ Add tab**. In Aleph a node's fields
  live in its Properties, above its rows, never among them, so the strip
  has no field row to leave out: every child is a node and every child is
  a tab. A child with no text reads "Untitled".
- **One tab open.** The chosen child shows below the strip as a heading,
  open whatever its fold, with its rows under it at the heading's edge.
  The heading is the row's own editor: renaming it renames the tab.
  Enter at its end makes its first row (a heading's Enter, so a new row
  never lands out of sight as a hidden tab).
- **The chosen tab is remembered on this Mac**, per node, across launches
  (`lib/chosen-tab.ts`, local storage): it is transient view state, like a
  fold, so it stays out of the file. The first tab shows when none is
  remembered, or when the remembered one has gone.
- **+ Add tab** makes an empty child at the end of the list, chooses it,
  and puts the caret in its heading. A search node's tabs have no +, as
  its results take no + row.
- **The page's own rows stay reachable**: they are the tabs, one click
  each. Its fields keep their place above. Layout › Outline shows them all
  at once again.
- **The keyboard:** the tabs are buttons in Tab order; Enter or Space
  chooses one. The arrows go up and down the open tab's rows as on any
  outline. A tab's row moves among its siblings with ⌘⇧↑ and ⌘⇧↓ from its
  heading, which reorders the strip.

### Cards (#1583)

- **The grid:** cards at least 220 px wide, as many to a line as fit, the
  same gap across and down. A card is the child's row on a raised surface:
  its bullet, its text (wrapping), its tags, then its fields, one a line,
  the field's name muted before its values.
- **Which fields a card shows:** the view's own Show setting when it names
  any (View… › Show), in its order; with none chosen, each card's own first
  three fields that hold a value, in the order they were added. Show set to
  nothing shows no fields. Worked out in the main process with the rest of
  the view (`placeInView`), so a card's fields arrive with it.
- **A click:** the text edits in place, as on every row; the bullet, and
  any empty part of the card, open the node as its page.
- **A card with rows under it** stays closed: its bullet takes the ring a
  folded row's does, and its open-task count ("2/5") shows after its text.
  Opening the node shows them.
- **Drag to reorder:** yes, in reading order. Dragged over a card, the drop
  lands before it on its left half and after it on its right, and a
  vertical bar between the two cards says where. A sorted view keeps its
  order, as on the outline. Cards also move with ⌘⇧↑ and ⌘⇧↓.
- **At every size:** a page with 200 children or more draws its cards
  through the window by lines of cards, as many to a line as fit the page's
  width (`lib/card-lines.ts`), and a list held in part reads its lines as
  the scroll reaches them, as the outline's rows do.

## States and motion

| State | What happens | Rule, token |
| --- | --- | --- |
| Switching to Tabs or Cards in View…, or back | The list cross-fades into the new layout once it has drawn, at most 300 ms (D45) | 2, view fade |
| Choosing a tab | The tab's fill and ink tween; the panel changes at once | 6, `quick`; 2 |
| Hovering a tab | The hover wash, as the window's tabs | 6, `quick` |
| A tab arriving (+ Add tab, a row added) | It fades in, the tabs after it moving on the row spring | 4, `base`; 5 |
| A tab leaving (its row deleted or moved) | It fades out popped from the strip, the rest closing up on the row spring; the first tab opens if it was the open one | 4, `quick`; 5 |
| Hovering a card | Its border darkens | 6, `quick` |
| A card arriving or leaving | As a row: it fades in at `base` and the cards after it travel on the row spring; one leaving fades at `quick` | 4, 5 |
| Dragging a card | The drop line stands upright in the gap between two cards and travels on the row spring, as the outline's line does, as the pointer crosses a card's middle | 5 |
| Reduced motion | Travel stops, fades stay at `quick` | 7 |

An empty node shows the strip with + Add tab alone, or under Cards the
page's + row as on the outline.

## Tests

- `packages/shared`: `viewLayout` draws all four.
- `electron/main/services/views.test.ts`: the `:LAYOUT:` round trip for
  `tabs` and `cards`; a card's default fields (the first three holding a
  value, in their order; Show's own list wins; Show set to none shows
  none).
- `src/lib/card-lines.test.ts`, `src/lib/chosen-tab.test.ts`: lines of
  cards by width, groups on lines of their own; the chosen tab kept, and
  the first tab when it has gone.
- `e2e/page-layouts.spec.ts`: each layout on a page in both themes, with
  screenshots; choosing a tab and coming back to it; + Add tab; a card's
  fields; a click on a card opening its page; a card dragged after the
  next; the marks beside text (+ beside Add tab, a card's bullet beside its
  text) measured from the pixels (`e2e/ink.ts`).

## Not in this plan

- Dragging a tab in the strip to reorder it (⌘⇧↑ and ⌘⇧↓ on its heading do).
- A card's picture (a cover from an attached image).
- The phone's drawing of both, with the document view's part 5.
- The table view (T8), which would join the same Layout row.
