# Aleph Roadmap

The program-level plan: the phases ahead, in what order, and why. It
complements `spec.md` (the *what*) and the backlog, the issues of
`macedotavares/aleph-backlog` since 2026-12-02 (every bug, idea and queued
item; the user writes in the Inbox under 🔘 Aleph › ✅ Tasks, in Aleph). This file
holds no item lists. Shipped write-ups are archived verbatim in
[`archive/roadmap-shipped.md`](./archive/roadmap-shipped.md).

## Aims

In the author's words, 2026-10-25:

> I wanted Aleph to be closer to what Vannevar Bush and Ted Nelson
> envisioned than any other tool-for-thought (namely Notion, Obsidian,
> Logseq, Tana… or the www for that matter). And i want it open, federated
> and free. Ward Cunningham and Dave Winer are also big influences as you
> can imagine.

## Dependable ideas

The author's brief of 2026-10-19, "Feature Brief: Dependable Ideas", kept
in the workspace beside its backlog item (`assets/dependency-brief.md`).
Its idea: a block you can depend on. Aleph knows what a block rests on, where
it came from, and whether anything it rests on has changed since you last
looked, as code knows its dependencies. Its rules: a dependency is derived
from the links and clones already there, and nobody declares one; the payoff shows
without being asked for; and it earns its place on material from outside
your own head (clippings, imports, other people's blocks, text an AI app
wrote). Its test: if its first three steps don't help one person on their
own graph, the network steps wait.

Each of its steps, mapped onto the phases (2026-11-14):

| Brief | What it asks | Phase | State |
|---|---|---|---|
| 1. Derived dependencies | What a block rests on and what rests on it, with no setup | 1 | Built in part. Links, clones and field values are edges in the index; References lists what names a node; the search criteria Links to and Linked from list either way; TQ's edge reader (`services/trail-graph.ts`) walks link, clone, field and parent edges. New: a "rests on" list beside References, and the transitive query (everything X rests on). |
| 2. Where a block came from | An origin on every block that wasn't typed in Aleph, kept in its drawer, and a search over it | 1 | Planned: F6, `:ORIGIN:`, with the MCP and the API (the author's answers of 2026-11-14). An MCP app's writes carry the app's name; AI inside Aleph stays out, so no provider stamps one. A PDF clipping names its source already (`:NOTER_DOCUMENT:`); Keep page (planned) names its page's address. |
| 3. Passive staleness | A quiet mark on a block when something it rests on changed since you looked, a "reviewed" mark that clears it, a search node listing them | 1 | New. Its history is there: H1 and H2 keep every version of a node. Where "reviewed" lives in the file, and what change counts, are the brief's open questions 2 and 3. |
| 4. Pinned and watched embeds | An embed frozen at a version, or live with a mark when its source changes | 3 | Planned: F1. Locally, a copy that remembers its source (Outliner, with F1 and F3). Its prerequisite, versioning, is built (H1, H2). |
| 5. The network | Who builds on a published block; forks that track their source; pinned and watched embeds of other people's blocks | 3 and 5 | Planned: F2 (phase 5, Decide first), F3 and F1 (phase 3, Open decisions); remote addresses with N5. |

What it leaves as it is: Related blocks stays a signal of its own
(similarity, RB); typed relations are fields (decided 2026-10-05), so a
field value naming a node is an edge of its own kind, which the Graph's
field lines draw (planned); trails read the same edges (TQ). Its principles
are Aleph's already: the files are the source of truth, and nothing outside
the user's hand changes a block unasked (rule §11). The new rows join no
queue; each becomes a backlog item when the author takes it.

## The plan

Set 2026-09-29. Five phases, in this order:

1. **Local single player.** The desktop app, polished to the standard of an
   Apple Design Award winner, with the features that complete it for one
   person.
2. **A mobile companion.** A slim iPhone app that reads the whole graph and
   adds to it through today's day node.
3. **Publishing, and the first public release.**
4. **Multiplayer.**
5. **The Aleph Federation Network.**

Decided with the plan (2026-09-29):

- Phase 1 ends when the app meets the bar in the author's own daily use.
  Nothing ships to anyone else in it. Amended 2026-10-12, at the author's
  word: a friend tests a private build, to suggest features and catch bugs.
  It is ad-hoc signed and sent by hand as a disk image; Developer ID,
  notarization and auto-update stay in R1.
- The first public release comes with publishing, in phase 3, so the first
  build other people see already has the network half. Signing,
  notarization, auto-update and onboarding move there.
  Amended 2026-11-21, at the author's word: the project's website goes
  public early, as a project page, and the code goes public on GitHub with
  it, to read and to build. Its "how to try Aleph" points at the first
  public release, which keeps the signed downloads, notarization and
  TestFlight; testers come by invitation until then, as the friend's build
  does. The site is planned in `plans/website.md` from the author's brief
  (the Website initiative in the workspace, its text and images in its CMS
  node). The code's history is scanned for secrets before it goes public.
- "Apple Design Award grade" names the quality bar. There is no plan to
  enter, so distribution stays a direct download with Developer ID signing,
  outside the App Store's sandbox.
- Phase 1 takes four features beside the polish: tag inheritance,
  tag-driven tasks, export, and semantic search. A fifth, the table view in
  search nodes, was parked the same day.
- The phone reads the whole graph, read-only. Its inbox is today's day node.
- The phone never writes the org file. Its captures go to a separate file in
  the same synced folder, and the desktop files them.
- The phone app is native SwiftUI.
- Generative AI is parked. No phase plans it, and the spec keeps §16 as
  undecided.

## Where things stand (2026-09-30)

| Phase | State |
|---|---|
| **1 — Local single player** | Under way. The outliner (former Part 3) is complete. Interaction polish: U2's quick wins and U3a's one-commit structural edits shipped 2026-09-29 (with the breathing caret, the visual bell and the hoist morph before them). T7, tag inheritance, T9, tag-driven tasks, and P1, the index kept between launches, shipped 2026-09-30, and semantic search (S1–S4) 2026-09-30 to 2026-10-04. P2, saves that write what changed, and P3, tag changes without a row per block, shipped 2026-10-05, and U3b, rows that arrive and leave, undo that marks what it changed, views that cross-fade and collapse at once, the same day, C1, typography as one set of role tokens with IBM Plex Mono for code, after it, U3c, the drawn caret, after that, and C2, inline code, last that day. C3, code blocks, shipped 2026-10-06. Trails (TR1–TR3) joined the queue 2026-10-07, before the exit, which is a judgement of feel, and TR1, the trail node, TR2, recording walks, and TR3, Came by and Keep, shipped the same day. TQ0 removed them on 2026-10-19, keeping the log as the activity log, before the new trail (TQ), and TQ1, its explicit paths and Connect…, shipped the same day, and TQ2, its meaning hops, on 2026-10-20, and TQ3, the trail node and Keep, the same day. TQ4, Y found by meaning in Connect…'s picker, shipped the same day; the blocks between X and Y are parked. TQ5, the answer in a helper pane as the trail's own rows, joined and shipped the same day at the author's word, and ended TQ. History (H1, H2) joined the queue 2026-10-08, picked by the author: versioning from Unscheduled; F7's time travel (H3) was parked the same night. H1, the history store, and H2, a node's history, shipped the same day, which ends the queue again. A decision round on 2026-10-08 and 09 settled every `[ASK FIRST]` and `[QUESTION]` item in `TASKS.md`, and a new queue followed, Datetime first: DT1 to VZ2. VZ2, the continuous calendar, the last of it, shipped 2026-10-16, which ends the queue again; the exit is the author's call on feel. LR1, live reload, shipped 2026-10-19, first of the stages that joined after, and RB1, related blocks, the same day, ahead of VZ3, whose attempt stopped on a finding for the author. X1, export, waits for phase 3 with import, and T8, the table view, stays parked. The efficiency audit, EA1 and EA2, measured every gesture up to 100,000 blocks on 2026-10-21; its refactor, EA3 to EA15, planned 2026-10-22, goes ahead of everything else, and EA3, nothing for nothing, shipped the same day, EA4, the Trash from the index, on 2026-10-23, and EA5, statements that read what they need, the same day, and EA6, every write says what it changed, on 2026-10-24, and EA7, the CRDT measured, on 2026-10-25: Loro in buckets, at the author's word. P4, every row gesture painted at its key, shipped 2026-10-26, between EA7 and EA8, and EA8, search kept current, the same day, and EA9, the semantic index by change, the same day. P5, search nodes kept by change, joined the queue at the author's word between EA9 and EA10, and shipped the same day. EA10, long lists by window, shipped 2026-10-27. S5, one search, joined the queue at the author's word between EA10 and EA11, and shipped the same day. EA11, a reload that takes what changed, shipped 2026-10-28, a new build keeping the index by a load version, and the rebuild it calls for behind the window, at the author's word. EA12, the folder of org files, shipped in four parts from 2026-10-29 to 2026-11-04, by month at the author's word. EA13, devices in sync through the CRDT, shipped in four parts from 2026-11-05 to 2026-11-08, through the iCloud folder at the author's word. EA14, the Graph at a million, shipped in four parts from 2026-11-09 to 2026-11-13, the local graph last. EA15a measured every gesture at up to 502,574 blocks on 2026-11-14: every row gesture answers in its first commit, and the main process's hold after it misses a quarter second in eight findings (E28 to E35, with E21 and E22); a million blocks didn't open, the main process and its threads sharing one heap of about 4 GB (E28). EA15b fixes them first, at the author's word; parts 1a to 1c, the save by heading with its bytes off the main process, landed 2026-11-14. Part 8 — the first open, a second computer's join and a large take in a utility process (E28, E29, E21) — moved ahead of parts 1d to 7 on 2026-11-15, at the author's word, for two reasons: every other fix is confirmed at a million blocks, which can't open until part 8 lands, and part 8's process takes the idle check, so part 1d is built once, there. Part 8 was built the same day, the idle check (1d) with it: the jobs process builds, joins, imports large takes and renders the check, the window answers throughout behind a new opening state, and at 100k a join's hold of the main process fell from 36 s to 152 ms against the 129 ms the app's own start holds. Formulas (FX1 to FX5) joined on 2026-12-01 at the author's word, from the programmability discussion: after EA15, FX1 beside it, ahead of phase 3's N1 to N3 and phase 4's shared node. FX1, the formula language, shipped the same day, beside EA15. The finish-line run at a million (2026-12-03 and 04) measured 59 gestures, 43 within the quarter-second bounds, 4 waits and 12 misses filed as E111 to E120, and EA15 shipped 2026-12-04 at the author's word, the misses left for after. FX2, formula rows, shipped 2026-12-09 (version 0.1.71). FX3, picking and pointing, shipped 2026-12-10 (version 0.1.72). FX4, formulas in properties, shipped 2026-12-11 (version 0.1.73), and FX5, formulas in a sentence, the same day (version 0.1.74), which completes FX. |
| **2 — Mobile companion** | Started 2026-10-20 at the author's word, ahead of VZ3 and phase 1's exit. Every Decide first question answered (the last on 2026-10-14). V2, the self-contained workspace, its first stage, shipped the same day, and M2, the desktop half, on 2026-10-21, ahead of M1's phone half. M1, the spike, M3, read, and M4, capture, shipped together on 2026-10-21 at the author's word (read and capture in five hours), and showoff moved into iCloud Drive the same evening, which ended V2. M5, search, was next; on 2026-10-22 it folded into M6, the phone a peer of the CRDT, which with M7, editing on the phone, follows the efficiency refactor. On 2026-11-19, at the author's word, the phone's keyword search and its day stepping go ahead of EA15b part 2, built over the snapshot; M6 moves the search onto its store. |
| **3 — Publishing and release** | Not started. Skeleton from the former Part 2. |
| **4 — Multiplayer** | Not planned. Decide-first list; its CRDT (Loro, in buckets of block ids since EA7's measure of 2026-10-25) and sync between your own devices answered 2026-10-22, built in phase 1's EA13. |
| **5 — Federation** | Not planned. Decide-first list only. |
| **Ledgers** | [`architecture-audit.md`](./architecture-audit.md): R4, R6, R12 open; R9 found shipped. [`design-system.md`](./design-system.md): D8 open; D10 decided 2026-10-09, to do. [`efficiency-audit.md`](./efficiency-audit.md): E1 to E14 open, their fixes the EA stages. All three run alongside phase 1. |

The Parts this roadmap used until 2026-09-29 are mapped to phases under
[Former Parts](#former-parts).

When the user asks "what's next?", the answer is the first unchecked item
under **Next Up** (the pinned issue of `macedotavares/aleph-backlog`), unless they name something else. Next up
follows phase 1's queue below. Check the audit and design-system ledgers
alongside it.

Each stage ships as its own PR with a planning pass first. **Don't batch
stages.**

### Standing invariants

Two promises hold in every phase.

**The same block shows the same affordances on every surface that renders
it.** This has been broken five separate times and found five times, each
time by screenshot; no test caught one. The five: `TagsSection`, `TagView`,
the hoisted title, the value cell's context menu, and a tagged block's
properties pane (which rendered a definition's `Options` container while
hiding its settings rows). Two mechanisms now hold it:
- `packages/desktop/e2e/row-consistency.spec.ts` drives the packaged
  app and asserts a property definition offers the same settings under
  the Properties anchor, hoisted, in a block's properties pane, and
  inside a tag's `Fields` container.
- `listingRow({ editors })` takes the decision as a REQUIRED argument,
  so the compiler asks at every call site. A test only covers the
  surfaces someone remembered; this reaches the one nobody thought of,
  which is always the one that breaks.

When adding a surface that renders blocks, add its case to that spec. That
is the cheapest place to keep this promise. Phase 2's SwiftUI outline is
the first renderer outside that reach, so it gets its own checklist (M3).

**No production path loses data.** Set 2026-09-22, when the Electron port
retired byte-for-byte parity with the Rust. Earlier versions of the org file
carry no weight: a one-way format transition that drops something is
acceptable. A path that can drop something during normal use is a bug. Guard
each one with a test as it is found. `org-sync/tag-schema-roundtrip.test.ts`
is the pattern: four properties covering loader, serializer, a second pass,
and a dangling reference. Phases 2 and 4 put a second writer near the org
file for the first time, and this is the rule they answer to.

---

## Phase 1 — Local single player

**Goal.** The best tool for thought one person has used: every interaction
at the level of Things, iA Writer and the Mac's own apps, and the
single-player feature set complete.

**Exit.** When the Phase 1 exit milestone is closed and two weeks of daily
use have added nothing that loses what you made or breaks a daily gesture
(since 2026-12-13, at the author's word, `docs/plans/phase-1-exit.md`). The
milestone holds the items of five tests: nothing you made is lost, changed
or misplaced; the gestures used every day work; the budgets pass at 100,000
blocks; the full suites pass on main; two weeks of daily use add nothing to
the first two. A new item joins it only if it fails the first or the second.
A million blocks stays the target, measured between stages, outside the
exit. The exit runs beside phase 3's N1 to N3: the server's work goes ahead
in the cloud while the Mac works the exit. No release happens in this
phase; that is phase 3's.

**Scope.**
- Interaction polish: the rest of U1's plan
  ([`plans/ui-polish.md`](./plans/ui-polish.md)).
- The index at scale (P1–P3).
- Four features: tag inheritance (T7), tag-driven tasks (T9), export (X1,
  deferred 2026-09-30, and moved to phase 3 with import on 2026-10-08),
  semantic search (S1–S4). The table view in search nodes (T8) is parked.
- Trails (TR1–TR3), picked by the author 2026-10-07: F5 from
  [Beyond the other tools](#beyond-the-other-tools-2026-10-05).
- History (H1, H2), picked by the author 2026-10-08: versioning from
  [Unscheduled](#unscheduled) ([`plans/history.md`](./plans/history.md)).
  H3, F7's time travel, parked the same night.
- The decision round of 2026-10-08 and 09, on every `[ASK FIRST]` and
  `[QUESTION]` item in `TASKS.md`: Datetime (DT1–DT3), inline emphasis
  (E1), the command palette and custom shortcuts (K1, K2), the Trash view
  (TV1), the sticky trail (ST1), sort, filter and group (V1), the fields
  stage (FD), figures, PDF annotation and web embeds (MD1–MD3), tabs, quick
  capture and split view (W1–W3), text settings (E2), and virtualization
  with the calendar's continuous scrolling (VZ1, VZ2). The answers are under
  each entry in `TASKS.md`.
- Related blocks (RB1, RB2 if its evaluation asks), from the author's
  feature specification of 2026-10-16
  ([`plans/related-blocks.md`](./plans/related-blocks.md)).
- The ledgers, [`architecture-audit.md`](./architecture-audit.md) and
  [`design-system.md`](./design-system.md), and A8 from the Electron port.
- The open backlog. Its bugs and improvements belong to this
  phase. A `[FEATURE]` there joins when the author picks it.

Tabs and the command palette joined on 2026-10-08 (W1, K1). Formulas
joined on 2026-12-01, from the programmability discussion: FX1 to FX5
([below](#fx--formulas)), after EA15, FX1 beside it; all five shipped by
2026-12-11.

### Queue

```
U2 ✅ → U3a ✅ → T7 ✅ → T9 ✅ → P1 ✅ → S1 ✅ → S2 ✅ → S3 ✅ → S4 ✅ → P2 ✅ → P3 ✅ → U3b ✅ → C1 ✅ → U3c ✅ → C2 ✅ → C3 ✅ → TR1 ✅ → TR2 ✅ → TR3 ✅ → H1 ✅ → H2 ✅
→ DT1 ✅ → DT2 ✅ → DT3 ✅ → E1 ✅ → K1 ✅ → K2 ✅ → TV1 ✅ → ST1 ✅ → V1 ✅ → FD ✅ → MD1 ✅ → MD2 ✅ → MD3 ✅
→ W1 ✅ → W2 ✅ → W3 ✅ → E2 ✅ → VZ1 ✅ → VZ2 ✅
→ LR1 ✅ → RB1 ✅ (→ RB2, only if RB1's evaluation asks for it)
→ TQ0 ✅ → TQ1 ✅ → TQ2 ✅ → TQ3 ✅ → TQ4 ✅ → TQ5 ✅
→ EA1 ✅ → EA2 ✅ → EA3 ✅ → EA4 ✅ → EA5 ✅ → EA6 ✅ → EA7 ✅ → P4 ✅ → EA8 ✅ → EA9 ✅ → P5 ✅ → EA10 ✅ → S5 ✅ → EA11 ✅ → EA12 ✅ → EA13 ✅ → EA14 ✅ → EA15 ✅ (FX1 ✅ beside it)
→ FX2 ✅ → FX3 ✅ → FX4 ✅ → FX5 ✅
→ (phase 3's N1 to N3, then phase 4's shared node) → (phase 2's M6, M7 and M8) → VZ3

CH0 → CH1 → CH2 (beside EA15, in a worktree; after the held critical item)
→ the test audit (with CH4's mutation testing) → CH3, the codebase's cleanup
```

**EA15's ordering rules** (it never pauses; the pause after part 4b for the properties refactor)
governed the queue until EA15 shipped on 2026-12-04, and are archived with the stage
([`archive/roadmap-shipped.md`](./archive/roadmap-shipped.md#phase-1-ea15--the-budgets-and-a-run-at-a-million-blocks--shipped-2026-12-04)).

Rationale:
- **U2 first** (✅ shipped 2026-09-29; its rationale is archived).
- **U3a next** (✅ shipped 2026-09-29; its rationale is archived).
- **T7** (✅ shipped 2026-09-30; its rationale is archived).
- **T9** (✅ shipped 2026-09-30; its rationale is archived).
- **P1** (✅ shipped 2026-09-30; its rationale is archived).
- **Semantic search near the end.** S3 takes in the open global-search items
  (fuzziness, weighting, grouping), so global search is reworked once, there.
  S1 shipped 2026-09-30, on a query set written blind against
  `showoff.org`.
- **P2 and P3 after the features** (✅ shipped 2026-10-05; the rationale is
  archived).
- **U3b** (✅ shipped 2026-10-05; its rationale is archived).
- **C1** (✅ shipped 2026-10-05; its rationale is archived).
- **U3c** (✅ shipped 2026-10-05; its rationale is archived).
- **C2** (✅ shipped 2026-10-05; its rationale is archived).
- **C3** (✅ shipped 2026-10-06; its rationale is archived).
- **Trails before the exit** (✅ shipped 2026-10-07; its rationale is archived).
- **History after the queue** (✅ shipped 2026-10-08; its rationale is archived).
- **The decision round's stages** (set 2026-10-09, in the author's order).
  Each entry in `TASKS.md` holds its answers; each stage is planned first.
  - **DT1 first** (✅ DT1–DT3 shipped 2026-10-09, DT4 2026-10-14; the rationale is archived).
  - **E1 next** (✅ shipped 2026-10-09, highlight waiting; the rationale is archived).
  - **K1 before K2** (✅ both shipped 2026-10-09; the rationale is archived).
  - **TV1** (✅ shipped 2026-10-09; the rationale is archived).
  - **ST1 before VZ2** (✅ ST1 shipped 2026-10-09; the rationale is archived).
  - **V1 before FD** (✅ V1 shipped 2026-10-09; the rationale is archived).
  - **MD1 before MD2** (✅ MD1 and MD3 shipped 2026-10-09, MD2 2026-10-15;
    the rationale is archived).
  - **W1 before W2** (✅ both shipped 2026-10-09; the rationale is archived).
  - **VZ1 before VZ2** (✅ VZ1 shipped 2026-10-09, VZ2 2026-10-16; the
    rationale is archived).
- **LR1 first** (✅ shipped 2026-10-19; the rationale is archived). The
  backlog's move into the workspace followed it (✅ 2026-10-19,
  [`plans/backlog-in-aleph.md`](./plans/backlog-in-aleph.md)).
- **VZ3 before Related blocks** (added 2026-10-17): the fourth way of the
  critical item, the continuous calendar slowing to a crawl with several
  levels open (`TASKS.md`), at the author's word: window the rows inside a
  day, a stage of its own, planned first
  ([`plans/virtualization.md`](./plans/virtualization.md), VZ3). A critical
  bug comes before the queue.
  Moved after TQ4 on 2026-10-19, at the author's word: the critical item
  closed with VZ2 (scroll frames at 17 ms), and the attempt that night
  stopped on a scroll that jumps to the top, kept on the branch
  `vz3-nested-windows`. The expansion guard goes ahead of it, its
  threshold measured on today's build and again once VZ3 lands.
- **Related blocks after the queue** (✅ RB1 shipped 2026-10-19, ahead of
  VZ3, whose attempt that night stopped on a finding for the author and
  which RB1 doesn't stand on; the rationale is archived). RB2 waits on
  RB1's evaluation (RB, below).
- **Trails, again, after Related blocks** (added 2026-10-18, at the
  author's word): TQ0 removes TR1 to TR3 before anything new is built, and
  TQ2's meaning hops read RB1's vectors, parents' included, so RB1 goes
  first (TQ, below). TQ0 and TQ1 shipped 2026-10-19, TQ2 to TQ4
  2026-10-20. TQ5, the answer in a helper pane, joined the same day at
  the author's word, after using Connect…: it goes before VZ3, since it
  reworks what TQ1 and TQ3 built while they are fresh (✅ shipped
  2026-10-20).
- **The efficiency refactor ahead of everything else** (added
  2026-10-22): EA3 to EA15 ([EA](#ea--a-million-blocks)), at the author's
  word of 2026-10-21, the refactor of whatever the audit shows is needed
  once it is planned. Phase 2's M6 and M7 follow it, by the author's answer
  of 2026-10-22, and VZ3 waits for them, as it waited for M1 to M4
  (Claude's reading of those answers, 2026-10-22); EA10 reworks the
  visible-rows model VZ3 stands on.
- **CH, code health, beside EA15** (added 2026-11-30, at the author's ask:
  "every guardrail possible to deterministically avoid" the shortcomings of
  AI-written code). It follows the held critical item
  (`plans/blocks-gone-for-good.md`) and runs beside EA15 in its own worktree,
  since CH0 to CH2 add tools and change no behaviour; its checks wait for the
  measuring lock like a build. Reason for the place: the repo has no lint, no
  hook and no gate (310,000 lines, five files over 3,000 lines), and every
  stage built after it is cheaper and safer under the gates. CH3, the cleanup, waits for
  the test audit, and its passes wait where they touch what EA15 changes (the writer, saves,
  loads, reloads, the trash file, migrations, the document between devices).
  The two audit items filed 2026-11-22 (the test suite's, the codebase's
  cleanup) are CH4 and CH3, where the user queued them. [CH](#ch--code-health).
- **P4 between EA7 and EA8** (✅ shipped 2026-10-26; its rationale is archived).
- **P5 between EA9 and EA10** (✅ shipped 2026-10-26; its rationale is archived).
- **S5 between EA10 and EA11** (✅ shipped 2026-10-27; its rationale is archived).
- **FX after EA15, FX1 beside it, ahead of N1 to N3** (✅ FX1 to FX5 shipped by 2026-12-11; its rationale is archived).

**Alongside, at any point:** the ledgers, A8, and the backlog. Two orders
hold there. R4 (pinned nodes through `OutlineItem`) comes before dragging
pinned nodes. Live drag and drop stands on virtualization's foundation
(VZ1, shipped 2026-10-09: the dragged rows pinned, the drop targets from
the model), and can start.

**Migration discipline** (from the former Part 1). CLAUDE.md rule §6 wants
one file per migration. T7 split `electron/main/db/migrations.ts` into
`db/migrations/vNN.ts` on 2026-09-30, each body unchanged; a new migration is
a new file there, called at the end of `db/migrations/index.ts`.

### U — Interaction polish

From the author's design brief of 2026-09-27. U1, the plan, is
[`plans/ui-polish.md`](./plans/ui-polish.md): an inventory measured in the
running app, a motion language, the caret, the technical approach, and a
prioritised list. The motion language moved into `design-system.md`
(Token layers, Motion) with U2, on 2026-09-29.

Shipped from the plan on 2026-09-28: the breathing caret in the accent colour
(U2 item 1, design-system D24), the visual bell (U2 item 6, D25), and the
hoist morph (U3 item 1), rebuilt as a FLIP from an origin recorded before
anything moves.

| Stage | What | Size | Status |
|---|---|---|---|
| U1 | The plan | S | ✅ written 2026-09-28 |
| U2 | The quick wins left: hygiene (literal durations onto the tokens, the row-hover fades instant), springs for row travel, overlay exits and their origin, the task tick | S–M | ✅ shipped 2026-09-29 |
| U3a | One-commit structural edits (the plan's deeper item 2) | M | ✅ shipped 2026-09-29 |
| U3b | Row entrances and exits, undo shows what it changed, view-level transitions, collapse without the wait (deeper items 3, 5, 6, 7) | M–L | ✅ shipped 2026-10-05 |
| U3c | The drawn caret: 3 px, rounded ends, one component for text and pills (the polish plan's question 5, option B) | M | ✅ shipped 2026-10-05 |
| — | Live drag and drop (deeper item 4) | L | with virtualization (Parked) |

U1's questions, as of 2026-10-05:
1. Where the pass goes: **answered**, phase 1.
2. Collapse without the wait: **answered** 2026-10-05, (b): a click collapses
   at once, and a second click hoists and puts the row back as it was.
3. Springs: **answered** 2026-09-29, zero bounce in the outline and on the
   hoist title.
4. Reduced motion keeps fades: **answered** 2026-09-29, yes, at `quick`;
   travel goes to 0.
5. The caret's shape (3 px, rounded ends): the accent and the breath shipped.
   The shape needs a drawn caret, discussed under Styling in `TASKS.md`.
   **Answered** 2026-10-05: the shape matters (B), as its own stage, U3c,
   after U3b. Shipped the same day.
6. The hoist morph's fallback: **moot**, the morph landed.

**Settled** *(2026-09-27)*: what an outline row's hover changes stays
instant, the reference count's brightening among it. Since 2026-09-29 the
row itself takes no hover highlight (`design-system.md` D32). Other hover
states, in the outline or anywhere else, may animate (`design-system.md`
rule 3).

### P — The index at scale (L)

Miguel's question of 2026-09-30, after T7: at hundreds of thousands of
blocks, a cost that grows with them bites. Measured the same day on
synthetic tagged workspaces ([`plans/t7-tag-inheritance.md`](./plans/t7-tag-inheritance.md),
Scale): the load was quadratic (20,000 blocks took 54.5 s) and T7's reads
rebuilt the tag graph each time. Both were fixed that day, and
`pnpm test:perf` now fails a pass that turns quadratic. Everything left is
linear:

| At 100,000 tagged blocks | Today |
|---|---|
| Open | 59 ms when the file is as Aleph wrote it (P1); about 4 s after a new build, or after an edit outside Aleph that you load (P2 asks), rebuilt into a fresh index (1.0 s at 25,000 since P3, which stores no empty field rows) |
| A save | the headings that changed, the whole file written and hashed: about 90 ms (P2; 45 ms at 50,000), where a full render takes 0.5–1 s |
| A properties read | 26 µs, the same at any size (P3) |
| Binding a field, changing Extends | one write, under a millisecond at any size (P3) |
| A Template row added | a heading on every block the tag reaches, written in bulk: 217 ms over 17,500 (P3) |
| A tag deleted | linear in its carriers: 671 ms for 7,500 (P3) |

**Goal**: such a workspace opens in about a second, and a read or a write
costs what it touches. Taken further on 2026-10-21 by EA's target, a
million blocks with every gesture a quarter of a second
([EA](#ea--a-million-blocks)).

**Stages**:
1. **P1 — The index outlives the launch** (✅ shipped 2026-09-30). One
   index per workspace, opened with no load when the file is as Aleph wrote
   it. The write-up is archived; the plan is
   [`plans/p1-index-outlives-launch.md`](./plans/p1-index-outlives-launch.md).
2. **P2 — Saves write what changed** (✅ shipped 2026-10-05). One file; a
   save renders the headings that changed, and an edit made outside Aleph
   is never loaded or written over without asking. The write-up is
   archived; the plan is
   [`plans/p2-saves-write-what-changed.md`](./plans/p2-saves-write-what-changed.md).
3. **P3 — Tag changes without a row per block** (✅ shipped 2026-10-05). A
   block's fields are read from its tags; a row is stored for a value, and a
   tag field hidden on one block is written (`:HIDDEN:`). The write-up is
   archived; the plan is
   [`plans/p3-tag-changes-without-a-row-per-block.md`](./plans/p3-tag-changes-without-a-row-per-block.md).

Virtualizing the outline (VZ1, ✅ shipped 2026-10-09,
[`plans/virtualization.md`](./plans/virtualization.md)) is the renderer's
half, for a Library of that size: a page of 5,000 rows opens in 157 ms on
22 MB of heap.

**Decide first**:
- The file at that size, 25 MB and more: one `.org` file, or one per
  top-level node or per year. Emacs, git and sync services all feel it.
  **Answered 2026-10-05: one file.** P2's plan is
  [`plans/p2-saves-write-what-changed.md`](./plans/p2-saves-write-what-changed.md).
  **Reversed 2026-10-21: a folder of `.org` files**, put again with the
  numbers at a million blocks (a file of about 390 MB, rewritten and
  uploaded at every save); built in EA12.
- P3's derived field rows, or stored rows written set-based. **Answered
  2026-10-05: derived.** A tag field hidden on one block is written
  (`:HIDDEN:`). P3's plan is
  [`plans/p3-tag-changes-without-a-row-per-block.md`](./plans/p3-tag-changes-without-a-row-per-block.md).
- Templates at that size: a Template row is a real heading on every tagged
  block, by design (live templates). **Answered 2026-10-05: keep, written
  set-based.** Keep, or copy a row onto a block when
  it is first edited there.

### EA — A million blocks

From the efficiency audit (EA1 and EA2, 2026-10-21,
[`plans/efficiency-audit.md`](./plans/efficiency-audit.md)), whose ledger
is [`efficiency-audit.md`](./efficiency-audit.md): every read and write a
gesture makes that its work doesn't need, measured at four sizes up to
100,000 blocks. The author's answers of 2026-10-21 set the target:
**1,000,000 blocks, every gesture a quarter of a second or less**; a folder
of `.org` files; the phone always current; live search by change; all of it
designed for two writers. The refactor's plan, with the author's answers of
2026-10-22 to its eight questions, is
[`plans/efficiency-refactor.md`](./plans/efficiency-refactor.md).

| Stage | What | Size | Status |
|---|---|---|---|
| EA1 | The counters and the probe | M | ✅ shipped 2026-10-21 |
| EA2 | The measure, and the ledger | M | ✅ shipped 2026-10-21 |
| EA3 | Nothing for nothing: no-op writes, the Graph at rest, History off the event loop, the probe's gaps | S–M | ✅ shipped 2026-10-22 |
| EA4 | The Trash from the index, its rows in `.aleph/trash.org` | M | ✅ shipped 2026-10-23 |
| EA5 | Statements that read what they need: links kept on write, liveness per id, search from an index | L | ✅ shipped 2026-10-23 |
| EA6 | Every write says what it changed: change sets, narrowed refreshes, one read per list | L | ✅ shipped 2026-10-24 |
| EA7 | The CRDT, measured: Loro at a million blocks on the Mac and the iPhone | M | ✅ shipped 2026-10-25 |
| EA8 | Search kept current; a tag's carriers and a block's places kept on write | L | ✅ shipped 2026-10-26 |
| EA9 | The semantic index by change, int8 vectors, the GPU measured | M–L | ✅ shipped 2026-10-26 |
| EA10 | Long lists by window | M–L | ✅ shipped 2026-10-27 |
| EA11 | A reload that takes what changed; a new build keeps the index | L | ✅ shipped 2026-10-28 |
| EA12 | The folder of org files, the drawer trimmed | XL | ✅ shipped 2026-11-04 (EA12a and EA12b 2026-10-29, EA12c and EA12d 2026-11-04) |
| EA13 | Devices in sync through the CRDT, a second Mac included | XL | ✅ shipped 2026-11-08 (EA13a and EA13b 2026-11-05, EA13c 2026-11-06, EA13d 2026-11-08) |
| EA14 | The whole Graph at a million, never blocking; the local graph an option (revised 2026-11-08) | XL | ✅ shipped 2026-11-13 (EA14b 2026-11-09, EA14c 2026-11-09 to 11, EA14d 2026-11-11 to 13, EA14e 2026-11-13) |
| EA15 | The budgets, and a run at a million blocks; the misses at a million fixed first (decided 2026-11-13); part 8, the large jobs in a process of their own, ahead of parts 1d to 7 (2026-11-15) | L–XL | ✅ shipped 2026-12-04 (EA15a measured 2026-11-14, EA15b to EA15d built by 2026-12-04, the finish-line run at a million 2026-12-03 and 04) |

**Decided 2026-10-22** (the plan's Decide first): the Trash's rows in
`.aleph/trash.org`; a CRDT holds the truth between devices now, Loro
pending EA7's measure, the org files its projection; the phone edits in
phase 2 through its own log, as a full peer holding the document (M6, M7);
semantic vectors as int8, a GPU path measured; Org kept; the drawer
trimmed, `:UPDATED:` only when it differs and `:CREATED:` carried by the
UUIDv7 ids of new rows (**reversed 2026-11-20**: `:CREATED:` on every
heading again, for the rule that the file outlives the app; built
2026-11-21); the Graph opens on a neighbourhood, which brings
the local graph back (**revised 2026-11-08**: the whole graph at every
size, never blocking, the local graph an option you choose). Put in their stages: the document's shape (EA7), when
a new build rebuilds (EA11), what one file holds (EA12), and vectors shared
between Macs (EA9, which left them to EA13 at the author's word of
2026-10-26).

**Measured 2026-10-25** (EA7, `plans/ea7-the-crdt-measured.md`): no CRDT
document holding the whole workspace fits at a million blocks. Loro held 1
to 2.4 GB in every shape, and its WASM build ran out of its 4 GB; Automerge
3 held twice Loro's memory. Your answer the same day: Loro, in buckets,
about a thousand documents each holding the blocks whose ids fall in it and
their child lists, a device loading the buckets it writes or receives.
Measured the same day on the Mac at 256, 1,024 and 4,096 buckets: at 4,096
every write meets its 10 ms cold, a heavy day's writer holds 49 MB, two
devices with crossed writes converge, and another device takes a folded day
in 1.06 s; on the iPhone 15 Pro a new device reads the million in 16.7 s at
a peak of 12.5 MB. 4,096 recommended, and EA13's plan is begun
(`plans/ea13-devices-in-sync.md`). EA7 shipped 2026-10-25.

**Built 2026-10-26** (EA8, `plans/ea8-search-kept-current.md`, whole runs on
a worker thread at the author's word): every search node's results kept and
re-tested by what each write changed, the nodes whose results changed named
in the change set, a tag's carriers and a block's places kept. The phone's
snapshot runs its searches after a pause in 2.4 to 3.1 s at 100k where it
took 162 to 265 s, and a write reads no search node on screen that it
didn't change. EA8 shipped 2026-10-26.

**Built 2026-10-26** (EA9, `plans/ea9-semantic-index-by-change.md`, its
three questions answered as recommended): the semantic pass takes what
each change set names, once the saves settle, and reads by id the
documents it reaches; a whole pass only for a new store or model, an
index built again or a crash, in slices resumed across launches; the
vectors int8, searched exactly by a WASM SIMD kernel and re-ranked from
float16; the first build in macOS's background band, lifted while you're
away; Related and the clauses by meaning named by the pass that changed
them. A save costs the index one document at every size, 0.10 s of CPU at
100k where 3.07 s; the first build of 100k blocks 12 min lifted. The GPU
was measured and left aside (the same speed, the GPU held at 99%), Core ML
out of reach through onnxruntime, vectors between Macs left to EA13. EA9
shipped 2026-10-26.

**Built 2026-10-27** (EA10, `plans/ea10-long-lists-by-window.md`, its two
questions answered as recommended: a long sorted list keeps its order, each
write moving the rows it changed; a long list inside a row 500 rows at a
time until VZ3): a list past 500 rows is read by window, every row of a
window with its facts, the scroll reading the rows it reaches; a tag's
rows, References, the named sections and the Trash scroll through every
entry at a page's foot; a list past 32,764 rows opens. At 100k the Library
reads 4,047 rows where 94,573 and sends the window 466 KB where 18.8 MB,
and shows in 0.59 s where 0.85 s; a tag's page draws the rows on screen,
2,685 components where 11,739. Its probe found each window of a tag's rows
building every carrier, fixed after it. What still grows: a long sorted
list's first sort, on the search thread, about 0.4 s at a million blocks
by a time and 1.4 s by text. EA10 shipped 2026-10-27.

**Built 2026-10-28** (EA11, `plans/ea11-a-reload-that-takes-what-changed.md`,
its question answered as recommended: a load version, and the rebuild it
calls for behind the window): an edit from outside is taken by heading,
the text the index holds and the file read by the load's own walks and
compared, only what reads differently written, with the repair passes over
what it touched, and the windows reading what its change set names; a file
changed while Aleph was closed opens so too. A one-word edit shows in the
window 2.24 s after the write at 50k where it took 17.9 s, in 2,407
statements where 632,177; the two texts are still read whole in
JavaScript, about 80 ms a megabyte, until EA12's files. A new build keeps
the index while the load's version holds, and a new load's rebuild runs on
a worker while the kept index serves. Found on the way: a trashed tagged
row's template copies were made again at every load. EA11 shipped
2026-10-28.

**Built 2026-10-28 to 2026-11-04** (EA12, `plans/ea12-the-folder-of-org-files.md`,
by month at the author's word after its measurements, in four parts): the
workspace is a folder of org files, `home.org`, `tags.org`,
`properties.org` and `favorites.org`, a file per month of days in
`calendar/` and of the Library's pages by their making in `library/`
(EA12a); the writer keeps no model of the workspace, renders each file
its writes reach from the index, and keeps the last four (EA12b); a new
block's id holds its time, the drawer writes the times the id doesn't,
and the Calendar, the Library and a year write a file only when it says
something (EA12c); History's copy in the folder is a bundle a month, and
the Emacs companion shows a row's creation from its id (EA12d). A typed
word writes 43 KB at every size where it wrote the whole file, 19 MB at
50k; a save to a day's file takes 9 to 38 ms at every size; the main
process's heap at 50k fell from 168 to 39 MB; a History write sends a
month's versions, 1.6 MB in showoff where 45.3 MB. Showoff was converted
at each part's end. Found on the way: a launch in another time zone moved
the files' times, fixed the same day by the workspace's home zone. EA12
shipped 2026-11-04.

**Built 2026-11-05 to 2026-11-08** (EA13, `plans/ea13-devices-in-sync.md`,
through the iCloud folder at the author's word, in four parts): each
Mac keeps the workspace's document, Loro in 4,096 buckets, in app data,
its own log and the base in the folder's `.aleph/`, a month's and a day's
id from their date (EA13a); another device's writes reach the index from
its log, the repairs and the upkeep a merge leaves, a text changed on two
devices keeping the later with the other beside it, and the computer in
use writes the files (EA13b); settings, graph positions and image widths
between your devices, one History, a computer new to the workspace
joining the document, a Devices group in Settings › Workspace (EA13c); the
live check over iCloud, the load made whole against the document, and a
new computer reading only what the logs changed past the base when the
files say they hold it (EA13d). A typed word's document work is 0.5 ms at
100k; a new computer joins in 3.5 s at 100k past the base, 17 s reading
every block, where 40 s on 2026-11-06. Found on the way: a quit that left
Aleph running since M2, operations a fold lost, records the translator
compared with a stale picture of the document, and three states a merge
left that a load of the files built otherwise. Another device's Reset
layout at 100k is taken in one 5.5 s pass (E21). EA13 shipped 2026-11-08.

**Built 2026-11-09 to 2026-11-13** (EA14, `plans/ea14-the-graph-at-a-million.md`,
the whole graph at every size at the author's word, in four parts): the
graph kept in the index by triggers, each change set carrying what it
changed by slot, a window's copy opened from chunks and kept by them
(EA14b); our drawing on WebGL2, the far view's links fading past a frame's
budget, labels chosen from the screen, hover read from a grid (EA14c);
cosmos.gl's layout on the GPU cut into jobs by a patch, tuned to measures,
a first layout in levels, a finish on a grid, a whole layout's places kept
by slot in 64 files (EA14d); the local graph, a focus's neighbourhood alone
to a depth of 1 to 3, a node with more than 50 links stopping the walk,
every label in once it rests (EA14e). At 100k a first layout from nothing
ends in 15 to 17 s, the window held once as the Graph opens (76 to 86 ms)
and never while it lays out; at a million the shape shows in 2.5 s, the
frames hold 16.7 ms with the slowest 5% at 18.6, and the window and the GPU
peak at 1.13 GB. The local graph's walk takes 2.2 ms around an ordinary
node at a million, 31 ms at depth 3 around the busiest. Found on the way:
the finish's collision rebuilt a quadtree at every pass and the colours
were strings on every node, both fixed; at a million a run's read-back
waits behind the GPU (E27), left open. EA14 shipped 2026-11-13.

**Measured at a million, 2026-12-03 and 04** (EA15's finish-line run, the
catalogue on 1,002,272 blocks with History's last 100 versions; the ledger's
section [EA15, the finish-line run at a million](efficiency-audit.md#ea15-the-finish-line-run-at-a-million-2026-12-03-and-04)
holds the tables). Pass 1 ran whole at main 0c48736b in 66 minutes (its first
attempt aborted out of memory in a rename's catch-up, E107, since fixed), and
pass 2's semantic build ended whole in 120.6 minutes (755.8 MB resident), so
the measuring is complete. The one step that failed was Cancel, inside the full
run (it passes alone, 3,451 ms felt). Of 59 gestures, 43 meet the quarter-second
bounds, 4 are waits (the first open 343 s felt, a second computer's join 9.1
minutes, the relaunch on the kept index 8.4 s, the undo of the tag deleted 1.2
s) and 12 miss: the typed words' first change at 572 and 664 ms, the main
process's holds in tag a row, undo and redo (1.2 to 1.4 s), a paste of 1,000
rows (865 ms), a live reload (1,040 ms), a phone capture (347 ms), the tag on the most rows
deleted (976 ms) and the second computer's three takes. The Graph passes its bounds and takes 60.7 s to its last change. The
main process's live heap peaked at 821 MB (the 1,024 MB line), the window's at
203.9 MB. The misses are E111 to E120 in the ledger and issues #1315 to #1322,
with comments on #172, #175 and #1234.

**EA15 shipped 2026-12-04**, at the author's word that the finish line governs:
the stage closes when the run is whole, and the misses against the million go
to later. Its parts were EA15a (the measure), EA15b (the fixes), EA15c (the
budgets, `pnpm test:budgets`) and EA15d (the waits: the opening card, the pill
with Cancel for a large change of your own, the quiet line for another
device's). Cancel's budget is set from the run of 2026-12-04 (`audit/budgets.json`).
The version rises to 0.1.67.

### CH — Code health

Planned 2026-11-30 in [`plans/code-health.md`](./plans/code-health.md), from a
research pass whose sources are in
[`plans/code-health-research.md`](./plans/code-health-research.md). The
author's ask: name the known pitfalls of AI-written code, assess Aleph against
them, place the work in the roadmap, and put in every guardrail that passes or
fails with no one judging. The method is a ratchet: every measure gets a
committed number, old violations are frozen, a new one fails, and a number
that rises needs a commit marked `ratchet:`. The gates run on the Mac and in
cloud sessions (git hooks and Claude Code hooks, both committed); GitHub
Actions and the outside scanners wait for the public release. One exception,
the author's word of 2026-12-03: the unit tests run in GitHub Actions on every
push to main, reporting and blocking nothing (`.github/workflows/unit.yml`,
macedotavares/aleph-backlog#1248, `testing.md`, On every push).

| Stage | What | Size | Status |
|---|---|---|---|
| CH0 | The security audit and the baseline: twelve measures per package and folder, the hotspot order, the count of files to split | M | ✅ shipped 2026-12-08 |
| CH1 | The gates: ESLint 10 with typescript-eslint strict-type-checked and Aleph's own rules, knip, dependency-cruiser, jscpd, the ratchet script, lefthook, Claude Code hooks, the packaged-app Electron check | L | ✅ shipped 2026-12-08 |
| CH2 | Tools for the next session: a repo map, `find-similar`, a README in each folder, the scoreboard at session start | S–M | ✅ shipped 2026-12-08 |
| CH3 | The burn-down: the codebase's cleanup (backlog 01a2053f-d96d-7c), its findings from CH0's baseline; security findings go as items of their own. Ends with its plan's steps 1 to 4 (below) | L | ✅ shipped 2026-12-09 (steps 1 to 4) |
| CH4 | Mutation testing, inside the test suite's audit (backlog 01a2053f-d965), as scoped 2026-11-22 | M | ✅ shipped 2026-12-09 |

CH0 to CH2 are filed in the backlog (Tests & tooling, 2026-11-30) and ship as one stage (the version, the tag and the archive move at
CH2's commit). **Decided 2026-11-30** (the plan's decisions): the gates block
a commit and a session's stop; local first; ESLint 10 and Prettier, Biome not
adopted; the Electron settings checked by a packaged-app test.

**Where CH ends** (the user's answer of 2026-12-08): when CH3's steps 1 to 4
are done, namely correctness, dead code, the duplicated helpers' last twelve
clones and the six files over 2,000 lines split
([`plans/code-health.md`](./plans/code-health.md), CH3). What is frozen then
gets no pass of its own: a commit can't raise a file's count, so it falls as
the code is worked. CH4 ends with the test audit. The same day, on
macedotavares/aleph-backlog#1434: the gates stay out of GitHub Actions until
the public release, the packaged-app spec runs at each stage's end
([`testing.md`](./testing.md), The routine), and updates are watched by
Dependabot's alerts and a check of Electron's line in `pnpm audit:deps`.

### Verification template (T and X stages)

- **Round-trip test**: edit via UI → org file matches expected text →
  reload app → SQLite rebuild from org → state preserved.
- **Search test**: at least one search-node query exercising the new
  capability.
- **References test**: where applicable, the References section reflects
  the new property values correctly.

### S — Semantic search

From a design brief written in a planning conversation, filed 2026-09-26 and
sent again unchanged on 2026-09-29 (it keys vectors by `:ID:` plus a hash,
which the codebase notes below correct). Model names, model-card details and
library APIs come from that conversation: check them against current
documentation before implementing.

#### Goal

Natural-language search over the private graph that matches on meaning. A
node reading "i'm beat. off to bed" comes back for "tired", and for
"cansado".

#### Constraints

- **No generative models.** Retrieval by embeddings only; no LLM calls.
- **Fully local.** No server and no API calls. It runs on the user's
  machine and works offline.
- **Ships inside the Electron app.** Nothing to install separately, so
  Ollama, LM Studio and similar tools are out.
- **Multilingual.** The author writes Portuguese and English, often mixed,
  and Aleph should serve as many languages as it can. Cross-lingual
  matching is expected: a Portuguese query finds an English note, and the
  reverse.
- **The iOS app.** Phase 2's SwiftUI app reuses the JS parser through
  JavaScriptCore. No platform-specific embeddings (Apple's `NLEmbedding`).
  Prefer a model available as ONNX, so iOS can run the same model through
  ONNX Runtime for iOS or a Core ML conversion.

#### Approach

**Runtime.** Transformers.js (Hugging Face) runs a quantized ONNX
sentence-embedding model inside the app, in a utility process or worker
thread, off the main and renderer threads, so indexing never freezes the
UI. In Node it uses `onnxruntime-node`, a native module: it has to be
unpacked from asar (`asarUnpack` in `electron-builder.yml`), and its arm64
build is the one Aleph needs (no Intel Macs, 2026-09-30). The fallback is
the WASM backend, slower and free of native binaries. The model ships in the
app (answered below), so search works offline from the first launch.

**Model**, chosen by the evaluation below:

- **EmbeddingGemma-300M** (onnx-community build), the recommended default.
  100+ languages, strong at multilingual and cross-lingual retrieval, made
  for on-device use; about 200 MB quantized. Matryoshka truncation keeps
  the first 256 or 128 of its 768 dimensions at a modest cost, and 256 is
  the starting point. It needs task prefixes, one for queries and another
  for documents: take the exact strings from the model card, since wrong
  ones degrade results silently. **License:** the Gemma Terms of Use, a
  custom license with a prohibited-use policy. **Out** (2026-09-30): the
  author takes only a licence that keeps Aleph free software, MIT or Apache
  2.0.
- **Picked 2026-09-30: granite-embedding-97m-multilingual-r2** (Apache
  2.0, tokenizer pruned from GPT-OSS's, Apache 2.0). The author first
  picked bekko-embedding-v1-a8m; its tokenizer turned out to be Gemma 2's
  (through mmBERT), as granite-311m's is Gemma 3's, and whether the Gemma
  terms reach a vocabulary is untested. 384 dimensions, no prefixes, CLS
  pooling; MRR 0.477 in S1. S1's numbers are in its plan.
- **multilingual-e5-small**, the first candidate until S1 (MRR 0.391). About 100 languages,
  about 120 MB quantized, MIT licensed; retrieval a step below
  EmbeddingGemma. It needs the `"query: "` and `"passage: "` prefixes. S1's
  evaluation compares it with the other MIT- and Apache-licensed models
  small enough to bundle, surveyed when S1 starts.
- Larger models (bge-m3, Qwen3-Embedding, jina-embeddings-v3) are too heavy
  to bundle.

**Keep the model swappable**: embedding sits behind a small interface, and
the model ID and dimension count are stored with the vectors. A new model
means a full background re-index.

**Storage and indexing.** A node is the unit of text, so no chunking unless
nodes get very long. Vectors live outside the org file. Only nodes whose
text changed are re-embedded; the first index builds in the background,
and partial results are usable. No vector database at first: brute-force
cosine similarity over 10k nodes at 256–384 dimensions takes milliseconds.
Past that scale, sqlite-vec or Orama's vector index.

**Hybrid search.** Embeddings miss exact terms: names, acronyms, codes,
dates. Keyword search (BM25) and semantic search run side by side, and
reciprocal rank fusion merges the two lists. Orama (pure JS) does
full-text, vector and hybrid search, and is worth evaluating as the one
dependency for both halves. No language-specific stemming, since a node's
language is unknown and nodes mix languages: `Intl.Segmenter`, built into
Electron, segments words across scripts (CJK and Thai included), and the
embeddings absorb morphology ("cansado", "cansada").

#### Notes from the codebase (Claude, 2026-09-26)

- **Key vectors by block.** Every block keeps its `:ID:` since 2026-09-29
  (`plans/row-ids-and-times.md`). This note first said to key by content,
  when plain blocks got a fresh UUID at every load. The cache key is (model
  ID, block ID), with a hash of the text to tell when it needs embedding
  again.
- **The cache must outlive the index.** A rebuild empties `blocks`,
  `placements` and the rest and fills them from the org file, after an edit
  outside Aleph or a new build. Vectors in those tables would be
  re-embedded then. Since P1 (2026-09-30) each workspace has a folder of
  its own (`workspaces/<key>/`, `electron/main/workspace-index.ts`), and the
  vectors go there as `vectors.db`, beside `index.db`, a file no rebuild
  touches.
- **The keyword half exists.** The index has an FTS5 table (`blocks_fts`),
  which offers `bm25()`. It may make Orama unnecessary for keywords; the
  catch is that FTS5's `unicode61` tokenizer doesn't segment CJK or Thai,
  so `Intl.Segmenter` would need a pre-segmented shadow column. The
  evaluation compares both.
- **A new package.** `CLAUDE.md` adds capabilities as new packages
  (`packages/embeddings`: the model interface and the worker), run by the
  main process in an Electron `utilityProcess`.
- **It overlaps open Search items**: global search's fuzziness, weighting
  and grouping, and finding text in notes (`TASKS.md`, Search), and the
  spec's semantic matching mode for search nodes (§6.7).
- **On the phone** (2026-09-29): phase 2 starts with keyword search. A
  120–200 MB model is a lot for a companion; the ONNX constraint keeps the
  door open.

#### Evaluation (before choosing the model)

A small evaluation script, kept in the repo so it can be rerun as better
models come out:

1. The author writes 20–30 queries against the real graph, each with the
   node or nodes that should come back.
2. They include Portuguese, English, cross-language pairs, slang and
   idioms, and very short notes (the weakest case for embedding models).
3. It runs each candidate, hybrid and semantic-only, and reports recall@5,
   recall@10 and MRR, with indexing time and memory.

#### Decide first

- Ship the model in the installer, or download it on first run?
  **Answered 2026-09-30: in the installer.**
- Is the EmbeddingGemma license acceptable for a direct-download app?
  **Answered 2026-09-30: no.** Any licence that keeps Aleph free software:
  MIT or Apache 2.0.
- In the UI: a separate semantic mode, or one hybrid search box? The brief
  suggests one box. **Answered 2026-09-30: one hybrid box.**
- What one document is. The query set (`showoff.queries.json`, 2026-09-30)
  assumes a block's heading and note. Six of its 30 queries need the
  parent's heading (a fact under Mãe, a reading note under its book), two the
  field values (a director, a reading status); a recipe's rows sit under
  "Ingredientes", so their context is the grandparent. Compare heading and
  note, the full ancestor path, and field values as separate variants. And
  what the index leaves out: bare calendar days, container headings
  ("Ingredientes", "Fields"), junk rows ("ok", "aaa"). **Answered by S1:**
  one document per block, with its parent, grandparent, tags and fields,
  and every exclusion rule on.
- Spelling and accents. The author writes before the 1990 agreement
  ("projecto", "factura"); a searcher may type "projeto", "fatura", or drop
  the accents on a phone. Normalise at index time for the keyword half
  (FTS5's `remove_diacritics`, a pre/post-reform map), or leave it to the
  embeddings? **Answered by S1:** a fold for the keyword half (+0.02 MRR);
  the embeddings take the text as written.
- Scoring duplicates: after the corpus's revision, 5% of its content blocks
  repeat another's text (ingredient rows, a note written on two days), and
  decisions appear in both the project and the meeting. Count any copy of an
  answer as a hit. **Answered 2026-09-30: yes.**
- Long notes. The corpus is mostly headlines: a median of five words, 87
  blocks with a body, 46 over forty words. Truncation at the model's
  512-token window, and a long note diluting its one relevant sentence, go
  untested. Open: add 30 to 50 long notes (pasted e-mails, meeting
  transcripts, clippings) before S1, or test that on real notes.
  **Answered 2026-09-30: add them before S1**, with blind queries aimed
  inside them (`plans/s1-semantic-evaluation.md`).

Settled 2026-09-29: the feature goes in phase 1, near the end. Whether "no
generative models" holds for all of Aleph is parked with AI
([Unscheduled](#unscheduled)); semantic search stays generative-free either
way.

#### Proposed stages

1. **S1** (✅ shipped 2026-09-30; its write-up is archived). The model is
   granite-embedding-97m-multilingual-r2; the evaluation and its decisions are in
   [`plans/s1-semantic-evaluation.md`](./plans/s1-semantic-evaluation.md).
2. **S2** (✅ shipped 2026-09-30; its write-up is archived). The model
   ships in the app, and a worker per workspace keeps every block's vector
   ([`plans/s2-semantic-index.md`](./plans/s2-semantic-index.md)).
3. **S3** (✅ shipped 2026-09-30; its write-up is archived). Cmd+F shows
   Matches and By meaning
   ([`plans/s3-search-box.md`](./plans/s3-search-box.md)).
4. **S4** (✅ shipped 2026-10-04; its write-up is archived). The Meaning
   criterion in search nodes
   ([`plans/s4-meaning-in-search-nodes.md`](./plans/s4-meaning-in-search-nodes.md)).
5. **S5** (✅ shipped 2026-10-27; its write-up is archived). One search:
   one full-text index and one rule for what a search finds, wherever a
   search is typed ([`plans/s5-one-search.md`](./plans/s5-one-search.md)).

### TR — Trails (removed 2026-10-19)

| Stage | What | Size | Status |
|---|---|---|---|
| TR1 | The trail node (shipped 2026-10-07, removed 2026-10-19) | M | Removed |
| TR2 | Recording (shipped 2026-10-07; the log kept as the activity log, 2026-10-19) | S | Removed |
| TR3 | Came by and Keep (shipped 2026-10-07, removed 2026-10-19) | M | Removed |

Removed in TQ0 (its write-up is archived): walks measured activity and
surfaced routine paths. The plan is in the archive
([`archive/trails.md`](./archive/trails.md)). The new trail is TQ, below.

### H — History

Versioning, from [Unscheduled](#versioning-and-history), joined phase 1 on
2026-10-08. The plan is [`plans/history.md`](./plans/history.md), with the
author's answers of that day: Aleph bundles its own git from H1; a version
of a node is the page, the node and the outline below it; Restore stays
inside the page, rows added since stay, rows removed since come back, and a
row that also lives elsewhere comes back as a copy; history tracks the org
file alone. H3, time travel, was parked the same night.

| Stage | What | Size | Status |
|---|---|---|---|
| H1 | The history store (✅ shipped 2026-10-08; its write-up is archived) | M | ✅ |
| H2 | A node's history (✅ shipped 2026-10-08; its write-up is archived) | L | ✅ |
| H3 | Time travel: the outline and search nodes as of a date. Parked 2026-10-08 | S–M | Parked |

### RB — Related blocks

The author's feature specification of 2026-10-16, kept whole in
[`plans/related-blocks.md`](./plans/related-blocks.md) with notes from the
codebase that correct it where the code has moved on. A **Related**
section under References on a hoisted page lists the blocks closest to it
in meaning that nothing ties to it yet: its ancestors, descendants,
siblings, links, backlinks and clones are left out, so what remains are
connections still to make. Suggestions only: nothing reaches the file
but a link the person makes from one.

It stands on semantic search (S1–S4): the same model, the stored vectors in
`vectors.db`, the worker's brute-force search. A leaf ranks by its stored
vector, which is already the brief's context vector (its parent and
grandparent, tags and fields, S1's document). A parent ranks by its own
vector and its descendants' to three levels, a mean per level, decayed,
computed from the stored vectors with no model call.

#### Decide first

1. **The brief's open questions** (its §15). What "Link" makes: a last
   child of the page holding the link (the brief's default), a link at the
   caret, or a copy. Dismissals: none in v1, and any later one is a mark in
   the file. Siblings left out. No Related on a day's heading. The fifth,
   tags in the text the model reads, the code answers: they are.
   **Your answers, 2026-10-16:** Link copies the link to the clipboard,
   and nothing is written until it is pasted; no dismissals in v1; every
   sibling left out, the brief's default, chosen knowing that the
   Library's nodes are all siblings of each other, as are a day's rows, so
   none of them suggests another; no Related on a day's heading.
2. **A parent's vector.** The brief aggregates own-text vectors so a
   parent's heading isn't counted twice; the stored vectors each carry
   their parent's heading in their path. Three ways: aggregate the stored
   vectors as they are, the parent counted again at each level, decayed;
   embed own-text documents beside them, a second set of vectors the
   brief rules out; or embed a parent's subtree as one document (S1's
   `subtree` variant, still in `documentText`), a model call per edit under
   it. Recommended: the first, judged in RB1's evaluation. **Your answer,
   2026-10-16:** the first, averaging the stored vectors.
3. **Where a parent's vector lives.** The brief's table in the index would
   be emptied by every rebuild of the index. Computed per query from the
   stored vectors, it needs no storage and no invalidation; kept, it goes
   in `vectors.db`. Recommended: per query, until the 100 ms target at
   50,000 blocks says otherwise. **Your answer, 2026-10-16:** per query,
   kept in `vectors.db` only if RB1's measurement misses the target.

#### Proposed stages

| Stage | What | Size | Status |
|---|---|---|---|
| RB1 | The brief's Phase 1: the shared types and tunables, the query in the main process and the worker, the Related section (entries through `OutlineItem`, as References' are), the Link action, the tests, and the dev-only evaluation script with its tf-idf cosine and weighted Jaccard columns | L | ✅ shipped 2026-10-19 |
| RB2 | The lexical signal, built only if RB1's evaluation shows blocks built around a rare term missing the others that hold it. Cmd+F's keyword half (FTS5's BM25, `services/global-search.ts`) is there to weigh against the brief's tf-idf table | M | Gated on RB1 |

### TQ — Trails, again

A trail starts from a question, "connect X to Y": the paths through the
graph between two nodes, ranked, a few that differ, each hop saying why it
exists; the one you keep is a trail node on today's day, the question in
its drawer and each stop a row reading the hop into it. Planned from a
brief written in another session, with the author's answers of 2026-10-18
and 19 ([`plans/trail-queries.md`](./plans/trail-queries.md)): typed
relations stay fields, a day is never a stop in the middle, and the logic
layer the brief proposed is parked.

| Stage | What | Size | Status |
|---|---|---|---|
| TQ0 | TR1 to TR3 removed, the walk log renamed the activity log, and the author's five old trails deleted (✅ shipped 2026-10-19; its write-up is archived) | M | ✅ |
| TQ1 | Explicit paths: the edge reader, the search, hubs and costs, Connect… and the answer page (✅ shipped 2026-10-19; its write-up is archived) | L | ✅ |
| TQ2 | Meaning hops from RB1's vectors, and the evaluation script (✅ shipped 2026-10-20; its write-up is archived) | M | ✅ |
| TQ3 | The trail node, its file shape, Keep, Answer again and Dismiss (✅ shipped 2026-10-20; its write-up is archived) | M | ✅ |
| TQ4 | Y found by meaning in Connect…'s picker, the blocks between X and Y parked (✅ shipped 2026-10-20; its write-up is archived) | M | ✅ |
| TQ5 | The answer in a helper pane, a new primitive, its paths as the rows Keep writes (added 2026-10-20 at the author's word, after using Connect…; ✅ shipped 2026-10-20; its write-up is archived) | M | ✅ |

### FX — Formulas

From the programmability discussion of 2026-12-01
([`plans/programmability.md`](./plans/programmability.md)), which answered
every question the first stages need; joined the same day at the author's
word, right after EA15, FX1 beside it, ahead of phase 3's N1 to N3 and
phase 4's shared node. Spreadsheet formulas and syntax, in a row's text,
the same on a row, in a field and on a field for every block with it. The
file holds a formula, never its result; function names are English; a
field is linked by its definition's id.

| Stage | What | Size | Status |
|---|---|---|---|
| FX1 | The language in `@aleph/shared`, held to LibreOffice (✅ shipped 2026-12-01; its write-up is archived) | M | ✅ |
| FX2 | Formula rows (✅ shipped 2026-12-09; its write-up is archived) | L | ✅ |
| FX3 | Picking and pointing (✅ shipped 2026-12-10; its write-up is archived) | M | ✅ |
| FX4 | Formulas in properties (✅ shipped 2026-12-11; its write-up is archived) | L | ✅ |
| FX5 | Formulas in a sentence (✅ shipped 2026-12-11; its write-up is archived) | M | ✅ |

**FX is complete** (2026-12-11): FX1 to FX5 shipped from 2026-12-01 to
2026-12-11, the five stages of macedotavares/aleph-backlog#25. What each
left for later is in its plan's "Left for later".

**Beside EA15.** FX1 adds files to `@aleph/shared` and changes nothing
EA15's parts change (the writer and saves, loads and reloads, the trash
file, migrations and `LOAD_VERSION`, the document between devices), so it
runs in its own worktree while EA15 builds. FX2 onward touch all of those
and wait for EA15 to ship. Each FX stage adds its gestures to the
efficiency catalogue, with budgets.

**Later, not in FX**: `LET` and `LAMBDA`, `FILTER`, `SORT`, `UNIQUE`,
`XLOOKUP`, the text and date functions, `PARENT` and `SIBLINGS`, keeping a
formula's value as a plain row, a sandboxed JavaScript function called
from formulas, and scripts, whose runtime is decided once formulas ship.

### Parked in phase 1

- **The blocks between X and Y** (TQ4's second variant), parked
  2026-10-20 at the author's word: measured on the author's index and
  vectors, they read as a bridge about two times in eight, the rest hubs or
  blocks of the ends' own kind ([`plans/trail-queries.md`](./plans/trail-queries.md),
  TQ4). Brings it back: RB2's lexical signal, or a stronger embedding
  model. The item is in the backlog, Parked.
- **T5, inverse relations** (the former Part 1 Stage 5), parked 2026-09-27,
  out of Parked 2026-10-18 at the author's word: it joins phase 1 with the
  part-of field, one plan ([`plans/part-of-and-inverse.md`](./plans/part-of-and-inverse.md)),
  every question answered the same day, and "Edges named by their field"
  (F4's graph half) follows it, planned first. The items are in `TASKS.md`,
  Properties & tags and Graph.
- **T8, the table view in search nodes**, parked 2026-09-29: more
  planning than it's worth now, and not a priority. The author wants views
  that apply anywhere in the outline, the table among them, so the stage
  would come back as a view layer, larger than T8. The item and what would
  bring it back are in `TASKS.md`, Parked; the old write-up is in the
  archive. Stays parked, at the author's word (2026-10-08): V1's sort,
  filter and group come first, and the views once those have been lived
  with.
- **Review cards (spaced repetition, backlog #135)**, parked 2026-12-12 at
  the author's word in a decision round: the plan is written and waits
  ([`plans/spaced-repetition.md`](./plans/spaced-repetition.md): a `#card`
  tag, FSRS, a review section under today's day). Two plan questions are
  open: whose drawer keys hold the schedule, and where the day's review
  lives. It stays in phase 1's list of features, and the hiding of part of
  a row for review (#148) follows it. Brings it back: the author's word.
- Moved out on 2026-10-08: **virtualization** joined the queue (VZ1), and
  **X1, export**, waits for phase 3 with import; its write-up is there,
  under [Waiting for this phase](#waiting-for-this-phase).

---

## Phase 2 — Mobile companion

**Goal.** Aleph in the pocket, kept slim: read any node of the graph, follow
its links, search, and capture into today's day node. The phone edits
nothing else until M7, which makes it an editor as a peer of the CRDT
(2026-10-22, the efficiency refactor's questions 3 and 4).

**Decided (2026-09-29).**
- **The whole graph, read-only.** Browse from Home, the Calendar and the
  Library; follow links and mentions; see tags, fields and notes.
  Reversed for phase 2 on 2026-10-22: the phone edits, as a full peer of
  the CRDT, in M6 and M7, after the efficiency refactor.
- **The inbox is today's day node.** A capture lands under the day it was
  made, the way Tana and Logseq capture. Sorting captures means moving rows
  off the day node, on the desktop.
- **The phone never writes the org file.** It reads the desktop's snapshot
  of the graph from the synced folder (revised 2026-10-14, question 8).
  Captures go to files of their own in the same folder, one per capture
  (question 1), and the desktop files each one under its day. The org file
  keeps a single writer, the sync service has no conflict to resolve, and
  nothing here is thrown away when phase 4 brings its own sync. Holds after
  2026-10-22: the phone writes its CRDT updates to a file of its own, the
  Macs write the org files, and the snapshot retires with M6.
- **Native SwiftUI.** A read-only SwiftUI outline is a second renderer of
  blocks: a documented exception to CLAUDE.md rule §10, kept small because
  it never edits. The JS parser in JavaScriptCore, decided with it, gave way
  to the snapshot on 2026-10-14 (question 8).

### Notes from the codebase (Claude, 2026-09-29)

- **The parser travels; the graph doesn't yet.** `packages/org` is a
  hand-written scanner with no Node imports (uniorg is only a test
  dependency), so it runs in JavaScriptCore as it is. What turns headings
  into the graph the app shows (placements, clones, the Library's filing,
  tags and their fields) is `electron/main/org-sync/load.ts` and the
  services it calls, and they write straight into `better-sqlite3`. The
  phone needs that step too. Three ways: extract it into a portable module
  that both sides run (recommended: one set of rules), run SQLite on iOS
  behind the same schema, or port it to Swift (a second copy of the rules,
  the data-layer twin of a parallel renderer). Answered 2026-10-14 by a
  fourth way, the desktop's snapshot (question 8).
- **A new package.** `packages/mobile` holds the Xcode project. With the
  snapshot it bundles no JavaScript.
- **The desktop files captures in a main-process service**
  (`electron/main/services/`), through the same write path as any edit, so
  the org file stays the source of truth. The index rebuild and the undo
  stack see a filed capture like any other change.
- **Live reload is the neighbour.** The desktop reads the org file once, at
  launch (`org-sync/load.ts`). Filing a capture while the app is open needs
  a watcher on the synced folder: LR1's, built in phase 1 since 2026-10-19
  ([`plans/live-reload.md`](./plans/live-reload.md)).
- **Every block has a stable ID** since 2026-09-29, so the phone can
  remember any row (recents, the place it was reading) across a reload.
- **The day may have no node yet.** The desktop makes it as it makes Today.
  Until the capture is filed, the phone shows it as pending under its day.
- **The standing invariant stops at the desktop.** `row-consistency.spec.ts`
  can't reach a SwiftUI row, so M3 keeps a written checklist of what a row
  shows (bullet kinds, tags, fields, notes, task state, pills) and checks it
  against the desktop by screenshot.

### Decide first

1. **The capture file's shape**: answered 2026-10-14, one file per capture,
   `captures/<id>.json` in the workspace folder, holding a `CaptureDraft`
   and the day it was made. The desktop deletes it once filed, so each file
   has one writer at a time. One append-only file would have left the
   desktop to remember what it had filed without writing to it.
2. **When the desktop files captures**: answered 2026-10-08, as they
   arrive, through the live-reload watcher, which waits for this phase to
   serve both (`TASKS.md`, "Live reload").
3. **What a capture holds**: answered 2026-10-08 with quick capture on the
   Mac (W2, phase 1): one real row, with `#tags`, mentions, a note and a
   task box. The phone's capture holds the same, in text the desktop
   parses.
4. **Which folders**: answered 2026-10-14, iCloud Drive only. iOS tells the
   app when a file changes and downloads it on demand. The workspace moves
   into iCloud Drive once V2 makes the folder carry everything; today it
   sits in `~/Documents`, which doesn't sync.
5. **Which devices**: answered 2026-10-14, iPhone only. An iPad runs the
   iPhone app at phone size. Android is not planned.
6. **Distribution in this phase**: answered 2026-10-14, the Apple Developer
   Program, with TestFlight, which also reaches the friend who tests the
   Mac build. Phase 3's Developer ID needs the same membership. When the
   app reaches the App Store stays phase 3's question.
7. **Editing on the phone**: answered 2026-10-14, read-only apart from
   capture. Flagged 2026-10-07 by the comparison with other tools, where
   all four edit on the phone. The desktop stays the org file's one
   writer; editing on the phone comes back with phase 4's sync.
   **Reversed 2026-10-22**: the phone edits in phase 2, right after the
   efficiency refactor, through its own log as a full peer of the CRDT
   (`plans/efficiency-refactor.md`, questions 2 to 4; M6, M7).
8. **How the graph reaches the phone** (raised 2026-10-14, from the notes'
   three ways): answered 2026-10-14, a fourth way. After each save the
   desktop writes a snapshot of the graph into the synced folder: JSON,
   written whole, holding each node's outline with its placements
   resolved, its labels, tags, fields and notes. The phone renders it and
   builds its keyword index from it. The load path stays untouched, the
   phone never reads the file format (so phase 1's format changes cost it
   nothing), and the snapshot's types in `packages/shared` are the
   contract between the two apps. The cost: the phone sees the graph as of
   the desktop's last save, so an edit made in Emacs while Aleph is closed
   reaches it once Aleph opens. The snapshot holds no lock and is no live
   database, so CLAUDE.md's rule for the folder holds. **Superseded by M6**
   (2026-10-22): the phone holds the CRDT document and builds its store
   from it; until then EA8 keeps the snapshot's searches current.
9. **What the workspace folder carries** (raised 2026-10-14: a move into
   iCloud gives the folder a new path, and its app data is keyed by the
   path, `workspace-index.ts`): answered 2026-10-14, everything the user
   made or chose, Settings included, as an Obsidian vault does. A stage of
   its own, V2, before M1 (below).

**Waiting for this phase** (from the decision round of 2026-10-08 and 09,
each with its answers in `TASKS.md`):
- **Live reload** moved to phase 1 as LR1 on 2026-10-19; M2 files
  captures through its watcher.
- **Where a block came from** (`:ORIGIN:`, F6), with the phone's captures,
  the first origin worth marking. Moved to phase 1 on 2026-11-14, with the
  MCP, whose direct writes rest on it; the phone's captures take their
  origin from the same stage.

### V2 — The self-contained workspace (✅ shipped 2026-10-20)

The folder carries the workspace's settings, History as one bundle file,
and copies of the trash list, graph positions and image widths; the
activity log stays in app data. Its write-up is archived
([`archive/roadmap-shipped.md`](./archive/roadmap-shipped.md)), the plan
is [`plans/v2-self-contained-workspace.md`](./plans/v2-self-contained-workspace.md).
The move into iCloud Drive that ends it was made on 2026-10-21, once M1
showed the setup works: `iCloud Drive/showoff`, with a link at
`~/Documents/showoff` until every script and session reads the new path.

### Stages

1. **V2 — The self-contained workspace** (M, ✅ shipped 2026-10-20). As
   above. It ends with the workspace moved into iCloud Drive. Started
   2026-10-20 at the author's word, ahead of VZ3 and phase 1's exit, with
   today's settings moved by a one-off script.
2. **M1 — Spike** (S, ✅ shipped 2026-10-21). Its write-up is archived
   ([`archive/roadmap-shipped.md`](./archive/roadmap-shipped.md)), its
   measurements are in [`plans/m1-spike.md`](./plans/m1-spike.md).
3. **M2 — The desktop half** (S–M, ✅ shipped 2026-10-21). The snapshot,
   `.aleph/snapshot.json`, and the filer of the phone's captures, built
   ahead of M1's phone half at the author's word; its write-up is archived
   ([`archive/roadmap-shipped.md`](./archive/roadmap-shipped.md)), the plan
   is [`plans/m2-snapshot-and-captures.md`](./plans/m2-snapshot-and-captures.md).
4. **M3 — Read** (M–L, ✅ shipped 2026-10-21). Archived with M1; the plan
   is [`plans/m3-read.md`](./plans/m3-read.md).
5. **M4 — Capture, phone half** (S, ✅ shipped 2026-10-21). Archived with
   M1; the plan is [`plans/m4-capture.md`](./plans/m4-capture.md).
6. **M5 — Search** (S–M). Keyword search: an FTS5 index the phone builds,
   with the desktop's accent fold. Folded into M6 on 2026-10-22, Claude's
   call from the answers that make the phone a peer: its index lives in the
   store M6 builds from the document. On 2026-11-19 the author asked for search
   on the phone as soon as possible: a keyword search over the snapshot
   ships ahead of EA15b part 2, its screen and its Swift copy of S5's rule
   kept by M6, which rebuilds only its word list on the phone's store.
   The search over the snapshot shipped 2026-11-20: `SearchWords.swift`
   and the Search page stay; M6 replaces `SearchIndex.build`.
7. **M6 — The phone a peer** (L–XL, added 2026-10-22). After the efficiency
   refactor: the CRDT document on the phone (EA7 measures it there), the
   phone's store built from it, keyword search in that store, its search
   nodes run there, and the snapshot retired. Its plan settles how the
   phone runs a search node and its clauses by meaning. Its keyword search
   takes S5's rule, held by `packages/shared/fixtures/search-words.json`
   (2026-10-27, [`plans/s5-one-search.md`](./plans/s5-one-search.md)).
   The snapshot's limit goes with it (`SNAPSHOT_MAX_BLOCKS`, 400,000
   blocks, EA15b part 13, 2026-11-28): the check, the marker
   `.aleph/snapshot-stopped.json` and the phone's line about it.
8. **M7 — Editing on the phone** (L, added 2026-10-22). The SwiftUI outline
   edits, and the phone's operations go into its own file in the folder;
   new rows take UUIDv7 ids. Rule §10's exception for the SwiftUI outline
   widens, and M3's checklist with it.
9. **M8 — Device to device** (M–L, added 2026-11-04). Your devices in
   step directly when they share a Wi-Fi, beside the iCloud folder EA13
   syncs through: pairing, encryption, finding each other (Bonjour), and
   the local-network prompts on macOS and iOS. The CRDT merges what arrives
   either way. After M7, when the phone edits and gains most from it (your
   answer to EA13's question 1,
   [`plans/ea13-devices-in-sync.md`](./plans/ea13-devices-in-sync.md)).

---

## Phase 3 — Publishing, and the first public release

Publishing makes a block addressable from outside the workspace: signed by
its author, served at a public URL, and embeddable by other Aleph users
(spec §9). The first public release ships with it. The stages below are the
skeleton from the former Part 2; the phase gets its own planning pass when
it starts.

### Where it starts

`packages/api` is a one-procedure tRPC skeleton: Express and tRPC with a
`blocks.health` query, no database client, no schema, no auth, no
signatures (the Supabase client and its token-check stub, left from Draft 16,
went on 2026-12-08 with CH3's dead code). `packages/shared` has no signed-block types. The desktop has no
key pair, no publish UI, no tRPC client and no resolver.

### Order

1. Identity (UI: keypair generation flow)
2. Shared signed-block types (no UI, but unblocks the API and the desktop)
3. API rebuild (DB schema, signature verification, write procedures)
4. Desktop publish UX (right-click → Publish, end-to-end smoke)
5. Resolver and remote mentions (cross-workspace block resolution)
6. Tests for the critical paths
7. The release

Each stage is demoable once N4 lands.

### N1 — Identity (M)

**Scope**: an ed25519 key pair generated on first publish, stored encrypted
(passphrase-protected) in the app's data directory.

**Files**:
- New: `packages/desktop/electron/main/identity/`: keygen and the
  at-rest format. Node's `crypto` has ed25519, scrypt and AES-GCM built
  in; Electron's `safeStorage` (the Keychain) is the other option.
- New: an IPC handler in `electron/main/ipc/` and
  `packages/desktop/src/services/identity-service.ts` on the renderer side.
- New: `packages/desktop/src/components/IdentitySetup.tsx`: the first-run
  flow, a passphrase prompt, the public key, and a "back up this file"
  affordance for the key.

**Spec**: §9.3, §14.

### N2 — Shared signed-block types (S)

**Scope**: the canonical-JSON shape that signatures cover. Per spec §9.3,
signed over `{ id, content, type, parent_id, created_at, updated_at }`.

**Files**:
- `packages/shared/src/types/published.ts`: `SignedBlock`, `Signature`,
  `Pubkey`, `Handle`, and the canonical-JSON serializer's signature (the
  function lives in api and desktop; the *contract* is in shared).
- Typed property values must serialize cleanly into this canonical JSON
  (former Part 1, cross-cutting #3). Keep the wire shape on `TypedValue` in
  `packages/shared/src/types/search.ts` and reuse it as the property value
  over the wire, so no parallel published shape grows later.

### N3 — API rebuild (L)

**Scope**: build on the skeleton a real schema and auth-by-signature. Spec §18.5.

**Files**:
- `packages/api/migrations/`: per-version files (CLAUDE.md rule §6).
  Tables: `published_blocks`, `handles`.
- `packages/api/src/services/blocks.ts`: store a signed block, verify its
  signature, return it.
- `packages/api/src/services/handles.ts`: register and resolve handles.
- `packages/api/src/middleware/verify-signature.ts`: every write procedure
  goes through it.
- `packages/api/src/routers/blocks.ts`: `publish`, `unpublish`, `update`,
  `getBlock`, `listByAuthor`.
- `packages/api/src/routers/handles.ts`: `register`, `update`, `lookup`.
- `packages/api/src/well-known.ts`: `GET /.well-known/aleph.json`
  (NIP-05 style).
- `packages/api/src/public-routes.ts`: `GET /@handle/block-uuid`, returning
  HTML and JSON.

**Decision points**:
- Postgres for hosted, SQLite for self-hosted. Pick a migration tool that
  supports both, or settle on one and document it.
- Handle pages: content negotiation on the Accept header (recommended), or
  separate routes.

### N4 — Desktop publish UX + tRPC client (M)

**Scope**: right-click a block → Publish. First-time setup of a handle and
an instance. Updates are manual, by an explicit re-push.

**Files**:
- `packages/desktop/src/services/published-data-service.ts`: the tRPC
  client, mirroring the local data service's interface for the remote
  subset, so components and hooks never know which layer they're talking
  to. Whether the client runs in the main process (network kept away from
  the renderer's CSP) is for the planning pass.
- New: `PublishDialog.tsx`, `InstanceSetup.tsx`, a "Published" decoration
  on the row.
- `BlockMenu.tsx` / `BlockContextMenu.tsx`: Publish, Unpublish, Update.

### N5 — Resolver + remote mentions (M)

**Scope**: the `@alice@her-aleph.com/uuid` form. Resolve through the
well-known endpoint, fetch the signed block, render it as a live read-only
embed.

**Files**:
- `packages/desktop/electron/main/services/resolver.ts`: given
  `@handle@domain`, fetch and cache the pubkey from
  `https://domain/.well-known/aleph.json`.
- `packages/desktop/src/hooks/useBlockEditor.ts`: autocomplete handles local
  links today; it gains a path that writes a `pubkey:uuid` reference when
  the user types `@alice@…`.
- A remote block renders through `OutlineItem` with a read-only, remote
  decoration (rule §10), and shows a tombstone when its source is
  unreachable. The old sketch named a separate `RemoteEmbed.tsx`.

### N6 — Tests for the critical paths (M)

Per CLAUDE.md, "Critical Paths That Must Have Tests":
- Publishing and unpublishing
- Block signing and verification (positive and negative)
- Handle resolution (well-known endpoint parsing, malformed inputs
  included)
- Every tRPC procedure that writes to the database

### R1 — The first public release (M)

**Scope**: what the Electron port deferred "until someone other than the
author needs a build" (`plans/electron-port.md`, D6).
- Developer ID signing and notarization (the Apple Developer Program).
- Auto-update, notify-only first. The zip target was kept for it.
- Onboarding, and a first run that starts from an empty workspace.
- Distribution: a direct download (2026-09-29).
- **Then remove** Clean up's Show in Finder for the files macOS keeps Aleph
  from moving (your word, 2026-11-16). macOS lists on each file in a folder
  it guards (iCloud Drive, Desktop, Documents) the apps it lets change it,
  and an ad-hoc signed build can come to be another app to it: today's
  builds can't move the files the builds of 12 to 21 October brought in.
  Signed, Aleph keeps one identity from build to build, but the switch from
  ad-hoc signing is one more change of identity: remove the button after a
  cleanup on the signed build has taken the files from before it. It is
  `revealFiles` (`electron/main/platform.ts`), `reveal_assets`, and
  `StorageSection`'s refused files; the cleanup that tries every file and
  counts again stays.

**Decide first**: whether the phone app reaches the App Store with this
release, and whether import is part of onboarding. Which gaps a switcher
needs on day one was decided 2026-10-08: the list below.

### Waiting for this phase

From the decision round of 2026-10-08 and 09 (each entry's answers are in
`TASKS.md`):
- **Import** from Obsidian, Tana, Workflowy and Notion, and with it
  **export** (X1, below), the onboarding pair.
- **The duplicates clean-up** and **ad-hoc keys**, which import needs: a
  Tana or Workflowy import brings duplicates in bulk, and an Obsidian
  note's frontmatter is a set of ad-hoc keys.
- **Block styles** (headings, quotes, dividers, callouts) and **UI
  translation** (Portuguese and French first). Icons on nodes and tags
  moved to phase 1 on 2026-11-25 at the author's word, planned once with
  page banners.
- **A copy that remembers its source**, designed once with F1's pinned
  embeds and F3's forks (Open decisions, below).

X1 was deferred from phase 1 on 2026-09-30 at the author's word ("Defer
this") and moved here on 2026-10-08. It was queued after the tag stages so
the Markdown and OPML exports meet the tag layer's final shape (inherited
fields, task status) the first time, which still holds. Its write-up:

  **X1 — Export (S–M)**

  Spec §15.2: on demand, any block or subtree, to org, Markdown
  (Obsidian-flavoured), OPML and HTML. The org file itself stays the complete
  export (§15.1).

  **Decide first** (the planning pass):
  - What each construct becomes in each format: clones, mentions and pills,
    tags, fields and their values, notes, tasks and their state, date links,
    and search nodes (their query, or their results at export time).
  - Where it starts (the block menu, a selection's actions) and where it goes
    (a file, the clipboard).
  - Whether an org export of a subtree carries the drawers its links need, so
    it opens whole in another workspace.

  Import (from Obsidian, Tana, Workflowy and Notion) is the reverse, and
  waits for this phase with it.

### Open decisions (when the phase begins)

- Storage backend split (Postgres vs SQLite for hosted vs self-hosted).
- File storage for images and files (instance-local vs S3-compatible).
- Migration tool (`node-pg-migrate` or `kysely` recommended).
- Recovery for a lost passphrase: later, per spec §14.
- **Embed modes** (F1, 2026-10-05, [Beyond the other tools](#beyond-the-other-tools-2026-10-05)):
  a remote embed is live, as N5 plans, or pinned to a signed version, or
  watched: pinned, with a mark when the source changes and its diff to
  accept or ignore. In N5, or a stage after it. A pinned version is a signed
  block, verifiable after its instance is gone, and §8.5's detached embeds
  need the embedder to hold a copy anyway.
- **Copies that remember their source** (F3, 2026-10-05): §9.4's deep,
  detached copy records where it came from (`pubkey:uuid` and the version),
  so it can pull the author's later changes or part ways for good. Its local
  half is a `TASKS.md` entry (Outliner), and a pinned remote embed is the
  same copy, so the three get one design. The merge model: accept or refuse
  a diff per block, or a three-way merge. And what a copy shows when its
  source is unpublished.
- **Provenance on the wire** (F6): whether a published block carries its
  `:ORIGIN:`, or N2's canonical JSON leaves it out.
- **Published trails** (F5, 2026-10-07, [`archive/trails.md`](./archive/trails.md)):
  a trail through private stops needs a public stand-in for each before it
  publishes, since a gap tells a reader nothing. Its stops are live, or
  pinned to a version with F1's embed modes, so the argument holds when a
  source changes. It reads on the plain web with previous and next, for
  readers without Aleph. Within one instance, a stop's author sees "on a
  trail by @…".

### Effort estimate (Claude-Code-paced)

| Bucket | Effort |
|---|---|
| N1 — Identity | M |
| N2 — Shared signed-block types | S |
| N3 — API rebuild | L |
| N4 — Desktop publish UX | M |
| N5 — Resolver + remote mentions | M |
| N6 — Critical-path tests | M |
| R1 — Release | M |
| Polish, error states, network UX | S–M |

Net: a focused multi-week push in Claude-Code time. Nothing requires undoing
what's built.

---

## Phase 4 — Multiplayer

**Goal**: two or more people editing the same blocks. Spec §9.6 names the
mechanism, a CRDT (Yjs or Automerge), and nothing more is planned.

**Moved ahead, 2026-11-19, at the author's word.** The first slice starts
once EA15 ships (and, since 2026-12-01, phase 1's FX), ahead of phase 2's
M6 to M8 and VZ3: someone signed in to
an Aleph instance shares a node's link with someone who has an account
there, and both edit it live, the same node in both apps. Its bar is the
author's: top-tier from the start, Google Docs level, with Workflowy the
closer model (a shared node lands in the other person's tree and is one
node in two outlines). That means a shared row's text merged by character,
another person's edit landing in the row you type in with your caret held,
their carets and who is here shown, and changes arriving in a few hundred
milliseconds. Phase 3's N1 to N3 (identity, the shared types, the server)
come first, built once for publishing and sharing; N4, N5, N6 and R1 keep
their place in phase 3. Claude's estimate (2026-11-19, Claude-Code-paced):
four to six weeks of sessions after EA15, the planning pass's answers
moving it most. Three constraints from that estimate: the account is
phase 3's key pair with a handle, never a second identity; a shared node
is a Loro document of its own, since the workspace's buckets mix it with
private blocks; and text merged by character stays inside shared nodes,
since EA7 measured its cost per block. The questions below, with the ones
the scenario raises (what the other person sees of a tag, a field value or
a mention that points outside the shared node, and what a formula reading
a block outside it shows; where the node lands in
their files; edit and view grants; whether the server can read the
content; where the instance runs; rule §11's amendment), are the planning
pass's.

### Decide first

- **What is shared**: a subtree its owner invites others into, a published
  block with edit grants (§9.4 lists edit sharing and per-user grants as
  later work), or a whole workspace?
- **What the org file means for a shared subtree.** The org file is the
  only source of truth today (CLAUDE.md's first rule). A CRDT holding a
  shared subtree is a second one. Either the org file becomes a projection
  of it on each collaborator's disk, or shared subtrees live outside the org
  file. Either answer amends that rule, so it gets its own decision.
  **Answered for your own devices, 2026-10-22**: a CRDT holds the truth and
  the org files are its projection (EA13). **Answered for a shared node,
  2026-12-13** (`docs/plans/source-of-truth.md`, `docs/engine.md`, Where the
  truth lives): its own document is its record, each member's files hold a
  projection of it, and an edit to that projection in Emacs enters through
  the member's writer as any outside edit does. What that answer leaves
  open is the five questions below.
- **Where a shared node lands in each member's files**: under the node
  that places it, where the member's Emacs edits and the projection's
  writes meet in one file, or in a file of its own (`shared/<id>.org`).
- **What a member keeps on leaving**, or when access is taken away: a
  private copy, or nothing.
- **Whether the server can read the content.** If it can't, it stores
  encrypted operations it can't compact or serve, and the members compact.
- **Whose History holds a shared node's versions**: each member's, from
  their projection, or the shared document's own history.
- **A pending edit.** An edit lives in a member's document until it reaches
  the server (point 4 of Where the truth lives, per member). The share's
  indicator shows that state ("not yet sent"), so no one takes their files
  for the latest.
- **The author's own devices.** Whether the same machinery becomes sync
  between the author's devices, retiring phase 2's capture files, or the
  capture files stay as the offline path. `TASKS.md`'s "Sync between your
  own devices" waits for this phase (2026-10-08). **Answered 2026-10-22**:
  the same machinery, built in EA13; the capture files fold into the
  phone's own log (M6, M7).
- **Yjs or Automerge.** **Loro, 2026-10-22**, pending EA7's measure at a
  million blocks, with Automerge measured beside it if Loro misses.
  **Loro in buckets, 2026-10-25**, after the measure: one document of a
  million blocks held 1 to 2.4 GB, and Automerge twice that.
- **Where changes travel**: through the publishing instance
  (`packages/api`), peer to peer, or a relay. CLAUDE.md rule §9 (no
  server-side in-memory shared state) binds any relay.
- **Identity and permission**: collaborators are public keys (phase 3), and
  a grant is a signed statement.
- **Undo with a second author.** The history is a command log over the data
  service today; it has to learn which steps are whose.

---

## Phase 5 — The Aleph Federation Network

**Goal**: every workspace a node in an open network of addressable blocks
(spec §1.3). The groundwork is in the spec: three-form addresses,
well-known resolution and signed blocks (§9.3, §17.3, §17.4), and browsing
and search across workspaces (§9.5).

### Decide first

- **The protocol**: Aleph's own between instances, interop with
  ActivityPub or the AT Protocol, or Aleph's own with a bridge.
- **Discovery and search across instances**: `@alice@…` browsing, and
  search over a workspace the user doesn't know.
- **Caching and replication** of other authors' blocks: how long, how
  verified, and how a tombstone travels.
- **Key migration and handle moves** (§9.3).
- **The wire format**: plain JSON now, JSON-LD later (§17.3), and the open
  block format spec.
- **What `aleph.so` hosts**, beside instances anyone runs with
  `packages/api` under Docker Compose (§17.1).
- **Backlinks across the network** (F2, 2026-10-05, Xanadu's idea): an
  author sees who embeds or links their published blocks. A private
  workspace has no server (§9.1), so a reference registers when the block
  holding it is published. Webmention (W3C) is the standard for this, and
  whether Aleph speaks it goes with the protocol above. Consent and abuse:
  whether an author can hide or refuse an inbound reference, and the spam
  model. Within one instance, backlinks could come with phase 3. §8.5's
  restore "notifies embedders", so the detached-embed flow needs this
  first.
- **Trails between workspaces** (F5, 2026-10-07, Bush's trail passed to a
  friend "there to be linked into the more general trail"): a trail you take
  in lands on the nodes you already hold, by address for published blocks
  and by a standard key for outside sources (URL, DOI, ISBN), so your notes
  on a stop meet the sender's trail where it arrives. Following a trail's
  author: their new stops arrive as changes you approve (F3, rule §11).

---

## Unscheduled

In the spec, in no phase yet (2026-09-29):
- Tabs (§13.1), split view, a command palette and slash commands joined
  phase 1 on 2026-10-08 (W1, W3, K1).
- The detached-embed flow (§8.5), with publishing. Versioning, on git
  since 2026-10-05 ([below](#versioning-and-history)), joined phase 1 as
  H1–H3 on 2026-10-08, with time travel (F7).
- Functions (§6.8), designed in full in Draft 18. Formulas and rollups,
  its first face, were parked on 2026-10-08 (`TASKS.md`). Reopened as a
  discussion on 2026-12-01
  ([`plans/programmability.md`](./plans/programmability.md)); formulas
  joined phase 1 the same day as [FX](#fx--formulas). Scripts and buttons
  stay here.
- Archival export (§15.3).
- **AI (§16): undecided, parked 2026-09-29.** No phase plans generative
  features. Whether Part 4's "no generative models" holds for all of Aleph
  is part of the same question.

### Versioning and history

**Decided 2026-10-05: git, under the hood.** Aleph owns one repo per
workspace and commits to it on its own; the user never sees git. The repo
lives in app data, `workspaces/<key>/history.git`, with the workspace folder
as its work tree. The folder gains no `.git`: a live database in a synced
folder corrupts when two machines write
([`plans/workspace-vault.md`](./plans/workspace-vault.md), the boundary),
and a repo the user keeps in the folder stays theirs. History stays on the
Mac, where Time Machine backs app data up.

What it gives:
- **A block's versions**: the commits that touched its `:ID:`. P2's writer
  knows which headings each save touched (the triggers in `org-writer.ts`),
  so a commit lists those IDs in its message, and a block's history is a
  search over messages. No walk through every version.
- **Time travel** (F7): a past file, loaded into a scratch index, answers
  the outline and search nodes as of that date. A load of 25,000 blocks
  takes about a second.
- **Blame by writer**: there is one author, so a version records which
  writer made it: Aleph, an edit outside it (Aleph commits the file's
  version before it loads it), or the phone's captures (phase 2).
- **No cap.** Git keeps every version and stores each against the one
  before, so §8.5's cap of 50 to 100 versions per block goes.
- **A Trash past the session** (the Trash question in `TASKS.md`) can read
  a trashed block back from history.
- **Pinned copies keep their text in the file** (the Emacs test, CLAUDE.md),
  so a pin outlives a lost history.

**Decide first** (answered 2026-10-08 in
[`plans/history.md`](./plans/history.md): Aleph bundles git from H1; it
commits 30 s after a save, every 10 minutes of unbroken editing, at every
open, quit and switch, and around an outside edit; it tracks the org file
alone; leaving the recents keeps the history; the commits are plumbing, with
no work tree; a published block's history stays phase 3's):
- **Which git.** The system's git needs Xcode's command line tools, which a
  direct download can't assume (phase 3). A bundled git (dugite, MIT, the
  build GitHub Desktop ships), or a JavaScript one (isomorphic-git, MIT),
  whose writes on a 25 MB file need measuring.
- **When it commits.** A save follows each burst of edits by a second, and
  each commit adds an object for the whole file until git packs them.
  Recommended: at the check P2 already runs after 30 quiet seconds, at quit,
  before a workspace switch, and before an outside edit is loaded.
- **What it tracks**: the org file alone, or the attachments too (binary,
  and a past version's chips point at them).
- **Leaving the recents** deletes a workspace's index folder today
  (`plans/workspace-vault.md`). History has to survive that, or the user is
  asked.
- **Upkeep**: `git gc` off the main process, and the repo's size at 100,000
  blocks.
- What §8.5's "history scoped to the block's public life" means once a
  block is published (phase 3).

### Beyond the other tools (2026-10-05)

From a brainstorm on what Aleph can do that Notion, Tana, Logseq and
Obsidian don't, each idea following from a bet Aleph has already made: the
org file, clones that are the node, addressable blocks, the open network.
None joins a phase's queue; the local ones are `[FEATURE]` entries a phase
takes when the author picks them. Where each one went:

| ID | Idea | Where it lives |
|---|---|---|
| F1 | Embed modes: live, pinned, watched | Remote embeds: phase 3, Open decisions. Locally, a copy that remembers its source: `TASKS.md`, Outliner. A clone stays the node (spec §2). |
| F2 | Backlinks across the network | Phase 5, Decide first |
| F3 | Forks that follow their source | Phase 3, Open decisions |
| F4 | Typed links | Relations are fields: `TASKS.md`, Properties & tags (a mention into a value) and Graph (edges by field). Ad-hoc keys and T5 were already filed. |
| F5 | Trails | Phase 1, TQ ([`plans/trail-queries.md`](./plans/trail-queries.md)), after TR1–TR3 ([`archive/trails.md`](./archive/trails.md)), removed in TQ0; published trails in phase 3's Open decisions, trails between workspaces in phase 5's Decide first |
| F6 | Where a block came from | Phase 1, with the MCP and the API (the author's answers of 2026-11-14); on the wire, phase 3 |
| F7 | Time travel and a block's history | Phase 1, H2; time travel (H3) parked ([`plans/history.md`](./plans/history.md)) |

Its three principles, narrowed, went into spec §2 and `CLAUDE.md` the same
day: a view the user configures is a block in the file; content written by
anyone or anything besides the user waits for their approval; a feature that
degrades in Emacs needs a written reason.

### Gaps against other tools (2026-10-07)

What someone coming from Workflowy, Tana, Obsidian or Notion would miss in
Aleph's local single player, from a comparison made that day. Every gap is a
`TASKS.md` entry under its area, tagged `[ASK FIRST]`: none starts without
the author, each is planned with the author when it needs a plan, and the
backlog autopilot never takes one. New entries say "from the comparison with
other tools"; entries that already existed took the tag.

**Decided 2026-10-08 and 09**, in a decision round on every `[ASK FIRST]`
and `[QUESTION]` item, the gaps among them. Each entry in `TASKS.md` holds
its answer, and no gap carries `[ASK FIRST]` any more.
- **Joined phase 1**: inline emphasis, spellcheck as a switch, created and
  modified dates, the sticky trail, sort, filter and group with hiding
  completed tasks, figures for PDFs, audio and video, web embeds, default
  values and system fields, clauses relative to the search node, notes in
  the Text clause, natural-language dates, Org's repeaters, the Trash view,
  the command palette, custom shortcuts, tabs and split view, quick capture,
  a URL scheme (the first part of an API), text settings, and Datetime.
  Annotating a PDF joined from the answer on PDF figures. The queue is
  above (DT1 to VZ2).
- **Phase 2**: live reload, with the capture watcher.
- **Phase 3**, the first release, as the switchers' day-one set: import and
  export, block styles and UI translation (icons moved to phase 1 with page
  banners, 2026-11-25). Rows on the clipboard,
  once Claude's third pick here, shipped 2026-10-07.
- **Phase 4**: sync between the author's devices.
- **Parked**, each with what brings it back: tables, math, diagrams,
  formulas and rollups (back on 2026-12-01, as FX), find and replace, the local graph and its filters
  (the local graph back on 2026-10-22, in EA14), reminders, the web clipper, plugins, the API's reading and writing part,
  vim mode, themes and custom CSS, cover images, links in notes, T5, T8's
  views, and generative AI.

Editing on the phone stays phase 2's Decide first, question 7. Generative
AI stays parked and undecided (spec §16).

---

## Decisions log

Settled questions, kept here so they aren't relitigated:

- **Search query storage** → keep JSON, store the property key in place of
  the `propertyId` UUID. See O2. *(2026-08-27)*
- **Mixed text+pill values** → written on the value's drawer line, whole,
  and a pill inside a value counts as a reference to its target. Replaces
  "promote mixed content only" (2026-08-27). See
  [`plans/o5-value-serialization.md`](./plans/o5-value-serialization.md).
  *(2026-09-25)*
- **Search results leave out the workspace's structure**: anchors,
  calendar year/month/day nodes, tag blocks, property definitions and
  their containers. Calendar nodes may come back when a criterion needs
  them. The tag list behind pickers and `#` is uncapped. *(2026-09-25)*
- **The Library files itself** → it holds tagged nodes, clones (two or
  more other places), link targets with no place, and orphans, which are
  marked and filterable; no manual writes; a new Home section for the
  user's outline. Replaces "orphaned Library copies → keep, make visible"
  (2026-08-27). See O7. *(2026-09-26)*
- **Property definitions are workspace-global, matched by name.** Adding
  `due-date` to a second tag reuses the existing definition and its type,
  and a type change from any tag changes it everywhere. Per-tag overrides
  would be a separate scope.
- **The Electron port's locked decisions** (full log in
  [`plans/electron-port.md`](./plans/electron-port.md)): `better-sqlite3`;
  a hand-written org scanner with a hand-ported serializer; **Aleph is
  GPL-3.0-or-later**; CSS drag regions on inert spacers only; a
  self-hosted icon-font subset. *(2026-09-11)*
- **The five phases** and the decisions under [The plan](#the-plan).
  *(2026-09-29)*
- **X1, export, deferred** at the author's word; Parked in phase 1.
  *(2026-09-30)*
- **The embedding model** ships in the installer, under MIT or Apache 2.0
  only, so EmbeddingGemma is out; S1 compares the candidates.
  *(2026-09-30)*
- **The embedding model: granite-embedding-97m-multilingual-r2** (Apache
  2.0 end to end). Picked over bekko-a8m and granite-311m, whose tokenizers
  come from Gemma. Semantic search indexes one document per block (the
  block, its parent and grandparent, its tags and fields); keywords come
  from FTS5 with a spelling fold, and Orama is out. See S1's plan.
  *(2026-09-30)*
- **Cmd+F shows two groups**: Matches (what the text holds, typos and
  notes included) above By meaning. Replaces "one box, keyword and meaning
  fused" (2026-09-30): in S1 every fused ranking scored below meaning
  alone. See S3's plan. *(2026-09-30)*
- **No Intel Macs.** The macOS build is Apple silicon only; onnxruntime-node,
  which semantic search runs on, ships no Intel build anyway. *(2026-09-30)*
- **Scale** → P1 (the index outlives the launch) before semantic search,
  which needs its store; P2 and P3 at the end of phase 1. Claude's call, on
  Miguel's "I'll let you decide", after measuring
  ([`plans/t7-tag-inheritance.md`](./plans/t7-tag-inheritance.md), Scale).
  *(2026-09-30)*
- **A clone stays the node** → embed modes (pinned, watched) apply to
  remote embeds, in phase 3, and locally to a copy that remembers its
  source, as template copies do. See
  [Beyond the other tools](#beyond-the-other-tools-2026-10-05). *(2026-10-05)*
- **Typed links are fields** → a relation is a field whose values are nodes,
  and `[[id:…]]` gains no relation slot. *(2026-10-05)*
- **History is git, in app data** → one repo per workspace at
  `workspaces/<key>/history.git`, the workspace folder its work tree, never
  shown to the user; §8.5's per-block cap goes. See
  [Versioning and history](#versioning-and-history). *(2026-10-05)*
- **Three principles adopted** → a configured view is a block in the file;
  outside writes wait for approval; the Emacs test. In spec §2 and
  `CLAUDE.md`. *(2026-10-05)*
- **A trail is a node kind** → `:KIND: trail`, like code blocks and search
  nodes; no tag is required, and a tag's setting can add it to every new
  trail. Replaces F5's filing note (a `#trail` tag). See TR, phase 1.
  *(2026-10-07)*
- **Walks are recorded always, locally** → a rolling 14-day log in the
  index, a local convenience beside the trash list; a walk reaches the file
  only when kept. No per-block exclusion: sharing's privacy features cover
  what leaves the machine. *(2026-10-07)*
- **History joins phase 1** as H1–H3, after the queue. Aleph bundles its
  own git from H1 (dugite's build); commits are plumbing from the text
  Aleph holds, with no work tree; history tracks the org file alone; a
  version of a node is the page; Restore stays inside the page: rows added
  since stay, rows removed since come back, and nothing outside the page
  changes, a node that also lives elsewhere coming back as a copy. H3, time
  travel, parked. See [`plans/history.md`](./plans/history.md). *(2026-10-08)*
- **Every `[ASK FIRST]` and `[QUESTION]` item decided** in one round:
  twenty stages join phase 1's queue in the author's order (DT1 to VZ2),
  the rest wait for a named phase or are parked with what brings them
  back. The answers sit under each entry in `TASKS.md`; the Gaps section
  above has the tally. *(2026-10-09)*
- **Date values are Org timestamps** → every Date value is an active
  timestamp, `<2026-10-08 Thu 14:00-15:30>`, a day `<2026-10-01 Wed>`;
  the day links written today are rewritten once. Emacs's agenda shows
  them at their hour and its date keys edit them (checked in Org 9.8.7);
  the day's "Appears as" comes from the index matching dates. Time is a
  flag on Date, and a duration one range in one field. See DT1.
  *(2026-10-08)*
- **The Emacs decisions** ([`plans/emacs-org-file.md`](./plans/emacs-org-file.md))
  → the Library layout stays (D1); the calendar takes datetree names
  (`2026-09-24 Thursday`); a field's later values are written as
  `:key+:`, since Org returns only the last of repeated keys (checked);
  tags are read after one space, as Org reads them; `ref:` stays; user
  keys that match Org's special or meaningful properties take the
  `slug@…` form. *(2026-10-08)*
- **A property value can hold children**, and a value several blocks
  share is a clone under the outline's clone rules. Joins phase 1 in FD.
  *(2026-10-09)*
- **Scale, again: a million blocks**, every gesture a quarter of a second
  or less; a folder of `.org` files, reversing P2's one file; the phone
  always current, and live search by change. The efficiency audit's
  answers; see [EA](#ea--a-million-blocks). *(2026-10-21)*
- **A CRDT holds the truth between devices** (Loro, pending EA7), the org
  files its projection; the phone a full peer that edits in phase 2 (M6,
  M7), reversing phase 2's question 7; Org kept; the drawer trimmed, with
  `:CREATED:` carried by the UUIDv7 ids of new rows (reversed 2026-11-20:
  every heading writes `:CREATED:` again, built 2026-11-21); the Trash's rows in
  `.aleph/trash.org`; semantic vectors as int8; the Graph on a
  neighbourhood. See [EA](#ea--a-million-blocks) and
  [`plans/efficiency-refactor.md`](./plans/efficiency-refactor.md).
  *(2026-10-22)*
- **Loro, in buckets**: about a thousand Loro documents, each the blocks
  whose ids fall in it and their child lists, after EA7 measured one
  document of a million blocks at 1 to 2.4 GB (Automerge 3 at twice that).
  A move between parents is a remove and an insert, repaired after a merge.
  See [`plans/ea7-the-crdt-measured.md`](./plans/ea7-the-crdt-measured.md).
  *(2026-10-25)*

---

## Former Parts

The roadmap was organised in Parts until 2026-09-29. Plans, commits and
`TASKS.md` still name them.

| Former | Now |
|---|---|
| Part 0 — Electron port | Part A closed 2026-09-22 (archived). A8 and Part B's ledgers run alongside phase 1. Distribution and auto-update → phase 3, R1. The Vite upgrade → `TASKS.md`, Tests & tooling. |
| Part 1 — Tag & property layer | Stages 1–4 and 6 shipped (archived). Stages 7, 8, 9 → phase 1 as T7, T8, T9; T8 parked 2026-09-29. Stage 5 → T5, parked. Cross-cutting #3 → phase 3, N2. |
| Part 2 — Publishing & MVP | Phase 3; its phases A–F → N1–N6. |
| Part 3 — Outliner fundamentals | Complete 2026-09-26 (archived). Its decisions log is above. |
| Part 4 — Semantic search | Phase 1, S1–S4. |
| Part 5 — Interaction polish | Phase 1, U. |

---

## Cross-roadmap conventions

- Every stage ships as its own PR. Don't batch.
- Every schema change is a new migration file (CLAUDE.md rule §6),
  forward-only.
- Shared types first (CLAUDE.md rule §3), service second, hook and UI
  last.
- A phase's or stage's "Decide first" questions are answered before its
  code starts.
- Mark stages here `(✅ shipped <date>)` as they land, in the same commit
  as the implementation. Move a shipped stage's write-up to
  `archive/roadmap-shipped.md` and leave its one-line row here.
- **Before a phase ships, the Windows and Linux builds run** (the Ports
  workflow, `.github/workflows/ports.yml`, by hand, never on push; your
  answers of 2026-11-14), so a Mac-only call fails there first. What is the
  Mac's alone lives in `electron/main/platform.ts` and `src/lib/platform.ts`,
  keys are read by role (`isModKey`: Cmd on the Mac, Ctrl elsewhere), and
  what a phone reads and writes is `docs/formats/snapshot-and-captures.md`.
- **Aleph's version moves with the stages** (the user's answers of
  2026-11-14): `0.phase.stage` until the first public release, which is
  `1.0`, held in the repo's root `package.json` alone, which the desktop
  build (`packages/desktop/scripts/aleph-version.mjs`) and the phone's
  (its Version build phase) read, each adding the build's count of commits
  and its commit: "0.1.65 (1720 · 1b7aac98)", shown in Settings › About,
  macOS's About panel and the phone's root list. The commit that ships a
  stage raises the stage; a phase's first stage raises the phase and sets
  the stage to 1. That commit gets a local tag, `v0.phase.stage`, pushed
  with the rest when the author says. The stage is the count of stages the
  roadmap and its archive mark shipped under the phase, each ID once: 65
  for phase 1 on 2026-11-14.
- Items (bugs, ideas, small fixes) live in the issues of
  `macedotavares/aleph-backlog` (`docs/backlog.md`). A stage names the items
  it takes; the Next Up issue lists them.
- When picking up a stage, plan it in `docs/plans/<stage-name>.md` before
  coding. The plan is for that PR; this roadmap is for the program.
