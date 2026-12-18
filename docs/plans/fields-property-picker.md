# Plan: a property picker in a tag's Fields

> Stage S4 of [`tag-property-creation.md`](./tag-property-creation.md),
> flow F3. Written 2026-09-24, before any code, because the picker lives
> on the editor surface that carries a standing "plan before code" note
> (the pill/caret work, `property-value-fold.md`). Line references are
> from 2026-09-24; re-check before editing.

---

## Shipped 2026-09-24

As planned, with these notes:

- **Characterisation first worked as intended.** The eight cases went in
  green on the pre-picker build (commit de2c1b6) and caught two things.
  Escape closing the `#` popup revealed the picker underneath; Escape now
  dismisses the picker whichever popup it closed. And case 3 turned out
  flaky on BOTH builds: Shift+Tab out from under a bound field loses the
  caret about four times in five, a bug that predates S4. Verified by
  packaging the pre-picker code and running the same probe five times.
  Case 3 now finds the row by its text and pins the indentation; the
  focus bug is filed in `docs/archive/fixes-and-improvements.md`.
- **The highlight reset moved from "results arrived" to "the user
  typed".** Resetting on arrival undid an arrow pressed while the query
  for the last keystroke was in flight — caught on the screenshot, pinned
  by its own case.
- **Undo after a pick takes two steps when the user clicks away**: the
  empty row the pick opened is trashed on blur, and that trash is its own
  step, as it is for every empty row. The pick and its new row are one.
- **Redo of a picked bind** passes the definition's id (a picked row may
  be empty), except when the bind minted it: undo trashed that one, so
  redo mints again by name.
- **Deleted with the orphans:** the whole `addSchemaProperty` chain (main
  service, IPC, both data services), which only `addPropertyByName` and
  `useTagSchema` called.
- `.property-name-suggestion`, an unused rule set from an earlier picker,
  is the entry layout; `PROPERTY_TYPE_LABELS` is one table for the settings
  rows and the picker.
- Verified: 6 unit cases (`org-sync/field-candidates.test.ts`), 8
  characterisation and 8 picker cases in e2e, full suites green (424 unit,
  56 e2e).

## What it is for

After S3, a tag page ends in `+ Add field`, and a row typed in `Fields`
binds on blur by **exact name**: `servings` finds the property named
`servings`, or mints one. Three things that flow F3 promised are still
missing:

1. **You cannot see what exists.** Binding an existing property means
   remembering its exact name. Near misses mint duplicates — `Rating` and
   `rating` are two properties, and so are `author` and `authors`.
2. **Nothing ranks what this tag's blocks already use.** A `#recipe` block
   carrying a `cuisine` value is the strongest hint that `cuisine` belongs
   in recipe's Fields, and nothing surfaces it.
3. **Creating reads the same as binding.** Nothing tells you, before you
   leave the row, whether `servings` will bind an existing property or
   make a new one.

## The precedent, and why it fits

A property value cell already has exactly this shape:
`PropertyValueOutlineItem` passes `OutlineItem` a key handler
(`rowGestures.onEditorKeyDown`, `PropertyValueOutlineItem.tsx:388-419`)
and a popup (`rowExtrasAppend` → `PropertyValueSuggestAutocomplete`,
`:503-512`). The primitive already arbitrates between the popups: `@` and
`#` first, then the surface, then the editor
(`OutlineItem.tsx:1420-1428`), and `RowContext` reports
`mentionActive` / `tagActive` so a surface can stand down
(`row-gestures.ts:31-49`).

The difference: a row in `Fields` has **no wrapper**. It is a plain
`OutlineItem` rendered by its parent. So the picker is a **decoration of
the primitive, keyed on `parentKind === FIELDS_KIND`**, per CLAUDE.md
§10: it appears wherever a row sits in a `Fields` container (nested in
the Tags outline, on the tag page, hoisted into `Fields`) with no surface
opting in. A new `FieldRow` wrapper would be the parallel renderer §10
forbids.

## Design

```
recipe
  ▾ Fields
      ◇ servings · optional
      • cu▏
        ┌──────────────────────────────────┐
        │ cuisine        Text   on 12 #recipe blocks │
        │ culture        Text                │
        │ cuts           Number              │
        │ ─────────────                      │
        │ ✕ cuisine-type  already a field    │   ← greyed, unselectable
        │ + Create property "cu"             │
        └──────────────────────────────────┘
  + Add field
  + Add template content
```

### When it shows

- The row's parent is a `Fields` container, the row is focused, it is
  not already a definition (a bound clone), and its content is not a sole
  link (an `@`-mention in progress belongs to the mention popup).
- The `@` or `#` popup is not open (`row.mentionActive || row.tagActive`
  stands it down, exactly as the value cell does).
- **On an empty row too** — decision P3 below. `+ Add field` then opens
  straight onto a list of what this tag's blocks already use.

### What it lists

One main-process query, `searchFieldCandidates(tag, query)`:

| Order | What | Why |
|---|---|---|
| 1 | Definitions whose key is **used on blocks carrying the tag**, most blocks first, with the count | The strongest signal a property belongs here |
| 2 | Other definitions matching the query: prefix before substring, then alphabetical | Everything else that exists |
| — | Definitions **already bound** to this tag, greyed and unselectable, labelled "already a field" (P4) | Says why `cuisine` cannot be added twice, where hiding it would look like it does not exist |
| last | `Create property "<query>"`, only when no definition has exactly that name | Makes creating visible before it happens |

Trashed definitions never appear. Each entry shows its type as a word
("Text", "Number") in the muted style of the settings rows, never a chip
on the right. The list is capped at 8 entries plus Create; the cap is
logged in the query's comment, so nobody mistakes it for "all of them".

Ad-hoc keys (values on tagged blocks with no definition behind them) are
**not** listed here. Turning one into a property is S5's
`promoteAdhocKey`; once S5 ships, those keys join rank 1 as "Create
property from `mood` (on 5 blocks)". Noted here; built in S5.

### Keys

| Key | List closed / not navigated | List navigated (after ↑/↓) |
|---|---|---|
| Typing | filters | filters, resets navigation |
| ↓ / ↑ | opens navigation at the first / last entry | moves |
| Enter | **unchanged from today** (P1): commit the typed name — a new sibling row, and this row binds on blur by exact name | picks the highlighted entry |
| Tab | unchanged (indent) | unchanged — the list does not claim Tab |
| Escape | unchanged | closes the list; the typed text stays |
| Click an entry | — | picks it (`onMouseDown` + `preventDefault`, so the editor keeps focus, as `PortaledAutocomplete` does today) |

Enter claims nothing until the user has moved into the list — the same
gate the value cell uses (`suggestNavigated`, `PropertyValueOutlineItem.tsx:361-371`),
and for the same reason: Enter already means something on this row, and
it must go on meaning it.

### What picking does

- **An existing definition:** the row binds to *that definition, by id*.
  `bindTypedFieldRow` gains an optional `defId`: given one, it skips the
  by-name lookup and binds it, with the same receipt, the same undo
  (`unbindTypedFieldRow`) and the same redo. No new command kind.
- **Create:** exactly what leaving the row does today — bind by name,
  minting the definition. Its settings rows then open once, since a new
  property's first question is its type (`propdef:<createdPlacementId>`
  via `ensureExpanded`). This also closes plan F1 step 5.
- **Then (P2):** a new empty row opens below the bound one, focused, so
  adding four fields is type–pick–type–pick. Leaving that row empty
  trashes it, as any empty row is.

### What it touches

| File | Change |
|---|---|
| `packages/shared/src/types/block.ts` | `FieldCandidate { definition, usageCount, bound }` |
| `electron/main/services/blocks.ts` | `searchFieldCandidates(ctx, tag, query)`; `bindTypedFieldRow(ctx, blockId, defId?)` |
| `ipc/registry.ts`, `lib/ipc.ts`, `local-data-service.ts`, `recorded-data-service.ts` | the one new call, and the widened bind |
| `src/hooks/useFieldNamePicker.ts` (new) | query state, navigation, the key handler, `pick` — the value cell's suggestion state lifted into a hook |
| `src/components/OutlineItem.tsx` | when `parentKind === FIELDS_KIND`: the hook's key handler runs where `rowGestures.onEditorKeyDown` does, and its popup renders where `rowExtrasAppend` does. A surface that supplies its own still wins |
| `src/components/AutocompletePopups.tsx` | `FieldCandidateAutocomplete`, on the existing `PortaledAutocomplete` and `mention-autocomplete-item` rules — no new surface |
| `src/hooks/useTagSchema.ts`, `useTagProperties.addPropertyByName` | deleted; nothing calls them |

The logic goes in the hook. `OutlineItem` is 2,300 lines and already the
thing every row renders through. `OutlineItem`
gains a handful of lines to call it.

## Decisions (answered 2026-09-24)

| # | Question | Chosen |
|---|---|---|
| P1 | What Enter does before the user has moved into the list | **Unchanged**: commit the typed name. Exact match and typed name give the same result, and Enter keeps meaning "next row" |
| P2 | Where the caret goes after a pick | **A new empty row below** |
| P3 | Whether the list shows on an empty row | **Yes**, ranked by use on this tag's blocks |
| P3, revised 2026-10-20 | The row a pick opens below | **No list until a key is typed in it**, at your word ("when the user adds a field, don't open another picker for the row below."); the row `+ Add field` makes still opens with it |
| P2, revised 2026-11-13 | Where the caret goes after a pick | **On the list's + Add field**, at your word: it takes typing (a letter starts the next field with it, Enter adds an empty one, ↑/↓ and Escape leave), and no empty row is left behind. P3's revision went with the row it was about. |
| P4 | Already-bound definitions | **Shown greyed**, "already a field" |

## Written first: characterisation

The surface's current behaviour is pinned before the hook exists, as the
value-cell fold did (nine cases, green before and after). These go in
`e2e/fields-typing.spec.ts` and must pass on today's build:

1. Typing a name and leaving the row binds it, and the row shows the
   `optional` word.
2. Enter after a name makes a new sibling row in `Fields`; the first row
   binds.
3. Tab on a row in `Fields` indents it; Shift+Tab brings it back.
4. `@`-mentioning an existing property binds that property (S2's sole-link
   path) and mints nothing.
5. `#` opens the tag popup on a row in `Fields`, and Escape closes it.
6. Backspace on an empty row in `Fields` removes it and focuses the row
   above.
7. Leaving an empty row in `Fields` trashes it.
8. Undo after a bind puts the typed row back; redo binds it again.

## Then: the picker's own cases

- The list opens on an empty `+ Add field` row, ranked by use.
- Typing filters; a used definition outranks an unused one.
- ↓ Enter binds the highlighted definition by id; no definition is minted.
- Enter without navigating still commits the typed name (case 2, re-run).
- A bound definition is greyed and cannot be picked.
- `Create property "x"` appears only without an exact match, and picking it
  opens the new property's settings.
- An open `@` or `#` popup hides the list, and the arrows go to it.
- Escape closes the list and keeps the text.
- After a pick, the caret is on a new empty row below. (Revised 2026-11-13: on + Add field, which takes typing.)
- Undo after a pick unbinds it.
- Unit: `searchFieldCandidates` ranking, trash exclusion, the bound flag,
  and `bindTypedFieldRow` with `defId` (receipt, undo, redo).

## Risks

- **Focus across the bind.** A pick trashes the typed row and puts a clone
  in its place, so the focused editor unmounts. The next row has to be
  created and focused after the bind lands, or the caret is lost. The
  add-row path in `Outliner` already does create-then-`requestFocus`.
- **Blur during a click.** Clicking an entry must not blur the editor
  first, or the blur binds by name before the pick binds by id — two
  binds. `onMouseDown` + `preventDefault` is the existing guard; case
  "click an entry" pins it.
- **`isProcessing`.** The row's structural guard has to cover the pick, so
  a fast Enter during the IPC cannot split the row mid-bind.

## Not in this stage

- The `>` accelerator (typing `>` to force Create) — optional in the plan,
  and unnecessary while Create is a visible entry.
- Ad-hoc keys in the list (S5).
- Fields in search nodes, or the search-clause property select — the
  popup is the right primitive for those too, and they are separate
  surfaces (`docs/archive/fixes-and-improvements.md:193`).
