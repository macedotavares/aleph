# The tag colour picker, in Aleph's materials

The backlog's item 01a1e5b6-6, filed 2026-11-16 from your Inbox ("Tag color
picker"), with two screenshots and your notes under them; Ask first, planned
with you before code (your word of 2026-11-17).

## What you asked for

On the popover (the first screenshot):

- The swatches touch and the whole looks cramped.
- The two buttons at the end are misaligned.
- The accent ring around the chosen swatch is cut off, and so is Random's.
- The swatches and the buttons sit in two rows of seven.

On the colour panel the palette button opens (the second screenshot):

- It looks awful: a picker of Aleph's own, in its materials and style.
- No colour values, no switch between colour representations, no
  eyedropper.
- No round colour preview: a tooltip that follows the cursor.

## What a colour of your own is

A tag's colour of your own keeps its hue and strength; its lightness is
Aleph's, one per theme, so a chip's name and a bullet stay readable on the
page, about 4.5:1, as the twelve's do (`tagTintVar`, `lib/tag-tint.ts`,
your answers of 2026-11-13). Today the system's panel offers every
lightness, and whichever you pick, the chip draws the same. A picker of
Aleph's own offers what the chip draws: a hue and a strength.

## The build

- **The grid**: the twelve swatches, your own colour and Random in two rows
  of seven, each a 28 px cell with the gap a cell's ring needs, so the
  ring (2 px, outside the swatch) is never cut; the popover's padding holds
  the outer ring. Your own colour and Random draw as cells of the grid, on
  the same ground and centred on the same line (measured from the pixels,
  `e2e/ink.ts`, both themes).
- **Your own colour**: the grid's own-colour cell opens the picker (its
  form, place and tooltip below). While you drag, the tooltip's chip and
  the own-colour cell show the colour; the tag takes it as you let go, one
  undo step, every chip and bullet following. Writing it at every frame
  of a drag would save the file and make a History version dozens of times
  a second.
- **Gone**: the system's panel (`<input type="color">`), its values, its
  representations and its eyedropper.

## States and motion

| State | What shows | Motion |
|---|---|---|
| Closed | The row's swatch | none |
| Open | The popover, two rows of seven | the popover's pop (D87) |
| Your own colour | The picker, per the answers below | as answered below |
| Dragging | The strip's thumb, the tooltip's chip at the cursor, the own-colour cell | the tooltip follows the pointer each frame; no transition on the colour |
| Picked | The cell ringed | the ring's fade over `quick` |

## Tests

- `e2e/tag-colours.spec.ts`: the grid's two rows of seven; no ring cut
  (each ring's pixels inside the popover); the picker's drag landing a
  colour on the tag, its chip following, one undo taking it back; the
  tooltip under the pointer.
- The cells' alignment from the pixels, light and dark.

## Decide first

1. The picker's form: a hue strip and a strength strip, drawn in the
   colours the chip will show in this theme (Settings › Appearance's
   strips, `ColorStrip`); or a square and a hue strip, the familiar form,
   whose lightness the chip leaves out.
2. Where it opens: inside the popover, under the grid, growing as a fold;
   in place of the grid, with a way back; or a second popover beside it.
3. What the tooltip at the cursor shows: the tag's own chip in the colour
   under the cursor; or a plain swatch of it.

## As built (2026-11-17)

- **Why it looked cramped**: the popover holds its children in a scroller
  (`.overlay-scroll`, `ContextMenu`), and the grid was set on the surface
  around it, so the cells ran inline, the rings cut at the scroller's edge.
  The grid is the scroller now: seven 24 px columns 12 px apart, 12 px in.
- **The picker** (`ColourRow`, `TagSettingsRows.tsx`): the own-colour cell
  opens a fold under the grid (`CollapsibleBody`) with Settings'
  `ColorStrip` twice, hue and strength, painted by `ownTagInk` in the
  theme's lightness; the value is written by `ownTagColor`, read back by
  `ownTagHueStrength` (`lib/tag-tint.ts`, with `rgbToOklch` in
  `lib/appearance-color.ts`). The system's panel and its input are gone.
- **The tooltip**: the tag's own chip (`TagChip` with a colour drawn in
  its tag's place), on a card of the page's ground, 12 px right of the
  pointer and 44 px above it, clear of the strips.
- **Your own colour's mark** (2026-11-17, your word): once the cell holds a
  colour of yours, a pencil on its swatch's bottom-right corner, a 14 px
  disc of the popover's ground with a hairline, centred on the corner, the
  10 px glyph centred in it (both held from the pixels, both themes,
  `tag-colours.spec.ts`), so it reads apart from the twelve.
- **The theme hook** moved from Appearance into `hooks/useTheme.ts`
  (`useEffectiveTheme`), shared by both pages.
- Checks: `e2e/tag-colours.spec.ts` (two rows of seven, every ring with
  room, the strips, the chip at the pointer, one undo a release, the
  theme's lightness), screenshots in both themes.

## Your answers, 2026-11-17

1. A hue strip and a strength strip, drawn in the colours the chip will show
   in this theme (Settings › Appearance's `ColorStrip`).
2. Inside the popover, under the grid, growing as a fold.
3. The tooltip shows the tag's own chip in the colour under the cursor.
