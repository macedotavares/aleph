# Part 1, Stage 6 — Required fields and the apply-tag prompt

The roadmap's Stage 6: "when you tag a block, missing required fields prompt
for input immediately". It planned a `required` column, a checkbox in
TagView's schema editor, an inline prompt under the block and a marker on
empty required fields.

## What already works (probed 2026-09-26, packaged app)

- **The flag.** `required` is per (tag, field): the word "required" /
  "optional" on a binding row in a tag's `Fields` (decision #7 of
  `tag-property-outline.md`, D14 in `design-system.md`). Click flips it, undo
  reverts it. Stored as `:REQUIRED: <def ids>` on the `Fields` container and
  as `tag_properties.required` (V18); both directions round-trip
  (`tag-containers.test.ts`).
- **The marker.** An empty required field shows "Required" on its + row in the
  block's Properties (`PropertyField`). Filling it clears the marker.
- **The query.** `getMissingRequiredProps(blockId, tag)` lists a tag's
  required fields a block has not filled, in `Fields` order, booleans left
  out. It has had no caller since May.

## What is missing

Tagging a leaf row leaves it collapsed, so the required field and its marker
stay hidden. Typing `#task` on "Buy milk", with `status` required on `#task`:
the tag lands, the row stays shut, and "Required" shows only once the row is
opened by hand.

## History

A prompt was built on 2026-05-12 (bf0ad2d): a strip under the tagged row
listing the missing fields, with its own inputs, and a ⚠ N chip on the row.
It was removed the next day (4622479) as "the wrong shape", and the marker in
the field replaced it. The strip drew property fields a second time, which
rule §10 now forbids.

## Decision (2026-09-26, user)

**The row opens and the caret goes to the field.** When a tag leaves a
required field empty, the row opens and the caret moves to the + row of the
first missing field. Typing starts the value. Escape hands the caret back to
the end of the row's text. The Properties pane is the prompt: no new
component, no new visual primitive. The alternatives were opening the row
with the caret left in the text, closing the stage as shipped, and bringing
back the May strip.

## Shape

- **When.** After a tag lands through a gesture on a rendering on screen:
  `#tag` typed in a row or in a hoisted title, the tag input (the menu's
  Add tag, `#` on a clone row) on either, and Add tag on a selection. The
  rendering asks `getMissingRequiredProps` for that block and tag; an empty
  answer changes nothing.
- **One block.** The row opens (`ensureExpanded` on its row key, and on its
  Properties key in case that was shut by hand), then the caret goes to the
  first missing field's + row through `OutlinerContext.requestFocus`. A
  hoisted title's Properties are always open, so only the caret moves.
- **A selection.** Each selected row whose block now misses a required field
  opens. The caret stays where it is.
- **The + row as a target.** `AddBlockRow` takes a `focusKey` and registers
  under it with `OutlinerContext`, the way an editor registers under its
  block id. The key names the holder block, the rendering (its placement, so
  a clone elsewhere on screen is left alone) and the definition
  (`lib/field-focus-key.ts`). If the + row is not mounted yet, the request
  waits for it, as a request for a new row does.
- **Escape.** While the caret sits on the + row because the prompt sent it
  there, Escape returns it to the end of the holder's text: the nearest row
  of the holder block before the + row, in document order
  (`OutlinerContext.focusRowBefore`). That finds a row's editor, a clone's
  pill and a hoisted title alike. Once the + row loses focus, Escape does
  nothing there, as today.
- **Where the logic lives.** `useRequiredFieldPrompt` (a hook) owns "ask,
  open, send the caret". Which fields are missing stays in the service.

## Folded in: Add tag picks by mouse do nothing

`TASKS.md` [BUG] "Right-click → Add tag → picking a tag does nothing".
Reproduced 2026-09-26: Enter picks, a click on a suggestion does not. The
suggestion list renders in a portal on `document.body`, and
`BlockTagInput`'s outside-click listener counts only its own wrapper as
inside, so the press closes the input before the pick lands. The input is one
of the paths the prompt has to cover, so the fix ships here: a press inside
the portal counts as inside, read from React's event, which bubbles through
portals.

## Out of scope

- A marker on a collapsed row that holds an empty required field (the May
  ⚠ N chip). The prompt opens the row at tagging time; a row closed later
  shows nothing until opened.
- Blocking anything on a missing field. Nothing waits for it.
- `+ New #project "…"` (Stage 4) makes a tagged node that is not on screen,
  so it prompts for nothing.
- `#` on a row that is only a link tags the link's target, whose Properties
  are not under that row: no prompt.
- Escape on a + row the caret reached by the arrows. Unchanged.

## Tests

- **E2E (`e2e/required-fields.spec.ts`):** typing `#task` opens the row and
  puts the caret on `status`'s + row; a typed character lands in the value
  and the marker goes; Escape returns the caret to the row's text; a tag
  with no required field leaves the row shut; the menu's Add tag, picked by
  mouse, tags the row and prompts; a selection opens both rows and leaves the
  caret; a hoisted title sends the caret to its field.
- **Round-trip:** covered already (`tag-containers.test.ts`,
  `fields-are-schema.test.ts`). No storage change.

## Docs

SPEC §5.5 gains a "Required fields" paragraph; the roadmap marks Stage 6
shipped and moves its write-up to the archive; `TASKS.md` checks Stage 6 and
the Add tag bug.

## Built (2026-09-26)

- **The + row takes a focus key.** `AddBlockRow` registers under
  `fieldFocusKey(block, placement, definition)` with `OutlinerContext`, so
  `requestFocus` reaches it whether it is mounted yet or not. Escape goes
  back through `focusRowBefore` only while the caret was sent there.
- **`useTags.addTag` returns the tag it applied**, after sanitising, so the
  prompt asks about the name that landed.
- **Tests.** `e2e/required-fields.spec.ts`, six cases, green on the
  packaged app.
