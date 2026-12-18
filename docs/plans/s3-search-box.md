# S3 — Semantic search: meaning in the search box

`docs/roadmap.md`, phase 1, S3: "Rank fusion in Cmd+F, as one box or a mode
(decided above). Takes in the open global-search items." Decided
2026-09-30: one box. S2 built the index and a search through IPC
(`plans/s2-semantic-index.md`); S3 puts meaning into Cmd+F, and settles how
the box ranks, which S1 put in doubt. Planned 2026-09-30.

**Status: shipped 2026-09-30.** The three questions under Decide first were
answered the same day: two groups; all three open items in S3; the pickers
keyword only.

## Answered (Miguel, 2026-09-30)

1. **Two groups**: Matches, then By meaning.
2. **All three open items come into S3**: typo-tolerant matching, keyword
   matches in notes, and inserting a link from a result. (Asked twice: the
   first answer ticked both "none" and the three.)
3. **The pickers stay keyword only.**

## The three open items, designed

- **Typos and notes, one index.** `search_fts`, an FTS5 table with the
  trigram tokenizer (accents folded), over each block's text and its note,
  kept by triggers as `blocks_fts` is, in a new migration. Cmd+F alone reads
  it; `blocks_fts` stays as the pickers and unlinked mentions use it, so
  "Link this" never offers a match inside a note. Matches becomes: blocks
  holding the typed text, in the heading or the note, first; then blocks
  holding most of its trigrams (a typo), by the share they hold, then
  `bm25()`. A query under three characters takes today's prefix search,
  since a trigram needs three. Measured before it is built: a typo set drawn
  from `evalspace.org` (a letter dropped, swapped or replaced, the accents
  off), recall at 10 for today's search against this one, and the index's
  size and build time at 100,000 blocks.
- **Inserting a link from a result.** Cmd+F opened while a row is being
  edited remembers the row and the caret. In the box, Cmd+Enter (or
  Cmd+click) inserts a link to the selected result there, the way an
  @-mention does, and closes the box; Enter still opens the result. The
  footer names both keys when there is a row to insert into. Undo takes the
  link out.
- **Opening elsewhere** (2026-11-18, your Inbox and your answer):
  Shift+Enter opens the selected result in the side pane and
  Cmd+Shift+Enter in a new tab; a click with Shift or Cmd does as it does
  on a pill (`useOpenElsewhere`), so Cmd+click no longer inserts a link, and
  Cmd+Enter does that alone. The footer lists the keys whenever the box
  shows results: Enter, Shift+Enter (where a side pane opens),
  Cmd+Shift+Enter (Enter's own in a box opened for a new tab), and
  Cmd+Enter when there is a row to insert into, each written by
  `formatKeys`. States: results with a row held, results with none, a box
  opened for a new tab; the hints wrap off the Mac, where the keys are
  words. Motion: nothing new; the side pane and the tab open as they do from
  a pill. `e2e/open-elsewhere.spec.ts`.

## What Cmd+F does today

`searchBlocks` (`services/blocks.ts`): the typed text as one phrase, the last
word a prefix (`"lusomar loj"*`), or a tag name containing it; up to 20
results, newest edit first. Nothing ranks them by how well they match. The
@-mention picker, the node pickers and the value pickers call the same
search, to find a node by its name.

## What S1 found

Searching by meaning found the right block first or second on average (MRR
0.477 with granite-97m), where keyword search, BM25 over every word of the
query, reached 0.23. Every fused ranking scored below meaning alone, at
every weight tried, and meaning found the exact-term queries ("AA-00-ZZ",
"autocarro 727") unaided. What S1 didn't test is Cmd+F's other job: a name
typed as it comes, "Lus" for Lusomar. A model reads three letters as noise.
The prefix search does that job well.

## What the box does

One box, two jobs, two groups under it:

- **Matches**: blocks whose text holds what is typed, as today, as you type.
  Ranked by how well they match (FTS5's `bm25()`, newest edit breaking a
  tie), where today they come newest first.
- **By meaning**: the blocks closest in meaning that Matches doesn't list,
  from S2's index. It runs once the query has three characters or more and
  the typing pauses (250 ms), and a slower answer never replaces a newer
  one.

Arrow keys move through both groups as one list; Enter opens a result, as
today. While the index is still filling, the group says so ("Indexing: 1,204
of 2,429 blocks"). The first search after the model unloaded waits about
half a second, and Matches shows at once meanwhile.

The pickers keep the prefix search alone: they look up a name. Question 3.

## The open global-search items

`TASKS.md`, Search: fuzziness, weighting, grouping, and inserting a link
from a result; and a separate item, finding text in notes.

- **Weighting**: Matches ranked by `bm25()`. In S3.
- **Grouping**: the two groups. In S3.
- **Fuzziness**: a typo ("Lusomra") finds nothing in Matches, and By meaning
  often catches it, since the model reads words in pieces. A typo-tolerant
  keyword index (FTS5's trigram tokenizer) is a second index to keep and
  measure. Question 2.
- **Text in notes**: By meaning already reads notes (a block's document
  holds its note). Matches doesn't, and giving it notes means an index of
  their own. Question 2.
- **Inserting a link from a result**: a gesture of its own (from a row
  being edited, Cmd+F, then a key that inserts a link to the result where
  the caret was). Question 2.

## Where the code goes

- `services/semantic-search.ts`: `semanticSearch` returns rows drawn like
  the search's (`BlockWithPlacement`, with tags and path), in order of
  closeness, leaving out the blocks Matches listed. `semantic_search`
  returns those rows; `semantic_status` stays.
- `services/blocks.ts`: `searchBlocks` gains an ordering by `bm25()` for
  Cmd+F, as an option, so the pickers keep theirs.
- The renderer: `src/lib/ipc.ts` and the local data service gain the two
  calls; `hooks/useSemanticSearch.ts` (the debounce, and dropping a stale
  answer); `GlobalSearch.tsx` draws the two groups with the one list it has,
  `SuggestionRow` for every row.
- Spec §13.5 and §13.6.

## Tests

- The hook: a stale answer never replaces a newer one; nothing runs under
  three characters.
- `semanticSearch` leaves out what Matches listed and what is trashed.
- `e2e/global-search.spec.ts`: "cansado" lists the English note under By
  meaning, with Matches empty; "Lus" lists Lusomar under Matches at once;
  Arrow Down crosses from Matches into By meaning; Enter opens the result.

## Decide first

1. **How the box ranks.** (a) Two groups, Matches (what you typed, as you
   type) and By meaning, each in its own order. (b) One list by meaning,
   with blocks holding the typed text lifted to the top. (c) One fused list,
   as answered 2026-09-30. Recommended: (a). S1 found that fusing loses to
   meaning alone, and a model can't do a prefix typed as it comes; (a) gives
   each job the engine that does it, and shows which is which. (b) mixes
   them in one order again, with a rule to tune.
2. **Which open items S3 takes**, beyond weighting and grouping. (a)
   Typo-tolerant keyword matching, a trigram index, measured first. (b)
   Keyword matches in notes, an index of their own. (c) Inserting a link
   from a result. Recommended: none of them in S3. By meaning covers much of
   typos and notes; the link gesture is its own design. Each stays in
   `TASKS.md`.
3. **The pickers** (@-mention, node, value). (a) Keep them keyword only.
   (b) Add a By meaning group there too. Recommended: (a). A picker looks up
   a name you already know; meaning shows what you forgot, which is Cmd+F's
   job.

## Files

- `packages/desktop/electron/main/services/semantic-search.ts`,
  `services/blocks.ts`, `ipc/registry.ts`.
- `packages/desktop/src/lib/ipc.ts`, `services/local-data-service.ts`,
  `hooks/useSemanticSearch.ts` (new), `components/GlobalSearch.tsx`, and
  its CSS.
- `packages/desktop/e2e/global-search.spec.ts` (new), and
  `semantic-index.spec.ts` for the new return shape.
- `docs/spec.md` §13.5, §13.6.

## As built (2026-09-30)

- **Matches** (`services/global-search.ts`) asks the index in tiers, each
  only when the ones above it came up short: the phrase as typed (a trigram
  phrase is a substring), a tag holding it, every word somewhere, then a
  typo's trigrams, kept when a block holds a third of them or more. A typo's
  query matches most of a large workspace, so it runs last. Up to 12.
- **The typo set**, drawn from `evalspace.org` (a letter dropped, swapped or
  replaced, the accents off): the right block in the top 10 for 4 of 64
  typos with the old search (the four accent ones), 47 of 64 with Matches.
- **`search_fts`** (V31) reads text and note from `blocks`; its triggers rest
  while a load runs (`search_fts_paused`, inside the load's transaction), and
  the load rebuilds it once after, as it does `blocks_fts`. Kept row by row,
  it had doubled a 100,000-block load (2.5 s to 5.5 s); rebuilt once, 3.0 s.
  The index adds about 13 MB at 100,000 blocks.
- **Breadcrumbs got cheaper everywhere.** Drawing a search row's path loaded
  every placement in the workspace: 112 ms for 24 rows at 100,000 blocks.
  `buildAncestorPaths` now looks each ancestor up as it climbs (the shared
  ordering, one indexed query each): 1 ms. The pickers, References and the
  old search drew their rows through it too. At 100,000 blocks, a Matches
  query takes 9 to 67 ms on a corpus where every row shares a word.
- **By meaning** asks S2's worker for twice the rows it shows plus what
  Matches lists, and draws them through `searchRowsFor` (`blocks.ts`), which
  draws any list of blocks as search rows, in its order. `semantic_search`
  returns rows now; `semanticStatus` says `model: null` with no index, so the
  box stops asking.
- **By meaning keeps only what is close**: results within 0.05 of the best
  score over every block, Matches' included (`MEANING_MARGIN`). On S1's
  queries, top scores sit between 0.80 and 0.93, and a right answer in the
  top 10 scored within 0.044 of the top, so a cosine threshold says little
  and a margin says enough. For "loja" in a small test workspace, By meaning
  went from five unrelated rows to two; a typo's list, from five to none.
- **Inserting a link**: the row's editor marks itself `data-accepts-links`
  and listens for `aleph:insert-link` (`lib/insert-link.ts`); App captures
  the row and caret when Cmd+F opens. A tag result inserts nothing.
- **The model's weak case** showed in the end-to-end test: the lone word
  "cansado" put "Escrever sobre" first and the two tired notes second, where
  "tired", "exhausted", "estou cansado" and "vou dormir" all put a tired
  note first. A lone word in the notes' own language is the case to watch.
- **The labels** take the sidebar's section-title treatment
  (`design-system.md`, D35).

- **The worker starts ten seconds after the open**, where S2 had three: the
  first index of a workspace loads the model and embeds for a few seconds,
  and that belongs away from the launch. A search before then starts it.
- **The end-to-end suite**: 323 of 324. `tag-page.spec.ts:217` failed; alone
  it fails about half the time, on S2's build as on this one (2 of 6, 3 of
  5). A trace shows the context menu opening and closing about 10 ms later
  when the right-click lands just as the row's expand ends. Filed as a bug
  under Outliner.

Tests: `global-search.test.ts` (Matches: the phrase, a typo, a note, the
trash, two letters), `useSemanticSearch.test.tsx` (three characters, the
pause, a stale answer), and `e2e/global-search.spec.ts` (meaning with no word
in common, a prefix, a typo, a note, the arrows across groups, Cmd+Enter and
its undo).

## One list (2026-10-14)

TASKS.md, Search: "Cmd+F's By meaning returns results unrelated to the
query", and your word the same day: Matches and By meaning become one
list.

**The graded set.** 21 searches on `evalspace.org`'s own topics, Portuguese
and English, several across a language, a short note, slang. Under each,
what both halves found (each one's top 6), each result once, in no
particular order, marked by you: 109 wrong, 110 right. Kept out of the
repo, as S1's queries are: `evalspace.meaning-queries.json` and the marked
page `evalspace.meaning-graded.md` at the root, both gitignored.

**What it showed.** The noise was mostly the text half: of its results,
42 of 109 right, its first right in 10 searches of 21; its typo tier lets
a long note through that shares a few letter trios with any multi-word
query ("A ximena contou quarenta e três cascatas…" topped "a Ximena está
doente"). By meaning, 76 of 118 right, its first right in 17.

**The rule** (`services/search-rank.ts`, `searchAll` in
`services/global-search.ts`): the text search's blocks (its first 24) and
the meaning index's closest 40, merged. A block named exactly what was
typed, as its text or one of its other names, first. The rest by cosine
lifted by 0.1 times the share of the query's words (three letters or more)
it holds, a plural aside (`sharedWordShare`); a block the index has no
vector for scores as the lowest that has one. Left out: anything 0.07 or
more below the best; at most 10. Under three letters, or with no index
(no model, or the worker down), the text search alone, as before.

| On your marks | today | meaning alone | one list |
|---|---|---|---|
| First result right | 10 of 21 | 17 | 19 |
| Top 5: right / wrong / unmarked | 43 / 58 / 1 | 65 / 34 / 6 | 65 / 20 / 10 |
| Shown per search | about 9 | 10 | about 8 |

Tried and left: a lift of 0.05 or 0.2 (first right 18 and 19, more wrong
in the top 5 at 0.05); scoring a block only the text search found below
the meaning index's lowest (no gain past noise); keeping such a block only
when it holds every word (4 fewer right found, 4 more wrong in the top 5).
A cut nearer the best only shortens the list: wrong results score among
right ones.

**What's left is the model's.** granite-97m's cosines sit in a narrow band
(about 0.79 to 0.92), so a wrong result often scores as a right one:
"estou exausto" brings four authors, "noisy neighbours" nothing near. The
larger Granite measured in S1 was ruled out on its tokenizer's licence.

**A phrase, and a tag** (2026-10-16, your search "porque é que deixei"
of 2026-10-15): a query of two words or more found whole, its words in
order, lifts a result by `PHRASE_LIFT` (0.1) in its own text and half that
in its note alone, and a tag breaks a tie on score (`search-rank.ts`); the
query found whole is marked as one run, its short words included
(`phraseRanges`, `word-match.ts`). Replayed on the saved features of the
last graded run (`eval-results/cmdf-graded.json`, the marked page itself
not on disk), the 21 searches score as before: none is a phrase of two
words or more that a result holds whole. A lift for one-word queries too
cost 3 to 6 right results in the first ten, since their phrase is their
word, which the word lift already counts.

**Names first** (2026-10-20, TASKS.md, Search, your search for Noemi
Sandoval). Typed a letter at a time, "n" to "noemi sando", the list showed
her only at "noemi", fifth, and first at "noemi sando". Replayed on a copy
of `evalspace.org` with the app's stored vectors, the text search ranked her
first from "noe" on, and the merge dropped her: for a name or a fragment,
granite-97m's cosines sit in a flat band ("noe": "iansd" 0.843, Noemi
Sandoval 0.788, 207th by meaning), a word half typed earns no lift (whole
words only, as the marking), and a tag broke only exact ties, so four
"Noemi: …" lines at 0.81 beat her at "noemi".

The rule (`namedFrom`, `services/global-search.ts`, your answers of
2026-10-20): after a block named exactly what was typed, the blocks whose
own text, or one of whose other names, starts with the query, word by
word, its last word as a prefix; tagged before untagged, the shorter name
first (in words, then letters), the one edited last breaking a tie. Then
the one list as before. The same from one or two letters, ahead of the
prefix search. They come from `blocks_fts` with FTS5's start-of-column
prefix (`^ "noemi san" *`), accents off, under a millisecond on
`evalspace.org`; years, months, days, Date and Number values (as the prefix
search leaves them), anchors, containers and code blocks name nothing.

| | names first | today | rank fusion (RRF, k 10 / 60) |
|---|---|---|---|
| Your 21 graded searches, first result right | 19 | 19 | 13 / 11 |
| Top 5 right / wrong | 70 / 23 | 70 / 23 | 59 / 41, 47 / 40 |
| Noemi Sandoval's place, "noe" to "noemi sando" | 1 at each | none, none, 5, 2, 5, 1 | |

Replayed on `eval-results/cmdf-graded.json`'s saved features: none of the
21 searches has a result whose text starts with the query, so the rule
leaves them as they were. Rank fusion, the usual hybrid merge, lets the
text half's noise back in. At "n", Noemi Sandoval is fifth, behind the
tagged two-word names that start with N and are shorter. A result listed
for its name marks as much of it as was typed, as one run ("Noe" in Noemi
Sandoval, `nameStartRange`, your answer of 2026-10-20); every other result
keeps whole words (your answer of 2026-10-13).

**Measuring it again**: `pnpm cmdf-eval --graded <the marked page>
--workspace <the workspace folder it was made from>`
(`packages/desktop/scripts/cmdf-eval.ts`, a test run on demand until
2026-12-03, MD8 of `docs/test-audit.md`): the shipped `searchAll` over the
app's documents and model, against the other rankings, scored on the marks.

**On screen**: one list under the box, no group labels (D35's labels stay
for the command palette); while the index fills, its line sits above the
list. The words a result shares with the query take the accent (D88),
words under three letters only when the query has nothing longer.
`useSearchAll` replaces `useSearchMatches` and `useSemanticSearch`; the
`search_matches` and `semantic_search` channels went with them.

