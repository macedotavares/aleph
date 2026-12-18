# The backlog in Aleph

Superseded on 2026-12-02 by [`backlog-in-issues.md`](./backlog-in-issues.md): the
Inbox stays in Aleph, and the items moved to GitHub issues.

Aleph's backlog moves from `TASKS.md` into the live workspace, under
🔘 Aleph (#projecto) › ✅ Tasks, which you made on 2026-10-19 with Inbox,
Next Up, Open, Parked and Done. You write in its Inbox in Aleph; Claude
files and keeps it there with tags, fields and search nodes, writing the
org file from outside. The backlog becomes Aleph's standing test of its
tasks, its fields, the org round trip, and live reload
([`live-reload.md`](./live-reload.md), LR1).

Your answers, 2026-10-19:

- Live reload first. Until LR1 ships, Claude writes the file only with
  Aleph quit; the port is such a write.
- A Claude Code session you direct writes as you do, like a script you
  run: rule §11 gains a line saying so, and History keeps each version.
- An item's type is a tag; its area is its place under Open. Critical, Ask
  first and their kind are flags, kept in one multi-option field.
- `TASKS.md` becomes a pointer to the workspace.
- During a session, a watch on the file wakes Claude when a row lands in
  the Inbox, and Claude files it then.

## The model

```
🔘 Aleph                       #projecto
  ✅ Tasks
    Inbox                      you write here
    Next Up                    numbered rows, each mentioning an item
    Open
      Outliner                 one node per area
        <the outcome sentence> #bug, Flags: Critical
          (note) Filed 2026-10-18, from your Inbox ("…")
          Claude, filing: …
          Your answer, 2026-10-19: …
    Parked
      <the outcome sentence>   #feature, Brings it back: …
    Done
      2026-10-19, <the batch>  shipped items, moved at each filing
    Waiting on you             search nodes
    Phase 1
    Open bugs
    Shipped this week
```

**Tags.** `#backlog` extends `#tarefa`, so every item takes its task box
(`estado`, ticked as `terminado`, T9). Five tags extend `#backlog`, one per
type: `#bug`, `#improvement`, `#feature`, `#question`, `#chore`, each with
its own colour.

**Fields on `#backlog`**, each written only when set:

| Field | Type | Holds |
| --- | --- | --- |
| Flags | text, several values, fixed options | Critical, Ask first |
| Plan | text | the plan's path in the repo |
| Commit | text, several values | the commits that shipped it |
| Brings it back | text | on a parked item, what brings it back |
| Waits for | number | the phase an item waits for, 2 to 5 |

**An item** is a row whose text is the outcome sentence. Its note (the
line Opt+Enter adds) is the Filed line with your words. Its children are
rows, in order, each with its label, as in `TASKS.md` (`Claude, filing:`,
`Your answer, <date>:`, `Claude, <date>:`, `Status:`): each `TASKS.md`
note line becomes one row. A ported item's `:CREATED:` is its Filed date.

**Text.** Backticks become inline code (`~code~` in the file, C2), bold
becomes Org's `*bold*` (E1), and a Markdown link to a plan becomes the
path as code, with the plan also in the item's Plan field.

**Next Up** holds numbered rows, each a mention of an item with words
beside it (`[[id:…][VZ3]], the rows inside a day windowed`): a row that
is a link and nothing else would be a clone, whose home moves to the
Library. Each row is a checkbox, open while its stage is ahead and ticked
when it ships, its text keeping the date ("25. Cmd+F names first, shipped
2026-10-20."). Your word, 2026-10-20: "you keep using emoji checkmarks even
in this system where we have access to actual checkboxes and properties."

**Done** holds shipped items under a dated row per filing, newest first,
as `docs/archive/done.md` held them under dated headings. Since
2026-10-19 it holds that file's items too (below, Done, filled).

**Views.** Four search nodes under ✅ Tasks: Waiting on you (a
`#question`, or Flags holding Ask first, open), Phase 1 (open, Waits for
empty), Open bugs (`#bug`, open,
grouped by area where V1's grouping reaches it, sorted by date otherwise),
Shipped this week (`#backlog`, done, changed in the last 7 days).

## The port

A one-off script, kept in the scratchpad: it reads `TASKS.md` and writes
the subtree, the six tags and the four fields into a copy of
`evalspace.org`.

1. Built and run against the copy, loaded hidden in the packaged build
   (`ALEPH_BACKGROUND=1` and a throwaway `--user-data-dir`, the probe
   that measured LR1).
2. Checked there: the tags, the fields and every item load; the number of
   open items in `TASKS.md` equals the items under Open and Parked; the
   first save writes the copy back unchanged, which is the round trip.
3. Then the live file: Aleph quit, the file compared with the copy's
   source (`cmp`), backed up, written, Aleph opened. Auto mode refuses
   writes to `evalspace.org`, so this step runs in Manual mode, or as one
   command you paste in Terminal.app.

What moves: the open items of every area, Parked, and the current Next
up queue. What stays in the repo: `TASKS.md` whole, moved verbatim to
`docs/archive/tasks.md`, with its dated ordering decisions, and
`docs/archive/done.md`, both frozen. `TASKS.md` at the root becomes a
pointer: where the backlog lives, its `aleph://` link, and the archive.
(Revised 2026-10-19, at your word: `done.md`'s items moved into Done too,
below, Done, filled.)

## Working the backlog after the port

- **Reading**: the file, at any time. Aleph saves a second after each edit.
- **Writing**: a dev script in the repo, run as `pnpm backlog …`, as
  `pnpm walks` is: list the Inbox, move a row under an area, add a child
  row, set a field, add a tag, tick an item. It edits the text as an Emacs
  user would, every heading with its full drawer, writes the file whole
  (to a temporary file, then renamed), and refuses when the file changed
  while it worked. Before LR1, it refuses while Aleph runs. Your answer,
  2026-10-19: it changes the file through Aleph's services, as the port
  does (below, The move, done).
- **The Inbox watch**: `pnpm backlog watch` prints each row that lands in
  the Inbox; run under the Monitor tool during a session, each line wakes
  the session to file it.
- **Shipping**: the commit ships the code; the tick, the Status row and
  the Commit field follow it in the workspace. That pair takes the place
  of "ticked in the same commit".
- **CLAUDE.md**: the backlog section names the node and the script; rule
  §11 gains its line; the `backlog` skill's routine holds (filing, the
  picker, the labels), with the workspace in place of `TASKS.md`; the
  autopilot reads the workspace too. The memory follows.

## Order

1. LR1, planned in [`live-reload.md`](./live-reload.md), its own PR.
2. The port, after LR1, so the first filing after it lands live.
3. The script and the watch, with the port.

## Decide first, answered 2026-10-19

1. **Tag names**: English, `#backlog`, `#bug`, `#improvement`,
   `#feature`, `#question`, `#chore`.
2. **The Filed line**: the item's note, the one line Opt+Enter adds under
   a row, so your words sit with the item without being a row of it. A
   note holds one line and no links, which the Filed line fits; a link in
   your words stays text there.
3. **Items waiting for a later phase**: a Waits for field.
4. **Done's shape**: a dated row per filing.

## The port, prepared (2026-10-19)

By the backlog autopilot, at your word (TASKS.md, Tests & tooling): the
script, checked on a copy of `evalspace.org`; its run on your workspace is
yours.

- **The script** is `packages/desktop/scripts/port-backlog.ts`, run as
  `pnpm port-backlog` in `packages/desktop`. It is in the repo, where you
  can run it, and goes once it has run. It loads the file into a
  throwaway index and builds the model through Aleph's own services (the
  tags and their colours and extends, the five fields, the areas, the
  items with their notes, rows and values, the queue, the four search
  nodes), then renders the file with Aleph's serializer, so every drawer
  is written as Aleph writes it. A field's value is a node in the file, as
  your fields' values are; the script takes the text a load of its own
  render gives.
- **The check**, in the script and on the copy: 52 items made, 52 open in
  `TASKS.md`, 52 found when the result is loaded again, and a save of the
  result writes it back unchanged. Outside ✅ Tasks, the Tags, Properties
  and the Library, the one change to the file is your two `#bug` rows
  (below). Loaded hidden in the packaged build: ✅ Tasks › Open lists
  the areas with their task counts; Waiting on you finds 3 items, Phase 1
  finds 42, Open bugs finds 2.
- **As built, beside the model**: a tagged row is filed in the Library
  (O7), so each item's heading is written in the Library and its area
  holds a link line to it, as when you tag a row in Aleph. The open
  stages of Next up (VZ3, RB1, TQ) are plain numbered rows, the rest of
  each line a row under it: they name stages, which aren't items. An item
  with no Filed line (the older ones) has no note. Colours: `#backlog`
  teal, `#bug` red (its own), `#improvement` blue, `#feature` purple,
  `#question` yellow, `#chore` neutral.
- **A question before the run**: your workspace has a `#bug` tag already,
  red, on two rows: "For you, any time before S1: 20–30 queries…" and
  "Homem de Tal". A tag is its name, so the port's `#bug` is that tag, and
  making it extend `#backlog` turns both rows into tasks, listed under
  Open bugs. Take the tag off them first, or say so and the port uses
  another name. Your answer, 2026-10-19: the port takes it off both. It
  does, before it builds, and refuses when any other row carries `#bug`;
  "Homem de Tal", untagged, leaves the Library for its day, 2026-10-04.
  Checked on today's file: 49 items made, 49 open in `TASKS.md`, 49 found
  when loaded again, and the round trip holds.
- **The run**: with Aleph on this session's build (LR1 reloads the file
  as it changes), or quit, in Terminal.app:
  `cd ~/Documents/claude/aleph/packages/desktop && pnpm port-backlog --write`.
  It keeps a copy of the file as it was in
  `~/Library/Application Support/Aleph/backups/`, writes the new text by a
  rename, and writes nothing when its check fails or the file changed
  while it ran. History keeps the version before it too.
- **Left for after the run**, with you: `TASKS.md` moved verbatim to
  `docs/archive/tasks.md` and a pointer in its place, CLAUDE.md's backlog
  section and rule §11's line, the `pnpm backlog` tool and its watch, and
  the skill's routine reading the workspace. The port script goes with
  that commit.

## The move, done (2026-10-19)

- **The run**: from the session, in auto mode, once your settings allowed
  it (`Bash(pnpm port-backlog --write)` in the repo's local settings, a
  line on the workspace in `autoMode.environment`). 49 items, 49 found
  again, the round trip held; Aleph reloaded the file in place, and
  History keeps the version before ("An edit outside Aleph: 195 blocks").
  The port script is gone with this commit.
- **`pnpm backlog`** (`packages/desktop/scripts/backlog.ts`): `show`,
  `apply` and `watch`. A change loads the file into a throwaway index,
  makes the ops through Aleph's services (`createBlock`, `movePlacement`,
  `updateBlock`, `setBlockNote`, `addTag`, `removeTag`, `addPropertyValue`,
  `setTaskState`, `deleteRendering`), renders with Aleph's serializer,
  settles the fields' values as a load does, checks that a save of the
  result writes it back unchanged, and writes by a rename, refusing when
  the file changed while it ran. It refuses a file that isn't as Aleph
  writes it, whose full render would rewrite headings no op touched. The
  watch scans the file with `scanSections` on each change and prints a
  line per new Inbox row.
- **The repo**: `TASKS.md` moved verbatim to `docs/archive/tasks.md`, a
  pointer in its place; CLAUDE.md's backlog section names the node, the
  model and the tool, and rule §11 its line; the roadmap points at the
  workspace. Plans that cite `TASKS.md` cite the file as it was, now the
  archive.

## Done, filled (2026-10-19)

At your word ("i'd like to keep done tasks there as well. move all
archived to aleph://id/5ac5c530-957b-4655-b05a-fae7f93f658f and keep
adding them there as we go along"), Done being that node, with your
answers the same day: every item of `docs/archive/done.md`, the 15 items
ticked in `TASKS.md` that the port left behind (it moved open items only),
and the move itself, ticked in Open; `done.md` becomes a pointer; each
item comes whole.

- **The shape**: Done holds 37 dated rows, newest first: one for
  2026-10-19 (the move, the 15 left over), then `done.md`'s 36 headings,
  each a row with its text. Under them, 525 items, each the outcome
  sentence tagged with its type (`#backlog` alone for the 8 older items
  with none), its Filed line the note, its labelled lines child rows, the
  Plan and Flags fields as `done.md` named them, and ticked. As every
  tagged row, each is filed in the Library, its dated row holding a link
  line to it: the Library's top level went from 824 nodes to 1,348. The
  one paragraph between items in `done.md` is a plain row in its place.
- **The dates**: an item's `:CREATED:` is its Filed date (else its
  section's), each child row's the date in its label, and its tick's
  `CLOSED:` and `:UPDATED:` the date in its Status line. Shipped this
  week lists the 137 items done since 2026-10-12, which is what it means.
  `pnpm backlog` gained `created` on `add` and `on` on `tick` for it.
- **The text**: built with Aleph's own `writeInline`, so code, bold and a
  stray `~` read back as written; a link to a file in the repo is its
  path in code, as the port wrote them.
- **Found on the way, fixed first**: six items show a link's syntax in
  code (`~[[id:…][X]]~`), and the link line to each loaded back as a
  block of its own, since a label's `[[` read as a nested link. The
  label's `[[` is escaped now (`link-label-escaping.md`, 2026-10-19).
- **The check**: on a copy of `evalspace.org` and then on the file itself,
  every one of the 1,688 rows made holds the text, note, tag and dates
  meant; no heading the file had before changed; a save writes it back
  unchanged. The file went from 855 KB to 1.86 MB; Aleph's rebuild of
  its index at launch took 567 ms (about double, measured on a copy).
  History keeps the version before ("An edit outside Aleph: 1691 blocks").
- **From here**: each filing moves the items ticked before it into a new
  dated row at the top of Done (CLAUDE.md). Your word, 2026-10-20: "i love
  the way you bundle Done items. keep that."

## The schema, revised (2026-10-19)

At your word ("you should add the aleph project to those tasks, right? and
maybe leverage Aleph's property tables more exhaustively to hold dates and
states?", and "feel free to change those task-management schema"), with
your answers the same day: the phases as initiatives, two dates on
`#tarefa` with a new Task done variable, estado for every state, and Parked
as a view. The schema edits were yours, in Aleph; the per-item writes were
the tool's.

- **The project**, through your own chain (`#tarefa` › `iniciativa` ›
  `#iniciativa` › `projecto` › `#projecto`): six `#iniciativa` nodes under
  🔘 Aleph, each `projecto: 🔘 Aleph`, as your initiatives sit under their
  projects: Phase 1 — Local single player (`em curso`), Phase 2 to Phase 5
  by the roadmap's headings, and Unscheduled (`activo`). Every item's
  `iniciativa` is its phase: the 525 done and the open ones in Phase 1
  but the 12 that waited for a later phase (10 in Phase 3, one each in
  Phases 2 and 4), the 23 parked in Unscheduled. `iniciativa` and
  `projecto` are part-of fields, listed as Tarefas and Iniciativas: 🔘
  Aleph lists its phases, each phase its tasks (Phase 1, about 545), and
  "part of 🔘 Aleph" finds every one. `Waits for` is gone; the Phase 1
  search reads `iniciativa`.
- **The dates**: `criada` (set by Block created) and `concluída` (set by
  Task done, built for it: `system-variables.md`, Task done) on `#tarefa`,
  live, read only, written nowhere per row.
- **The states**: `estado` on every item: `activo` (29 open), `pausado`
  (23 parked), `terminado` (527 ticked); `em curso` while one is built.
  Parked is a search node (`#backlog`, `estado` `pausado`); its link lines
  went, the parked items live in the Library. Revised 2026-11-16 (below).
- **Found on the way, fixed**: a search on `#backlog` offered none of the
  fields it has through `#tarefa` (`t7-tag-inheritance.md`, 2026-10-19).
- **Checked**: on a copy, then the file: 579 items, each with its phase and
  estado; no tick or time moved; no heading changed but the items' own
  drawers. The searches, run through Aleph's own query on the file: Phase
  1 finds 17, Parked 23, Waiting on you 4.
- **What is product and what is ours**: Task done and the two fixes are
  Aleph's, each in its own commit, filed in the backlog. The tool's ops and
  this schema are the backlog's alone: no app code names ✅ Tasks, its
  lists or `#backlog`.

## The apps (2026-10-22)

With the phone app built (phase 2, M1 to M4), you asked: "now that we're
building a mobile app as well, how shall we organize the backlog? one per
app? using tags to distinguish what applies to one, both, or the backend?
how will you know what i'm talking about when i start a new session?"

Your answers, 2026-10-22:

- One backlog, with a field for the app. Two backlogs would cut in half
  the work that crosses between the apps (the snapshot is their contract,
  the desktop files the phone's captures, the phone's row checklist moves
  with every desktop row), and the roadmap is one queue. An item's type
  is its one tag, and Flags set the pattern for a facet: a field with
  fixed options.
- A capture made on the phone stays on its day until you move it to the
  Inbox; the watch reads the Inbox alone.
- Claude adds the field, through `pnpm backlog`.

**The field**: `App` on `#backlog`, text, several values, fixed options
Desktop, Phone and Server (`packages/api`), `:app:` in a drawer. It names
the apps an item's work changes. The area stays what you see, and the
phase says when: phase 2 held desktop work (V2, M2), and a phone bug filed
after it still belongs to the phone.

**As set**: on the 63 items open or parked (39 and 24). Phone on 14, each
also Desktop: what a row or a page shows (block styles, icons, tables,
math, diagrams, cover images, the special bullets' colour, pills in a
note, numbers by locale), and UI translation, sync between your devices,
Aleph's version, `:ORIGIN:` and reminders. Server on one, the Tauri and
Supabase leftovers. None on two, the Dependable Ideas brief and where the
archived items are, which concern the docs and the backlog. Done keeps
its items as they were: they are desktop work.

**The tool** gained two things for it: a `define` op, which makes a field
on a tag as a new row in its Fields does (the definition, its Options when
its values are fixed, the binding), and a `query` and `view` on `add`,
which make the row a search node with its view.

**The Phone search**, under ✅ Tasks after Open bugs: `#backlog`, open,
`estado` other than `pausado`, `App` holding Phone; newest first, with
each result's path, as Open bugs shows them. Run through Aleph's own
query on the file: it finds the 6 open items that carry Phone.

**How a session knows**: CLAUDE.md's backlog section holds the rule. The
phone reads and captures, and edits nothing else, so typing, editing,
dragging, Settings, History and the Graph are Desktop; "phone", "iPhone",
"mobile", or a screenshot with iOS's status bar is Phone; a change to what
a row or a page shows is both. When your words fit both apps and nothing
picks one, Claude asks, in one question, before filing or coding.

## Revised 2026-11-16: Parked holds its items

Your word of 2026-11-16, on two Trash entries whose path began at a parked
item: "in this particular case, i'd rather have the parked items under a
Parked section of the backlog, not loose in the Library." Parked is a row
under ✅ Tasks again, between Open and Done, its 24 items under it in the
order they were made; the search node went to the Trash. Each item keeps
its heading in the Library's file for the month it was made, and Parked
holds a link line for each, as an area does for its open items. Parking an
item sets `estado` `pausado` and its `iniciativa`, and moves it from its
area to Parked (`move … to parked`); unparking moves it back to its area.
`estado` still says which items are parked, so a search for `pausado` and
Parked's rows list the same items.
