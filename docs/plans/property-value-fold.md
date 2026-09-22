# Plan: fold `PropertyValueOutlineItem` into the row primitive

> Stage 4 of the tag & property outline program
> ([`tag-property-outline.md`](./tag-property-outline.md)), decision #10.
>
> **Written 2026-09-22. Execution deferred** — see "Why this one waits".

---

## Why this one waits

This was the next stage in the queue and it was deliberately deferred to
a session where the user is at the keyboard. Three reasons, in order of
weight:

1. **It is the app's most keystroke-sensitive surface.** Session memory
   carries a standing instruction for exactly this file: the pill ⇄ link
   transition and caret/auto-space work landed here with known rough
   edges (pill selection, auto-space), and the note says *plan before
   code on this surface*. A 1,254-line fold is the largest possible
   change to it.
2. **Nothing that matters can be verified without a keyboard.** The
   behaviour at stake is contentEditable: caret placement, Enter
   splitting a value, Backspace on an empty cell removing it, the
   mention/tag/suggestion popups capturing arrow keys, pill selection,
   auto-space. There are no component tests for it today and unit tests
   cannot reach it. A green suite would prove nothing.
3. **Stage 5 does not depend on it.** The reason the fold sat before
   `Fields`/`Template` is that those containers render property-def rows
   and want the converged primitive. Stage 3 already delivered that —
   a configuration surface now gets its chips via
   `{ ...listingRow(), chips: true }`. The dependency was on the
   capability fields, and they have shipped.

So stage 5 was taken first, and this plan is written so the fold can be
executed in one sitting with someone watching the caret.

## What is actually duplicated

`PropertyValueOutlineItem` is 1,254 lines against `OutlineItem`'s 2,045.
Six comments in it name the duplication outright — the inline-link scan,
`handleEnter` semantics, the selection-mention popup, auto-space, the
`.clone-pill` span contract, and auto-trash on blur.

The shared machinery, in rough order of size:

| Mechanic | Where it lives now | Note |
|---|---|---|
| mention / tag / selection-mention popup state + key capture | both, separately | the largest single block |
| auto-space on typed char | both, separately | comment admits the mirror |
| sole-link → virtual pill detection + refresh | both, separately | `usePillModeEditor` already owns part |
| inline-link id scan | both, separately | comment: "same scan as OutlineItem" |
| `.clone-pill` span contract | both, separately | comment: "same contract as OutlineItem rows" |
| auto-trash / auto-remove on blur | both, separately | same gesture, different target |
| link hoist, auto-link click, mouse-down | shared hooks already | done |

What is value-specific, and must survive as decoration:

- Enter creates the next **value**. The next sibling block is what an
  ordinary row would create.
- Backspace on an empty cell removes the **value**, leaving the block.
- Move up/down reorders **values** within the property.
- The typed editors (`TypedValueEditor`, `DatePropertyValue`) and the
  type-mismatch warning chip.
- The candidate list — options and/or saved values, per the property's
  declaration (stage 2).
- A context menu with a different entry set.

## The shape

Per decision #10, a specialization is a **wrapper** or a decorator. It
never replaces the primitive. So:

1. Add `property-value` to `BlockRole`, detected from the placement
   context the value cell already knows.
2. Give `Decoration` the slots the value row needs — a content-cell
   override (for the typed editors) and a context-menu entry set — so
   the value-specific parts arrive as decoration, with no parallel
   component to keep in step.
3. Move the shared machinery into hooks both call, one at a time, each
   its own commit: `useMentionPopups`, `useAutoSpace`, the link scan, the
   pill contract.
4. `PropertyValueOutlineItem` shrinks to a wrapper that supplies the
   value callbacks (`onAddValue`, `onRemoveValue`, `onReorderValues`) and
   the decoration.

Step 3 is where the risk is, and it is the part that wants eyes. Steps 1
and 2 are additive and safe.

## Acceptance — the parity cases

Case B from §10a of the program plan is the headline test: **a search
node can be created as a property value**, because
`PropertyValueOutlineItem` today passes `BlockContextMenu` only
`onAddTag` / `canDelete` / `onDelete`, omitting `onTurnIntoSearch`,
`onTurnIntoPlain`, `onPin` and `onShowInGraph`. After the fold the menu
comes from the block and its kind, so the entries appear without anyone
adding them.

Then, by hand, on a value cell:

- type, and the caret stays where it was typed
- Enter adds the next value; Enter on an empty one closes the field
- Backspace on an empty value removes it
- `@` opens the mention popup; arrows move in it; Enter picks
- a sole link becomes a pill immediately, and typing beside it reifies
- auto-space does not double-space or eat a character
- drag reorders values
- right-click offers the same entries a block row offers
