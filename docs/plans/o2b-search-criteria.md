# O2b — Search node criteria & value picker

Roadmap: Part 3, Stage O2b (M). Source items: `docs/archive/fixes-and-improvements.md`
lines 164–170. Builds on O2's picker (`components/picker/`).

Ships as its own PR.

---

## Goal

A search node can ask about a block's place in the tree, its links, its
text and its dates, and a property clause offers the values the property
has, with counts.

## Decisions carried in

- **A clone counts** (2026-09-25). A clone is the block itself, so every
  placement is a real position. B cloned under X is a child of X, and
  `descendant of X` reaches B's children through the clone.
- **System blocks are never results** (2026-09-25, already shipped):
  anchors, calendar nodes, schema blocks.
- Pins are a sidebar affordance, so a placement under Favorites is never a
  parent for these criteria. Favorites is an anchor, so it can't be a
  result or a picked X either.

## Stored shapes (`packages/shared/src/types/search.ts`)

Three new `FilterNode` variants, readable on the `:QUERY:` line:

    {"kind":"relation","relation":"descendant-of","target":"<uuid>"}
    {"kind":"text","text":"dune sea","exact":false}
    {"kind":"time","field":"created","op":"within","days":7}
    {"kind":"time","field":"edited","op":"before","date":"2026-09-01"}

- `relation`: `child-of` / `parent-of` / `descendant-of` / `ancestor-of`
  (structure) and `links-to` / `linked-from` / `references` (links). One
  clause kind, with one node picker, so the row reads "Node · descendant
  of · Reading list".
- `text`: `exact: false` matches blocks holding every word, each as a
  prefix (the global search's FTS form). `exact: true` matches the phrase
  as typed, as a case-insensitive substring. "Exactly" means the exact
  phrase. It can't mean a block whose whole text equals the input,
  which no one searches for.
- `time`: `field` is `created` or `edited`. `before` / `after` take `date`
  (`YYYY-MM-DD` or `today`), compared against the start of that local day
  (`before`) or the start of the next (`after`). `within` takes `days`:
  the last N×24 hours, rolling.

## Compiler (`electron/main/services/search.ts`, `translate`)

- **Structure**, over every placement except those under Favorites:
  - `child-of X`: a placement of `b` under X.
  - `parent-of X`: a placement of X under `b`.
  - `descendant-of X` / `ancestor-of X`: a recursive CTE down from X /
    up from X. `UNION` (never `UNION ALL`) so a cycle can't loop.
- **Links**, matching the References panel's vocabulary:
  - `links-to X`: `b`'s content holds `[[id:X]`. Narrowed first by the
    FTS phrase match the backlinks already use, then confirmed with
    `instr`, so an id that merely appears in text doesn't count.
  - `linked-from X`: X's content holds `[[id:b]`.
  - `references X`: `links-to X`, or `b` is a parent of a placement of X
    (the panel's "cloned in"), or one of `b`'s property values points at
    X (the panel's "used as a value").

  **No `block_links` table.** The roadmap sketched a derived table filled
  at index time. It would need a migration and a second write path kept in
  step with every content edit. The FTS index already answers "who links
  to X", and `linked-from` reads one row. If a real workspace shows these
  queries slow, the table is the fallback.
- **Text**: FTS `MATCH` for words, `LIKE … ESCAPE` for the phrase.
- **Time**: `created_at` / `updated_at` in ms. The main process computes
  the bounds from local dates, so `today` stays live.
- An X that no longer exists matches nothing.

## Value picker for property clauses

**Service**: `getPropertyValueCounts(propertyId)` returns every filled
value of the property as `{ text, count }`: the value's text, as its cell
shows it (`VALUE_TEXT_SQL`), with the number of distinct live blocks
carrying it. Uncapped. Shared type in `types/block.ts`, then IPC through
the usual four layers.

**List**: the property's Options (`resolveOptions`, so a search-driven
Options container works) followed by every value in use that isn't an
option. Each entry shows its count. An option nobody uses shows 0 and is
dimmed. Searchable, uncapped.

**Matching is by text.** A picked entry is stored as
`{ type, raw: <text> }` with no `refBlockId`, so the count shown is
exactly the number of blocks the clause returns: two cells holding
"Portuguesa" as two separate value blocks are one entry. Legacy clauses
with a `refBlockId` keep matching the way they did.

**Ops.** Text-like and number properties: `is` / `is not` take one value
from the picker, `is one of` / `is all of` take several. The ranges on a
number (`<`, `≤`, `>`, `≥`) keep free entry: the same picker leads with
"Use “42”" for whatever is typed, with the values in use below. Dates keep
their calendar picker. Booleans keep their select. STRINGY_OPS' "is any
of" becomes "is one of", matching the tag clause, and gains "is all of".

**A value that falls out of use** stays in the clause, as a muted chip
titled "No block has this value now".

## UI

The panel's add row gains `+ Node`, `+ Text` and `+ Date` beside `+ Tag`
and `+ Property`.

- **Node clause**: `Node` · relation select · a single-choice
  `ChipPicker` over every block (the `move to…` loader, shared). A target
  that no longer exists shows as a muted "missing" chip.
- **Text clause**: `Text` · `contains` / `contains exactly` · a text
  input.
- **Date clause**: `created` / `edited` select · `before` / `after` /
  `in the last` · a date (with `today`) or a number of days.

`ChipPicker` gains `single` (a pick replaces and closes) and per-chip
`muted`. `PickerItem` gains `muted`.

## Order of work

1. Shared types, compiler, tests against real rows
   (`org-sync/search-criteria.test.ts`).
2. `getPropertyValueCounts` through IPC, with a test.
3. Picker additions, then the three new clause editors, then the value
   picker in the property clause.
4. Draft ⇄ filter round-trip for the new kinds
   (`search-query-roundtrip.test.ts`).
5. e2e: one spec driving each new clause and the value picker.

## Verification

- Structure: a block cloned under X is a child of X; `descendant of X`
  reaches its children through the clone; a pinned block isn't a child of
  Favorites
- Links: `links to`, `linked from`, `references` return what the
  References panel lists for the same X
- Text: words in any order; the exact phrase only as typed
- Time: `created in the last 7 days`, `edited before today`
- Value picker: options and values in use, each count equal to the
  results of picking it; an unused option dimmed; a stale value muted
- Stored queries readable on the `:QUERY:` line; a legacy query untouched

## Deferred (already in `docs/archive/fixes-and-improvements.md`)

X relative to the search node, and the shape criteria (has no tags, has
children, placed in more than one spot).
