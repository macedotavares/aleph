# S5 — One search

Between EA10 and EA11, at your word of 2026-10-27: one full-text index in
place of the three Aleph keeps, and one rule for what a search finds, which
every place a search is typed calls, each keeping its scope
([`../roadmap.md`](../roadmap.md), S5). Its first case is the Move to… bug
of 2026-10-27 (backlog, Search), whose quick fix (4db61a15) it replaces.
Size M–L. Two migrations.

**Status: shipped 2026-10-27** (As built and Measured at the end). Decide first answered the same evening, each as
recommended.

## The problem

**Three indexes, each kept at every write.** A typed letter rewrites its
row in all three:

- `blocks_fts` (V8): each row's text as the file writes it, link addresses
  included, cut into words. The pickers, Cmd+F's names, a search node's
  "contains" and unlinked mentions read it.
- `notes_fts` (V45): each row's note, in words. A search node's "contains"
  reads it.
- `search_fts` (V31): text and note cut into every run of three letters
  (trigrams), for Cmd+F alone. It is four fifths of the three's size.

**Many ways of matching.** Each place matches its own way:

| Where you type | What finds a row today |
|---|---|
| Move to…, the @ menu, any node in a field, a search node's node picker | every word typed starts a word of the text, in any order (since 4db61a15); a link's address counts as text, so 383 of your rows match "id" |
| Cmd+F, Connect… | a name starting with what's typed; what's typed anywhere in text or note, inside words too; every word of three letters or more somewhere; a typo, by the share of three-letter runs it shares; under three letters, the pickers' search |
| A search node's "contains" | every word starts a word, all of them in the text or all in the note |
| A search node's "contains exactly" | the letters as typed, inside words too; accents count; case is aside for plain English letters only; a link's address counts |
| Unlinked mentions | the page's names, as whole words |
| A tag's name (the # menu, tag pickers, Settings) | the letters typed anywhere in the name; accents count |
| A field's name, a field's saved values, a select's choices, a search clause's values | the letters anywhere; accents count |
| The palette (Cmd+K) and the / menu | the name starting with it; then every word starting a word; then the letters anywhere |
| The Graph's search | the letters anywhere in a node's label; accents count |

So the same words find a row in one place and miss it in another. On
2026-10-27, "pedido da marta" found nothing in Move to…, and Cmd+F and a
search node's "contains" found it. "reuniao" finds "reunião" in Cmd+F and
misses it in the tag picker and the Graph.

**A short search reads half the workspace.** One or two letters in a picker
list every row holding a word that starts so, then keep the 40 newest: "p"
lists 55,077 rows at 100k blocks, in 203 ms. Cmd+F's "de" takes 111 ms
there. Both grow with the workspace (E19, below). Every node with another
name is read and compared at each keystroke too, in the pickers and Cmd+F
(`nodesNamed`).

## Measured while planning (2026-10-27)

On copies of the EA9 probe's indexes, at 6,082, 27,132, 53,512 and 106,312
blocks, by scratch scripts, on the MacBook Air M4. Medians. The candidate
indexes were built in the copies: each one FTS5 table that holds no copy of
the text (`contentless`), over a row's text as it shows, its other names
and its note.

Scales: a screen frame is 16 ms. A delay feels slow from about 100 ms.
Aleph's target is every gesture in a quarter of a second (250 ms) or less
at a million blocks, with typing answered in the first frame.

**Size, and the build** that runs at every load (a new build, a change from
outside, File › Rebuild Index):

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| Today's three indexes | 3.7 MB | 17.3 MB | 34.2 MB | 67.7 MB |
| One index of trigrams | 3.0 MB | 13.9 MB | 27.5 MB | 54.7 MB |
| One index of words | 0.6 MB | 2.9 MB | 5.5 MB | 11.0 MB |
| Words, with entries for one- and two-letter beginnings | 1.3 MB | 6.6 MB | 12.0 MB | 23.8 MB |
| Built at a load: today's three | 75 ms | 449 ms | 1.0 s | 2.1 s |
| trigrams | 107 ms | 575 ms | 1.2 s | 2.6 s |
| words, with the beginnings | 70 ms | 367 ms | 690 ms | 1.5 s |

**A typed letter's index upkeep.** Today's three take 0.15 ms at every
size, and 0.4 to 1.0 ms for the slowest write in 20, when an index merges
its parts. One index of words takes 0.09 ms, and about 0.2 ms for the
slowest in 20. With no index at all, 0.03 ms. All of it is far under a
frame. The gain is in the size and the build.

**Searches at 100k**, each place as it runs today, and the statements it
would run on one index of words. Drawing 20 results adds 4 ms to each.

| | Today | One index of words |
|---|---|---|
| A picker, "p" | 203 ms | names starting so, 0.14 ms at every size, from the beginnings' entries |
| A picker, "marta" | 8.2 ms | 4.3 ms |
| Cmd+F's text, "de" | 111 ms | 17 to 20 ms |
| Cmd+F's text, "reuniao" | 13.6 ms | 0.9 ms |
| Cmd+F's text, a typo, "parnter search" | 38 ms | 3.8 ms |
| A search node's "contains de", its lists | 16 ms | 15 ms |
| Unlinked mentions of "Ximena" | 3.3 ms | 1.2 ms |

A trigram index can't look up a word under three letters ("da", "de", a
picker's first letter): FTS5 matches nothing for one. Cmd+F hands those to
the pickers' word index today, so trigrams always come with a second index.

**Typos.** 80 misspelled names of tagged nodes, drawn from evalspace by a
seeded script: a letter dropped, two swapped, one replaced by its keyboard
neighbour, or one doubled; 60 inside a word, 20 in its first letter. A name
counts as found when its node is among the first 10.

| | Inside a word (60) | The first letter (20) |
|---|---|---|
| Today's Cmd+F (trigrams) | 54 | 20 |
| One index of words | 0 | 0 |
| Words and their dictionary: the words one edit from what's typed | 58 | 20 |
| Words and their dictionary: the same first letter, up to two edits | 58 | 16 |

The dictionary costs nothing to keep: FTS5 lists the index's own words
(`fts5vocab`), each with how many rows hold it. Your workspace holds 10,886
distinct words. The grown workspaces repeat evalspace's words (10,354 to
10,686), so the dictionary's growth was measured on made-up ones:

| Distinct words | 10k | 50k | 200k | 500k |
|---|---|---|---|---|
| A misspelled word's neighbours, one edit, asked of the dictionary | 1.7 ms | 2.6 ms | 3.7 ms | 4.4 ms |
| A word inside others ("omar" in "lusomar"), the dictionary read whole | 0.7 ms | 4.8 ms | 20 ms | 51 ms |

**In your workspace**, on a read-only copy of your index (6,491 blocks):
574 rows hold a note. A picker reading notes would list 0 to 11 more rows
for a word ("aleph": 184 by text, 195 with notes). 395 rows hold a name
written as code (`removePlacement`), and "placement" sits inside 8 of them.
"pedido da marta" finds "pedido da Marta Miranda" on the table built here.

## The rule

What every place a search is typed calls: one module in `@aleph/shared`
(`search-words.ts`), which feeds the index, cuts what is typed, tests rows
held in memory and draws the marks, so none of them can disagree. Points 3
and 5 hold your answers of 2026-10-27.

1. **A row's words.** What the row shows, cut into words of letters and
   digits: a link by its label, its address left out; emphasis and code
   marks gone; a code block's whole code; the row's other names. An
   underscore splits words (`block_tags` reads "block tags"). A name
   written as code with capitals stays one word: "createpl" finds
   `createPlacement` by its start, and "placement" finds it inside, when a
   list has room (as built: split at its capitals, it lost "createpl").
   Chinese, Japanese and Thai
   split by the system's word breaker (`Intl.Segmenter`). Each word folds:
   accents off, lower case, and the spellings before and after the 1990
   agreement are one word ("projecto" and "projeto": S1's fold, answered
   2026-09-30, built here).
2. **A match.** Each word typed starts one of the row's words, in any
   order. Each word typed also finds its plural or singular, as the marks
   read them since 2026-10-13: "reunião" finds "reuniões". The forms come
   from the word itself, by the marks' table of endings, so a saved search
   finds the same rows whatever the workspace holds. Typing more narrows a
   list, and never drops a row that holds every word typed.
3. **What each place reads.** The pickers and unlinked mentions read the
   text and the other names. Cmd+F, Connect… and search nodes read the note
   too. Cmd+F alone adds meaning (the pickers stay keyword only,
   2026-09-30).
4. **A list's order.** First the rows named exactly what's typed; then those
   named from it (the text or another name starts so, word by word: Cmd+F's
   names, 2026-10-20); then those holding the words typed in that order;
   then the rest, newest first in a picker, by words and meaning in Cmd+F
   (`rankOneList`, as today).
5. **When a list has room.** A list that holds fewer rows than it shows
   takes two more kinds, after the rest. A word typed that starts no word
   anywhere is a typo: it finds the words one edit from it, the most used
   first. A word typed is also looked for inside words: "banco" in
   "multibanco". Both come from the dictionary. A picker lists such rows
   under a label, after the rest, and Enter alone never picks one: ↓
   reaches them (Decide first 3).
6. **A search node's clauses filter.** "contains" takes the match (2).
   "contains exactly" takes the words typed in that order, each whole,
   accents and case aside. Neither takes a typo or a word inside another,
   so a saved search lists the same rows tomorrow.
7. **Unlinked mentions** look for the page's names in the text as it
   shows, each name's words whole and in order. A row that links the page
   already is left out.

## The index

- **One table**, `search_words`: FTS5, holding no copy of the text, each
  row deleted by its id (`contentless_delete`), three columns: the text,
  the other names, the note. Each column holds the row's words as the rule
  cuts them, folded, joined by spaces. FTS5 only splits them at the spaces,
  so the index and the rule agree by construction.
- **Entries for one- and two-letter beginnings** (`prefix = '1 2'`): a
  short search reads its names from them, 0.14 ms at every size. They
  double the index, from 11 to 24 MB at 100k: a third of today's three.
- **Kept by triggers** on `blocks` (a row added or removed, its text, kind,
  other names or note changed), which call a function registered on each
  connection that writes the index, as `aleph_links` is
  (`registerIndexFunctions`, `db/links.ts`). The triggers rest through a
  load and through `insertBlocksIndexedInBulk` (`search_fts_paused`, kept
  under its name), and each fills the table in one statement after.
- **The dictionary**, `search_dictionary`: `fts5vocab` over the table, its
  words with how many rows hold each, column by column, so a picker reads
  the words of its own columns. It stores nothing and needs no upkeep.
- **Two migrations**, forward only (rule §6). v18 makes the table, its
  triggers and its dictionary, and fills the table. Once every reader has
  moved, v19 drops `blocks_fts`, `notes_fts`, `search_fts` and their nine
  triggers.

## Each place

| Place | Today | With S5 |
|---|---|---|
| The pickers (`searchBlocks`): Move to…, the @ menu, any node in a field, the node clause | `blocks_fts`, every word a prefix, starts-first, the 40 newest | the rule on text and names, in its order; a short search bounded (below) |
| A field's saved values (`propertyValueSuggestions`) | `LIKE` on the stored text, the 8 newest | the rule, kept to the field's values |
| Cmd+F and Connect… (`searchAll`) | `namedFrom` on `blocks_fts`, the tiers on `search_fts`, other names read whole | the rule on text, names and note, in its order; meaning merged as today |
| A search node's text clause (`textSql` and its candidates) | `blocks_fts` or `notes_fts`; `LIKE` for "exactly" | one list on the table; "exactly" as the words in order |
| Unlinked mentions (`unlinkedPlaces`, `mentionsUnlinked`) | `blocks_fts` phrases, then a whole-word check in code | the names in order on the text column, with no check after |
| Tag names (`searchTags`, and the tags whose carriers a picker lists) | `LIKE` anywhere | the rule over the tags' names, held in memory: they are few |
| Field names (`searchFieldCandidates`), a select's choices, a clause's values, a value field's options, "This node" | `includes` | the rule, in memory |
| The palette and the / menu (`matchScore`) | three tiers of their own | the rule, in memory |
| The Graph's search | `includes` on the labels | the rule, in memory |

## A short search stops at 40

One or two letters list names from the beginnings' entries first, in
Cmd+F's order for names. When the names leave room, the rest come newest
first. Under a cap, they come from the index's list. Past it, rows are read
newest first and each tested by the rule until 40 match: EA5's choice
between a list and a walk (`lookupCap`, `countUpTo`, `candidates.ts`).
Measured in the build at the four sizes, to a cost flat across them. The
ledger takes the finding as E19.

## Marks

What a result marks follows the rule: the beginning typed of each word
("Sof" in "Marta"), a plural or singular whole, a typo's word whole, the
run inside a word. One function beside the rule draws them, which
`SuggestionRow` and Cmd+F call; `word-match.ts`'s `sharedWordRanges`,
`nameStartRange` and `phraseRanges` fold into it. The accent wash for marks
(a609f464) stays its own item.

## The phone

M6's search takes the rule. `packages/shared/fixtures/search-words.json`
holds texts with their words, and queries with what each finds; the
desktop's tests and the phone's both run it.

## What you see

The same places and lists, each found by the one rule. What changes:

- A word typed matches the beginnings of words everywhere. The tag picker,
  a field's names and values, the palette and the Graph list those first;
  a word found inside another comes after, when the list has room.
- Accents and case never count: "reuniao" finds "reunião" in the tag
  picker and the Graph.
- A plural finds its singular, and back.
- "contains exactly" finds whole words: "contains exactly ana" stops
  finding "Mariana" and "banana".
- A link's address never matches: "id" stops finding 383 of your rows.
- A search node's "contains" reads a row's other names too, as Cmd+F does.
- One or two letters in a picker list the names starting so first.

- A picker lists rows found by a typo or inside a word under a label,
  after the rest. While only such rows show, no row is selected: Enter in
  the @ menu creates what you typed, as today, and Enter in Move to… waits
  for ↓.

States and motion (`design-system.md`, Motion): the one new piece is that
label. It takes the section-title treatment (D35) and no motion of its
own: a picker's rows change in place as you type, as today. Its states:
absent; shown under the rows that match, with its rows after it; shown
alone, no row selected.

## Tests

- `search-words.test.ts` (`@aleph/shared`): the words and the matches, the
  fixture's cases, the bug's row.
- `db/search-words.test.ts`: a walk of random writes through the services
  and the bulk path (texts with links, emphasis, code names, notes, other
  names, accents), and after each write, the table's rows for a set of
  queries equal the rule applied to every row. It holds the index and the
  rule to each other.
- `picker-matches.test.ts`: your case, starts-first, notes left out, rows
  found by a typo after the rest.
- `global-search.test.ts`, `search-candidates.test.ts` and search's tests:
  names first, the words in order, a typo, a word inside another, notes;
  "contains" and "contains exactly".
- Unlinked mentions' tests; `tag-fields.test.ts`'s two indexes become one.
- `statement-scans.test.ts`: a short search reads its names from the
  beginnings and lists no whole match, by its query plan.
- `kept-index.test.ts`: the table after a session equals a rebuild's.
- e2e: `global-search.spec.ts`, the pickers' and the @ menu's specs.
- The measure again at the four sizes.

## Order

1. The plan and the roadmap.
2. The rule in `@aleph/shared`, with the fixture and the marks.
3. v18: the table, its triggers, the load and bulk paths, and the walk test.
4. Cmd+F and Connect…, then the pickers and a field's values, then a search
   node's clause, then unlinked mentions, each moved to the table.
5. v19: the three old indexes gone.
6. A short search bounded (E19).
7. Typos and words inside words, from the dictionary.
8. The lists held in memory: tags, fields, choices, the palette, the Graph.
9. Measured; the ledger, the spec (§13.5, §6.7, the pickers' lines) and the
   roadmap.

## Risks

- **The rule and the index disagree.** One function feeds both, and the
  walk test holds them equal after every write.
- **A wrong link from a typo.** "@Sofie" is one edit from Marta. Decide
  first 3.
- **The beginnings' entries double the index**: 24 MB at 100k, a third of
  today's three. Its build at a load takes 1.5 s at 100k, where today's
  three take 2.1 s.
- **The migration runs at the first open after the update**: about 1.5 s at
  100k. Until EA11, a new build rebuilds the index at its first open
  anyway (P1).
- **A word inside others reads the dictionary whole**: 51 ms at 500,000
  distinct words, once per search with room left. Capped in the build if
  the measure asks for it.
- **Results change order.** Cmd+F's typo rows and the lists held in memory
  change what comes first. The tests take each case.

## Decide first

Three questions, from the roadmap's S5, asked and answered 2026-10-27, each
as recommended. Scales as above: a frame is 16 ms, a delay feels slow from
about 100 ms.

### 1. The index's kind

**What's decided.** How the one index cuts a row's text. That sets what a
search can find: the beginnings of words, letters anywhere, or a typo.
Everything else in S5 is built on it.

**What you see today.** Two rules. Cmd+F finds letters anywhere, inside
words too, and forgives a typo. The pickers and a search node find the
beginnings of words. The tag picker, a field's names and values, the
palette and the Graph find letters anywhere.

**A scenario.** You type "banco" to find "Configurar as referências
Multibanco no ambiente de testes". Cmd+F finds it today: the letters sit
inside "multibanco". Move to… doesn't: no word starts with "banco". And
"lusomra" finds Lusomar in Cmd+F, and nothing in Move to….

| | Words and their dictionary | Trigrams | Words alone |
|---|---|---|---|
| A word's beginning ("lusom" finds Lusomar) | everywhere | from three letters | everywhere |
| One or two letters ("@p", "da" in "pedido da marta") | found | can't, so a second index stays | found |
| Letters inside a word ("banco" in Multibanco) | after the beginnings, when the list has room | anywhere, mixed in | never |
| A typo, 80 of your names | 78 found | 74 found | none |
| Index at 100k blocks | 24 MB | 55 MB, and the second index | 24 MB |
| Built at each load, 100k | 1.5 s | 2.6 s, and the second index | 1.5 s |
| Build work | the most: the typo and inside-word lookups, about half a day more | the trigram rule in every place, and two indexes kept | the least |
| New ways to break | a typo row you didn't mean (question 3); the inside-word lookup growing with the dictionary, caught by the measure | the gap between the two indexes, the problem S5 exists to close | Cmd+F's typos lost: 74 found today, none after |

S3 chose trigrams for Cmd+F's typos (2026-09-30). The first and third
options replace them.

**Recommended and answered: words and their dictionary.** It keeps one
index and keeps every search Cmd+F does today, at a third of today's size,
and it finds more typos.

### 2. A picker and notes

**What's decided.** Whether Move to…, the @ menu and the other pickers find
a row by words in its note.

**What you see today.** They don't. Cmd+F does, and so do search nodes
(your answer of 2026-10-08).

**A scenario.** In Move to…, "marta" lists 47 rows today. With notes it
lists 48. The extra one is "Flores: cascatas em todo o lado", whose note
says "A marta diz que é o sítio mais bonito…". Across your words, notes add
0 to 11 rows ("aleph": 184 rows, 195 with notes).

| | Text and other names, as today | Notes too |
|---|---|---|
| What a picker finds | a node by what it shows | also a row by what its note says |
| Extra rows, on your words | none | 0 to 11, after the text's |
| Build work | none | none: one more column in the same query |
| New ways to break | none | a wrong pick in the @ menu among rows that mention the word in passing |

**Recommended and answered: text and other names, as today.** A picker
looks up a node by its name, and a note mentions things in passing.

### 3. A picker and typos

**What's decided.** Whether a picker lists rows found by a typo or inside
a word, and what Enter does with them.

**What you see today.** In Move to…, "lusomra" shows "No blocks match". In
the @ menu, Enter then makes a new node named "lusomra". Cmd+F lists
Lusomar first.

**A scenario.** Two risks pull apart. "@lusomra" and Enter makes a
misspelled node today. And "@Sofie", for a new person: no word in your
workspace starts with "marte", and "marta" is one edit away. If Enter
picks a row found by a typo, "@Sofie" and Enter links Marta, a wrong link
written into the row. "@Mariana" would link Marina the same way.

| | Listed below, Enter alone never picks one | Cmd+F only, as today | Listed and picked, as in Cmd+F |
|---|---|---|---|
| "lusomra" in Move to… | Lusomar listed under a label; ↓ and Enter move there | "No blocks match" | Enter moves to Lusomar |
| "@Sofie" and Enter | makes Sofie, Marta listed below | makes Sofie | links Marta |
| "@lusomra" and Enter | makes "lusomra", Lusomar listed below | makes "lusomra" | links Lusomar |
| Build work | a label in the picker and a selection that can start on no row, a few hours | none | under an hour |
| New ways to break | Enter doing nothing in Move to… while only such rows show; the e2e specs take it | none | wrong links from a name one edit from another |

The spec's line from S3, "the pickers keep the prefix search", changes with
the first and third options.

**Recommended and answered: listed below, Enter alone never picks one.**
You see the row you probably meant, and Enter keeps today's meaning.

## As built (2026-10-27)

Commits 67e5fb44 (the rule), 687c36b4 (the index, v18), 14dad416,
75dcf072 and ba9e8300 (the readers moved), 796c7e85 (the old indexes gone,
v19), 74719a9d (a short search bounded), 701e533c and 5b965be2 (the near
rows and the marks), 31e7bb56 (the lists held in memory).

- **The rule** is `@aleph/shared`'s `search-words.ts`: `searchWords` cuts a
  text, `typedWords` cuts a query with each word's forms (`wordVariants`:
  plurals and singulars by the marks' table read both ways, and S1's 75
  respellings), `matchesWords` and `wordMatchOf` match and rank,
  `rankByWords` ranks a list held in memory, `editsOf` gives a typo's
  neighbours, `matchRanges` draws the marks. `fixtures/search-words.json`
  holds its cases for the phone.
- **A name written as code stays one word.** Split at its capitals, the
  plan's way, "createpl" no longer found `createPlacement`; whole, "createpl"
  finds it by its start, and "placement" inside it when a list has room.
- **The index** feeds folded words to FTS5 through `db/search-words.ts`
  (`aleph_search_text`, `_names`, `_note`), with `unicode61` splitting them at
  the spaces alone. The dictionary is `fts5vocab` by column (`col`), so a
  picker reads its own columns' words.
- **The queries** are `services/search-match.ts`'s: the match, a run of the
  words in order, the start of the text, the words in order whole, a typo's
  neighbours (`nearQuery`, each of `editsOf` looked up, the most used first),
  the words holding a typed one (`insideQuery`, the dictionary read with a
  GLOB).
- **A short search** walks the rows newest first when the index lists more
  than EA5's cap (`services/newest-walk.ts`), the pickers' calendar days and
  values left out of the rows a page took; `picker-hits.test.ts` holds the
  walk to the list.
- **The near rows** carry `BlockWithPlacement.near`. Move to…, the node
  clause, Connect…, the @ menu, the selection's link menu, a clause's
  values, a select's choices and the palette list them under "Close to what
  you typed" (`lib/near-rows.ts`), the keyboard on the first row found as
  typed or on none. The tag pickers, a field's names and suggestions, a
  value field's options, "This node" and the / menu, where Enter takes the
  first row unasked or goes back to the row, take the match alone. The
  Graph's search takes them only when nothing matched.
- **Found on the way**: a time clause's test failed late in the evening for
  three days after the clocks went back (24281e3a); the statement scans'
  test exempted the old indexes by their `_fts` suffix, and now exempts the
  one.
- **End to end**: the full suite on a build of 31e7bb56 failed two specs.
  `property-value-pills.spec.ts` expected "do" to find "Todo" in a field's
  options, letters inside a word: it now finds Doing alone, by the rule, and
  the spec says so. `bullet-click.spec.ts`'s "twice hoists, and Back finds
  the row open as it was" failed 2 of 9 runs and passed 6 of 6 alone, a
  frame of the reopened row at height 0; S5 touches neither the bullet nor
  the row's motion, and the backlog holds it as a flaky spec.
- **Not built**: a version for the rule kept with the index. Until EA11 a
  new build rebuilds the index at its first open (P1), so a change to the
  rule fills the table again; EA11, which keeps the index across builds,
  takes the rule's version with it.

## Measured (2026-10-27)

On copies of the EA9 probe's indexes, as built, by the planning's scratch
scripts. Medians. The open includes the two migrations, which fill the
table: 90 ms, 371 ms, 720 ms and 1.5 s at the four sizes.

| | 6k | 25k | 50k | 100k |
|---|---|---|---|---|
| A picker, "p" (203 ms at 100k before) | 3.4 ms | 8.8 ms | 9.2 ms | 10.5 ms |
| a picker, "lusomra", 20 rows under the label | 3.5 ms | 5.2 ms | 6.5 ms | 9.0 ms |
| a picker, "marte", Marta under the label | 3.2 ms | 4.5 ms | 5.0 ms | 7.5 ms |
| a picker, "banco" | 5.0 ms | 1.7 ms | 2.7 ms | 4.1 ms |
| Cmd+F, no meaning, "reuniao" (13.6 ms at 100k before) | 2.2 ms | 6.0 ms | 9.6 ms | 12.1 ms |
| Cmd+F, no meaning, "de" (111 ms before) | 7.3 ms | 14.5 ms | 18.1 ms | 29.0 ms |
| Cmd+F, no meaning, "lusomra" | 3.3 ms | 4.6 ms | 5.1 ms | 6.4 ms |
| A typed letter's index upkeep, median | 0.09 ms | 0.09 ms | 0.09 ms | 0.09 ms |

Every search measured stays under a third of the 100 ms a delay starts to
feel slow at, at 100k. What still grows is Cmd+F's "de": the names it
lists first read 400 rows, each through the check that leaves the Date and
Number values out. The picker's "lusomra" lists 20 rows under the label at
every size, Lusomar's 23 at 6k and 441 at 100k, under the cap.
