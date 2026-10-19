# Trails, again: connect X to Y

TASKS.md, Outliner (2026-10-18, your Inbox): a brief written in another
Claude session, with no access to this repository
(`~/Desktop/trail-queries-brief.md`), read as a basis for a plan of our
own, and your answers to four rounds of questions the same evening.

**Status: planned 2026-10-18, every question answered. Phase 1, after
RB1. TQ0 and TQ1 shipped 2026-10-19; TQ2 to TQ4 are not built.**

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
- **Your five old trails are deleted** from showoff.org ("My first trail –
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
  on your go-ahead, writes showoff.org without them and without `#trail`.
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
as X and opens the block picker (D21) for Y. The answer opens as a page.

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
| A shared tag | `block_tags` | "both #tag" | 2.0 + the tag's size as a hub's |
| Parent and child | `placements` | "under" / "holds" | 3.0 |
| Meaning (TQ2) | `vectors.db`, top-k above a threshold | "close in meaning", with its score | 1.5 + k·(1 − cos) |

Never a stop in the middle: Root and the anchors (Home, Library, Calendar,
Tags, Properties, Favorites), a year, month or day, a tag node, a Fields or
Template container. Every other stop's cost grows with its degree,
`1 + ln(1 + degree)`, swappable. X and Y themselves are never left out.

### The search

Bidirectional Dijkstra between X and Y, up to 6 hops; up to 5 results that
differ, by penalising each found path's edges before the next search (the k
shortest paths are near-copies of each other); ties broken by block id, so
a question answers the same each time. A hop you walked recently (the
activity log) costs a little less: the log ranks and proposes nothing.
Where it runs, the main process or the semantic worker that holds the
vectors, is decided by measuring TQ1 on your workspace.

### The answer page

As a search node's results are drawn, every stop an `OutlineItem` (rule
§10): each result a group, "4 stops · all explicit", its stops as rows,
each row's hop read before its text as a decoration, meaning hops drawn
apart (dashed, with their score). Per hop, Dismiss asks again without that edge.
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

- **Measured on your workspace** (a copy of `showoff.org`): 5,804 blocks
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

- **The logic layer** (the brief's Phase 6): a role on a field (entails,
  incompatible with…) and derived claims along strict paths, with its
  truth-table test. Brings it back: typed relations and trails in use.
