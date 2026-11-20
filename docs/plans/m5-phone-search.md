# M5 on the snapshot: keyword search on the phone

The backlog's item (Search, App: Phone, 3fa9cdff): "On the phone, a search
finds a node by the words it shows, as Cmd+F does on the Mac, and opens its
page." Your answer of 2026-11-19: now, ahead of EA15b part 2, built over the
phone's copy of the graph; its screen and the Swift rule carry into M6, which
rebuilds only the word list on its store (`docs/roadmap.md`, phase 2's M5).

Planned 2026-11-20 by a planner run on Opus at high effort. **Two questions
for you before code** (Open questions, at the end). The plan is written for
the recommended answer to each.

## What was measured

- Your snapshot (a copy): 8,225 nodes, 4.3 MB; 256,225 words, 12,292
  distinct; 792 notes, 9 nodes with other names, 1,663 tagged nodes; no
  Chinese, Japanese or Thai text. It decodes in 55 ms in the simulator.
- A Swift benchmark of the index this plan specifies (`-O`, this Mac):
  - 8,225 nodes: cutting the words 72 ms, building the index 23 ms. A search
    for "a" (5,080 matches) 0.37 ms, "de" 0.14 ms, "lusomar", "pedido da
    marta" or "reuniao" 0.01 ms.
  - 98,700 nodes (the snapshot copied 12 times): the cut 837 ms, the index
    246 ms. "a" (60,960 matches) 7.3 ms, "de" 2.4 ms, any query of two
    letters or more 0.1 ms or less.
  - A screen frame is 16 ms.
- A throwaway prototype in the simulator (iPhone 18 Pro, iOS 27):
  `.searchable` puts the field at the bottom with a close button;
  `isPresented = true` in `onAppear` focuses it; a magnifier at the
  bottom-left and Capture at the bottom-right lay out as Notes does, in both
  themes.
- Baseline: the phone's suite passes (25 tests); the shared rule's test
  passes (17 tests, about 1 s).

## 1. Goal and non-goals

**Goal.** On the phone, a Search button at the foot of every screen opens a
Search page.

- Typing finds nodes by the words of their text, other names and note, by
  the Mac's rule (S5), in Cmd+F's order, names first.
- Each result draws through the phone's row primitive (`RowView`), what
  matched marked and its path under its text.
- A tap opens the node's page; a day opens through `DayPage`.
- The Swift copy of the rule is held to
  `packages/shared/fixtures/search-words.json`, which this item extends.

**Non-goals.** No change to the snapshot or the desktop app (the item stays
App: Phone). No search by meaning. No recent searches. No Chinese, Japanese
or Thai test case (the port supports those scripts; V8's and Apple's word
breakers may cut them differently, and your data holds none). No cut of long
rows around the match (Open question 2). No version raise, no tag.

## 2. Decisions already made

1. **Search is a page of its own (`Route.search`), pushed on the navigation
   stack.** Back from a result returns to the results, the query kept.
2. **It is reached by a magnifier button at the bottom-left of every screen
   that has the Capture button;** Capture stays at the bottom-right. The
   Notes layout, one tap from anywhere; the prototype showed it fits. Open
   question 1 asks you to confirm it.
3. **The field is iOS's `.searchable`, focused on the page's first
   appearance.** On this iOS it sits at the bottom, near the thumb.
4. **The Search page carries no Capture button.** The field fills the bottom
   bar.
5. **Pressing Search with a Search page already in the stack goes back to
   it,** keeping one search with its query; the stack never grows.
6. **The index is built off the main thread at each snapshot read, beside
   `Derived`:** about 95 ms at 8k nodes, about 1.1 s at 100k.
7. **Each keystroke searches synchronously on the main thread, with no pause
   before searching:** 0.4 ms or less at 8k; at 100k an estimated 10 to
   15 ms for one letter, inside a frame, and under 3 ms for anything longer.
8. **The index is a sorted list of distinct folded words, each with the
   nodes that hold it,** sorted by UTF-8 bytes; a typed word's prefix is a
   binary-search range. The same lookup as the Mac's FTS5 index, so M6 keeps
   the screen and swaps only this structure.
9. **What a node is searched by:** its `title` (the snapshot's plain text,
   the text the Mac's index cuts), its `aliases` and its `note`. Cmd+F's
   scope (S5, The rule, point 3).
10. **Left out of the index:** Root and the four roots (home, library,
    calendar, tags); calendar years, months and days; nodes of kind
    `fields`, `options` and `template`; nodes held only as a value of a
    `date` or `number` field. The Mac's `namedFrom` leaves these out, and
    the sidebar and the day controls reach them.
11. **The order follows Cmd+F with its meaning half removed**
    (`global-search.ts`): named from what was typed, with Cmd+F's sort;
    named exactly; holding the words in that order; matched by an other
    name; carrying a tag whose name matches; holding every word; when fewer
    than 12 are found, a typo's neighbours or a typed word found inside
    another word. Within each tier after the first, the newest edit first
    (the phone has no bm25; the Mac's walk for common words also reads
    newest first).
12. **A row whose whole text is one link counts as the node it links to,
    and each node is listed once** (the desktop's `canonicalizeSearchHits`,
    `resolveCanonicalTarget`).
13. **The page shows 50 results, with a count line when more matched.**
14. **Results draw through `RowView` with an optional `search` decoration**
    that marks matches in the text and the note and adds a one-line path
    under the text (rule §10).
15. **A result's text and note show whole,** as every list of rows on the
    phone shows them. Open question 2 offers the cut.
16. **The mark is a new token, `Ink.mark`:** the accent at 20 % in light and
    28 % in dark, the desktop's `--mark` (`tokens.css`).
17. **The path follows the desktop's rule** (`pathCrumbs`,
    `buildBreadcrumb`): each step prefers a place outside the Library; Root
    is left out; a path that is the Library alone draws nothing; a value
    with no place shows its holder's path, its holder and the field's name;
    the line is cut to 60 characters the desktop's way.
18. **Strings** (`docs/voice-and-words.md`): prompt `Search nodes…`; title
    `Search`; button `Search`; nothing typed `Nodes whose text, other names
    or note hold the words you type appear here.`; no results `No node holds
    “<typed>”. Try fewer words, or the start of a word.`; more than shown
    `50 of 5,080 nodes. Add a word to narrow the list.` (numbers through
    `.formatted()`).
19. **The fixture gains four sections, `variants`, `kinds`, `ranked` and
    `marks`,** computed by the TypeScript rule and run by both apps' tests,
    so the fixture holds the whole port.
20. **String rules in the Swift port:** text offsets in UTF-16, as
    JavaScript's; prefix tests and sort order on `utf8`; "inside" tests by
    `.literal` Foundation search. Swift's `hasPrefix` and `<` compare whole
    characters, which differs from JavaScript on decomposed text.
21. **No version raise and no tag,** as day stepping (a710e787) took
    neither.

## 3. Ordered steps

Paths are from the repo root. `$S` is the executor's scratchpad. The Xcode
project syncs its folders: a new `.swift` file in `packages/mobile/Aleph/`
or `AlephTests/` joins the build with no change to the project file. The
project's default isolation is `MainActor`, so every new type and function
that runs off the main thread is marked `nonisolated`, as `Outline.swift`
does.

### Step 1. Extend the fixture and its TypeScript test

**Files:** `packages/shared/fixtures/search-words.json`,
`packages/shared/src/search-words.test.ts`.

- In the fixture's `about`, replace "the phone's search (M6) runs them too"
  with "the phone's search runs them too
  (packages/mobile/Aleph/SearchWords.swift)". Add: "`variants`, `kinds`,
  `ranked` and `marks` were computed by the rule itself; a case the rule
  answers differently is wrong here, never there."
- After `matches`, add these four sections exactly:

```json
  "variants": [
    {"word": "reuniao", "variants": ["reuniaes", "reuniaos", "reunioes"]},
    {"word": "reunioes", "variants": ["reuniao", "reunioe", "reunioeses"]},
    {"word": "papel", "variants": ["papeis", "papels"]},
    {"word": "nuvem", "variants": ["nuvems", "nuvens"]},
    {"word": "city", "variants": ["cities", "citys"]},
    {"word": "flor", "variants": ["flores", "flors"]},
    {"word": "notes", "variants": ["note", "noteses"]},
    {"word": "projecto", "variants": ["projectos", "projeto", "projetos"]},
    {"word": "projetos", "variants": ["projecto", "projectos", "projectoses", "projeto", "projetoses"]},
    {"word": "fatura", "variants": ["factura", "facturas", "faturas"]},
    {"word": "actividades", "variants": ["actividade", "actividadeses", "atividade", "atividades", "atividadeses"]},
    {"word": "casa", "variants": ["casas"]},
    {"word": "box", "variants": ["boxes", "boxs"]},
    {"word": "animais", "variants": ["animai", "animaises", "animal"]},
    {"word": "da", "variants": []},
    {"word": "mais", "variants": ["mai", "maises"]}
  ],
  "kinds": [
    {"text": "Lusomar", "query": "lusomar", "kind": 0},
    {"text": "Lusomar, o projecto antigo", "query": "lusomar", "kind": 1},
    {"text": "Loja online Lusomar", "query": "lusomar", "kind": 3},
    {"text": "Loja online Lusomar", "query": "loja online", "kind": 1},
    {"text": "Loja online Lusomar", "query": "online lusomar", "kind": 2},
    {"text": "Loja online Lusomar", "query": "lusomar loja", "kind": 3},
    {"text": "Noemi Sandoval", "query": "noemi s", "kind": 1},
    {"text": "Noemi Sandoval", "query": "sandoval", "kind": 3},
    {"text": "Reunião com a Lusomar", "query": "reunioes", "kind": 3},
    {"text": "Projecto Lusomar", "query": "projeto", "kind": 3},
    {"text": "pedido da Marta Miranda", "query": "pedido da marta", "kind": 1},
    {"text": "pedido da Marta Miranda", "query": "marta pedido", "kind": 3},
    {"text": "Ana Costa", "query": "ana costa", "kind": 0},
    {"text": "Ana Costa", "query": "ana costar", "kind": null},
    {"text": "Multibanco", "query": "banco", "kind": null},
    {"text": "", "query": "", "kind": null}
  ],
  "ranked": [
    {"items": ["Loja online Lusomar", "Lusomar", "Reunião com a Lusomar", "Lusomar, o projecto antigo", "Receita de bacalhau"], "query": "lusomar", "ranked": [{"item": "Lusomar", "match": 0}, {"item": "Lusomar, o projecto antigo", "match": 1}, {"item": "Loja online Lusomar", "match": 3}, {"item": "Reunião com a Lusomar", "match": 3}]},
    {"items": ["Noemi Sandoval", "Noelia Ruiz", "Noémia", "Noemi: anything else? No? Thanks everyone.", "Ana"], "query": "noe", "ranked": [{"item": "Noemi Sandoval", "match": 1}, {"item": "Noelia Ruiz", "match": 1}, {"item": "Noémia", "match": 1}, {"item": "Noemi: anything else? No? Thanks everyone.", "match": 1}]},
    {"items": ["Loja online Lusomar", "Receita de bacalhau", "Multibanco"], "query": "lusomra", "ranked": [{"item": "Loja online Lusomar", "match": 4}]},
    {"items": ["Loja online Lusomar", "Receita de bacalhau", "Configurar as referências Multibanco"], "query": "banco", "ranked": [{"item": "Configurar as referências Multibanco", "match": 5}]},
    {"items": ["pessoa", "empresa", "reunião", "tarefa", "receita", "livro"], "query": "reunioes", "ranked": [{"item": "reunião", "match": 3}]},
    {"items": ["pessoa", "empresa", "reunião"], "query": "", "ranked": [{"item": "pessoa", "match": null}, {"item": "empresa", "match": null}, {"item": "reunião", "match": null}]},
    {"items": ["bacalhau", "bacalhoada"], "query": "bacalahu", "ranked": [{"item": "bacalhau", "match": 4}]}
  ],
  "marks": [
    {"text": "Noemi Sandoval", "query": "noe", "ranges": [[0, 3]]},
    {"text": "Loja online Lusomar", "query": "loja online", "ranges": [[0, 11]]},
    {"text": "pedido da Marta Miranda", "query": "pedido da marta", "ranges": [[0, 15]]},
    {"text": "Reuniões de equipa", "query": "reunião", "ranges": [[0, 8]]},
    {"text": "Zé Carlos, 1:1 (24 Ago)", "query": "ze", "ranges": [[0, 2]]},
    {"text": "A Lusomar só abre a loja depois da feira", "query": "lusomar loja", "ranges": [[2, 9], [20, 24]]},
    {"text": "Configurar as referências Multibanco", "query": "banco", "ranges": [[31, 36]]},
    {"text": "Projecto Lusomar", "query": "projeto", "ranges": [[0, 8]]},
    {"text": "Loja online Lusomar", "query": "lusomra", "near": ["lusomar"], "ranges": [[12, 19]]},
    {"text": "naïve café", "query": "naive cafe", "ranges": [[0, 10]]},
    {"text": "e-mail à Ação Social", "query": "acao", "ranges": [[9, 13]]}
  ]
```

- In `search-words.test.ts`, widen the fixture's type with the four
  sections, and add four `it` blocks inside `describe('the search rule
  (S5)')`: `wordVariants(c.word)` sorted equals `c.variants`;
  `wordMatchOf(searchWords(c.text), typedWords(c.query))` equals `c.kind`;
  `rankByWords(c.items, c.query, (s) => s)` mapped to `{ item, match }`
  equals `c.ranked`; `matchRanges(c.text, c.query, c.near ?? [])` equals
  `c.ranges`.
- **Check:** `cd packages/shared && node_modules/.bin/vitest run
  src/search-words.test.ts` reports `Tests 21 passed`.

### Step 2. Port the rule to Swift

**File:** new `packages/mobile/Aleph/SearchWords.swift`, a
`nonisolated enum SearchWords`. Port every function of
`packages/shared/src/search-words.ts`, under the same names and in the same
order, each with a one-line comment naming its TypeScript twin.

- **Types.** `struct WordAt: Equatable, Sendable { word: String; start: Int;
  end: Int }`, offsets in UTF-16. `struct Typed: Sendable { words: [String];
  variants: [[String]] }`. `enum WordMatch: Int, Comparable, Sendable {
  exactly = 0, namedFrom, inOrder, everyWord, typo, inside }`.
  `static let typoMinLetters = 4`. `matchRanges` returns `[Range<Int>]` in
  UTF-16 offsets.
- **`foldWord`.** All ASCII: `lowercased()`. Otherwise
  `lowercased().decomposedStringWithCanonicalMapping`, dropping the scalars
  whose general category is a mark (`nonspacingMark`, `spacingMark`,
  `enclosingMark`).
- **`wordsAt`.** Walk `text.unicodeScalars`, keeping a UTF-16 offset
  (`+= scalar.utf16.count`). A word starts at a letter or number (general
  categories `uppercaseLetter`, `lowercaseLetter`, `titlecaseLetter`,
  `modifierLetter`, `otherLetter`, `decimalNumber`, `letterNumber`,
  `otherNumber`) and continues through letters, numbers and marks. For
  ASCII, the fast test `isLetterOrNumber` in the planner's benchmark
  (copied below). A run holding a scalar of an unspaced script is cut with
  `(run as NSString).enumerateSubstrings(in:options: .byWords)`, each word
  folded at its UTF-16 offset. Unspaced scripts by range: Han 3400–4DBF,
  4E00–9FFF, F900–FAFF, 20000–2FA1F; Hiragana 3040–309F; Katakana
  30A0–30FF, 31F0–31FF, FF66–FF9F; Thai 0E00–0E7F; Lao 0E80–0EFF; Khmer
  1780–17FF, 19E0–19FF; Myanmar 1000–109F, A9E0–A9FF, AA60–AA7F.

  ```swift
  @inline(__always) func isLetterOrNumber(_ b: UInt8) -> Bool {
      (b >= 0x30 && b <= 0x39) || (b >= 0x41 && b <= 0x5A) || (b >= 0x61 && b <= 0x7A)
  }
  ```

- **The table rules.** `PLURALS`, `REFORM` and `RESPELLED` copied verbatim.
  The regex `(?:[rzsx]|ch|sh)$` becomes a test that the stem ends in "r",
  "z", "s", "x", "ch" or "sh"; `/[aeou]l$/` and `/[^aeiou]y$/` are tests on
  the word's last two characters. `wordVariants` keeps insertion order with
  an array and a seen set.
- **Comparisons on folded words** (decision 20). Prefix:
  `w.utf8.starts(with: t.utf8)`. Equality: `==`. Inside:
  `(w as NSString).range(of: t, options: .literal)`, whose `.location` is
  the UTF-16 index `indexOf` returns. `editsOf` runs only when the word
  matches `^[a-z0-9]+$`. `rankByNames` keeps JavaScript's comparator,
  including the item's index.
- **`prefixEnd` and `insideRange`.** Walk the word's scalars (JavaScript's
  `for…of` walks code points): add `foldWord(String(scalar)).utf16.count`
  to the folded count and the scalar's `utf16.count` to the end offset. The
  "marks after the last letter" loop tests the scalar at that UTF-16
  offset.
- **Check:** the build in step 3 compiles.

### Step 3. Hold the port to the fixture

**File:** new `packages/mobile/AlephTests/SearchWordsTests.swift`.

- Read `shared/fixtures/search-words.json` with the `repoFile` pattern from
  `ContractTests.swift`, as a private helper in this file; decode with
  `Decodable` structs, `kind` and `match` as `Int?`.
- One `@Test` per section: `words` (`searchWords`); `matches`
  (`matchesWords(searchWords(text), typedWords(query))`); `variants`
  (`wordVariants(word).sorted()`); `kinds` (`wordMatchOf(...)?.rawValue`);
  `ranked` (`rankByWords(items, query, { $0 })`, mapped to
  `(item, match?.rawValue)`); `marks` (ranges as
  `[[lowerBound, upperBound]]`).
- One test that `wordsAt("Zé, a Reunião")` sliced by UTF-16 offsets gives
  `["Zé", "a", "Reunião"]`.
- **Check:** `xcodebuild -project packages/mobile/Aleph.xcodeproj -scheme
  Aleph -destination 'platform=iOS Simulator,id=<udid>' -derivedDataPath
  $S/dd -parallel-testing-enabled NO test` prints `** TEST SUCCEEDED **` and
  `✔ Test run with 32 tests` (25 before, plus 7).

### Step 4. The index and the search

**File:** new `packages/mobile/Aleph/SearchIndex.swift`.

**Types.**

- `nonisolated enum SearchTier: Int, Sendable { case named, exactly,
  inOrder, otherName, tag, everyWord, near }`
- `nonisolated struct SearchResult: Sendable, Equatable { let id: String;
  let tier: SearchTier; let near: [String] }`
- `nonisolated struct SearchFound: Sendable { let results: [SearchResult];
  let total: Int }`
- `nonisolated struct SearchIndex: Sendable` with `static let empty`,
  `static let limit = 50`, `static let room = 12`, `static let nearCap =
  400`, `static func build(_ s: GraphSnapshot) -> SearchIndex`,
  `@concurrent static func of(_ s: GraphSnapshot) async -> SearchIndex`
  (which times `build` and calls `log(String(format: "search index %.0f ms,
  %d nodes, %d words", …))`), `func search(_ query: String, limit: Int =
  SearchIndex.limit) -> SearchFound`, `func path(of id: String) ->
  String?`. It keeps `snapshot: GraphSnapshot?`.

**Build.**

- Index every node of `s.nodes` except decision 10's: years are the ids in
  `s.nodes[s.roots.calendar].rows`; months those years' rows; days the
  `s.days` values; date and number values are nodes with no parent (below)
  whose every holder's field has `s.fields[field].type` of `date` or
  `number`.
- For each indexed node keep, in parallel arrays by entry index: its id;
  `title` words, each alias's words, and `note` words (via
  `SearchWords.searchWords`); `tagged` (`tags` non-empty); `tags`;
  `updated`; `nameable` (kind is not `code`).
- `vocab`: the distinct words of all three fields, sorted with
  `a.utf8.lexicographicallyPrecedes(b.utf8)`. `postings[i]`: the ascending
  entry indices holding `vocab[i]` (its count is the word's document
  count). `vocabIndex: [String: Int]`.
- `parents: [String: [String]]`, from the `rows` of every node whose kind is
  not `search`.
- `holder: [String: (node: String, field: String)]`: for each node id in
  some node's `fields` values, the holder with the newest `updated`, ties
  by id ascending.
- `tagNames`: `s.tags` keys.

**Search(query).**

1. `typed = SearchWords.typedWords(query)`; empty returns `([], 0)`.
2. For each typed word k: `prefix_k`, the union of postings over the vocab
   range from the binary-search lower bound while the word has `t_k` as a
   utf8 prefix; `match_k`, `prefix_k` plus the postings of each of
   `variants_k` found in `vocabIndex`. `every` is the intersection of all
   `match_k`, as `[Bool]` masks the size of the entries (as the benchmark
   does).
3. `carriers`: `SearchWords.rankByWords(tagNames, query, {
   $0.replacingOccurrences(of: "_", with: " ") })`, keeping the names whose
   `match != nil`; the entries whose `tags` hold one of them.
4. For each entry in `every ∪ carriers`, its tier is the first that holds:
   **named** (`nameable`, and `startsWithWords(title)` or any alias
   `startsWithWords`; keep the shortest matching name's words);
   **exactly** (title words or some alias's words equal `typed.words`);
   **inOrder** (one typed word: membership in `prefix_0`; more: `holdsRun`
   on title, some alias, or note); **otherName** (`matchesWords(all alias
   words flattened, typed)`); **tag** (in `carriers`); **everyWord**
   (otherwise).
5. Sort. `named` by: exact name first; tagged first; fewer name words;
   fewer characters of the name joined by spaces; newer `updated`; id
   ascending (`namedFrom`'s order). The other tiers by tier, then newer
   `updated`, then id ascending.
6. **The near tier,** when fewer than `room` entries were found. For each
   k, `held_k` is whether `prefix_k` or a variant exists in the vocab.
   - **Some word not held:** for each such word, the typo neighbours: if
     `t.utf16.count >= 4`, `editsOf(t)` found in the vocab, sorted by
     document count descending then word, first 8; if none, the inside
     words (vocab words holding `t` at UTF-16 location > 0, only when
     `t.utf16.count >= 3` and `t` is all letters and digits), sorted by
     count descending then word, first 8; if both are empty, no near tier.
     Each held word keeps `match_k`; each unheld word takes the union of
     postings of its chosen words. `near` is every typo neighbour
     collected; inside words add none.
   - **Every word held:** the inside words per k as above; if no k has any,
     no near tier; otherwise k's candidates are `match_k ∪` the postings of
     its inside words, `near = []`.
   - Intersect over k and drop entries already listed. More than `nearCap`
     left: add none. Otherwise add them as tier `near`, carrying the `near`
     words, sorted by newer `updated` then id.
7. Fold each id whose node `RowText.isSoleLink` to its target, following
   links while the target is in `snapshot.nodes`; a cycle keeps the
   original id; a later duplicate is dropped. `total` counts after folding,
   `results` its first `limit`.

**`path(of id)`.** Climb parents from the node, at most 32 steps, stopping
at Root or a node with no parent, never re-entering a node already walked.
At each step choose a parent: not `roots.library` first, then the parent
with the smallest `created`, then id ascending. A starting node with no
parent and a `holder`: the holder's path crumbs plus `[holder's label,
s.fields[field]?.name ?? field]`. **Labels:** the four roots their `title`;
a tag block (a `s.tags` value's id) its name with `_` as a space; a day
`dayTitle(date)`, the date from the inverse of `s.days`; a month (title
like `2026-01 January`) the text after the first space; anything else its
`title`, or `…` when empty. Root is left out; a path that is `["Library"]`
alone, or no crumbs, returns nil. **Join and cut** with ` › `: the whole
line if 60 characters or less; else, with 3 or more crumbs, `first › … ›
last` if 60 or less; else the first 60 characters plus `…`.

Also: in `packages/mobile/Aleph/NodePage.swift`, mark `func dayTitle`
`nonisolated` (it uses only `Calendar` and `formatted`). Results, a path
and marks only read the index.

**File:** new `packages/mobile/AlephTests/SearchTests.swift`. Build a small
`GraphSnapshot` in code (memberwise inits, as
`aNodeShownTwiceOpensInEachPlaceOnItsOwn` in `OutlineTests.swift` does),
Root, home, library, calendar and tags at the real anchor ids from the
shared fixture's `roots`. The data mirrors
`packages/desktop/electron/main/services/global-search.test.ts`:

- **SHOP** "Loja online Lusomar"; **MEETING** "Reunião com a Lusomar",
  note "Decidimos as acções da próxima semana"; **COD** "Receita de
  bacalhau"; **OLD** "Lusomar, o projecto antigo"; **NAMED** "Lusomar";
  **TWICE** "Notas da Lusomar: a Lusomar paga, a Lusomar decide", alias
  "Pasabahçe"; **NOEMI_SAYS** "Noemi: anything else? No? Thanks
  everyone."; **NOEMI** "Noemi Sandoval", tag `colega`; **NOEMI_BARE**
  "Noémia"; **NOELIA** "Noelia Ruiz", tag `colega`; **NICKNAMED** "A
  colleague from the Lisbon office", alias "Nuno P.".
- All under Home, except NOELIA, under the Library only. A tag `colega`
  whose block sits under Tags.
- A Calendar year `2026` › month `2026-11 November` › day `2026-11-19
  Thursday`, with `days["2026-11-19"]`, and **DAYROW** "Ligar à Marta"
  under the day.
- A page **WEEKLY** "Weekly Lusomar (2 Mar)" under Home, with a `projecto`
  field (`search-result`) whose value is **VALUE** "Loja online Lusomar"
  with no place, and a `prazo` field (`date`) whose value is **DATE**
  "Monday, 12 October", with no place.
- **LINK**: a row under Home whose `runs` are one link to SHOP.
- 60 fillers "Nota número N" under Home, `updated` = N. NOEMI and NOELIA
  equal in age.

Each case one `@Test`:

1. "loja online": first result SHOP.
2. "lusomar": first NAMED; contains SHOP, MEETING, OLD and TWICE; not COD;
   LINK doesn't appear.
3. "pasabahce": `[TWICE]`.
4. "lusomra": contains SHOP and MEETING with `tier == .near` and
   `near == ["lusomar"]`. "bacalahu" contains COD.
5. "accoes": `[MEETING]`.
6. "noe": the named tier in the order NOELIA, NOEMI, NOEMI_BARE,
   NOEMI_SAYS. "noemia": first NOEMI_BARE.
7. "sandoval": NOEMI with `tier == .everyWord`.
8. "nuno": `[NICKNAMED]`.
9. "colega": the tag's block first (`.named`), then NOEMI and NOELIA
   (`.tag`).
10. Left out: "2026", "november", "thursday", "home", "calendar",
    "library", "tags" and "october" find no anchor, year, month, day or
    DATE.
11. "nota": 50 results, `total == 60`, the first the filler with
    `updated` 59.
12. Paths: each Home row `"Home"`; NOELIA nil; DAYROW `"Calendar › 2026 ›
    November › " + dayTitle("2026-11-19")!`; VALUE `"Home › Weekly Lusomar
    (2 Mar) › projecto"`.

**Check:** the test command prints `** TEST SUCCEEDED **`; note the count
from `✔ Test run with N tests` (44 with the twelve above).

### Step 5. The graph holds the index

**File:** `packages/mobile/Aleph/Graph.swift`. Add `private(set) var search:
SearchIndex = .empty`; reset it in `open` beside `derived = .empty`. In
`readOnce`, before `let derived = await Derived.of(next.snapshot)`, start
`async let built = SearchIndex.of(next.snapshot)`; after it, `let search =
await built`; assign `self.search = search` on the line after
`self.derived = derived`. **Check:** the build succeeds; step 9's console
shows `search index … ms, 8xxx nodes`.

### Step 6. The mark and the decoration on the row

**`packages/mobile/Aleph/Theme.swift`.** In `Ink`, after `highlight`:

```swift
/// What a search found, as the desktop's `--mark`: the accent at 20 % light, 28 % dark.
static let mark = Color(light: 0x3c4ac4, dark: 0x8b94f5, lightOpacity: 0.2, darkOpacity: 0.28)
```

**`packages/mobile/Aleph/RowText.swift`.** Add `marks: [Range<Int>] = []`
to `text(of:…)`, `pieces(of:…)` and `string(of:…)`, passed through. In
`pieces`, keep a UTF-16 offset over the title as drawn (the tag row's name;
each run's `s`; or `node.title` when there are no runs). For each text piece
of UTF-16 length L at offset o, and each mark overlapping `[o, o+L)`, set
the local `NSRange`'s `Range(nsRange, in: attributed)` slice's
`backgroundColor = Ink.mark`. Tag chips and icons take no marks. Add
`static func marked(_ text: String, _ marks: [Range<Int>]) ->
AttributedString` for the note, the same way.

**`packages/mobile/Aleph/RowView.swift`.** Add `nonisolated struct
RowSearch: Sendable { let query: String; let near: [String]; let path:
String? }` and `var search: RowSearch? = nil` on `RowView`, after
`pending`. `RowContent` gains `var marks: [Range<Int>] = []`, passed to
`RowText.text`; its `code` case ignores marks. In `RowView.body`, inside the
VStack: `RowContent(id: shownId, node: shown, marks: search.map {
SearchWords.matchRanges(shown.title, $0.query, $0.near) } ?? [])`; then,
when `search?.path` is non-nil, `Text(path).font(Face.text(.footnote))
.foregroundStyle(Ink.faint).lineLimit(1)`; the note's `Text(note)` becomes
`Text(search.map { RowText.marked(note, SearchWords.matchRanges(note,
$0.query, $0.near)) } ?? AttributedString(note))`. **Check:** the build
succeeds and existing tests pass; with no `search`, pages draw as before.

### Step 7. The route, the button and the page

**`packages/mobile/Aleph/RootView.swift`.**

- `case search` in `Route`, after `diagnostics`.
- In `Navigator`: `func search() { if let i = path.lastIndex(of: .search) {
  path.removeSubrange((i + 1)...) } else { path.append(.search) } }`.
- In `Navigator.init`'s DEBUG block, after `AlephChooseFolder`: `if
  UserDefaults.standard.string(forKey: "AlephSearch") != nil { path =
  [.today, .search] }`, commented "`-AlephSearch <words>` opens on Search
  with those words, to check it by screenshot."
- In `navigationDestination`: `case .search: SearchPage()`.
- Rename `CaptureButton` to `BottomBar` and `captureButton()` to
  `bottomBar()`, commented "The bottom bar of every screen: Search at its
  leading end, Capture at its trailing end." Before the spacer:
  `ToolbarItem(placement: .bottomBar) { Button("Search", systemImage:
  "magnifyingglass") { nav.search() } }`. Update the callers in
  `RootView.swift` (`SidebarView`), `NodePage.swift` and `DayPage.swift`.

**New `packages/mobile/Aleph/SearchPage.swift`**, `struct SearchPage:
View`: `@Environment(Graph.self)`; `@State var query` (in DEBUG from
`UserDefaults.standard.string(forKey: "AlephSearch") ?? ""`, else `""`);
`@State var presented = false`; `@State var started = false`.

- Body: `let typed = query.trimmingCharacters(in: .whitespaces)`; `let found
  = graph.search.search(query)`; a `ScrollView { LazyVStack(alignment:
  .leading, spacing: 0) { … } .padding(.horizontal, 20) .padding(.top, 8)
  .padding(.bottom, 40) .outlineType() }`. Inside: typed empty, the
  nothing-typed line; no results, the no-results line (both
  `Face.text(.body)`, `Ink.faint`); otherwise `ForEach(found.results, id:
  \.id)`, each `if let node = graph.snapshot?.nodes[r.id]` drawing
  `RowView(row: VisibleRow(id: "search:\(r.id)", node: r.id, depth: 0,
  clone: false, cycle: false), node: node, isOpen: false, search:
  RowSearch(query: query, near: r.near, path: graph.search.path(of: r.id)))
  {}`; when `found.total > found.results.count`, the count line
  (`Face.text(.footnote)`, `Ink.muted`, `.padding(.top, 16)`).
- Modifiers: `.navigationTitle("Search")`,
  `.navigationBarTitleDisplayMode(.inline)`, `.searchable(text: $query,
  isPresented: $presented, prompt: "Search nodes…")`,
  `.autocorrectionDisabled()`, `.textInputAutocapitalization(.never)`,
  `.scrollDismissesKeyboard(.immediately)`, `.onAppear { if !started {
  started = true; presented = true } }`; in DEBUG, `.task(id: query)` timing
  one `graph.search.search(query)` with `ContinuousClock` and logging
  `search "%@": %d of %d, %.2f ms`. No `withAnimation` on this page.

**States and motion** (`docs/design-system.md`, Motion):

| State | What shows | Motion |
|---|---|---|
| Opening Search | The page pushes, the field focuses at the bottom, the keyboard rises | The system's push and keyboard (rule 2, an action); Reduce Motion, the system's fade |
| Nothing typed | The one faint line | None; it arrives with the page |
| Typing | The results replace the last at each keystroke | None (rule 1, typing is still; rule 2, a list arriving puts rows in place) |
| No results | The one faint line | None (rule 1) |
| More than 50 | The count line after the 50th row | None (rule 1) |
| A new snapshot while searching | The results recompute for the same words | None (rule 2) |
| A result tapped | Its page pushes, a day through `DayPage` | The system's push |
| Back from a result | The Search page with its words and scroll | The system's pop |
| The field's close button | The field closes, as iOS does | The system's |

**Check:** the build succeeds and the tests pass.

### Step 8. Docs

- `docs/spec.md` §9.7: after the "Search starts as keyword search…"
  bullet's first sentence: "Built on <date>: a Search button at the foot of
  every screen opens a page whose field finds nodes by their text, other
  names and note with the desktop's rule (S5), names first, each result a
  row with what matched marked and its path under it; the index is built
  from the snapshot at each read, and M6 builds it from the phone's store."
- `docs/plans/m3-read.md`, the row checklist: `| Search result | Cmd+F: one
  line, its match marked, tags and path under it | the row, whole, its text
  and note marked, its path in ink-faint under its text |`.
- `docs/roadmap.md`, phase 2's M5 entry: "The search over the snapshot
  shipped <date>: `SearchWords.swift` and the Search page stay; M6 replaces
  `SearchIndex.build`."
- **Check:** `git diff --stat` lists only files this plan names.

### Step 9. Check in the simulator

- Copy the snapshot into `$S/ws/.aleph/snapshot.json` (from the workspace's
  `.aleph/`; never write there). `xcrun simctl install <udid>
  $S/dd/Build/Products/Debug-iphonesimulator/Aleph.app` (bundle
  `com.aleph.mobile`).
- Console: `xcrun simctl launch --console-pty --terminate-running-process
  <udid> com.aleph.mobile -AlephFolder $S/ws -AlephSearch a >
  $S/console.log 2>&1 &`, wait 8 s, `pkill -f "simctl launch
  --console-pty"`, read the `[aleph] search index` and `[aleph] search "a"`
  lines; again with `de` and `lusomar`.
- Screenshots, light then dark (`xcrun simctl ui <udid> appearance
  light|dark`): Home with the bottom bar (`-AlephRoute
  00000000-0000-0000-0000-000000000008`); nothing typed (`-AlephSearch
  ""`); results (`Lusomar`); no results (`zzqx`); the count line (`a`; if
  out of view, confirm from the console's total); the typo (`lusomra`).
- Expect: "Lusomar" lists a node named exactly "Lusomar" first if one
  exists, then names starting with it; the "Loja online Lusomar" rows each
  show a path ("Weekly Lusomar (2 Mar) › projecto"); every "Lusomar" in
  visible text and notes on the accent wash, both themes.
- Alignment: the only marks are the system's toolbar buttons and a text
  background; check that the wash covers each matched word's letters and
  nothing else.

## 4. Verification

| Command | Expected |
|---|---|
| `cd packages/shared && node_modules/.bin/vitest run src/search-words.test.ts` | `Tests 21 passed`, about 1 s |
| The phone's `xcodebuild … test` (docs/testing.md, The phone) | `** TEST SUCCEEDED **`, `✔ Test run with 44 tests`, 1 to 2 minutes |
| Step 9's console | `search index` under 300 ms at about 8,200 nodes; `search "a"` under 2 ms; `search "lusomar"` under 0.5 ms with 30 or more found |
| Step 9's twelve screenshots | Every state above, both themes |
| `git status --short` | Only the files this plan names |

## 5. Risks and stop conditions

Stop and report, changing nothing further, if:

- a fixture case fails in TypeScript after step 1 (the values came from the
  rule itself: the rule changed since 2026-11-20);
- a fixture case fails in Swift after two fixes;
- the real build differs from the prototype: the field doesn't focus on
  opening, shows at the top, or the Search and Capture buttons overlap;
- `search "a"` logs above 8 ms at about 8,200 nodes;
- a step needs a change to the snapshot, to `packages/desktop`, or a string
  beyond decision 18's;
- marks land on the wrong letters in a row with links or web icons.

Known risks, no stop: no simulator check can tap a result, so Back to the
results and the field's close button are checked on the device; one letter
at 100,000 nodes costs an estimated 10 to 15 ms, inside a frame, and M6
replaces this index. Never write in the workspace folder; never install on
your iPhone (the main session's); run no desktop unit suite.

## 6. Open questions

**1. Where search sits on the phone.**

How you reach search, which you'll use many times a day. Today there is no
search. You're on Today and want "Loja online Lusomar":

| | A. Bottom-left button on every screen (recommended) | B. A field at the top of the side list | C. A magnifier at the top-right of every page |
|---|---|---|---|
| What you see | A round magnifier at the bottom-left, opposite Capture, as in Notes; one tap opens Search with the keyboard up | Back from Today to the list, then a field above Today and Home | A fifth icon in the day page's top bar, beside the arrows, Today and the calendar |
| Taps from Today | 1 | 2 | 1 |
| Cost to build | As planned | Less: no new route | As planned, and a crowded bar on every day |
| Later | Carries into M6 | Carries | Carries |

Recommendation: A. One tap from anywhere, where the thumb is; iOS's own apps
put search there now, and the prototype showed it fits beside Capture in
both themes. The plan is written for A; B or C changes step 7 only.

**2. How long a result row is.**

Whether a long result shows whole or cut to a few lines around the match.
Search "lusomar": one of 32 results is the 479-character row "Segundo, o
calendário dos clientes…", whose "Lusomar" sits at character 367.

| | A. Whole (recommended for now) | B. Four lines, from just before the match |
|---|---|---|
| What you see | That row about 11 lines tall, "Lusomar" marked near its end, as on its page | Four lines from "…semana. A Lusomar só abre a loja…", the match always in view |
| Lists | Short rows (half yours are under 51 characters) look the same either way; 18 % of your rows run past 300 characters and stand tall | Every result four lines at most |
| Cost to build | As planned | About an hour more: the Mac's snippet rule ported, and a cut through links and site icons, with tests for the cut |
| Risk | None new | A cut can split a link or drop a site's icon; the new tests catch it |

Recommendation: A for now: it's how every list of rows on the phone shows a
row, and no match is ever hidden. B is a contained follow-up if tall rows
bother you after a week of use.
