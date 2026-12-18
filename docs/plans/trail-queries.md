# Trails, again: connect X to Y

TASKS.md, Outliner (2026-10-18, your Inbox): a brief written in another
Claude session, with no access to this repository
(`~/Desktop/trail-queries-brief.md`), read as a basis for a plan of our
own, and your answers to four rounds of questions the same evening.

**Status: planned 2026-10-18, every question answered. Phase 1, after
RB1. TQ0 and TQ1 shipped 2026-10-19, TQ2 to TQ5 2026-10-20, which ends
the plan; the blocks between X and Y are parked (TQ4).**

## The idea

Walks measure activity: the day's Walks and Came by offered paths made while
doing routine work, and nothing in the log tells an important path from
routine capture. So a trail starts from a question you ask, "connect X to
Y": paths through the graph between two nodes, ranked, a few that differ,
each hop saying why it exists, meaning hops marked apart from explicit ones.
You keep the path that reads right; the trail holds it, with its reasons,
in the file.

## Your answers (2026-10-18)

- **Start fresh.** The current Trails (TR1, TR2's walks as trails, TR3) go
  completely, with no trace left in the code, the app or the docs, before
  the new trail is built. The old implementation does not shape the new one.
- **The activity log stays**: the walk log, renamed, without its trail-only
  parts; Recent and the new trails' ranking read it. Its switch moves to
  Settings › Storage, "Record activity".
- **Your five old trails are deleted** from evalspace.org ("My first trail –
  Using AI for work", "My second trail – Work-Shaped Objects", "novo
  trail", "BlueHosting AB Test Prep", the one under "Acme"), with their
  stop lines and the `#trail` tag, by a one-off script outside the app.
- **Typed relations are fields**, as decided on 2026-10-05: a hop through a
  field reads the field's name forward and its `:INVERSE:` name back
  ([`part-of-and-inverse.md`](./part-of-and-inverse.md)). No `#relation`
  definitions, no `:REL+:`.
- **A new kind, `:KIND: trail`**, dedicated to this: one trail node holds
  the question and the path you kept.
- **A kept path's reasons are in the file**, each stop's row reading the
  hop into it, then the stop; the first stop reads "from → X", so no stop
  is a clone (2026-10-19).
- **It lands on today's day.**
- **A day is never a stop in the middle.**
- **Phase 1, after RB1**: the meaning hops reuse its vectors.
- **The concept for Y and the bridging blocks** are a stage of this plan,
  TQ4. **The logic layer** (derived claims over strict relations) is parked.

Two more before TQ1 (2026-10-19), from reading the code it touches:

- **On the answer page, a stop's row reads the hop before its text**:
  "participantes → Duarte Vaz", the first "from → Carolina Pires", as the
  kept trail's rows will.
- **A shared tag pays its size as a hub stop does**: 2.0 + (1 + ln(1 +
  the blocks with it)). At a flat 2.0, "both #colega" (37 blocks) beat
  Kickoff Aurora, the meeting whose participantes are Carolina Pires and
  Duarte Vaz.

## TQ0 — The old Trails go

Everything TR1 to TR3 built, except the log itself:

- **The trail node of TR1**: `:KIND: trail` as it reads now (the parser,
  serializer and loader cases, `org/src/trail.test.ts`), walking with
  Cmd+Opt+↑/↓ and its bar (`lib/trail-walk.ts`, `useTrailWalk`), the
  junction chip in References, the trail bullet, the Kind clause's "trail",
  and the trail tag: `:TRAILS: on`, the `tag_trails` table (a new migration
  drops it; migrations go forward only), `services/tag-trails.ts`,
  Settings › Trails. `tag-marks.ts` and `DefaultTagRow` stay for the
  clippings tag.
- **TR3**: the day's Walks section, Came by, Keep and Discard, the walk
  rules and facts (`walk-rules`, `walk-facts`), `kept_walks` and
  `discarded_walks` (a new migration of the log drops them), the replay
  script (`scripts/walks.ts`, `pnpm walks`) and the `keepWalk` command.
- **The log** becomes the activity log: `walks.db` renamed (the file moved
  at the next open, its rows kept), its types and services renamed with it,
  "Record walks" becoming "Record activity" in Settings › Storage. Recent
  reads it as before.
- **The specs and tests** of all of the above, and the e2e lists that name
  the Trails page.
- **The docs**: spec §11's trails and walks sections, CLAUDE.md rule 1's
  `:TRAILS: on`, the roadmap's TR rows (marked removed, with the date),
  `docs/plans/trails.md` to `docs/archive/` (frozen history, as the other
  retired plans). TASKS.md's Next up keeps TR1–TR3's lines as history,
  with "removed 2026-10-18".
- **Your file**: `scripts/oneoff/delete-old-trails.ts`, run once and kept
  out of the app, lists what it removes (each trail heading with what is
  under it: its stop lines, and any comment rows written inside it), then,
  on your go-ahead, writes evalspace.org without them and without `#trail`.
  The nodes the stops pointed at stay where they live. Run with Aleph
  closed; the History keeps the version before.

The name `trail` and the word stay free for TQ1.

### As built (2026-10-19)

As above, with three changes:

- **Your file went through the backlog's tool**, with Aleph open: `pnpm
  backlog apply` and its `trash` op, what Delete does on a node's last
  place, took the five trails, their stop lines and the `trail` tag; a
  running Aleph reloads the file (LR1). LR1 and the tool came after this
  plan was written. Your answer of 2026-10-19: the rows you wrote inside
  the first two trails went with them.
- **The log's file moved by a one-off, with no app code for the old
  name**: the app reads `activity.db` only, and your `walks.db` (with its
  `-wal` and `-shm`) was renamed in each workspace's app data folder, with
  `recordWalks` in `app-preferences.json` renamed `recordActivity`. An app
  path only an older build's files reach doesn't ship. The log's own
  migration (v04) renames `walk_events` to `activity_events` and drops
  `kept_walks` and `discarded_walks`; the index's (v9) drops `tag_trails`.
- **The rest that had no use left went with it**: `selectRowText`, the
  `walks` rank in the visible rows, the `edit`, `subtract` and
  `directions` icons, and `UNTITLED_TRAIL_LABEL`. `TrailTag` became
  `NamedTag`, the shape a setting naming a tag reads.

## The new trail

### Asking

**Connect…** on a row's menu, the title's menu and the palette takes the row
as X and opens the block picker (D21) for Y, which offers only the blocks a
question from X reaches by what you wrote (What Connect… offers, below).
The answer opens as a page.

### The graph it walks

One edge reader in the main process, `services/trail-graph.ts`, over the
index as it stands; a derived table only if measuring asks for one, rebuilt
as the index is. Each edge has a cost, all in one module, tuned by the
evaluation:

| Edge | Reads | Reason forward / back | Cost to start |
| --- | --- | --- | --- |
| A field value | `block_property_values` | the field's name / its `:INVERSE:` name, else "is the *field* of" | 0.5 |
| A link in text | `[[id:…]]`, a clone pill | "mentions" / "mentioned in" | 1.0 |
| A clone | two placements of one node | "also under" / "also holds" | 1.0 |
| Parent and child | `placements` | "under" / "holds" | 3.0 |
| Meaning (TQ2) | `vectors.db`, top-k above a threshold | "close in meaning", with its score | 1.5 + k·(1 − cos) |

A shared tag was an edge ("both #tag", 2.0 and the tag's size) until
2026-10-20, and a value of a field with fixed values joins nothing either
(What joins nothing, below).

Never a stop in the middle: Root and the anchors (Home, Library, Calendar,
Tags, Properties, Favorites), a year, month or day, a tag node, a Fields or
Template container. Every other stop's cost grows with its degree,
`1 + ln(1 + degree)`, swappable, and no stop passes a path along a relation
it has with more than 20 blocks. X and Y themselves are never left out.

### The search

Bidirectional Dijkstra between X and Y, up to 6 hops; up to 5 results that
differ, by penalising each found path's edges before the next search (the k
shortest paths are near-copies of each other); ties broken by block id, so
a question answers the same each time. A hop you walked recently (the
activity log) costs a little less: the log ranks and proposes nothing.

**Same way, folded (2026-11-14, your answer).** A path whose new stops each
stand where a listed path's stop stands (the same tags, one at least;
joined to the same neighbours by the same kinds of link, each hop's kind
and the field it reads) is that path's way: four weekly meetings of one
project between a person and a dashboard, four tasks of one project, two
books by one author. The answer shows the cheapest, and "and 3 more like
it" under its rows opens the others, each a result with its buttons; the
folded paths take no place among the five (`foldsInto`, `trail-search.ts`).
Untagged stops keep their own ways (taken as: two notes that each mention
both ends say two things).
Where it runs, the main process or the semantic worker that holds the
vectors, is decided by measuring TQ1 on your workspace.

### The answer page

As a search node's results are drawn, every stop an `OutlineItem` (rule
§10): each result a group, "4 stops" (or "4 stops · 1 by meaning"), its stops as rows,
each row's hop read before its text as a decoration, meaning hops drawn
apart (dashed, with their score). Per result, beside Keep, Dismiss asks again
without that path (revised 2026-10-20; per hop until then, TQ3 below).
With no explicit path, the page says so and shows the best inferred one,
marked. Per result, **Keep**.

### The trail in the file

Keep makes one trail node on today's day, holding the question and the
path:

```org
***** Kickoff Aurora → CardAvantaj App
:PROPERTIES:
:ID: …
:CREATED: …
:UPDATED: …
:KIND: trail
:FROM: [[id:…][Kickoff Aurora]]
:TO: [[id:…][CardAvantaj App]]
:END:
****** from → [[id:…][Kickoff Aurora]]
****** projecto → [[id:…][CardAvantaj App]]
****** mentioned in → [[id:…][Notas da semana]]
```

Its heading is X → Y, editable as any row's. `:FROM:` and `:TO:` keep the
question; a parameter appears only when it differs from its default
(`:HOPS:`, `:RESULTS:`, `:MEANING: off`), as every drawer key does. Every
stop is a row of its own: the reason, an arrow, the stop's link, the first
one reading "from" (your answer, 2026-10-19). A row holding a link alone
would be a placement line (CLAUDE.md, rule 2), a clone of the stop, which
would send it to the Library. The reasons are as they read when kept and
never change; Emacs shows the whole path. The stops show the trail under
Mentioned in.

On the trail's page the kept path reads as its rows, and **Answer again**
runs the question live beside it, saying which results differ from the
kept one. Keep from there replaces the path, one undo step.

## TQ1 as built (2026-10-19)

As planned, with these choices and findings:

- **Measured on your workspace** (a copy of `evalspace.org`): 5,804 blocks
  with edges, 18,066 one-way edges (10,634 under and holds, 4,430 field,
  2,350 clone, 652 link), and 170,266 tag hops through 39 tags, read whole
  in 18 to 21 ms; five questions on your notes took 20 to 84 ms. So the
  search runs in the main process, over the index as it stands, with no
  derived table.
- **The search** is Dijkstra over (block, hops so far), which keeps the
  six-hop cap exact: a cheaper path with too many hops never hides one
  within the cap. A stop in the middle adds its hub cost half on each of
  its hops, so X and Y pay none. Ties go by block id.
- **Different ways.** Each search after the first pays three times more for
  each hop the paths found so far took. A path is listed when it brings two
  stops between X and Y that a listed one lacks, or all of its own when it
  has fewer: on your notes, half-shared stops let two paths through
  CardAvantage+Monet differ by one stop. Two hops through one tag in a row
  are never taken ("both #projecto" twice says no more than once).
- **Places.** A block's first place, where you put it (the Library and
  Favorites last, as a path shown beside a node walks them), is "under";
  every other one a clone, "also under", read back as "also holds". A row
  that is only a link stands for its target, as the graph draws it.
- **Walked hops** are two pages one after the other among the latest 500
  views in the activity log; such a hop costs 0.8 of its price.
- **Connect…** is on every block's menu but an anchor's, so the title's
  menu and the palette have it; its picker leaves out X and the anchors.
- **The answer page** is a view of its own (`{ type: 'connect' }`), with
  Back and Forward, in a tab or the side pane; its tab reads "X → Y". The
  activity log records it as a view of no node. The answer is read once,
  when the page opens, so the paths stay put while you edit their stops.
  The hop is the row's `lead` decoration (`lib/decoration.ts`), drawn by
  `BlockRowShell` between the bullet and the text.

## TQ2 — Meaning hops (planned 2026-10-20)

Your answers (2026-10-20), from two shapes measured on a copy of your
workspace (4,719 vectors):

- **A meaning hop joins X's side to Y's side, per question.** Every
  block's top-k across the workspace, kept in a table, took 7.6 s to build
  and grows with the square (about 10 minutes at 50,000 blocks); the two
  sides cost about 50 ms a question at any size, with no table, as RB1's
  per-query choice.
- **You name the evaluation's pairs.**

The design:

- **The two sides.** The 300 blocks nearest X through explicit hops, by
  what the search pays to reach them (stops' hub costs and tags included,
  never through a closed node), and the 300 nearest Y. A side holds only
  blocks that could be a stop: no closed node, and Related's rule for what
  is never a suggestion (a row that is only a file, under 12 characters of
  its own), X and Y aside. A block with no vector of its own has no
  meaning hop.
- **A block's meaning** is RB1's rank vector: its stored vector and a
  decayed mean per level of its rows' (three levels, 0.5 each), the vector
  Related ranks a page by.
- **The worker scores** each block of one side against each of the other,
  a `similarity` request answered with the matrix; the main process keeps
  the trail's rules.
- **A meaning hop** joins a and b when their cosine reaches the threshold
  (0.88 to start, the median fifth-nearest score), nothing ties them yet
  (a hop of the explicit graph between them, a parent in common, one above
  the other), and b is among a's three best on the other side, or a among
  b's. It reads "close in meaning" both ways, its score kept on the hop,
  and costs 1.5 + 10 × (1 − cos): 2.7 at 0.88, 1.6 at 0.99. A shared tag
  is no tie: "both #tag" is a hop of its own, and the cheaper of the two
  reads. Meaning hops add nothing to a stop's degree: a hub is one by what
  you wrote.
- **No explicit path.** When no path listed is all explicit, one more
  search, without meaning hops, says whether one exists within the cap.
  If none does, the page says so and shows the best path by meaning,
  alone.
- **The index.** With no worker (a failure, a test) the answer has
  explicit paths only. While the index builds, a muted line says meaning
  hops may be missing.

**The page's states**: reading ("Finding the paths…", as now); paths, each
group's label "4 stops · all explicit" or "4 stops · 1 by meaning"; no
explicit path, its line, "No explicit path joins them. The closest by
meaning:", and one path; nothing at all, as now; the index building, its
muted line under the others. A meaning hop's lead reads "close in meaning",
its words on a dashed underline in the ghost ink, then its score in the
faint ink, two decimals in tabular figures. **Motion**: nothing new. The
lines arrive with the answer, as the page's line does now.

**The evaluation**: `pnpm trail-eval --workspace <app-data workspace>
--pairs <file>`, on copies of the index and the vectors, prints each pair's
paths for four sets side by side: explicit only, and thresholds 0.85, 0.88
and 0.91; `--scale`, `--side` and `--per-block` change the rest. The pairs
file is a JSON list of `[X, Y]`, each an id, an `aleph://id/` link or a
heading's text: `evalspace.trails.json` at the repo root, gitignored as S1's
queries are.

### As built (2026-10-20)

As planned, with these choices and findings:

- **Where the code lives.** `services/trail-meaning.ts` holds the sides,
  the pairs and the ties; `services/trail-answer.ts` is the question, the
  graph, its meaning hops and the search together (`getTrailAnswer` moved
  there from `trail-search.ts`, which is the search alone, `nearest`
  beside `cheapestPath`, both walking one hop expansion). The graph keeps
  its meaning hops in a map of their own, `meaning`, so `cheapestPath(…,
  { meaning: false })` leaves them out, and its places' parents, for the
  ties. The worker's `similarity` request and the eval script's in-process
  one share `scorePairs` (`semantic/related-vector.ts`); `rankOf` there is
  now the one way a block's rank vector is made from the stored ones, the
  worker's `related` and `related-eval` included.
- **Measured** on a copy of your workspace (4,719 vectors): sides of 288
  and 286 blocks, their rank vectors in 14 ms, the scores in 30 ms; a
  question went from about 40 ms to about 90.
- **The real model's scores**: two baked sea breams under two lists of
  fish recipes score 0.97; a sea bream and a sea bass under lists named
  apart, 0.86, under the threshold. The e2e spec uses the first.
- **A list carries its rows.** A list's rank vector holds its rows'
  vectors, so a list is close to the rows of a list like it: one close pair
  of rows also brings a path through each list ("close in meaning →
  Mais receitas de peixe → holds → …"), each a way of its own by the
  diversity rule. Your reading of the evaluation judges whether these crowd
  out better paths.
- **The evaluation's first run** (the two pairs of this plan, as a check
  of the script; the pairs and the reading are yours): Kickoff Aurora →
  CardAvantaj App lists one path by meaning at 0.85, through "Paulo: Uma
  pergunta técnica…" and "partner search", and none at 0.88 or 0.91, where
  the explicit paths are cheaper.

## What joins nothing (2026-10-20)

Your word after TQ2, reading Connect…'s answers: "remove common tags as a
criteria. like if i want to connect a person to a concept, all it takes to
get there is another person who is indeed related. too noisy, weak and
meaningless", and to look for what else acts the same way.

**Measured** on a copy of your workspace: 40 questions from a random
person (#pessoa, #colega) to a random concept (#ideia, #livro, #artigo,
#projecto, #filme, #conceito, #pesquisa). Each of the 195 paths went
through a shared tag (327 tag hops) or a stop at least 8 blocks share:
"Leonor Sá | both #pessoa → Ryan Singer | is the autor of → Shape Up".
What acts the same way:

- **A field with fixed values** (`:VALUES: fixed`: estado, leitura, fase,
  Flags): its value is picked from a list, so it says what kind of thing a
  block is, as a tag does. "leitura → lido | is the leitura of" joined two
  books you have read; `terminado` is the estado of 628 blocks.
- **A value most blocks share in a free field**: Acme is the empresa of
  33 blocks, and with tags and fixed fields gone "empresa → Acme | is the
  empresa of" was the best path of 4 of the 5 questions still answered.
  Phase 1 is the iniciativa of 553.
- **A big list as a shared parent**: "under → Casa | holds → …" (67 rows),
  Rascunho, Notas, Done's dated rows.
- **A person mentioned everywhere**: a co-mention through Marta Pereira (21
  rows) or Ximena (44).
- **A series repeated**: four paths from Duarte Vaz to the Norteline
  dashboard that differ only by which Weekly Norteline meeting they pass.
- **A meaning hop to boilerplate**: "close in meaning 0.90 → Olá a todos!",
  for the evaluation's threshold to judge.

**Your answers** (2026-10-20):

- **A shared tag joins nothing.** The tag hop is gone: `block_tags` is no
  longer read, `cost.tag` and `tagHopCost` went, and "Two hops through one
  tag" with them.
- **A value of a field with fixed values joins nothing**: the edge reader
  leaves out `values_mode = 'fixed'`. The field still shows on its blocks.
- **The cap at 20**: a stop passes no path along a relation it has with
  more than 20 blocks (`TRAIL_CONFIG.fanOutCap`; a relation is a hop's
  reason as read from the stop: "is the empresa of", "holds", "mentioned
  in", "close in meaning"). X is the question, so it may start along any of
  its own. Acme, Phase 1, terminado, Casa, Rascunho, Ximena and Marta
  Tavares pass nothing; Jan de Vries's 13 meetings still do. The graph
  marks such relations as it reads (`crowded`), and the meaning hops' as
  they are added.
- **The label marks the exception**: "3 stops", and "3 stops · 1 by
  meaning" when a path takes a meaning hop.
- **The series** is filed for later.

**After**: 4 of the 40 questions connect, each through specific meetings
and the people in them ("Duarte Vaz | Participou em → Revisão do portal
B2B (6 Abr) | participantes → Jan de Vries | Participou em → Weekly
Norteline (26 Jan) | projecto → Dashboard de frota Norteline"); the others
answer "Nothing joins them within 6 hops", or a path by meaning. Kickoff
Aurora → CardAvantaj App, whose best path was "both #projecto", has no
explicit path now.

## Stages

- **TQ0, the old Trails go** (above), and the one-off script for your file.
- **TQ1, explicit paths**: shared types first, the edge reader, the search,
  costs, hubs, diversity, determinism, IPC, Connect… and the answer page.
  Measured on your workspace: the edge count and a question's time.
- **TQ2, meaning hops**: top-k neighbours from the vectors with RB1's
  parent vectors, the threshold, the marking, "no explicit path". The
  evaluation script.
- **TQ3, the trail**: Keep, the trail node and its file shape (parser,
  serializer, loader, the writer's triggers and `org-writer.test.ts`,
  `kept-index.test.ts`), its page, Answer again, Dismiss, the Kind clause's
  "trail" for the new kind.
- **TQ4, the variants**, planned in detail after TQ3: Y as a concept, read
  through meaning, and the blocks bridging X and Y that nothing links yet.
  Shipped as Y found by meaning, the blocks between parked (TQ4, below).

## TQ3, read against the code (2026-10-20, the autopilot)

Four choices the plan leaves, found reading the code TQ3 touches; the
stage waits for your answers.

1. **`:FROM:` and `:TO:` after a rename.** A link in a row's text and a
   field value's drawer label follow a rename of their node
   (`relabelRename`, `services/labels.ts`, with its undo). The drawer's
   `:FROM:` and `:TO:` would be a third kind of label, with their own index
   columns, parser and writer lines. Recommended: as planned, the two keys
   following renames as a value's label does. The other way: no keys, the
   question read from the trail's rows (the first row's link is X, the
   last row's Y), which an edit of those rows would change.
2. **After Keep.** Recommended: the answer page stays, the kept result's
   Keep turning to "Kept", which opens the trail, and the toast saying
   "Kept on today's day". The other way: Keep opens the trail's page.
3. **Where Keep and Dismiss sit.** Recommended: Keep at the right of each
   result's disclosure line; Dismiss on a hop's row, shown on hover as
   Related's Copy Link is (the entry's action slot), "Dismiss this hop".
4. **What a dismissal lasts.** Recommended: the answer page's session, a
   new question starting fresh; a trail's Answer again starting fresh too.
   The other way: dismissed hops kept in the trail's drawer (`:SKIP:`), so
   Answer again leaves them out.

**Your answers** (2026-10-20), each the recommendation: `:FROM:` and
`:TO:` stay in the drawer and follow a rename as a value's label does;
after Keep the answer page stays, Keep turning to "Kept", which opens the
trail, with the toast "Kept on today's day"; Keep at the right of each
result's disclosure line, Dismiss in a hop row's action slot, shown on
hover, "Dismiss this hop"; a dismissal lasts the page's session. Dismiss's
place and reach were revised the same day (TQ3, Dismiss, below).

## TQ3 — The trail (planned 2026-10-20)

**The index.** One table, `block_trails` (migration v10), a trail's
question as a search node's query is `block_search_queries`: the block,
`from_id` and `from_label`, `to_id` and `to_label`. The loader fills it
from a `:KIND: trail` heading's `:FROM:` and `:TO:` (`FROM` and `TO` join
the reserved keys); a value that isn't an `id:` link keeps its text as the
label with no id, and is written back as it was. The writer reads it, its
trigger beside the queries'. Everything that copies a search node's query
copies a trail's question with it: a paste, a Duplicate, a template's
copies, a version restored from History. A block named by a trail's
question counts as referenced for the Library's filing, as one a saved
search names does.

**Labels.** `relabelRename` relabels a trail's ends as it does a mention:
a label equal to the old name follows it, any other is yours; its receipt
carries them (`trails`), and undo puts them back.

**Keep** (main, `services/trail-keep.ts`) builds the trail as the file
writes it, the heading, its drawer and one row per stop, and pastes it at
the end of today's day through the paste of rows: one transaction, one
undo step (`pasteRows`), redo with the same ids. A stop's row reads its
hop's reason, an arrow and the stop's link labelled as a mention is; a
meaning hop's reason carries its score ("close in meaning 0.91"). The
first reads "from".

**A trail's path** is its rows' first `id:` links, in order; a row with
none (a note you added among them) is passed over. A result whose stops
are a kept trail's is that trail's: on the answer page its Keep reads
"Kept" and opens the newest such trail; on a trail's page it is the kept
path.

**The trail's page** is a row's page: its title, its rows, References.
Under its rows, **Answer again**, a disclosure as Related is, folded until
you open it, which asks the question live. Its results are the answer
page's, drawn by the same component (`TrailResults`, rule §10): the kept
path's group reads "· kept" and carries no Keep; the others' Keep replaces
the trail's rows with that path in one undo step (a batch: the old rows
to the Trash, with whatever you wrote under them, the new ones pasted).
When no result is the kept path, a line says so: "The kept path is no
longer among the answers."

**Dismiss** sits beside Keep on the result's line and asks again without
that path (revised 2026-10-20, your word after using it: "so dismissing a
hop (which is offered per-row) dismisses the whole trail, and keep is only
offered at the top?! if both apply to the whole trail, they should be
offered together and only once."). The answer is found as before, and a
dismissed path, by its stops, is left out of the list: the ways found
before it stay as they were, a near-copy of it stays out as a listed one's
would, and the next way takes its place (`findPaths`' `dismissed`,
`getTrailAnswer`'s). With every way dismissed, the page says "No other path
joins them within 6 hops." A kept path offers Kept alone, and on a trail's
page the kept path offers nothing. The page keeps its dismissals while it
is open. Until the revision Dismiss sat on a hop's row while it was hovered
and took the hops between its two stops out of the graph, and the path it
was on left the answer: a per-row control whose effect was the whole path.
What the revision gives up: no gesture leaves one stop out and keeps the
rest of its way.

Taken as defaults (Claude, 2026-10-20): a trail's path read from its rows'
links; Answer again folded until opened; the rows a replace takes go to the
Trash with what is under them; no `:HOPS:`, `:RESULTS:` or `:MEANING:`
until something sets them; no bullet or role of its own for a trail.

**States and motion** (design system, Motion):

| State | What it shows | Motion |
| --- | --- | --- |
| Keep and Dismiss, at rest | "Keep" then "Dismiss", the entry button's look, right of the disclosure, `--space-3` apart as the Trash's pair | none |
| Keep, hovered or pressed | the button's hover and press | instant (rule 6) |
| Kept | "Kept" alone, the same button, opening the trail | Keep's text swaps and Dismiss goes at once (rule 6); the toast arrives on its own |
| The trail, landing | its row last on today's day | as a pasted row arrives (rule 4, `base`) |
| Re-asking after Dismiss | the answer stays as it is until the new one comes | none |
| The new answer | a result gone leaves, one new arrives, the rest stay | exit fade at `quick`, the space closing on the row spring; entrance at `base` (rule 4); the first answer arrives with no entrance |
| Every way dismissed | "No other path joins them within 6 hops." | arrives with the answer |
| Answer again, opening | the disclosure grows once the answer is read | `CollapsibleBody` and `RevealGate` (rule 2) |
| Replaced | the trail's rows swapped | rows leave and arrive as an edit's do (rule 4) |

### As built (2026-10-20)

As planned, with these choices and findings:

- **A kept trail is no way of its own.** The first run of the e2e spec
  found it: Keep's rows link X, the stops and Y, so asking again found
  paths through the trail itself (four results after a Dismiss that should
  leave one). The edge reader leaves out every trail and each row whose
  every place is under one; a node placed under a trail as a clone keeps
  its other places. A trail asked about as X or Y has no path.
  **Revised 2026-10-20** (your report, with a screenshot: "trail segments
  are being fed back"): a trail in the Trash fed its rows back, "mentioned
  in → holds → O Tiago Jordas apresentou", since the Trash names a trashed
  block alone and its rows leave the outline with it. The edge reader reads
  what the outline holds (`liveBlocks`, the Library's rule: reachable from
  Root through blocks out of the Trash, with a live block's values), so the
  rows of any block in the Trash join nothing. On a copy of your workspace,
  Fernando Pessoa → Andou comigo na FEUP went from three paths through two
  trashed trails' rows to the one path through what you wrote.
- **Where the code lives.** `services/trail-question.ts` holds the
  question's table (read, written from the drawer, copied) and a trail's
  path as its rows read; `services/trail-keep.ts` is Keep, the replace,
  and the reads the pages take. The paste of rows takes headings Aleph
  built (`pasteHeadings`), so a stop's label is never read as Org on the
  way in ("Meeting :foo:" would have been tagged).
- **Labels.** The drawer's ends take a mention's label (`blockLabel`), the
  label the stop rows' links carry, so one rename moves both, through
  `rewriteTrailLabels` beside the mentions' and the values'; other names
  move them too.
- **The replace** takes each row with `deleteRendering`, and the renderer
  records Delete's own commands and the paste in one batch
  (`recordReplaceTrailPath`).
- **A trail turned into another kind** keeps its question in the session,
  so undo turns it back whole; the readers check the kind, and the kept
  index's open settles the row away (`settleTrails`), which
  `kept-index.test.ts` holds.
- **Answer again** joins the page's row order at its own rank
  (`RANK.answerAgain`, between the rows and References), as Related does;
  the answer page keeps its own outline. One view draws both
  (`TrailAnswerView`).
- **The file.** `:FROM:` and `:TO:` follow `:QUERY:` in the drawer; `FROM`
  and `TO` are reserved keys, so a field named From writes `from@…`. Read
  in batch Emacs (31.1, Org 9.8.7): `org-entry-get` reads each end whole,
  `C-c C-o` on its line follows the link, and each stop row's link is an
  `id:` link.

## TQ4, read against the code and measured (2026-10-20)

Both variants lean on meaning alone, so they were measured before planning:
throwaway probes on copies of your index and vectors (4,719 vectors), with
five phrases and six pairs written for the test. The model's scores for one
phrase, or one pair, sit in a band too narrow to tell the block you mean
from a stray one. Two questions follow, each with a recommendation.

**Y as a phrase.** The brief runs search by meaning on the phrase, then one
search to its top results at once. Each phrase's nearest blocks by meaning,
beside Cmd+F's one list (names and text first, meaning after, `searchAll`):

| Phrase | By meaning | Cmd+F's one list |
| --- | --- | --- |
| telemetria de frota | Telemetria dos camiões 0.847, Sabe de cor a matrícula de metade da frota 0.841, Hot take on dashboards 0.838, Praia da Adraga 0.835, Camila Duarte 0.834 | Telemetria dos camiões, Tarefas, Sabe de cor a matrícula…, Iván: la telemetría de los camiones nuevos… |
| previsão de procura | five backlog rows about search, 0.829 to 0.844 | Pesquisas, Tarefas, Modelo de previsão semanal, Revisão do modelo Solaris (13 Abr), Previsão de consumo Solaris |
| acessibilidade | Acessibilidade: o mínimo 0.885, Contraste 4,5:1 no texto, Tudo acessível pelo teclado, … | the same rows |
| fidelização de clientes | Cartão de cliente digital 0.849, Base de dados de clientes cheia de duplicados, Programa de fidelização Farol, Segmentação RFM | much the same |
| design de serviços | Farmácia de serviço 0.850, Documentação e formação, Design System Acme | Farmácia de serviço, Design System Acme, … |

Where the phrase's words are in the notes, both lists find them. Where they
aren't, the block you mean and a beach score within 0.015 of each other. A
search run to five ends at once stops at the one cheapest to reach, so a
stray end wins whenever it is better connected: Camila Duarte, a colleague
with 15 connections, is nearer anyone than Telemetria dos camiões. Taking
off each block's pull on every query (CSLS, the usual correction for hub
vectors) made the lists worse. Connect…'s picker searches by text alone
today (`searchBlocks`, through `searchBlockItems`, `ConnectPicker.tsx`).

**The blocks between X and Y.** Blocks close in meaning to both ends and
tied to neither, on four pairs: three of projects, one a person and a
project.

- By raw cosine the list is Done's dated rows ("2026-10-16, the evening:
  the calendar's trail…"), at 0.84 to 0.86 for every pair: a long row that
  mentions everything sits near every page.
- With hubs taken off, about two of eight read as a bridge for a pair of
  projects: between Optimização de rotas Mercado Vivo and Dashboard de
  frota Norteline, "The bigger one: the ETA estimates for part of the
  fleet…" and "The fuel consumption figures for the Porto depot…"; between
  Previsão de consumo Solaris and Mercado Vivo, "Ajustar o modelo com os
  dados de trânsito da VCI". Fewer for the person and the project. The
  rest are blocks of the ends' own kind (Simulador de seguro auto between
  two projects, Cláudia Reis between a person and a project), the noise
  your answer of 2026-10-20 took out with the shared tags.
- Related leaves every sibling out, and the Library's 1,371 nodes are all
  siblings (your RB1 answer), so under its rule no Library node is ever
  between two others. The counts above let them in.

**TQ2's ties, found on the way.** No meaning hop joins two blocks with a
parent in common, and the Library counts as one, so no meaning hop joins
two Library nodes; the plan didn't say so. Measured with closed parents
tying nothing, five of the six questions gain about 160 meaning hops each,
people close to people ("Duarte Vaz" and "Jan de Vries" at 0.88, "Carolina
Pires" and "Beatriz Monteiro" at 0.89), and those top two of the six
answers. The tie stays as built; this records why.

**Questions.**

1. **Y as a phrase.** Recommended: Connect…'s picker finds Y as Cmd+F
   does, so "previsão de procura" offers Modelo de previsão semanal and
   Previsão de consumo Solaris though no heading reads the phrase; Y stays
   one block, and nothing new reaches the file. The other way: a phrase is
   an end of its own, the picker's last row; the answer page names the
   blocks standing for it, each one dismissible, and the paths run to any
   of them; a kept trail's `:TO:` holds the phrase as text, and Answer
   again finds its blocks afresh.
2. **The blocks between.** Recommended: parked, brought back by RB2's
   lexical signal or a stronger model. The other way: built for your
   reading, a folded "Between them" under the paths, hubs taken off and
   the ends' own kinds left out, each row with Copy Link as Related's.

**Your answers** (2026-10-20), each the recommendation: Connect…'s picker
finds Y as Cmd+F does, and Y stays one block; the blocks between are
parked, brought back by RB2's lexical signal or a stronger model.

## TQ4 — Y found by meaning (planned 2026-10-20)

Connect…'s picker reads Cmd+F's one list (`searchAll`: the blocks named
from what is typed, then the text search and the meaning index ranked as
one), so a phrase finds the block it means though no heading reads it. The
list is the one Cmd+F shows, as long, with X and the anchors left out as
before; with nothing typed, the blocks edited last, as every picker opens.
Kept since to the blocks X reaches (What Connect… offers, below).
`searchBlockItems` takes the search it reads, and the other pickers keep
`searchBlocks`. The question, the answer page and the file are unchanged.

**States**: nothing typed, the recent blocks; typing, Cmd+F's list for
what is typed, the last list standing until the next arrives; under three
letters, or with no meaning index, the text search alone, Cmd+F's own
rule; nothing found, "No blocks match.". **Motion**: nothing new; the list
changes as the picker's does today.

**Tests**: `e2e/connect-trail.spec.ts`, "baked sea bream" in Connect…'s
picker, a phrase no row holds, offers a baked sea bream first; the build
before lists nothing for it.

### As built (2026-10-20)

As planned. The e2e case waits for the car's row, which the picker's
opening list holds, to leave before it reads the first entry. On the same
build the old picker's search (`search_blocks`) lists nothing for the
phrase, and Cmd+F's lists the first bream, the two lists of fish recipes
and the second bream.

## TQ5 — The answer in a helper pane, as the trail's rows (planned and shipped 2026-10-20)

Your word, after using Connect…: "i like it. the UI is still clunky, though. we're using a fake page to hold a modal. it's either an modal, or we develop a helper component, like a side pane, that we can reuse later for other features. it also bugs me that we're using custom row decorations to present the trail candidates, and then turn them into regular row text when kept. it think we could have regular text everywhere, and keep rows as pure as possible even when working with trails."

**Your answers** (2026-10-20), each the recommendation: a helper pane, for
later tools too; one side with the side pane, the tool on top; a path shown
as the rows Keep writes, plain text with each stop a link.

**The helper pane**, a new primitive (design system, D106). A pane on the
window's right, in the side pane's place and width (`--side-pane-width`):
over the side pane when a page is open there, which waits under it and
shows again when the tool closes. Its bar sits on the titlebar's line as
the side pane's does, with the tool's name, its subject and ×, and no Back,
Forward or tab: what it shows is the tool's, never a place in the history.
`HelperPaneContext` holds one tool at a time (`{ kind: 'connect', from }`
first, a union for the tools to come), and the pane hosts its component.
Escape closes it while the focus is in it and nothing in it takes the key,
and Cmd+W, as for the side pane. A link in it opens its node in the main
view and the pane stays; Alt+click peeks in place; Cmd+click opens a tab;
Shift+click opens in the main view, since the side pane is under the tool.

**Connect… in it.** Connect… (a row's menu, the title's, the palette)
opens the pane on the row. Its first line reads the question, "Carolina
Pires → Connect to…", the picker of What Connect… offers opening under the
second end; a pick puts Y there and the answer under it, and a press on Y
opens the picker again for another. The `connect` view goes, and with it
the page, its tab, its place in Back and Forward, `ConnectPage` and
`navigateToConnect`.

**The rows as kept.** A path's rows are the rows Keep writes, from one
builder in the main process (`trail-rows.ts`, Keep's and the answer's):
"from → [[id:…][Carolina Pires]]", "Reuniões → [[id:…][Kickoff Aurora]]",
a meaning hop "close in meaning 0.97 → …". The answer carries them as text
(`TrailPath.rows`) and its stops as ids. Each draws as a row through
`OutlineItem` (rule §10), read-only, from a block not written yet: its text
the row's, its id the answer's own (`preview:…`), so the reads the row
makes for it find nothing (`OutlineItem` falls back to the item's text),
and no menu, editor, drag, selection or hoist. Keep writes the same rows,
so only the button changes on screen. The `lead` decoration leaves the row
primitive (`BlockRowShell`, `OutlineItem`, `ListedBlockEntry`), and the
meaning hop's dashed underline and score style with it: a meaning hop
reads in its row's text. What goes with them, as you accepted: a stop's own
text, its children and its path above it in the answer; Alt+click on its
link peeks at it in place, and a click opens it. A trail's Answer again
draws the same rows (`TrailAnswerView`, one view for both).

**States and motion**: closed; open on a row, the picker under the second
end; reading, "Finding the paths…"; the answer; open over a page in the
side pane; closed, that page shown again. The pane opens and closes at
once, as the side pane does (D75); results arrive and leave as now (rule
4); the picker as now.

**Tests**: the answer's rows read as Keep writes them (a unit test against
the kept trail); `e2e/connect-trail.spec.ts` and `e2e/keep-trail.spec.ts`
for the pane: Connect… opens it, the rows read as kept, Keep changes the
button alone, a link opens its node in the main view with the pane
staying, Escape closes it, and a page in the side pane comes back when the
tool closes.

### As built (2026-10-20)

As planned, with these choices and findings:

- **A link in a row** opens through the row's own hoist (`onHoist`), which
  the answer points at the view it sits in (`jumpToBlock`): the main view
  from the pane, the trail's own view from Answer again. The rows' bullets
  hoist nothing (`unwrittenRow`), so links alone reach it. The first e2e
  run found the link inert, with a no-op there.
- **The rows' outline.** `TrailAnswerView` draws its rows in a read-only
  `OutlinerShell` of its own (`freezeOutline`), in the pane and in Answer
  again, where it sits inside the trail's page; they join no page's row
  order, and `RANK.answerAgain` went.
- **Unwritten rows** take an id of the answer's (`unwritten:<stops>:<i>`),
  no tags and no clone state given, so a row asks the index for nothing it
  needs; `OutlineItem` reads its text from the item when the index has no
  block (`liveBlock?.content ?? item.block.content`). In the hidden app,
  no console error or warning.
- **The answer's stops are ids** (`TrailPath.stops`), its rows the text
  Keep writes (`trail-rows.ts`): it no longer reads the stops' rows or
  their paths. `trail-keep.test.ts` holds the kept rows equal to the
  answer's, character for character.
- **The activity log's `connect` gesture** went with the view.
- **Shift+click** in the pane opens in the main view (`InHelperPane`, read
  by `useOpenElsewhere`).

## What Connect… offers (2026-10-20)

Your word, using it: "i find it frustrating to select Connect… on a row and then having to pick from a list of *all* the nodes. it feels like trial and error and most of the time it leads nowhere. can't we filter that list to nodes that effectively do have some connecition?"

**Measured** on a copy of evalspace.org (5,907 blocks): the blocks a question
from a node reaches within the hop cap, by the search's own rules, number
34 at the median, 875 at the most, and none for some (Avelino Ferreira
Torres); read in under 1 ms a node once the graph is read (24 ms). Checked
against the search on 72 pairs, half inside and half outside: inside, the
search found a path every time, outside, none. The picker's call takes 15
to 23 ms on the copy, the graph's read included, and a typed query of
three letters or more asks the meaning index besides.

**Your answers** (2026-10-20), each the recommendation: connected means by
what you wrote; with nothing typed, those edited last first, with nothing
new on a row.

**What it does.** Connect…'s picker offers only the blocks a question from
X finds a path to by what you wrote (`reachable`, `trail-search.ts`, the
search's own hop rules: a closed block an end, never passed through; a
crowded relation passed by X alone; six hops). Structure is never offered:
an anchor, a year, month or day, a tag node, a container, as TQ1's picker
never offered a day. With nothing typed, the blocks edited last
(`recentBlocks`, kept to the set); typing searches them as Cmd+F searches
the workspace (`searchAll` with a scope: the names, every tier of the text
search, the tag tier, and the meaning index, whose worker scans those
blocks alone, its hits checked again). `connectCandidates`
(`trail-candidates.ts`) reads the graph for each query, with no cache:
measured, none is needed.

**What X holds, left out (2026-11-18).** Your report: "remove rows
directly held under the origin from connection destinations. they're
meaningless.", with a trail from a row to one of its own, its one stop
reading "holds". The picker leaves out what X holds one place down
(`heldBy`, `trail-graph.ts`): its rows, a node placed under it again, the
node a pill row under it stands for, each one "holds" or "also holds" hop
away. Its parent and the rows deeper under it stay offered. A node whose
only connections are its own rows reaches nothing now, and the picker
says so in its empty line. The search is unchanged: a trail kept before,
asking for one of X's rows, still answers on Answer again. Tests:
`trail-search.test.ts`, the meeting's own row, the kept node under its two
holders, and a list whose recipes are all it reaches.

**What it gives up.** A pair that only meaning joins is never offered, so
the answer page's "No explicit path joins them. The closest by meaning:"
shows only on a kept trail's Answer again, once what joined its ends is
gone. Meaning hops still join a pair you wrote a way between, as paths of
their own beside it.

**States**: nothing typed, the connected blocks edited last; X reaching
nothing, "Nothing connects to it within 6 hops." in the picker's empty
line; a query, Cmd+F's list for it among the connected blocks; nothing
among them, "No connected blocks match.". **Motion**: nothing new; the
list changes as the picker's does.

**Tests**: `trail-search.test.ts`, the set against the search block by
block from nine nodes (a crowded relation and the hop cap among them), the
offer with no structure, a query kept to the set, and the meaning index
asked within it; `e2e/connect-trail.spec.ts`, a row reaching nothing, the
two blocks Carolina reaches, a query with no connected match, the meaning
path beside the explicit one, and Answer again after the joining row goes.

## The evaluation

Path quality is judged by reading: `scripts/trail-eval.ts` runs a list of
(X, Y) pairs you choose from your notes and prints each result's hops,
kinds and costs, side by side for a few parameter sets. You pick the set
that reads best, and it becomes the default. The pairs come from your real
notes; the test workspaces are no evidence for this.

## Motion

The answer page's groups fold on the disclosure's tween (motion rule 2); a
result arriving fades in as rows do; Dismiss takes the result out with the
row exit and brings the new answer in the same way. Keep lands the trail on
today's day as a new row arrives. Nothing new.

## Tests

- TQ0: no `trail` left in the parser, the index or the renderer but the
  word itself; the migrations; the log's rename keeps its rows; Recent
  reads it after the rename.
- The brief's list: hubs never in the middle; the degree penalty choosing a
  specific connector over a busy one; results differing in more than one
  hop; no path and "no explicit path", X equal to Y, disconnected nodes;
  cycles and the hop cap; the same question giving the same answer; a kept
  trail unchanged when the graph changes; a field value's reason from each
  end.
- The trail's file shape round-trips, read in batch Emacs too.

## Parked

- **The blocks between X and Y** (TQ4, your answer of 2026-10-20): blocks
  close in meaning to both ends that nothing ties to either, listed under
  the answer. Measured, about two in eight read as a bridge. Brings it
  back: RB2's lexical signal, or a stronger embedding model.
- **The logic layer** (the brief's Phase 6): a role on a field (entails,
  incompatible with…) and derived claims along strict paths, with its
  truth-table test. Brings it back: typed relations and trails in use.
