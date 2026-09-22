# Plan: a row states what it does

> Stage 3 of the tag & property outline program
> ([`tag-property-outline.md`](./tag-property-outline.md)), decision #10.

---

## The boolean

`OutlineItem` takes `informational?: boolean`. Six surfaces pass it, and
inside the component it fans out into eight independent suppressions:

| # | Site | Effect |
|---|---|---|
| 1 | `INFORMATIONAL_OVERRIDE` | `motion: false` |
| 2 | `INFORMATIONAL_OVERRIDE` | `trailingChips: []` |
| 3 | `handleTab` | no structural indent |
| 4 | `handleShiftTab` | no structural outdent |
| 5 | `isPill` | never renders as a clone pill |
| 6 | `isVirtualPill` ×3 | never renders as a sole-link pill |
| 7 | `handleRowClick` | click does not focus the editor |
| 8 | `dndDisabled` ×2 | not draggable |

One word, eight meanings, and a surface that wants seven of them has no
way to say so. That is the shape of the drift the program exists to
remove: `TagSchemaList`'s own comment says "Each row's TypeChip +
MultiFlag come from the property-def decoration default", and #2 has been
silently deleting them the whole time.

## What each surface actually wants

| Surface | motion | chips | structural | pillable | draggable | row-click |
|---|---|---|---|---|---|---|
| Main outliner | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| `TagSchemaList` (tag's fields) | ❌ | **✅** | ❌ | ❌ | ❌ | ❌ |
| `BlockPropertiesSection` key cell | ❌ | ❌ | ❌ | forced pill | ❌ | ❌ |
| `ClonedBlockEntry` / `ListedBlockEntry` | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |

`TagSchemaList` is the row that breaks the boolean. It is a
**configuration** surface: the whole reason to look at it is to see and
change each field's type, multi, values mode and suggestions. The others
are **reading** surfaces, where the same chips would be noise — which is
what the override's comment was reaching for when it said "surfacing them
inline turns every tagged row into a config bar". That instinct was
right; it was attached to the wrong distinction. Chips belong to the
surface's purpose. Whether the row is "informational" says nothing about
that.

## The change

`Decoration` gains four fields, all `true` by default, all consumed:

```ts
chips: boolean       // do trailingChips render
structural: boolean  // do Tab / Shift+Tab reparent
pillable: boolean    // may the row render as a clone or sole-link pill
draggable: boolean   // may the row be dragged, and does a click focus it
```

`trailingChips` stays the content; `chips` is the capability. A surface
that suppresses them says so, instead of handing back an empty array that
cannot be told apart from a role with no chips of its own.

`informational` and `INFORMATIONAL_OVERRIDE` are deleted. Each of the six
call sites passes `decorationOverrides` naming the fields it turns off,
via one shared helper so the common case stays one line:

```ts
listingRow()                      // every capability off
{ ...listingRow(), chips: true }  // …but this one configures the block
```

The helper is a bundle, and deliberately a thin one: it names a *kind of
surface*, and a caller that differs from it says exactly how on the next
line. That is the difference from the boolean, which offered no next
line.

## Out of scope, and still true afterwards

`belowSlots` and `hoistable` are declared on `Decoration` and **read by
nothing** — a leftover from R0, which shipped the type ahead of its
consumers. `INFORMATIONAL_OVERRIDE`'s `belowSlots: []` has therefore
never done anything, and the suppression of children/portal/references on
listing rows comes from those surfaces not passing children at all.

Wiring them means restructuring how `below` is composed, which is the
`PropertyValueOutlineItem` fold (stage 4). Left alone here, and called
out in `decoration.ts` so the next reader does not set a field that does
nothing.

## Acceptance

- Type, Multi, Values and Suggest saved chips appear on every row of a
  tag's field list, and change that definition from there.
- No chips appear on a property key in a block's properties table, in a
  references entry, or in a search result.
- Nothing in the main outliner changes: drag, Tab/Shift-Tab, pills and
  row-click focus all behave as before.
- `grep -r informational packages/desktop/src` returns nothing.
