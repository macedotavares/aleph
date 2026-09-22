# Plan: a property's settings are rows

> Stage 7 of the tag & property outline program
> ([`tag-property-outline.md`](./tag-property-outline.md)), decision #6.

---

## Why now, and why it moved

The program opened on this complaint:

> "instead of dropdowns and cryptic symbols on the right of the row, I
> want the user to select those options *from within* the outline"

As of 2026-09-22 there are **six** controls on the right of every property
row — type select, multi flag, values select, suggest flag, required dot,
remove ×. Stages 2 and 3 added two of them. Measured against what the
program is for, the surface got worse, in exactly the way that was named.

The stage list put this after the `PropertyValueOutlineItem` fold. That
was wrong: these rows hang off a **property definition**, which renders
through `OutlineItem`, and never touch `PropertyValueOutlineItem`. The
real dependency was the capability fields, and those shipped in stage 3.

## Shape (chosen 2026-09-23)

Settings are child rows of the definition, **collapsed by default**:

```
▸ ◇ Artist
▸ ◇ Label A
▾ ◇ Rating
    ◦ Type · Number
    ◦ Multi · Single
    ◦ Values · Fixed options
    ◦ Suggest saved · On
    ▾ Options
        • 1
        • 2
▸ ◇ Genre
```

Closed, a tag's fields read as a clean list of names — which is what the
`Fields` container is for. Open one and its settings are rows you edit in
place, using the same disclosure triangle every other row has.

**A synthesised row gets a distinct bullet (`◦`) and muted label text.**
It is not a block: it cannot be dragged, indented, deleted or reordered.
Giving it the ordinary bullet would make all four affordances lie, which
is the program's own drift pointed the other way. The `Options` container
below it *is* a real block and keeps the ordinary bullet — so the
difference between chrome and content stays visible in one glance.

Clicking the **value word** opens a popover with the choices. The word is
the affordance; nothing is right-aligned.

## Which rows appear

`Type` and `Multi` always. `Values` and `Suggest saved` only where they
bind — `text`, `number`, `url`, `location` — per
`PROPERTY_TYPE_CAPABILITIES`. So a `boolean` definition shows two rows,
which is already visible today: `any-good?` is the one row on the album
tag page with no values dropdown.

## The changes

1. **`Decoration.chips` becomes `Decoration.editors`,** gating the
   trailing chips *and* the settings rows. A field called `chips` that
   controls rows is the kind of name that earns a refactor later; it is
   one day old, and renaming it now costs six call sites.
2. **New `PropertySettingsRows`**, rendered in `OutlineItem`'s `below`
   for the `property-definition` role, above the real children.
3. **`hasHiddenContent` accounts for them**, so a definition with no
   `Options` container still gets a disclosure triangle.
4. **Collapse defaults to collapsed** for these rows, via the existing
   `tracksExpandedKeys` mechanism that already does this for `propvalue:`
   and `cycle:`.
5. **The popover reuses `ContextMenu`**, the generic floating menu behind
   `BlockContextMenu`. No new surface primitive; D9 already consolidated
   the menu container.
6. **`TypeChip`, `MultiFlag`, `ValuesModeChip`, `SuggestFlag` and
   `OptionsCount` are deleted** — all five, with their CSS. The rows
   replace them, and leaving them would be the parallel renderer the
   program exists to remove. `RequiredChip` and the remove-× stay: they
   are per-*binding* and belong to the tag, which no definition-level row can express.

The settings bullet is a new visual primitive, so it goes in
`design-system.md`: a custom SVG like the other outliner bullets, never a
Material Symbol (bullets are the documented exception).

## What this deliberately does not do

It does not touch `TagView`. The tag page's Properties panel renders
through `OutlineItem`, so it inherits the rows for free; dissolving the
page is stage 6 and has its own problem to solve (the "Tagged blocks"
list has to become a references section).

## Acceptance

- A property definition row is collapsed by default and shows a
  disclosure triangle even with no `Options` container.
- Expanded, it shows `Type` and `Multi`, plus `Values` and `Suggest
  saved` on the four types that bind them.
- Clicking a value word opens a popover; picking a choice writes it and
  the row re-reads.
- The same rows appear under the Properties anchor, inside a tag's
  `Fields` container, and on the tag page — the same block, the same
  affordances.
- Nothing is right-aligned on a property definition row any more except
  the per-binding required word and remove ×.
- `grep -r "TypeChip\|MultiFlag\|ValuesModeChip\|SuggestFlag\|OptionsCount"`
  returns nothing.
