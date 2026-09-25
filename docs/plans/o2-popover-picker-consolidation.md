# O2 — Popover & picker consolidation

Roadmap: Part 3, Stage O2 (M). Source items:
`docs/archive/fixes-and-improvements.md` [126] (line 127), [151] (line 153),
[190] (line 209). Carries decision [130]. The new search criteria
[161]–[163] moved to O2b on 2026-09-25.

Ships as its own PR. Re-planned 2026-09-25 against the TypeScript main
process: the first version of this plan pointed at `src-tauri`, which the
Electron port deleted.

---

## Goal

One searchable picker, used everywhere one is needed. Today the
search-clause tag selector is a bare text input with an is/is-not toggle,
while the property clause beside it is a chip picker: two components doing
the same job in the same row. Rule §10.

## Already done

**[130] property key instead of UUID** shipped with the search work of
2026-09-24/25. `FilterNode`'s property variant carries `key`, the legacy
`propertyId` still parses (`resolvePropertyKeys` in
`electron/main/services/search.ts`), and a property rename rewrites stored
queries (`rewriteSavedQueries(db, 'property', 'key', …)` in
`services/blocks.ts`).

## Foundation

`PortaledAutocomplete` (`components/AutocompletePopups.tsx`) is portaled
to `<body>` and placed by floating-ui (`flip` / `shift` / `size`,
`autoUpdate`), and paints its surface through `.overlay-surface` (D15).
The picker builds on it. Nothing re-solves clipping or flipping locally.

## Order of work

Types → service → UI (CLAUDE §3).

### 1. The shared picker

Two layers, both in `components/picker/`:

- **`PickerPopover`** — a search input over a list of `PickerItem`s
  (`{ id, label, meta? }`), in a `PortaledAutocomplete`. Keyboard:
  ArrowUp/Down move, Enter picks, Escape closes. Outside click closes.
  The caller supplies `load(query)` and `onPick(item)`.
- **`ChipPicker`** — chips for the selected items, each with a remove
  button, then a `+ <noun>` trigger that opens a `PickerPopover` in
  toggle mode (picked items show as selected; picking again removes).

The property clause's `MultiValuePicker` becomes a `ChipPicker`, with no
behaviour change.

### 2. [190] the tag clause

**Shared type.** The tag variant of `FilterNode` gains an op and a list:

    { kind: 'tag', op: 'has-any' | 'has-all' | 'exists' | 'not-exists', tags: string[] }

The legacy `{ kind: 'tag', tag: 'x' }` keeps parsing as
`has-any ['x']` (CLAUDE §6). New queries are written in the new shape.
The ops reuse `PropertyOp` names, so there is no new op vocabulary.

**Compiler** (`services/search.ts`, `translate`): `has-any` is one
`EXISTS … bt.tag IN (…)`, `has-all` one `EXISTS` per tag, `exists` /
`not-exists` test for any tag at all. An empty list follows the property
convention (`has-any` → `1=0`, `has-all` → `1=1`).

**Rename and delete.** `renameTag` rewrites `tag` and every entry of
`tags`; `getTagUsage` counts a query naming the tag in either.
`rewriteFilterField` / `filterNamesField` learn to look inside an array
field.

**UI.** `Tag` + an op select + a `ChipPicker` of tags (`+ tag`), listing
every tag on file. The op select offers:

| Label | Stored |
|---|---|
| is one of | `has-any` |
| is all of | `has-all` |
| is none of | `not` + `has-any` |
| has a tag | `exists` |
| has no tag | `not-exists` |

"is none of" keeps what the old `is not` toggle could say. A stored
combination the list can't name (`not` + `has-all`, hand-written) shows
as an extra "is not all of" entry, so it is displayed and kept.

**Tag ⇄ property constraints** (in `all` mode) keep working. A positive
`has-all` clause contributes the intersection of its tags' schemas; a
positive `has-any` clause contributes the union, since a match carries at
least one of them. The candidate list still hides tags that a positive
property clause rules out, and a pick that would orphan a property clause
is still refused with the same message.

### 3. [126] `move to…`

A context-menu entry, from `useBlockMenuActions` so every surface that
shows the block menu gets it. It opens a `PickerPopover` over all blocks
(`searchBlocks`), headed by fixed destinations when the query is empty:
**Today** and **Library**. Picking one moves the row's placement to the
end of the destination's children through `movePlacement`, which already
records undo. Rows the block can't go under (itself, a descendant) are
left out of the list.

### 4. [151] editable link labels

**Decided 2026-09-25: right-click the pill → "Edit label".** A field opens
under the pill; Enter or a click elsewhere saves, Escape cancels, empty
goes back to the target's text. No serializer work: the org link already
carries its label, and `useAutoRenamePills` already treats a label that
differs from the target's text as custom and skips it on rename. The edit
sets that classification on the pill so it holds in the live editor too.
A clone row's pill is the block itself and is not offered the entry.

Found on the way: the link hoist ran on mousedown of any button, so a
right-click on a pill navigated away before the menu opened. It is
primary-button only now.

## Verification

- Search-clause tag, search-clause value and `move to…` are the same
  component (`PickerPopover`); the label field sits on the same popover
  primitive
- A legacy `{kind:'tag',tag:'album'}` query opens as "is one of album"
  and returns the same rows
- `is all of` / `is none of` / `has no tag` return the right rows (tests
  in `services/search.test.ts`)
- Renaming a tag rewrites it inside `tags`; the delete confirmation
  counts it
- A long picker list near the window bottom flips above its anchor and
  scrolls
- `move to…` a row into Today and into a searched node; undo restores it

## Risks

- The tag clause had its own validation path (`onValidate` rejecting a
  tag that orphans a property clause). It moves into the picker's
  `onPick`, and keeps its message.
- `SearchClauseRow` is where the popover-clipping saga started. Both of
  its popovers move onto the picker, so no third variant is left behind.

## Follow-on

O3 (selection & batch operations) reuses `PickerPopover` for batch move.
