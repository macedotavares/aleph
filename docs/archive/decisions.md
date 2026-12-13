# Decisions log

Moved verbatim from `docs/roadmap.md` on 2026-12-13 (backlog #1596,
`docs/plans/lighter-process.md`, item 7). Settled questions, kept so they
aren't relitigated; a decision taken after that date is appended here, with
its date, in the commit that takes it.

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
