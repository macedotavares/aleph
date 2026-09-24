# Plan: fold `PropertyValueOutlineItem` into the row primitive

> Stage 4 of the tag & property outline program
> ([`tag-property-outline.md`](./tag-property-outline.md)), decision #10.
>
> Written 2026-09-22 and deferred. **Re-planned 2026-09-24: the reason for
> deferring no longer holds.**

---

## Why it waited, and why it stopped waiting

The 2026-09-22 plan deferred this on one load-bearing claim:

> "Nothing that matters can be verified without a keyboard. […] There are
> no component tests for it today and unit tests cannot reach it. A green
> suite would prove nothing."

That claim is now false. `packages/desktop/e2e/` drives the **packaged**
app with Playwright against a throwaway workspace, and Playwright types.
Fifteen cases across three specs already assert caret-adjacent behaviour
— `page.keyboard.type('publisher')` followed by a blur, a click that
opens a popover, an Enter that creates a row. The harness that was
missing on 22 September was built on 23 September for a different reason.

The standing "plan before code on this surface" note from session memory
still applies. This document is that plan.

## Why it is now the most valuable thing left

The 2026-09-24 definition-surface sweep found seven paths where a
property definition lost its affordances. Six were one root cause and are
fixed. Two surfaces could not be fixed that way, because they never enter
the decoration contract:

```
PropertyValueOutlineItem.tsx      1269 lines
  useBlockDecoration    0 uses
  getBlockRole          0 uses
  decorationOverrides   0 uses
  PropertySettingsRows  0 uses
```

Every rule built this week routes around this file. Role from block
identity, capability fields, the settings rows, the shared context menu,
the overlay floor — a value cell sees none of them except the one hook
(`useBlockMenuActions`) that was threaded in by hand on 23 September.
It is the last place in the app where the rules do not reach.

## The method: characterisation tests first

This is the part the previous plan did not have, and the part that makes
a 1,269-line fold safe.

**Before any refactor, write e2e tests that pin what a value cell does
today.** They describe current behaviour, including behaviour that may be
imperfect. The fold is done when they still pass.

The list, each a case in a new `e2e/property-value-editing.spec.ts`:

| Gesture | Assertion |
|---|---|
| type into an empty value | text lands, caret stays after it |
| Enter on a filled value | a second value row appears, focused |
| Enter on an empty value | the field closes, no empty value left behind |
| Backspace on an empty value | the value is removed, the block survives |
| `@` then arrows then Enter | mention popup opens, arrows move, Enter inserts a pill |
| `#` then a tag name | tag autocomplete opens and applies |
| paste a bare `[[id:…]]` | it renders as a pill on blur |
| type beside an existing pill | reify-on-type fires, the pill survives |
| drag one value over another | order changes and persists across a reload |
| right-click | the menu offers what a block row offers |
| a `fixed` property | the candidate list is the Options container |
| a `freeform` property with suggest on | the candidate list is prior values |

Two of those (the last two) already have unit coverage from stage 2. The
rest are new, and writing them is a commit of its own with no production
change.

## Then the fold, in reviewable slices

Per decision #10 a specialization is a wrapper or a decorator; it never
replaces the primitive.

1. **Add `property-value` to `BlockRole`** and give `Decoration` the two
   slots a value row needs: a content-cell override (for
   `TypedValueEditor` and `DatePropertyValue`) and a context-menu entry
   set. Additive; nothing consumes them yet.
2. **Extract the shared machinery into hooks, one per commit**, each
   landing with the characterisation suite green:
   - `useMentionPopups` — mention / tag / selection-mention state and key
     capture. The largest single block, duplicated in full.
   - `useAutoSpace` — the comment in the value cell admits it mirrors the
     outline row.
   - the inline-link id scan — comment says "same scan as OutlineItem".
   - the `.clone-pill` span contract — comment says "same contract as
     OutlineItem rows".
   - auto-trash on blur — same gesture, different target.
3. **Reduce `PropertyValueOutlineItem` to a wrapper** that supplies the
   value callbacks (`onAddValue`, `onRemoveValue`, `onReorderValues`) and
   the decoration, and renders `OutlineItem`.

Step 2 carries the risk. Each extraction is one commit, and the suite
from the first step is what says it is safe to continue.

## What stays value-specific

These survive as decoration, and the wrapper supplies them:

- Enter creates the next **value**. An ordinary row would create the next
  sibling block.
- Backspace on an empty cell removes the **value**, leaving the block it
  points at.
- Move up/down reorders **values** within the property.
- The typed editors and the type-mismatch warning chip.
- The candidate list, from the property's `:VALUES:` / `:SUGGEST:`
  declaration (stage 2).

## Acceptance

- The characterisation suite passes unchanged from first commit to last.
- A value cell renders through `OutlineItem`, so `grep` for
  `useBlockDecoration` in `PropertyValueOutlineItem.tsx` returns a hit.
- A property definition rendered as a value keeps its role, which is the
  sweep's remaining gap closed.
- `e2e/row-consistency.spec.ts` gains the value cell as a fifth surface.
- The file is a wrapper. If it is still several hundred lines of editor
  machinery, the fold did not happen.

## Note on Case B

§10a case B — a search node creatable as a property value — was the
headline acceptance test in the 2026-09-22 version of this plan. It was
closed separately on 2026-09-23 by `useBlockMenuActions`, which derives
the menu from the block for all three surfaces that render one. It is
covered by `e2e/tag-page.spec.ts` and is no longer waiting on the fold.
