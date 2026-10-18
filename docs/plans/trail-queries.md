# Trail queries: connect X to Y

TASKS.md, Outliner (2026-10-18, your Inbox): a brief written in another
Claude session, with no access to this repository
(`~/Desktop/trail-queries-brief.md`), to read as a basis for a plan of our
own, and questions for you.

**Status: planned 2026-10-18, questions at the end. Nothing is built.**

## The brief, in one paragraph

Walks measure activity: the day's Walks and Came by offer paths made while
doing routine work, and nothing in the log tells an important path from
routine capture. So the trail's main door becomes a
question the user asks, "show me trails that connect X to Y": paths through
the graph between two nodes, ranked, a few that differ, each hop saying why
it exists, inferred hops (meaning) marked apart from explicit ones. A result
can be pinned as a trail, and the question saved as a block that re-runs.
Later: typed relations with named inverses, a concept for Y in place of a
node, the blocks bridging X and Y, and a logic layer that reads a path of
"entails" and "incompatible with" as a derived claim.

## What Aleph has already

- **Trails** (TR1, `docs/plans/trails.md`): a node of kind `trail`, its
  children its stops, walked with Cmd+Opt+↑/↓, its junctions in References.
  A trail kept from a walk lands on today's day with its stops as clones.
- **Walks** (TR2, TR3): every visit logged in `walks.db`; the day's Walks
  section and the Came by line offer them; Keep makes a trail, Discard drops
  one. Recent (2026-10-18) reads the same log.
- **Typed relations are fields** (your decision, 2026-10-05, the roadmap's
  decisions log): a relation is a field of type `search-result`, its name
  the relation's name, and `[[id:…]]` gains no relation slot. Inverse names
  and the part-of field are planned and answered
  ([`part-of-and-inverse.md`](./part-of-and-inverse.md)): `:INVERSE:` on the
  definition names the relation from the other end.
- **The graph** (`services/graph.ts`) projects nodes and two edge kinds,
  link and tag, on the fly from the index; field values draw as links.
- **Meaning**: the semantic index runs in a utility process over
  `vectors.db` (S2), and the search clause "meaning" reads it. Related
  (RB1, after VZ3) adds a parent's vector as a decayed mean of its
  descendants', computed per query.
- **Search nodes**: a query saved as a block (`:KIND: search`, `:QUERY:`),
  its results rendered as rows; rule §7 keeps the query apart from how its
  results draw.
- **The pickers**: the @ menu and the block picker (D21) choose a node.

## Where the brief meets what we decided

1. **Typed relations.** The brief's Phase 4 makes relation definitions
   Library blocks tagged `#relation`, each assertion a `:REL+:` line on the
   source. That reverses 2026-10-05: in Aleph the relation is the field.
   `#reunião`'s `projecto` field is a typed relation from a meeting to its
   project; its `:INVERSE:` name ("Reuniões") reads it from the project.
   This plan takes the fields as the relations, and the brief's Phase 4
   becomes the part-of and inverse plan, already answered (question 1).
2. **The passive surfaces.** The brief removes the day's Walks and Came by,
   which you asked for on 2026-10-07 (TR3), and keeps the log as a ranking
   signal. Recent reads the log too, so the log stays either way
   (question 2).
3. **The logic layer** (the brief's Phase 6) is speculative by its own
   word, needs relations with roles, and its composition table is to be
   proven by a truth-table test before it's trusted. With relations as
   fields, a role would be a field setting (question 4).

## The shape, in Aleph's terms

### The question

**Connect…** on a row's menu, on the title's, and in the palette, takes the
row as X and opens the block picker for Y. Y can be any node; a concept
(text, resolved through meaning) comes in a later stage (question 6).

### The graph it walks

One edge reader in the main process, `services/trail-graph.ts`, over the
index as it stands, with no table of its own at first (the graph service
builds its edges on the fly already); a derived table only if the
measurement asks for one, rebuilt as the index is. Its edges, each with a
cost (one module of constants, tuned by the evaluation below):

| Edge | Reads | Label forward / back | Cost to start |
| --- | --- | --- | --- |
| A field value | `block_property_values` | the field's name / its `:INVERSE:` name, or "is the <field> of" | 0.5 |
| A link in text | `[[id:…]]`, a clone pill | "mentions" / "mentioned in" | 1.0 |
| A clone | two placements of one node | "also under" | 1.0 |
| A shared tag | `block_tags` | "both #tag" | 2.0 |
| Parent and child | `placements` | "under" / "holds" | 3.0 |
| Meaning | `vectors.db`, top-k above a threshold | "close in meaning" (with its score) | 1.5 + k·(1 − cos) |

Never an intermediate stop: Root and the anchors (Home, Library, Calendar,
Tags, Properties, Favorites), a year, month or day, a tag node, a Fields or
Template container (question 8 asks about a weak "same day" hop). Every
other stop's cost grows with its degree, `1 + ln(1 + degree)`, swappable.
X and Y are never excluded.

### The search

Bidirectional Dijkstra between X and Y, up to 6 hops; up to 5 results that
differ, by penalising the edges of each path found before the next search
(the k shortest paths are near-copies of each other); ties broken by
block id, so a question answers the same each time. A walk that went from
one stop to the next lowers that edge's cost a little: the log ranks, it
proposes nothing. Where it runs (the main process, or the semantic worker,
which holds the vectors) is decided by measuring the first stage on your
workspace.

### The answer

A page, as a search node's results are (rule §10: every stop an
`OutlineItem`): each result a group, "Trail 1 · 4 stops · all explicit", its
stops as rows, and between two rows the hop's label as a decoration, the
meaning hops drawn apart (dashed, with their score). Per hop, Dismiss runs
the question again without that edge. With no explicit path, the page says
so and shows the best inferred one, marked. Per result: **Keep as trail**
and **Open stop**; per question: **Save**.

### What reaches the file

- **Keep as trail** makes a trail node (TR1) on today's day, as Keep does
  for a walk: its stops as clones, in order, so References shows the
  junctions as for any trail. The hop labels are not stored: a stop is a
  clone of the node, and a note or text on it would be the node's own. The
  trail's page shows each hop's reason as it reads now (question 5).
- **Save** writes the question as a block (question 3): from, to and the
  parameters in its drawer, read again on open, saying when its answer
  changed since the last view.

### Stages

- **TQ0, the audit** (no change): the walk log's readers, what the
  passive surfaces share with Recent and Keep, the graph service's edges,
  and how the worker exposes the vectors. Measured: the edge count on your
  workspace, and a first search's time.
- **TQ1, explicit paths**: shared types, the edge reader, the search, the
  costs, hubs, diversity, determinism, IPC, Connect… and the page. Tests.
- **TQ2, meaning hops**: top-k neighbours from the vectors (RB1's parent
  vectors, so after RB1), the threshold, the marking, "no explicit path".
  The evaluation script.
- **TQ3, keeping**: Keep as trail, Save and its re-run, Dismiss; and the
  passive surfaces as you decide (question 2), their code gone with them.
- Later, per your answers: the concept for Y and the bridging blocks
  (question 6); the logic layer (question 4).

### The evaluation

Path quality is judged by reading: `scripts/trail-eval.ts` runs a list of
(X, Y) pairs you choose on your workspace and prints each result's hops,
kinds and costs, side by side for a few parameter sets. You pick the set
that reads best; it becomes the default. Your test workspaces are no
evidence for this (your word): the pairs come from your real notes.

## Motion

The page's groups fold on the disclosure's tween (motion rule 2); a result
arriving fades in as rows do; Dismiss takes the result out with the row
exit and the new answer comes in the same way. Nothing new.

## Tests

The brief's list, kept: hubs never intermediate; the degree penalty
choosing a specific connector over a busy one; results differing in more
than one hop; no path and "no explicit path", X equal to Y, disconnected
nodes; cycles and the hop cap; the same question giving the same answer; a
kept trail unchanged when the graph changes; a field value's label from
each end. And the logic layer's truth-table test, if it comes.

## Questions before code

1. **Typed relations**: fields, as decided on 2026-10-05 (recommended), or
   the brief's `#relation` definitions with `:REL+:` lines.
2. **The day's Walks and Came by**: removed as the brief says, kept as
   they are, or kept until trail queries have been used for a while.
3. **A saved question** is a search node whose query is a connection
   (recommended: one way to save a view, and its answer re-runs as a
   search's does), or a trail node holding the question.
4. **The logic layer**: parked (recommended), or planned after the typed
   relations ship.
5. **A kept trail's hop labels**: read live on the trail's page
   (recommended), or written into the file as text beside each stop, which
   makes each stop a block of its own and no longer a clone.
6. **The concept for Y and the bridging blocks**: a stage of this plan, or
   later.
7. **The phase**: phase 1, after RB1, or a later phase.
8. **Days**: never a stop (the brief), or a weak hop "the same day".
