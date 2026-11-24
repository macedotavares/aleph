# Property types: four primitives and Search result

A property's type decides what its values are. Two problems prompted this
plan (2026-09-29):

- **Type and Values could contradict each other.** Values · Nodes tagged
  made a value a link to a node, which is the type's job. With Number ·
  Nodes tagged, the cell picked nodes and search read their names as
  numbers. With Date · Nodes tagged, the tag was silently ignored.
- **Some types were formats.** URL, Image, File and Location searched
  with text's operators and had no editor of their own. URL's only extra
  was a "not a url" hint. How a value looks is the renderer's job.

## The test

A type earns its place when it changes what can be done with a value: how
it is entered, compared, sorted or added up, and which settings mean
anything for it. How a value looks doesn't count.

## Decisions (2026-09-29, user)

| # | Question | Decided |
|---|---|---|
| 1 | Which types | **Text, Number, Date, Boolean, Search result.** URL, Image, File and Location go. (Text renamed Free, 2026-11-17: see below.) |
| 2 | How a property picks nodes | **A type of its own, named "Search result"**: it says what the possible values are. The alternatives were Fixed options fed by a search, which kept the clash, and a type named "Node". |
| 3 | Date | **A day, for now.** A time of day waits until something needs it (reminders, calendar sync). |
| 4 | "+ New" when the search asks for no tag | **Not offered.** A plain node wouldn't meet the search, so it would never show in the list. |
| 5 | Nodes tagged | **Goes**, as a Values mode. Search result does its job. |
| 6 | "+ New" with no search at all | **Offered.** Any node is a valid value, so the new node shows in the list. It is filed in the Library as a link target with no place, as an @-mention's new node is, and becomes an orphan if the value goes. |

## Shape

### Search result

```
empresa
  Type · Search result
  Multi · Multiple
  ▸ 🔍 Nodes tagged empresa      ← the source: an ordinary search node
```

- **Storage.** `:TYPE: search-result` on the definition. The source is
  the definition's search-node children, read only when the type is Search
  result: for any other type they are ordinary content. Several searches
  add up, as option sources do today. No new drawer key, container or
  column.
- **Any search.** The source is an ordinary search node: its criteria are
  edited in place, and an existing search placed there (a clone) works the
  same way.
- **No search: any node**, found as you type, the way an @-mention finds
  one. A search narrows the list.
- **Settings.** Type and Multi. Values, Suggest saved and Options don't
  apply and don't show; the list of choices is the search's results. A
  setting stored from an earlier type is kept and comes back with that
  type, the existing rule (`property-capabilities.ts`).
- **Revised 2026-10-13** (your answer): choosing the type writes an empty
  search under the definition and opens its panel, where any search is
  built, about tags or anything else (`createSourceSearch`, one undo step
  with the type). A search with no clause narrows nothing, so any node is
  a value; "Any node" and the tag list are gone, and so is the definition
  patch's `sourceTag`. The paragraph below is the first design.
- **Choosing the type** opens the workspace's tags at once, the one-step
  path Nodes tagged had. A tag writes the search "Nodes tagged X" under the
  definition; closing the list leaves no search, so any node. While there
  is no search, the Type row carries a second word, "Any node", that opens
  the same list. Once a search exists the word goes: the search node is the
  source, and changing the tag means editing its criteria.
- **The value cell** keeps only a pick, as a tagged cell does today, and
  filters the results as you type.
- **"+ New"**, in one undo step with the pick:
  - the first source search asks for a tag: `+ New #tag "Mercury"`, a node
    with that tag (today's `createTaggedAndPick`);
  - no search at all: `+ New "Mercury"`, a plain node;
  - a search that asks for no tag: nothing.
  Either node is filed in the Library by the existing rule.
- **Search clauses** on the field keep text's operators. A value that is a
  node already compares by id (`comparisonSql`, `search.ts`), so renaming
  the node doesn't break a saved search.
- **The bullet.** A field's bullet draws its type. Search result needs a
  glyph of its own, distinct from the search node's magnifier, since its
  source sits right under it. A `design-system.md` entry.

### Fixed options hold values

With Search result in place, a search inside a Text property's Options is
the clash again. Options hold values of the property's own type: leaves,
and groups of leaves. A search there stops contributing.

### URL, Image, File, Location

They load as `text`, and the next save writes `text`; values stay as they
are. URLs in any text are already links (`syncAutoLinks`, 2026-09-29). An
older build reads `search-result` as an unknown type, which degrades to
text: the safe direction.

### Migration, at load

- (Gone 2026-10-13, `no-legacy-paths.md`: Aleph keeps no reader for what an older build wrote.) `:VALUES: tagged` became `:TYPE: search-result`. Its searches move from
  the `Options` container to directly under the definition, and the
  container goes when that empties it. `:VALUES:` is dropped.
- A Fixed property whose Options hold only searches migrates the same way.
- A Fixed property whose Options mix searches and values stays Fixed, and
  its searches stop contributing. Rare, and a loss: the property keeps its
  values and loses the nodes the search offered, until it is retyped.

## Removed (no orphaned code)

- `'tagged'` from `ValuesMode`, `keepsOnlyAPick`, `valuesTag` on the
  definition and the patch, `propertyValuesTag`, the Values row's second
  word, `setValuesTag`. What reads a source's tag moves from the `Options`
  container to the definition's own searches (`tagged-values.ts`, renamed).
- `url`, `image`, `file`, `location` from `PrimitiveType`,
  `PRIMITIVE_TYPES`, the labels, the capabilities table, the bullet glyphs,
  the search operator switch and `typeMismatchLabel`.

## Out of scope

- Attaching a file to any block (copied into `assets/`, drawn as an image
  or a file chip). It takes over the TASKS item for Image, File and
  Location editors.
- A node picker in search clauses for a Search result field.
- Inverse relations (T5, parked). A declared Search result type is what
  that stage will read to know which fields point at nodes.

## Tests

- **Unit:** `:TYPE: search-result` round-trips; the four removed types load
  as `text`; each migration case; the sources are read only for Search
  result; Options ignore a search.
- **E2E:** choose Type · Search result, pick a tag, and the search appears
  under the definition; the cell lists the tag's nodes; "+ New" makes a
  tagged node and undo takes it back; a search with no tag offers no
  "+ New"; no search offers any node and a plain "+ New"; everything
  survives a restart. `e2e/tagged-values.spec.ts` is
  rewritten for this.

## Docs

SPEC §5.3 (the types table), §5.5 (Fixed options, Nodes tagged), the
bullet glyphs, and the settings that show per type; `design-system.md` for
the glyph; `TASKS.md` checks the item.

## Built (2026-09-29)

- **The source service** is `search-result-sources.ts` (was
  `tagged-values.ts`): `sourceOf` reports `hasSource` and `sourceTag` on
  every definition and value row, `setSourceTag` writes or repoints the
  search, and `migrateToSearchResult` is the loader's step 14b.
- **"+ New" with no search** uses `createLinkTarget`, the call an
  @-mention's new node goes through. A value alone doesn't file a node in
  the Library, which is how a freeform value lives as the value and nowhere
  else, so the Library placement has to be written with the node.
- **No "not a node" hint.** Every value is a block, so a text value left
  from a retype can't be told apart from a picked node. Dropped from the
  shape above.
- **The glyph** is Fluent's `filter-12-regular` (`design-system.md` D30).
- **The parity case** of 2026-09-22 ("a property's accepted values come
  from a search typed under its configuration node") now takes this form: a
  search result, the search directly under the definition.
  `options-from-search.test.ts` checks it, and that a search inside a Fixed
  property's Options adds nothing.
- Checked: unit suite, `e2e/search-result.spec.ts` (4 cases, the old
  Nodes tagged file among them), and the 14 e2e specs on properties, values
  and settings (137 passed).

## Text renamed Free (2026-11-17)

Your word, from a kept page's fields: a field holding pictures drew Text's
T, and "If the type is called Text, users would have to guess that it can
hold images as well." Asked whether to bring back a File type (decision 1
above) or keep one type with a glyph for anything, you chose one type, its
name Free, everywhere in the project:

- **The app**: the Type menu says Free; its bullet is Fluent's shapes, a
  circle behind a square, drawn at the field glyphs' 1px weight
  (`BulletShape`), and the phone's is SF Symbols' `square.on.circle`.
- **The file**: a definition writes `:TYPE: free`, and one with no
  `:TYPE:` reads as Free (`LOAD_VERSION` 19). A saved search's field value
  writes `"type":"free"`. A type this build doesn't know, `text` in a file
  written before, is kept as written and works and draws as Free does.
- **The code**: `PrimitiveType`'s `'text'` is `'free'`. The words for the
  other things called text stay: a row's text, the Text search clause, the
  sort by text.
- **History**: the decisions above keep their words, as `docs/archive/`
  does.

## Search result folded into Values (2026-11-24)

Your words, filing it: "what would one allow me to do that the other wouldn't? and what do i gain from the separation?"
Writing in a field is one type, Free. Its Values choice is Freeform, Fixed options or Nodes.
Nodes is written `:VALUES: nodes` under `:TYPE: free`, the search under the definition as before.
The Search result type and its glyph went; such a field draws Free's bullet.
The plan: [one-field-type-for-writing.md](./one-field-type-for-writing.md).
