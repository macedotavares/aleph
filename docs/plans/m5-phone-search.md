# M5 on the snapshot: keyword search on the phone

The backlog's item (Search, App: Phone, 3fa9cdff): "On the phone, a search
finds a node by the words it shows, as Cmd+F does on the Mac, and opens its
page." Your answer of 2026-11-19: now, ahead of EA15b part 2, built over the
phone's copy of the graph; its screen and the Swift rule carry into M6, which
rebuilds only the word list on its store (`docs/roadmap.md`, phase 2's M5).

Planned 2026-11-20 by a planner run on Opus at high effort. Amended the same day to your answers (section 6):
- Search sits at the bottom left of every screen.
- A long result shows four lines, starting just before its match.
- A result's tags sit on one line under its text, with its path.
- The calendar's years, months and days are found; the sections are not.
- A path too long for its line keeps its end.

No question is left open.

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
- Baseline: the phone's suite passes (25 tests). The shared rule's test passes (17 tests, about 1 s). The Mac's line-rule test, `packages/desktop/src/lib/match-line.test.ts`, passes (4 tests).
- Geist Regular averages 0.46 em per character over Portuguese and English text. This was measured with CoreText on this Mac, from the app's own `Geist-Variable.ttf`. A 334-point column (a row at depth 0 on iPhone 18 Pro's 402-point screen, less the page's 40 and the bullet's 28) wraps 37 to 42 characters a line at 17 points and 48 to 57 at 13 points.
- The new fixture's 16 line starts and 8 phrases (step 1b) were computed with the Mac's own rule (tsx, 2026-11-20), and a second run read every value back.
- Cmd+F on the calendar, run with the Mac's own code over test data (tsx, 2026-11-20):
  - "november" lists the month above 28 newer rows that mention November;
  - "thursday" lists the days first, oldest first;
  - "2026" lists the year, then its months, then its days;
  - no calendar node is named from what's typed;
  - "19 november" finds no day.
- Your snapshot (a later copy): 8,422 nodes, 271 of them the calendar's (1 year, 12 months, 258 days, 10 of them with no rows). Their titles add no new word to the index.
- The built search on your snapshot (7,845 nodes indexed, 12,417 words), measured by the executor in the simulator:

  | Build | Index | "a" | "de" | "lusomar" |
  |---|---|---|---|---|
  | Debug (`-Onone`) | 322 ms | 25.84 ms | 7.41 ms | 1.49 ms |
  | `-O` | 51–54 ms | about 14 ms | 2.11 ms | 0.32 ms |

  Step 4's first shape tiered, sorted and folded every match before cutting to 50 (step 4, Search, as amended). The benchmark measured the lookup alone.

## 1. Goal and non-goals

**Goal.** On the phone, a Search button at the foot of every screen opens a
Search page.

- Typing finds nodes by the words of their text, other names and note, by
  the Mac's rule (S5), in Cmd+F's order, names first.
- Each result draws through the phone's row primitive (`RowView`):
  - what matched is marked;
  - its text shows at most four lines, starting just before its match;
  - its note shows at most two lines;
  - its tags and path sit on one line under its text.
- A tap opens the node's page; a day opens through `DayPage`.
- The Swift copy of the rule is held to
  `packages/shared/fixtures/search-words.json`, which this item extends.

**Non-goals.**
- No change to the snapshot or to the desktop app (the item stays App: Phone). The Mac's test of its line rule reads the new shared fixture; that changes a test alone.
- No search by meaning.
- No recent searches.
- No Chinese, Japanese or Thai test case. The port supports those scripts; V8's and Apple's word breakers may cut them differently, and your data holds none.
- No other name shown as a result's title, as Cmd+F shows it. A result found by another name shows its text from the start.
- No version raise, no tag.
- No date typed in words: "19 nov" or "tomorrow" finds no day, as on Cmd+F, which reads no dates (the @ menu's `natural-dates.ts` is the picker's). A day is found by its weekday, its month's name or its date in digits ("2026-11-19").
- No calendar result drawn by the friendly name Cmd+F shows ("November", "Thursday, 19 November"). A result draws the title the snapshot holds ("2026-11 November"), as the phone's Calendar page draws its rows today.

## 2. Decisions already made

1. **Search is a page of its own (`Route.search`), pushed on the navigation
   stack.** Back from a result returns to the results, the query kept.
2. **It is reached by a magnifier button at the bottom-left of every screen that has the Capture button;** Capture stays at the bottom-right. This is the Notes layout, one tap from anywhere, and the prototype showed it fits. Your answer 1 confirmed it.
3. **The field is iOS's `.searchable`, focused on the page's first
   appearance.** On this iOS it sits at the bottom, near the thumb.
4. **The Search page carries no Capture button.** The field fills the bottom
   bar.
5. **Pressing Search with a Search page already in the stack goes back to
   it,** keeping one search with its query; the stack never grows.
6. **The index is built off the main thread at each snapshot read, beside
   `Derived`:** about 95 ms at 8k nodes, about 1.1 s at 100k.
7. **Each keystroke searches synchronously on the main thread, with no pause before searching.** On an optimised build (`-O`) at about 8,100 entries:
   - one letter takes under 2 ms;
   - two letters under 1 ms;
   - a word under 0.5 ms.

   A frame is 16 ms. A Debug build is slower and is timed for information only. The work per keystroke is a lookup and one walk over what matched, with no allocation per match. Only the named tier is sorted, and only 50 results are built.
8. **The index is a sorted list of distinct folded words, each with the
   nodes that hold it,** sorted by UTF-8 bytes; a typed word's prefix is a
   binary-search range. The same lookup as the Mac's FTS5 index, so M6 keeps
   the screen and swaps only this structure.
9. **What a node is searched by:** its `title` (the snapshot's plain text,
   the text the Mac's index cuts), its `aliases` and its `note`. Cmd+F's
   scope (S5, The rule, point 3).
10. **Left out of the index:**
    - Root and the four sections (Home, Library, Calendar, Tags);
    - nodes of kind `fields`, `options` and `template`;
    - nodes held only as a value of a `date` or `number` field.

    The calendar's years, months and days are found, as Cmd+F finds them (your answer 4). They are never named from what's typed, because `namedFrom` leaves the calendar out. A year typed whole is named exactly; a month or a day holds the typed words in order.
11. **The order follows Cmd+F with its meaning half removed** (`global-search.ts`, `namedFrom` then `textMatches`):
    1. named from what was typed, with `namedFrom`'s sort;
    2. named exactly;
    3. holding the words in that order, the last as a prefix (for one word, holding a word that starts with it), in the text, another name or the note;
    4. matched by another name;
    5. carrying a tag whose name matches;
    6. holding every word;
    7. when fewer than 12 are found, a typo's neighbours or a typed word found inside another word.

    Within each tier after the first, the newest edit comes first. The phone has no bm25, and the Mac's walk for common words also reads newest first. Cmd+F takes the every-word rows only while fewer than 12 are found above them. The phone always lists them after the better tiers, since it shows 50 results where Cmd+F shows 10.
12. **A row whose whole text is one link counts as the node it links to,
    and each node is listed once** (the desktop's `canonicalizeSearchHits`,
    `resolveCanonicalTarget`).
13. **The page shows 50 results, with a count line when more matched.**
14. **Results draw through `RowView` with an optional `search` decoration** (rule §10). The decoration:
    - marks matches in the text and the note;
    - cuts a long text to four lines from just before its match, and a note to two;
    - adds one line under the text with the row's tags and path.

15. **A result's text shows at most four lines. It starts just before its match when the match lies past them** (your answer 2).
    - A match that ends inside the four lines shows the text from its start.
    - With several matches, the line starts before the typed words found whole in order, or else before the first match.
    - A result found by another name or a tag shows its text from the start, since the text holds no match.
16. **The mark is a new token, `Ink.mark`:** the accent at 20 % in light and
    28 % in dark, the desktop's `--mark` (`tokens.css`).
17. **The path is built by the desktop's rule** (`pathCrumbs`, `buildBreadcrumb`):
    - each step prefers a place outside the Library;
    - Root is left out;
    - a path that is the Library alone draws nothing;
    - a value with no place shows its holder's path, its holder and the field's name.

    **A path too long for its line keeps its end** (your answer 5). This is a named difference from the Mac, whose `first › … › last` hid which meeting each "projecto" value sits in. The phone keeps the most last crumbs that fit, whole, after "… › ", and never fewer than the last two: a value's holder and its field, a row's parent and the one above it. The first build kept one, and four of your nine "projecto" values under long meeting titles read "… › projecto" (corrected 2026-11-20, from the screenshots). The limit is what one footnote line holds beside the row's tag chips (`MatchLine.budget`, 42 characters at the default size with no tags). Should the line still run over, iOS cuts its start, so the end always shows.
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
22. **The phone carries the Mac's rule for where a result's line starts, `matchLineStart`, ported whole to Swift (`MatchLine.start`).** Its line length and lead are parameters, defaulting to the Mac's 60 and 16. One rule then serves both apps, as S5 keeps one rule for what matches; the phone passes its own lengths.

23. **The port is held to a fixture of its own, `packages/shared/fixtures/match-line.json`.** It holds the rule's line starts and the `phraseRanges` cases the rule reads, at the Mac's values. Two tests read it: `packages/desktop/src/lib/match-line.test.ts` and `packages/mobile/AlephTests/MatchLineTests.swift`. Reason: the rule lives in the desktop package, which shared's tests can't import, so `search-words.json` keeps to the shared rule; fixtures live in `packages/shared/fixtures/`, where both apps read them.

24. **Four lines are counted in characters: `lines × ⌊width ÷ (text size × 0.6)⌋`.** The width is the row's text column. The text size is the body's at the current Dynamic Type (17 points by default). While the width is still unknown, the count is the Mac's 60. Reasons:
    - SwiftUI's text gives no line breaks to read, and the Mac's rule counts characters too.
    - Geist averages 0.46 em a character, so 0.6 leaves room for wrapping and bold. A match counted inside four lines is inside them.
    - On a 334-point column at the default size the count is 128 characters, where about 150 fit.

25. **"Just before" is the Mac's lead.** The line starts about 16 characters back, at the nearest word start within 32. When a quarter of the count is less than 16, the lead is that quarter. His example's "…semana. A Lusomar" is this rule's output. The quarter keeps the match inside four lines at the largest text sizes (a count of 40 there).

26. **The cut never falls inside a link, a file link or inline code.** When the rule's start lands inside one:
    - if the match comes after it, the start moves to that run's end and past the spaces after it;
    - if the match is inside it, the start moves to the run's start.

    A site's icon goes with its link: it is left out with the link, or kept before it. A link stays one tappable piece with its icon, as on every row.

27. **A cut row starts with "…" (U+2026) in the row's ink, with no space after it, as on Cmd+F.** Where the text runs past four lines, iOS ends it with its own "…". The same mark says "there is more" at either end.

28. **A result's note shows at most two lines, cut by the same rule at the note's size (13 points by default).** A match in the note stays in view, and two lines keep a result short.

29. **A result's tags draw on one line under its text: the chips, then the path, cut at the line's end** (your answer 3). Four lines can hide a long row's end, where a page puts its tags.

30. **A code block's result shows its first four lines, uncut.** Code takes no marks (step 6), so there is no match to start from.

31. **Dynamic Type: four lines at every text size; they hold fewer words as the text grows, and the count scales with the size.** Both themes: the cut adds no colour.
32. **A calendar node leads its tier:** years, then months, then days, each in date order, then the tier's other rows newest first. Cmd+F's bm25 puts a short title above longer rows holding the same word, as measured. The phone has no bm25, and newest first would put your November 26th of 29.
33. **What the index keeps from its build, so a keystroke allocates nothing per match:**
    - the walk order of decision 32;
    - each entry's place in it;
    - each name's word and UTF-16 counts;
    - the key a sole-link row folds to;
    - the tag names' words.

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

### Step 1b. The line rule's fixture and the Mac's test of it

**Files:** new `packages/shared/fixtures/match-line.json`, and `packages/desktop/src/lib/match-line.test.ts`.

- Write the fixture exactly as below. The values came from the TypeScript rule.

```json
{
  "about": "Where a search result's line starts so its match shows: the Mac's matchLineStart (packages/desktop/src/lib/match-line.ts, at its LINE and BEFORE below) and the phraseRanges it reads (packages/shared/src/word-match.ts). match-line.test.ts runs them on the Mac, MatchLineTests.swift on the phone (packages/mobile/Aleph/MatchLine.swift). Offsets are UTF-16, as JavaScript's. Every value was computed by the TypeScript rule: a case the rule answers differently is wrong in this file.",
  "line": 60,
  "before": 16,
  "phrases": [
    {"text":"Porque é que deixei de escrever","query":"porque e que deixei","ranges":[[0,19]]},
    {"text":"organizar as notas","query":"organizar notas","ranges":[]},
    {"text":"A Lusomar só abre a loja; a lusomar loja abre","query":"lusomar loja","ranges":[[28,40]]},
    {"text":"Reuniões de equipa","query":"reunião de equipa","ranges":[[0,18]]},
    {"text":"Reunia\u0303o de equipa","query":"reuniao de equipa","ranges":[]},
    {"text":"😀 pedido da Marta, e outro pedido da Marta","query":"pedido da marta","ranges":[[3,18],[28,43]]},
    {"text":"Lusomar","query":"lusomar","ranges":[]},
    {"text":"","query":"a b","ranges":[]}
  ],
  "starts": [
    {"text":"Lusomar, o projecto antigo, que ficou parado quando a loja abriu e ninguém voltou a ele durante o verão inteiro.","query":"lusomar","ranges":[[0,7]],"start":0},
    {"text":"Segundo, o calendário dos clientes: a reunião de equipa decide as acções da próxima semana. Na semana seguinte a Lusomar fecha as contas, e depois o armazém faz o inventário do ano inteiro.","query":"lusomar","ranges":[[113,120]],"start":95},
    {"text":"Segundo, o calendário dos clientes: a reunião de equipa decide as acções da próxima semana, e cada pedido passa pela Marta antes de chegar ao armazém. Segundo, o calendário dos clientes: a reunião de equipa decide as acções da próxima semana, e cada pedido passa pela Marta antes de chegar ao armazém. Depois do fecho do mês, as faturas seguem para a contabilidade com uma semana. A Lusomar só abre a loja depois da feira, e o resto espera.","query":"lusomar","ranges":[[383,390]],"start":365},
    {"text":"Uma linha longa sobre muitas coisas, com calma, antes de chegar ao fim onde diz Lusomar","query":"lusomar","ranges":[[80,87]],"start":64},
    {"text":"Uma linha que termina no carácter sessenta com a ....Lusomar","query":"lusomar","ranges":[[53,60]],"start":0},
    {"text":"Uma linha que termina no carácter sessenta com a .....Lusomar","query":"lusomar","ranges":[[54,61]],"start":34},
    {"text":"Depois do fecho do mês, as faturas seguem para a contabilidade com uma semana. A Lusomar só abre a loja depois da feira.","query":"lusomar loja","ranges":[[81,88],[99,103]],"start":63},
    {"text":"Depois do fecho do mês, as faturas seguem para a contabilidade com uma semana. A Lusomar só abre a loja depois da feira.","query":"loja lusomar","ranges":[[81,88],[99,103]],"start":63},
    {"text":"Uma reunião longa com a equipa inteira sobre o calendário do ano, e depois as Reuniões de equipa","query":"reunioes de equipa","ranges":[[4,11],[24,30],[78,96]],"start":61},
    {"text":"Depois do fecho do mês, as faturas seguem para a contabilidade com uma semana. A Lusomar só abre a loja depois da feira.","query":"lusomra","near":["lusomar"],"ranges":[[81,88]],"start":63},
    {"text":"A long row about many things, at length, before it names the meadow, and then goes on.","query":"meadow notes","ranges":[[61,67]],"start":41},
    {"text":"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx meadow and more","query":"meadow","ranges":[[81,87]],"start":81},
    {"text":"Nada aqui se parece com o que se procura, por mais longa que a linha seja até ao fim.","query":"lusomar","ranges":[],"start":0},
    {"text":"😀😀😀 Uma linha com caras no início, e depois muito texto até que por fim aparece a Lusomar","query":"lusomar","ranges":[[85,92]],"start":67},
    {"text":"Uma linha com espaços\u00a0que não quebram, e\ttabulações pelo meio, antes de chegar à Lusomar","query":"lusomar","ranges":[[81,88]],"start":63},
    {"text":"Configurar o terminal da loja, as contas e por fim as referências Multibanco da Lusomar","query":"banco","ranges":[[71,76]],"start":54}
  ]
}
```

  The `xxx…` text is 80 `x` characters, then ` meadow and more`.
- In `match-line.test.ts`:
  - Add `import { readFileSync } from 'node:fs'` and `import { resolve } from 'node:path'`.
  - Widen the `@aleph/shared` import to `{ matchRanges, phraseRanges }`.
  - Read the fixture from the package root. This is the pattern `src/styles/surface-ratchet.test.ts` uses, because under jsdom `import.meta.url` gives no usable path:
    ```ts
    const fixture = JSON.parse(readFileSync(resolve(process.cwd(), '../shared/fixtures/match-line.json'), 'utf8')) as {
      line: number
      before: number
      phrases: Array<{ text: string; query: string; ranges: Array<[number, number]> }>
      starts: Array<{ text: string; query: string; near?: string[]; ranges: Array<[number, number]>; start: number }>
    }
    ```
  - Add a block `describe("the line rule's fixture, which the phone runs too", …)` with two `it`s:
    - `'finds each phrase where the fixture says'`: for each phrase, `expect(phraseRanges(c.text, c.query), c.text).toEqual(c.ranges)`.
    - `'starts each line where the fixture says'`: for each start, `expect(matchRanges(c.text, c.query, c.near ?? []), c.text).toEqual(c.ranges)` and `expect(matchLineStart(c.text, c.query, c.ranges), c.text).toBe(c.start)`.
- **Check:** `cd packages/desktop && pnpm test:guarded src/lib/match-line.test.ts` reports `Tests  6 passed (6)`.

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

### Step 3b. Port the line rule and the cut

**File:** new `packages/mobile/Aleph/MatchLine.swift`, a `nonisolated enum MatchLine`. Comment it with the Mac's file and the fixture's path.

- `static let line = 60` and `static let before = 16`: the Mac's `LINE` and `BEFORE`.
- `static let em: CGFloat = 0.6`: the width counted per character, in ems (decision 24).
- `static func isSpace(_ u: UInt16) -> Bool`: JavaScript's `\s` on one UTF-16 unit. It is true for 0x09–0x0D, 0x20, 0xA0, 0x1680, 0x2000–0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000 and 0xFEFF. Swift's `isWhitespace` differs: it adds U+0085 and leaves out U+FEFF.
- `static func phraseRanges(_ text: String, _ query: String) -> [Range<Int>]`, the twin of `phraseRanges` in `packages/shared/src/word-match.ts`:
  - A word is a maximal run of scalars whose general category is a letter (`uppercaseLetter`, `lowercaseLetter`, `titlecaseLetter`, `modifierLetter`, `otherLetter`) or a number (`decimalNumber`, `letterNumber`, `otherNumber`), with UTF-16 start and end.
  - A combining mark ends a word, as in JavaScript's `[\p{L}\p{N}]+`. This differs from `SearchWords.wordsAt`, and the fixture's `Reunia\u0303o` case holds it.
  - A query of fewer than two words returns `[]`.
  - Walk with `i` from 0 while `i + n <= words.count`. When every `k` has `SearchWords.sameWord(word i+k, query word k)`, append `first.start..<last.end` and add `n` to `i`; otherwise add 1.
- `static func start(_ text: String, _ query: String, _ ranges: [Range<Int>], line: Int = line, before: Int = before) -> Int`, the twin of `matchLineStart`, on `let u = Array(text.utf16)`:
  1. `match = phraseRanges(text, query).first ?? ranges.first`. If there is none, or `match.upperBound <= line`, return 0.
  2. `anchor = match.lowerBound`; `from = anchor - before`. If `from <= 0`, return 0.
  3. Set `at = from`. While `at >= anchor - 2 * before && at > 0`: if `isSpace(u[at - 1])`, return `at`; else subtract 1.
  4. Set `at = from + 1`. While `at < anchor`: if `isSpace(u[at - 1])`, return `at`; else add 1.
  5. Return `anchor`.
- `static func budget(lines: Int, width: CGFloat, size: CGFloat) -> Int`: `line` when `width <= 0`, otherwise `lines * max(1, Int(width / (size * em)))`.
- `static func lead(budget: Int) -> Int`: `min(before, budget / 4)`.
- `static func cut(_ node: SnapshotNode, query: String, ranges: [Range<Int>], line: Int, before: Int) -> Int`, where a row's shown text starts:
  1. Return 0 when `node.kind == "code"` or `ranges` is empty.
  2. `s = start(node.title, query, ranges, line: line, before: before)`. Return 0 when `s == 0`, and `s` when `node.runs` is nil.
  3. `anchor = phraseRanges(node.title, query).first?.lowerBound ?? ranges[0].lowerBound`.
  4. Walk the runs with a UTF-16 offset `o`, each of length `L = run.s.utf16.count`. For the run with `o < s && s < o + L`:
     - if its kind is `.text`, return `s`;
     - otherwise, if `anchor >= o + L`, set `t = o + L`, step `t` past each unit where `t < anchor && isSpace(title unit t)`, and return `t`;
     - otherwise, return `o`.
  5. Return `s`.

**File:** new `packages/mobile/AlephTests/MatchLineTests.swift`.
- Read `shared/fixtures/match-line.json` with the `repoFile` pattern from `ContractTests.swift`, as a private helper in this file. Decode with `Decodable` structs: `line`, `before`, `phrases` (text, query, ranges as `[[Int]]`) and `starts` (text, query, `near: [String]?`, ranges, start).
- A private helper `row(_ runs: [[String: String]]) throws -> SnapshotNode`. `SnapshotRun` has no memberwise init, because its `init(from:)` sits in the struct, so the helper decodes the runs from `JSONSerialization.data(withJSONObject: runs)`. It returns a `SnapshotNode` whose `title` is the runs' `s` joined, with `created`/`updated` 0 and every other field nil. A plain row is `SnapshotNode(title: …, runs: nil, …)`.

Nine `@Test`s:
1. **The phrases are the Mac's:** each fixture phrase, `MatchLine.phraseRanges(text, query)` as `[[lower, upper]]` equals `ranges`.
2. **The line starts are the Mac's:**
   - `MatchLine.line == f.line` and `MatchLine.before == f.before`.
   - For each start, `SearchWords.matchRanges(text, query, near ?? [])` as `[[lower, upper]]` equals `ranges`.
   - For each start, `MatchLine.start(text, query, ranges, line: f.line, before: f.before)` equals `start`.
3. **The count follows the width and the text size:**
   - `budget(lines: 4, width: 334, size: 17) == 128`
   - `budget(lines: 2, width: 334, size: 13) == 84`
   - `budget(lines: 4, width: 334, size: 53) == 40`
   - `budget(lines: 4, width: 0, size: 17) == 60`
   - `lead(budget: 128) == 16` and `lead(budget: 40) == 10`
4. **A match at the start keeps the row whole:**
   - The plain row "Lusomar, o projecto antigo, que ficou parado quando a loja abriu e ninguém voltou a ele durante o verão inteiro.", query "lusomar": `cut` at `line: 60, before: 16` is 0.
   - A row of kind `code` whose title is the fixture's 440-character text: `cut` is 0.
5. **A row shorter than its lines is never cut:** "Uma linha que termina no carácter sessenta com a ....Lusomar" (60 characters) cuts at 0. The same with one more dot (61) cuts at 34.
6. **A match in the middle or at the end starts just before it:**
   - The fixture's 189-character "Segundo, … Na semana seguinte a Lusomar fecha as contas, …" cuts at 95.
   - "Uma linha longa sobre muitas coisas, com calma, antes de chegar ao fim onde diz Lusomar" cuts at 64.
7. **A cut inside a link moves past it, or to its start:**
   - `row([["t":"text","s":"Na reunião de ontem, depois do almoço, falámos com "],["t":"link","s":"Marta Miranda Pereira","id":"marta"],["t":"text","s":" e a Lusomar abre a loja."]])`: `MatchLine.start` on its title is 57 (inside the link); `cut` is 73.
   - `row([["t":"text","s":"Uma frase comprida sobre o fornecedor, ver "],["t":"link","s":"Notas soltas das encomendas da Lusomar","id":"notas"],["t":"text","s":" para os detalhes."]])`: start 56; `cut` 43, the link's start.
8. **A site's icon stays with its link:**
   - `row([["t":"text","s":"Na reunião de ontem, depois do almoço, falámos com "],["t":"web","s":"Artigo do Público sobre o porto","href":"https://www.publico.pt/porto"],["t":"text","s":" e a Lusomar responde."]])`: start 69; `cut` 83.
   - `row([["t":"text","s":"Uma frase comprida sobre o fornecedor e o porto, "],["t":"web","s":"Artigo do Público sobre a Lusomar","href":"https://www.publico.pt/porto"],["t":"text","s":" para ler."]])`: start 59; `cut` 49, the web run's start.
9. **Several matches start before the phrase, or before the first:**
   - "Uma reunião longa com a equipa inteira sobre o calendário do ano, e depois as Reuniões de equipa", query "reunioes de equipa": `cut` is 61, though "reunião" matches at 4.
   - "Depois do fecho do mês, as faturas seguem para a contabilidade com uma semana. A Lusomar só abre a loja depois da feira.", query "loja lusomar": `cut` is 63.

Every `cut` call passes `ranges: SearchWords.matchRanges(title, query, [])`, `line: 60` and `before: 16`.

**Check:** the test command prints `** TEST SUCCEEDED **` and `✔ Test run with 41 tests` (32 after step 3, plus 9).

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
  SearchIndex.limit) -> SearchFound`, `func crumbs(of id: String) -> [String]?`, `static func pathLine(_ crumbs: [String], limit: Int) -> String`. It keeps `snapshot: GraphSnapshot?`.

**Build.**

- Index every node of `s.nodes` except decision 10's.
  - Root is `00000000-0000-0000-0000-000000000001`. The sections are `s.roots.home`, `library`, `calendar` and `tags`.
  - Date and number values are nodes with no parent (below) whose every holder's field has `s.fields[field].type` of `date` or `number`.
  - The calendar's nodes are indexed, and marked: years are the ids in `s.nodes[s.roots.calendar].rows`, months those years' rows, days the `s.days` values.
- For each indexed node keep, in parallel arrays by entry index:
  - its id;
  - its `title` words, each alias's words, and its `note` words (via `SearchWords.searchWords`);
  - `tagged` (`tags` non-empty) and `tags`;
  - `updated`;
  - `titleNames`: whether its own text can name it (kind is not `code`). A code block can still be named by its other names, as `namedFrom` allows.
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
- Kept for the search (decisions 32 and 33):
  - `nameable: [UInt8]`, per entry:
    - 0 for a calendar node, which nothing names;
    - 1 for a code block, named by its other names alone;
    - 2 otherwise.
  - `titleUnits: [Int32]` and `aliasUnits: [[Int32]]`: the UTF-16 length of the words joined by spaces.
  - `order: [Int32]`, every entry in decision 32's order:
    1. years by title;
    2. months by title;
    3. days by date;
    4. then every other entry, newest `updated` first, ties by id ascending.
  - `rankOf: [Int32]`: each entry's place in `order`.
  - `foldKey: [Int32]`. For a row whose node `RowText.isSoleLink`, follow links while the target is in `s.nodes`; a cycle keeps the row itself. The key is the target's entry when it is indexed, else `n + j`, where `extraIds[j]` holds the target's id. Every other entry's key is its own index.
  - `tagWords: [[String]]`: each of `tagNames`, `_` as a space, cut by `searchWords`.

**Search(query).**

1. `typed = SearchWords.typedWords(query)`; empty returns `([], 0)`.
2. For each typed word k: `prefix_k`, the union of postings over the vocab
   range from the binary-search lower bound while the word has `t_k` as a
   utf8 prefix; `match_k`, `prefix_k` plus the postings of each of
   `variants_k` found in `vocabIndex`. `every` is the intersection of all
   `match_k`, as `[Bool]` masks the size of the entries (as the benchmark
   does).
3. `carriers`: `SearchWords.rankByNames(tagNames, query, { [tagWords[its index]] })`, keeping the names whose `match != nil`; the entries carrying one of them (`carrying`). The per-keystroke masks (`prefix_k`, `match_k`, `every`, `carriers`) are allocated in each search: about 8 KB each, a few microseconds.
4. Walk `order` once. For each entry `e` with `every[e] || carriers[e]`, count it in `found` and give it the first tier that holds, in Cmd+F's order (`namedFrom` and `textMatches` in `packages/desktop/electron/main/services/global-search.ts`):
   - **named**: `nameable[e] == 2` and its title starts with the typed words, word by word, the last as a prefix (`startsWithWords`). Or `nameable[e] >= 1` and one of its other names does. Test the title, then each alias, in place, with no array built. Keep the matching name with the fewest words; on a tie, the title, then the other names in order. Record `(e, exact, tagged[e], words, units)`, where `units` comes from `titleUnits` or `aliasUnits`.
   - **exactly**: its title's words, or some alias's words, equal `typed.words`.
   - **inOrder**: it holds the typed words in that order, the last as a prefix (`holdsRun`), in its title, in some alias, or in its note.
     - For one typed word, this means holding any word that starts with it: membership in `prefix_0`.
     - A word matched only through another form (a plural, a respelling) is never inOrder. Cmd+F's tier here is `runQuery`, which reads prefixes alone (`textMatches`, line 109; `search-match.ts`, `runQuery`).
     - `wordMatchOf` in `search-words.ts`, which never calls one word InOrder, ranks lists held in memory. Cmd+F's search over nodes doesn't use it.
   - **otherName**: `matchesWords(all alias words flattened, typed)`.
   - **tag**: the entry is in `carriers`.
   - **everyWord**: otherwise.

   Append each entry that isn't named to its tier's bucket. Walking `order` leaves each bucket in decision 32's order, so the buckets are never sorted.
5. Sort the named records alone, by integer keys, never by joined strings. This is `namedFrom`'s sort (global-search.ts, lines 217–225):
   1. exact first;
   2. tagged first;
   3. fewer words;
   4. fewer units;
   5. smaller `rankOf` (newer, then id; no named entry is a calendar node).

   Length comes before recency, so "Nota número 9" lists before "Nota número 59".
6. **The near tier**, when `found` is under `room` (12), counted before folding. Its candidates are as before:
   - **Some word not held:** for each such word, the typo neighbours: if `t.utf16.count >= 4`, `editsOf(t)` found in the vocab, sorted by document count descending then word, first 8. If none, the inside words: vocab words holding `t` at UTF-16 location > 0, only when `t.utf16.count >= 3` and `t` is all letters and digits, sorted by count descending then word, first 8. If both are empty, there is no near tier. Each held word keeps `match_k`; each unheld word takes the union of postings of its chosen words. `near` is every typo neighbour collected; inside words add none.
   - **Every word held:** the inside words per k, as above. If no k has any, there is no near tier. Otherwise k's candidates are `match_k ∪` the postings of its inside words, with `near = []`.

   Intersect over k. Leave out entries already found, using a mask by entry. With more than `nearCap` (400) left, add none. Otherwise add them as tier `near` in `rankOf` order, carrying the `near` words.
7. **Fold and cut in one walk:** go through the named records, then the buckets in tier order, then the near tier. For each entry, take `key = foldKey[e]`. When `seen[key]` is unset, set it and add 1 to `total`; while `results` holds fewer than `limit`, append `SearchResult(id: key < n ? ids[key] : extraIds[key - n], tier, near)`. `seen` is a `[Bool]` the size of the entries plus `extraIds`. Only the results shown are built.

**`crumbs(of id) -> [String]?`** Climb parents from the node, at most 32 steps, stopping at Root or a node with no parent, never re-entering a node already walked. At each step choose a parent: one other than `roots.library` first, then the parent with the smallest `created`, then id ascending.

A starting node with no parent and a `holder` takes the holder's crumbs plus `[holder's label, s.fields[field]?.name ?? field]`.

**Labels:**
- the four sections: their `title`;
- a tag block: its name, `_` as a space;
- a day: `dayTitle(date)`, the date read from the inverse of `s.days`;
- a month (title like `2026-01 January`): the text after the first space;
- anything else: its `title`, or `…` when empty.

Root is left out. A path that is `["Library"]` alone, or has no crumbs, is nil.

**`static func pathLine(_ crumbs: [String], limit: Int) -> String`**, lengths in UTF-16 units:
- the crumbs joined with ` › `, when that is `limit` or less;
- the crumbs joined, when there are two or fewer, whatever their length;
- otherwise `… › ` and the most last crumbs whose join fits with it, never fewer than the last two, whole. A line still too long keeps its end through the line's head truncation (step 6).

Also: in `packages/mobile/Aleph/NodePage.swift`, mark `func dayTitle`
`nonisolated` (it uses only `Calendar` and `formatted`). Results, a path
and marks only read the index.

**File:** new `packages/mobile/AlephTests/SearchTests.swift`. Build a small
`GraphSnapshot` in code (memberwise inits, as
`aNodeShownTwiceOpensInEachPlaceOnItsOwn` in `OutlineTests.swift` does),
Root, home, library, calendar and tags at the real anchor ids from the
shared fixture's `roots`. The data mirrors
`packages/desktop/electron/main/services/global-search.test.ts`:

- **SHOP** "Loja online Lusomar"; **MEETING** "Reunião com a Lusomar", note "Decidimos as acções da próxima semana"; **COD** "Receita de bacalhau"; **OLD** "Lusomar, o projecto antigo"; **NAMED** "Lusomar"; **TWICE** "Notas da Lusomar: a Lusomar paga, a Lusomar decide", alias "Pasabahçe"; **NOEMI_SAYS** "Noemi: anything else? No? Thanks everyone."; **NOEMI** "Noemi Sandoval", tag `colega`; **NOEMI_BARE** "Noémia"; **NOELIA** "Noelia Ruiz", tag `colega`; **NICKNAMED** "A colleague from the Lisbon office", alias "Nuno P.".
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
- **SNIPPET**: a code block (`kind` `code`) under Home, title "SELECT * FROM encomendas", alias "Consulta das encomendas", `updated` newer than every other row's.
- **NOVROW** "Plan for the November offsite" under Home, `updated` newer than MONTH's and every row's above it.
- **VALUE2** "Pedido de Março", with no place, the value of a `projecto` field on DAYROW.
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
7. "sandoval": NOEMI with `tier == .inOrder`. One typed word that starts a word of the text is Cmd+F's in-order tier. "reunioes": `[MEETING]` with `tier == .everyWord`, since "Reunião" matches only as another form of the typed word.
8. "nuno": `[NICKNAMED]`. "consulta": `[SNIPPET]` with `tier == .named`, a code block named by its other name. "select": `[SNIPPET]` with `tier == .inOrder`, since a code block's own text names nothing.
9. "colega": the tag's block first (`.named`), then NOEMI and NOELIA
   (`.tag`).
10. The sections left out, the calendar found:
    - "home", "calendar", "library", "tags" and "october" each give `[]`: no section, no Root, no DATE.
    - "2026" gives `[YEAR, MONTH, DAY]`: YEAR `.exactly`, MONTH and DAY `.inOrder`.
    - "november" gives `[MONTH, NOVROW]`, both `.inOrder`, the month first though NOVROW was edited later.
    - "thursday" gives `[DAY]`, `.inOrder`.
    - "2026-11-19" gives `[DAY]`, `.inOrder`.

    The Mac's code gives the same on this data, its sections aside.
11. "nota": `total == 61` (the 60 fillers and TWICE, whose "Notas" starts with "nota"). `results` is 50, every one `.named`, in this order: filler 9, 8, …, 0, then filler 59, 58, …, 20. Shorter names come first, then newer ones; TWICE, with nine words, is 61st. This is `namedFrom`'s order on this data, computed with the Mac's code.
12. Paths:
    - `crumbs(of:)`:
      - each Home row: `["Home"]`;
      - NOELIA: nil;
      - DAYROW: `["Calendar", "2026", "November", dayTitle("2026-11-19")!]`;
      - VALUE: `["Home", "Weekly Lusomar (2 Mar)", "projecto"]`;
      - VALUE2: `["Calendar", "2026", "November", dayTitle("2026-11-19")!, "Ligar à Marta", "projecto"]`.
    - `pathLine`:
      - VALUE at 42: `"Home › Weekly Lusomar (2 Mar) › projecto"` (40 units, whole).
      - DAYROW at 60: whole. At 42: `"… › November › " + dayTitle("2026-11-19")!`.
      - VALUE2 at 60: `"… › " + dayTitle("2026-11-19")! + " › Ligar à Marta › projecto"`. At 42: `"… › Ligar à Marta › projecto"`.
      - `pathLine(["Calendar", "A very long meeting title that runs well past the limit of the line"], limit: 42)`: `"Calendar › A very long meeting title that runs well past the limit of the line"`, two crumbs kept whole.
      - `pathLine(["Calendar", "2026", "March", "Revisão do checkout Lusomar (23 Mar)", "projecto"], limit: 42)`: `"… › Revisão do checkout Lusomar (23 Mar) › projecto"`, the last two kept past the limit.

    These hold in British and American date formats (dayTitle runs 26 and 27 units).

**Check:** the test command prints `** TEST SUCCEEDED **` and `✔ Test run with 53 tests` (41 after step 3b, plus these twelve).

### Step 5. The graph holds the index

**File:** `packages/mobile/Aleph/Graph.swift`. Add `private(set) var search:
SearchIndex = .empty`; reset it in `open` beside `derived = .empty`. In
`readOnce`, before `let derived = await Derived.of(next.snapshot)`, start
`async let built = SearchIndex.of(next.snapshot)`; after it, `let search =
await built`; assign `self.search = search` on the line after
`self.derived = derived`. **Check:** the build succeeds; step 9's console
shows `search index … ms, 8xxx nodes`.

### Step 6. The mark, the cut and the decoration on the row

**`packages/mobile/Aleph/Theme.swift`.** In `Ink`, after `highlight`:

```swift
/// What a search found, as the desktop's `--mark`: the accent at 20 % light, 28 % dark.
static let mark = Color(light: 0x3c4ac4, dark: 0x8b94f5, lightOpacity: 0.2, darkOpacity: 0.28)
```

**`packages/mobile/Aleph/RowText.swift`.**
- Add `marks: [Range<Int>] = []` and `from: Int = 0` to `text(of:…)`, `pieces(of:…)` and `string(of:…)`, after `showTags`, and pass them through.
- In `pieces`, keep a UTF-16 offset over the title as drawn: the tag row's name; each run's `s`; or `node.title` when there are no runs.
- When `from > 0`, the first piece is `styled(AttributedString("…"))`: U+2026, no space after it, in the row's ink, and struck through on a done task like the rest.
- Then, for each stretch of UTF-16 length `L` at offset `o`:
  - when `o + L <= from`, leave it out, with the icon before it;
  - when `o < from`, keep its part from `from - o`, through `Range(NSRange(location: from - o, length: L - (from - o)), in: a)`. Only a plain text run reaches this case, because `MatchLine.cut` never stops inside another kind;
  - otherwise, keep it whole, with a web run's icon before it.
- For each kept part, spanning `[max(o, from), o + L)`, take each mark that overlaps it and set the overlapping slice's `backgroundColor = Ink.mark`, at offsets local to the part. Tag chips, icons and the "…" take no marks.
- Add `static func marked(_ text: String, _ marks: [Range<Int>], from: Int = 0) -> AttributedString`, for the note. When `from > 0` it returns "…" followed by the text from UTF-16 offset `from`; otherwise the whole text. Each mark's overlapping part is on `Ink.mark`.
- Add `static func chips(_ names: [String]?, of tags: [String: Tag]) -> AttributedString?`: `tagChips(names, tags:)` with its first two characters removed (the gap before the first chip); nil with no tags.

**`packages/mobile/Aleph/RowView.swift`.**
- Add `nonisolated struct RowSearch: Sendable { let query: String; let near: [String]; let crumbs: [String]?; var width: CGFloat = 0 }`. Add `var search: RowSearch? = nil` on `RowView`, after `pending`.
- Beside `line` and `gap`, add `@ScaledMetric(relativeTo: .body) private var bodySize: CGFloat = 17` and `@ScaledMetric(relativeTo: .footnote) private var noteSize: CGFloat = 13`. Comment them: "Face's body and footnote at the default size, scaled as the text is: what the four lines and the note's two hold (`MatchLine.budget`)."
- Add `private func textWidth(_ s: RowSearch) -> CGFloat`. It returns 0 when `s.width <= 0`, and otherwise `s.width - 28 - (node.task != nil ? line + 2 : 0)`: the bullet's column (24 + 4), and a task's box with its padding.
- `RowContent` gains:
  - `var marks: [Range<Int>] = []`, `var from = 0` and `var showTags = true`, passed to `RowText.text`;
  - `var lines: Int? = nil`, applied as `.lineLimit(lines)` on its `text` and on the `code` case's `Text`.

  The `code` case ignores `marks` and `from`.
- In `RowView.body`, inside the VStack, when `search` is set (as `s`):
  - Compute `let budget = MatchLine.budget(lines: 4, width: textWidth(s), size: bodySize)`, `let ranges = SearchWords.matchRanges(shown.title, s.query, s.near)` and `let from = MatchLine.cut(shown, query: s.query, ranges: ranges, line: budget, before: MatchLine.lead(budget: budget))`. Draw `RowContent(id: shownId, node: shown, marks: ranges, from: from, lines: 4, showTags: false)`.
  - Under the text, when there are chips or crumbs, draw an `HStack(spacing: 0)` with three parts:
    - the chips: `Text(chips).lineLimit(1).fixedSize()`;
    - with both chips and crumbs, `Text("  ")`;
    - the path: `Text(SearchIndex.pathLine(crumbs, limit: limit)).font(Face.text(.footnote)).foregroundStyle(Ink.faint).lineLimit(1).truncationMode(.head)`.

    `limit` is `MatchLine.budget(lines: 1, width: textWidth(s), size: noteSize)` less, for each tag, its name's UTF-16 count plus 4, and 2 more when there are tags. The two spaces sit only between chips and a path; a path alone starts at the line's edge.
  - For the note: `let noteBudget = MatchLine.budget(lines: 2, width: textWidth(s), size: noteSize)` and `let noteMarks = SearchWords.matchRanges(note, s.query, s.near)`. Draw `Text(RowText.marked(note, noteMarks, from: MatchLine.start(note, s.query, noteMarks, line: noteBudget, before: MatchLine.lead(budget: noteBudget))))` with `.lineLimit(2)`, its font, ink and spacing as today.
- With `search` nil, the row draws as before: `RowContent(id: shownId, node: shown)`, and the note as `Text(note)`.

**File:** `packages/mobile/AlephTests/MatchLineTests.swift`. Add a private helper `markedText(_ a: AttributedString) -> [String]`: the text of each run whose `backgroundColor` is non-nil. Add three `@Test`s:
10. **A cut row draws from "…", its links whole:**
    - For step 3b's second web row, `RowText.pieces(of:tags: [:], marks: [75..<82], from: 49)` is four pieces: text "…"; `.icon(href: "https://www.publico.pt/porto")`; text "Artigo do Público sobre a Lusomar", marked `["Lusomar"]`; text " para ler.".
    - For the first web row at `from: 83` with marks `[87..<94]`, the pieces hold no `.icon`, and `String(RowText.string(of:…).characters)` is "…e a Lusomar responde.".
    - For the first link row at `from: 73`, the string is "…e a Lusomar abre a loja.".
11. **A cut keeps every later mark on its letters:**
    - For the plain row "Depois do fecho do mês, as faturas seguem para a contabilidade com uma semana. A Lusomar só abre a loja depois da feira." with marks `[81..<88, 99..<103]` and `from: 63`, `RowText.string` is "…com uma semana. A Lusomar só abre a loja depois da feira." and `markedText` is `["Lusomar", "loja"]`.
    - With `from: 0` and no marks, `pieces` equals `pieces(of:tags:)` called with no arguments of its own.
12. **A cut note keeps its match:** `RowText.marked("Ligar ao fornecedor antes de sexta, confirmar as quantidades do pedido e depois avisar a Lusomar do prazo.", [89..<96], from: 73)` reads "…depois avisar a Lusomar do prazo.", marked `["Lusomar"]`. `MatchLine.start` gives that note 73 at the Mac's values.

**Check:** the build succeeds, `✔ Test run with 56 tests`, and the existing tests pass. With no `search`, pages draw as before.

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

**New `packages/mobile/Aleph/SearchPage.swift`**, `struct SearchPage: View`, with:
- `@Environment(Graph.self)`;
- `@State var query`: in DEBUG from `UserDefaults.standard.string(forKey: "AlephSearch") ?? ""`, else `""`;
- `@State var presented = false`, `@State var started = false`, `@State private var width: CGFloat = 0`.

- Body:
  - `let typed = query.trimmingCharacters(in: .whitespaces)`; `let found = graph.search.search(query)`.
  - A `ScrollView { LazyVStack(alignment: .leading, spacing: 0) { … } .padding(.horizontal, 20) .padding(.top, 8) .padding(.bottom, 40) .outlineType() }`.
  - Inside: when `typed` is empty, the nothing-typed line; when there are no results, the no-results line (both in `Face.text(.body)` and `Ink.faint`).
  - Otherwise, `ForEach(found.results, id: \.id)`, each `if let node = graph.snapshot?.nodes[r.id]`, drawing `RowView(row: VisibleRow(id: "search:\(r.id)", node: r.id, depth: 0, clone: false, cycle: false), node: node, isOpen: false, search: RowSearch(query: query, near: r.near, crumbs: graph.search.crumbs(of: r.id), width: max(0, width - 40))) {}`.
  - When `found.total > found.results.count`, the count line (`Face.text(.footnote)`, `Ink.muted`, `.padding(.top, 16)`).
- Modifiers:
  - on the ScrollView, `.onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }`;
  - `.navigationTitle("Search")`, `.navigationBarTitleDisplayMode(.inline)`;
  - `.searchable(text: $query, isPresented: $presented, prompt: "Search nodes…")`, `.autocorrectionDisabled()`, `.textInputAutocapitalization(.never)`;
  - `.scrollDismissesKeyboard(.immediately)`;
  - `.onAppear { if !started { started = true; presented = true } }`;
  - in DEBUG, `.task(id: query)` timing one `graph.search.search(query)` with `ContinuousClock` and logging `search "%@": %d of %d, %.2f ms`.

  No `withAnimation` on this page.

**States and motion** (`docs/design-system.md`, Motion):

| State | What shows | Motion |
|---|---|---|
| Opening Search | The page pushes, the field focuses at the bottom, the keyboard rises | The system's push and keyboard (rule 2, an action); with Reduce Motion, the system's fade |
| Nothing typed | The one faint line | None; it arrives with the page |
| Typing | The results replace the last at each keystroke | None (rule 1, typing is still; rule 2, a list arriving puts rows in place) |
| No results | The one faint line | None (rule 1) |
| More than 50 | The count line after the 50th row | None (rule 1) |
| A long result | Four lines of its text from "…" a few words before its match, the match marked, "…" at the end where it runs on; its note in two lines the same way | None (rule 1) |
| A result's tags and path | One line under its text: the chips, then the path in faint ink, a long path from "… › " with its end kept | None |
| A larger text size | Still four lines, holding fewer words, the start closer to the match | The system's |
| A new snapshot while searching | The results recompute for the same words | None (rule 2) |
| A result tapped | Its page pushes: a day through `DayPage`, a month or a year through its node page, listing its days or months | The system's push |
| Back from a result | The Search page with its words and scroll | The system's pop |
| The field's close button | The field closes, as iOS does | The system's |

**Check:** the build succeeds and the tests pass.

### Step 8. Docs

- `docs/spec.md` §9.7: after the first sentence of the bullet "Search starts as keyword search…", add: "Built on <date>: a Search button at the foot of every screen opens a page whose field finds nodes by their text, other names and note with the desktop's rule (S5), names first, the calendar's years, months and days among them. Each result is a row with what matched marked: its text at most four lines from just before its match, its note at most two, and its tags and path under it, a long path keeping its end. The index is built from the snapshot at each read, and M6 builds it from the phone's store."
- `docs/plans/m3-read.md`, the row checklist: `| Search result | Cmd+F: one line, from a few words before its match when the match lies past the line, marked; tags and path under it, a long path as first › … › last | the row, its text four lines and its note two, each from "…" a few words before its match when it lies past them, marked; its tags and path on one line under its text, a long path as … › its last crumbs |`.
- `docs/roadmap.md`, phase 2's M5 entry: "The search over the snapshot
  shipped <date>: `SearchWords.swift` and the Search page stay; M6 replaces
  `SearchIndex.build`."
- **Check:** `git diff --stat` lists only files this plan names.

### Step 9. Check in the simulator

- Build optimised for the console and the screenshots: `xcodebuild -project packages/mobile/Aleph.xcodeproj -scheme Aleph -destination 'platform=iOS Simulator,id=<udid>' -derivedDataPath $S/dd-o SWIFT_OPTIMIZATION_LEVEL=-O build`. Copy the snapshot into `$S/ws/.aleph/snapshot.json`, from the workspace's `.aleph/`; never write there. Then `xcrun simctl install <udid> $S/dd-o/Build/Products/Debug-iphonesimulator/Aleph.app` (bundle `com.aleph.mobile`).
- Console: `xcrun simctl launch --console-pty --terminate-running-process <udid> com.aleph.mobile -AlephFolder $S/ws -AlephSearch a > $S/console.log 2>&1 &`. Wait 8 s, run `pkill -f "simctl launch --console-pty"`, and read the `[aleph] search index` and `[aleph] search "a"` lines. Do the same with `de` and `lusomar`. Read the targets on this build: the index under 100 ms at about 8,100 nodes; "a" under 2 ms; "de" under 1 ms; "lusomar" under 0.5 ms. Repeat once on the test build (`$S/dd`, Debug) and report its numbers alongside, for information.
- Screenshots, light then dark (`xcrun simctl ui <udid> appearance light|dark`):
  - Home with the bottom bar (`-AlephRoute 00000000-0000-0000-0000-000000000008`);
  - nothing typed (`-AlephSearch ""`);
  - results (`Lusomar`);
  - no results (`zzqx`);
  - the count line (`a`; if it is out of view, confirm the total from the console);
  - the typo (`lusomra`);
  - a long result (`lusomar so abre`, which should bring up "Segundo, o calendário dos clientes…").
- The long result at two more text sizes, light and dark: `xcrun simctl ui <udid> content_size extra-extra-extra-large`, then `accessibility-extra-extra-extra-large`, relaunching with `-AlephSearch "lusomar so abre"` after each. Set it back with `content_size large` when done. Eighteen screenshots in all.
- Expect:
  - "Lusomar" lists a node named exactly "Lusomar" first if one exists, then names starting with it.
  - The "Loja online Lusomar" rows each show a path ("Weekly Lusomar (2 Mar) › projecto").
  - Every "Lusomar" in visible text and notes sits on the accent wash, in both themes.
  - The long result shows at most four lines of text, starting with "…" a few words before "Lusomar", with "Lusomar" on the wash inside those lines, at all three sizes.
  - A row shorter than four lines shows whole.
  - No cut starts inside a link, and each site icon sits right before its link's text.
  - Tags and path share the line under the text.
  - "november" lists the November month first, "thursday" the days first.
  - Each "Loja online Lusomar" value's path ends with its meeting and "projecto" ("… › Weekly Lusomar (2 Mar) › projecto"). No path reads "Calendar › … › projecto".
  - Two more screenshots in both themes, "november" and "thursday": twenty-two in all.
- Alignment: the only marks are the system's toolbar buttons and a text background. Check that the wash covers each matched word's letters and nothing else.

## 4. Verification

| Command | Expected |
|---|---|
| `cd packages/shared && node_modules/.bin/vitest run src/search-words.test.ts` | `Tests 21 passed`, about 1 s |
| `cd packages/desktop && pnpm test:guarded src/lib/match-line.test.ts` | `Tests  6 passed (6)` (4 before), a few seconds |
| The phone's `xcodebuild … test` (docs/testing.md, The phone) | `** TEST SUCCEEDED **`, `✔ Test run with 56 tests`, 1 to 2 minutes |
| Step 9's console, `-O` build | `search index` under 100 ms at about 8,100 nodes; `search "a"` under 2 ms; `"de"` under 1 ms; `"lusomar"` under 0.5 ms with 30 or more found. The Debug numbers reported alongside |
| Step 9's twenty-two screenshots | Every state above in both themes; the long result at three text sizes with its match in view; "november" and "thursday" with their calendar nodes first |
| `git status --short` | Only the files this plan names, `packages/shared/fixtures/match-line.json`, `packages/desktop/src/lib/match-line.test.ts`, `MatchLine.swift` and `MatchLineTests.swift` among them |

## 5. Risks and stop conditions

Stop and report, changing nothing further, if:

- a fixture case fails in TypeScript after step 1 or step 1b (the values came from the rules themselves, so a rule changed since 2026-11-20);
- a fixture case fails in Swift after two fixes;
- the real build differs from the prototype: the field doesn't focus on opening, shows at the top, or the Search and Capture buttons overlap;
- On the `-O` build, `search "a"` logs above 4 ms, or the index above 200 ms, at about 8,100 nodes.
- A path line cuts inside a crumb at the default text size with no tags, or shows its start where its end should be.
- a step needs a change to the snapshot, to `packages/desktop` beyond `src/lib/match-line.test.ts`, or a string beyond decision 18's;
- marks land on the wrong letters in a row with links or web icons, cut or whole;
- a screenshot shows a result whose first match lies outside its four lines, at any of the three text sizes. That means decision 24's count runs over. Report it with the screenshot and leave the 0.6 as it is;
- a cut row starts inside a link, shows a site's icon with no link text after it, or shows a link with no icon.
- A test case's expected value disagrees with the rule as the plan states it. Compute the value with the Mac's code (tsx over the same data, as the planner did), and report both, changing neither.

Known risks, no stop:
- No simulator check can tap a result, so Back to the results and the field's close button are checked on the device.
- One letter at 100,000 nodes costs an estimated 10 to 15 ms, inside a frame, and M6 replaces this index.
- A row of about 130 to 150 characters whose match sits in its last words starts with "…", though it would fit whole: decision 24 counts low on purpose.
- A link whose label alone runs past four lines, with the match deep inside it, shows from the label's start, and the match can fall past the fourth line. The fixture holds no such label; the screenshots would show one.

Never write in the workspace folder. Never install on your iPhone (that is the main session's job). Run no desktop unit suite beyond the one file above.

## 6. Your answers, 2026-11-20

1. **Where search sits:** A. A Search button at the bottom left of every screen, opposite Capture, as the plan has it.
2. **How long a result row is:** B. Four lines starting just before the match, the match always in view. Searching "lusomar", the 479-character row "Segundo, o calendário dos clientes…" shows four lines from "…semana. A Lusomar só abre a loja…". Decisions 15 and 22 to 31 build it.
3. **Where a result's tags go:** A. On one line under its text, the chips then the path, so a result cut to four lines keeps its tags in view, as Cmd+F on the Mac shows them. Left: after the text, as on a page, where a long result's tags are hidden with its cut text. Decision 29 builds it.
4. **What the search leaves out:** the calendar is found, the sections are not. Typing "november" or a day's weekday reaches that month or day, first among the rows that mention the word, as Cmd+F lists them. Home, Library, Calendar, Tags and Root stay out. Left: the plan as it was, with the calendar out too. Decisions 10 and 32 build it.
5. **How a long path is cut:** its end kept, "… › Weekly Lusomar (2 Mar) › projecto", so each value shows which meeting it sits in. Left: first and last, as the Mac's "Calendar › … › projecto". Decision 17 builds it.
