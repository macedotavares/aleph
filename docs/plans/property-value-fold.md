# Plan: fold `PropertyValueOutlineItem` into the row primitive

> Stage 4 of the tag & property outline program
> ([`tag-property-outline.md`](./tag-property-outline.md)), decision #10.
>
> Written 2026-09-22 and deferred. Re-planned 2026-09-24 when the reason
> for deferring stopped holding. **Shipped 2026-09-24** — see "What the
> fold actually took" at the bottom, including the one place this plan was
> wrong.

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
2. **Extract the shared machinery into hooks, one per commit** — ✅ done
   2026-09-24, each landing with the characterisation suite green:
   - ✅ `useMentionTagPopups` — the mention and tag popups' results,
     selection and key capture. The largest block, byte-identical between
     the two.
   - ✅ `reifiedPillContent` — the auto-space shape, which two comments
     pointing at each other had been keeping in step.
   - ✅ `selectedTagTargets` — the multi-selection tag-target scan, which
     the value cell's comment already called "same scan as OutlineItem".
   - ⛔️ the `.clone-pill` span contract was **already shared**:
     `usePillModeEditor` owns it and the value cell delegates to it. The
     comment describing that delegation read like a duplication marker
     and was not one.
   - ⛔️ auto-trash on blur is **not worth extracting**. The shared part
     is three lines — `resetPillOnBlur()`, `handleEditorBlur()`, read the
     content. After that the two diverge: an outline row applies six
     guards and preserves clones and blocks with children; a value row
     applies two and removes the value. Forcing one function over two
     policies would hide the difference that matters.
3. **Reduce `PropertyValueOutlineItem` to a wrapper** that supplies the
   value callbacks (`onAddValue`, `onRemoveValue`, `onReorderValues`) and
   the decoration, and renders `OutlineItem`.

## The obstacle in step 3, found 2026-09-24

`OutlineItem` is keyed on a PLACEMENT. It reads `item.placement` in 64
places: 45 of `.id` (collapse key, drag, focus, selection, the references
panel, the motion `layoutId`) and 20 of `.position` (sibling ordering,
indent and outdent, reorder).

A property value **has no placement**. Value blocks are orphan by design —
`PropertyField` creates them with `parentId: null` so they get no Library
entry and no clone bullet — and a value row's identity is
`value:<valueId>` while its ordering comes from `siblingValues` plus
`onReorderValues`, never from a fractional-index position.

So "the value cell renders `OutlineItem`" needs `OutlineItem` to accept a
row identity that is not a placement, and an ordering source that is not
a position key. That is larger than the four extractions put together,
and it is a design fork worth naming rather than picking alone:

**A. Give `OutlineItem` a row-identity abstraction.** A `rowKey` plus an
ordering adapter, so a value row is a first-class citizen of the row
primitive. The true fold: collapse, drag, selection and motion all go
through one abstraction. Largest change, and the only option that ends
with one row renderer.

**B. Keep two shells; unify the decoration contract.** The value cell
adopts `useBlockDecoration`, so a property definition rendered as a value
gets its role, bullet, chips and settings rows. Closes the user-visible
parity gap at a fraction of the risk, and leaves two row shells that can
drift again.

**C. Give a property value a real placement** — rejected. It would make
the problem disappear, since `OutlineItem` would work unmodified. It also
changes the org format: values live in the block's drawer (`:key: value`),
and making them placements would turn them into child headings, which is
a far bigger change to the source of truth than the view problem
justifies.

Step 2 carried little risk and is done. Step 3 is the decision above.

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


---

## What the fold actually took (2026-09-24)

Four commits. The characterisation suite passed unchanged through all of
them, which is what the method was for.

1. `02eba76` — a row's identity stops being its placement. `rowKeyFor()`,
   and `BlockRowShell` keyed on it.
2. `2c9991f` — `item.placement` becomes nullable, and the ten structural
   handlers guard on it.
3. `be44039` — `Decoration.contentCell`, `RowGestures`,
   `propertyValueRow()`. Additive, no consumer.
4. `e856fdb` — the fold. 1,220 lines → 582, most of them comments.

### Where this plan was wrong

**Step 1 said "add `property-value` to `BlockRole`". It should not be a
role, and is not.** A role answers *what is this block* — a search node, a
property definition, a calendar day. Value-ness is a fact about the
RENDERING, and the two are independent: a user can turn a property value
into a search node from its own context menu, and it then has to keep
`role: 'search'` and open its setup panel. A `property-value` role would
have shadowed that and quietly reopened the §10a case B gap that
`useBlockMenuActions` closed on 2026-09-23.

`propertyValueRow()` is a context override next to `listingRow()` instead.

### What step 3 needed beyond the obstacle described above

The nullable placement was the known problem. Three more surfaced:

- **Blur is two things.** Exiting pill mode and flushing the debounced
  save are cleanup; auto-trash, wrapper collapse and sole-link conversion
  are policy. Only the second is the tree's to own. The guard added in
  commit 2 sat above both, which would have dropped the user's last
  keystroke on any row that declined the tree's behaviour.
- **A wrapper must not re-derive what the row knows.** `useChildren` and
  `useTags` are per-call IPC with no shared cache, so a ten-value property
  table would have made twenty extra round trips. `RowContext` carries
  children, tags, collapse state, content and the popup flags.
- **Two autocompletes over one caret.** The saved-value popup has to stand
  down while the mention or tag list is up, and that state lives inside
  the primitive. `RowContext` reports it, and `rowExtrasAppend` takes a
  function so the surface can gate on it.

### Acceptance, checked

- ✅ The characterisation suite passed unchanged from first commit to last.
- ✅ A value cell renders through `OutlineItem`. (The plan said to grep for
  `useBlockDecoration` in the file; the honest check is that
  `BlockRowShell` no longer appears in it at all.)
- ✅ A property definition rendered as a value keeps its role — now a test,
  `e2e/property-value-editing.spec.ts`, and not reachable at any price
  before.
- ⛔️ `e2e/row-consistency.spec.ts` did NOT gain the value cell as a fifth
  surface. The case lives in `property-value-editing.spec.ts` instead,
  with the fixture that has a property table to put it in. Same assertion,
  better-placed file.
- ✅ The file is a wrapper: 582 lines, and the two type helpers plus the
  comments are most of it.

### One behaviour deliberately left alone

A value row still cannot be dragged. Reordering is Cmd+↑/↓ through
`onReorderValues`, as before — the plan's characterisation table listed a
drag case that the shipped suite does not have, because the gesture does
not exist on this surface. Making values draggable is a feature, not part
of a fold.
