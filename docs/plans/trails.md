# Trails: the trail node, the walk, and Came by

From F5 in the backlog (the 2026-10-05 brainstorm), a reading of Bush's "As
We May Think" on 2026-10-06, and a conversation in another Claude chat on
how trails could be found and cleaned up by themselves
(<https://claude.ai/share/f3d52e73-9d16-426a-8cf0-6fac4bcd5382>).

**Status: planned 2026-10-07; TR1, TR2 and TR3 shipped the same day** (As
built under each). Three stages, one PR each, in phase 1 before its exit: TR1 the trail
node, TR2 recording, TR3 Came by and Keep.

## Your answers (2026-10-07)

- A trail is a kind of node of its own, like a code block or a search node.
  No tag is required. A tag can carry a setting that adds it to every new
  trail.
- Recording is always on. Nothing reaches the file until you keep a walk.
- Came by is a caption line under the title.
- A kept trail goes to today's day.
- The stop rule below matches how people would work in Aleph. The
  mechanism has to stay pliable, so it can be tuned as we go.
- No "never record this block" setting: sharing's privacy features cover
  what leaves the machine. Parked.
- Before phase 1's exit.

Later the same day:

- The keys that step along a trail are Cmd+Opt+↑ and ↓. A chord on `[`
  or `]` takes Option on a Portuguese layout, three keys for one step.
- A trail's bullet is three dots joined by a line. You may redraw it later.
- Walks are reviewed on the day they were walked: a Walks section on each
  day's page ([Walks on the day](#walks-on-the-day)). It shows every walk of
  3 stops or more, the ones that ended in something made marked, and a walk
  kept from an earlier day becomes a trail on that day.
- Came by with several walks counts them, as proposed
  ([Came by](#came-by)).

## From Bush

Bush's memex (1945) ties two items together, "the important thing", and a
chain of ties is a trail: named, entered in a code book, read in turn with a
lever, fast or slow. Each tie is recorded on both items, an item sits on any
number of trails, and the owner inserts comments and branches side trails
along the way. The trail is built while working: the bow-and-arrow
researcher ties items as they turn up, and years later the trail is there when a
conversation turns to it.

Aleph has most of the 1945 mechanism. A clone is the node in another place,
so a node sits on many trails; References lists every place, so the tie
shows from both ends. What a hand-made list of clones lacks is the reading
(next and previous along the trail, and the trails that meet at a node) and
the making: a trail nobody had to write. TR1 adds the reading, TR2 and TR3
the making.

Bush's social half, trails passed to a friend and "linked into the more
general trail", belongs to phases 3 and 5 ([Later phases](#later-phases)).

## Words

- **Walk**: what Aleph records as you move through the workspace. Local,
  rolling, never in the file.
- **Stop**: a node on a walk or a trail.
- **Trail**: a node of kind `trail`, made by hand or kept from a walk. In
  the file.
- **Path**: the breadcrumbs, the way you came through the outline (spec
  §11.12). The spec and the code call these "the trail" today; TR1 renames
  them, since References already calls an entry's crumbs its path.

## What the app has today

Read from the code on 2026-10-07.

- **Kinds.** `BlockKind` in `packages/shared/src/types/block.ts` is
  `search | code | options | fields | template`. The parser reads any
  `:KIND:` value (`packages/org/src/parse.ts:372`) and the loader checks
  only the kinds it handles, so `:KIND: trail` loads today, as a kind
  nothing acts on.
- **Clones.** A node appears at most once under any one parent (spec §7.1).
  A clone's children and note are the node's own: they show at every place
  the node sits.
- **Navigation.** `NavigationContext` keeps the hoist stack and Back and
  Forward in memory. Every view change goes through `pushView`. The path's
  start is `trailFrom` (`jumpTrailFrom` for a jump).
- **Writes.** Every renderer call reaches the main process through one
  dispatcher, `electron/main/ipc/index.ts:57`, which looks the channel up
  in `ipc/registry.ts`. Aleph's upkeep (Library filing, template copies,
  labels following renames) runs inside the services, behind those calls.
- **Local tables.** `loadIntoSqlite` keeps `trash`, `graph_node_positions`,
  `asset_widths` and `schema_version` through a rebuild
  (`org-sync/load.ts:84`). Spec §3.2 calls them local conveniences: losing
  the index loses them and nothing else.
- **Tag settings.** T9 added task rows to a tag's settings and four drawer
  keys after `:EXTENDS:`, written only when set
  ([`t9-tag-driven-tasks.md`](./t9-tag-driven-tasks.md)).
- **Peeks.** An Alt+click on a link opens the target in place
  (`PortalView`), with no navigation.

## TR1 — The trail node (M)

### In the file

```org
*** Why step 3 loses people
:PROPERTIES:
:ID: …
:CREATED: …
:UPDATED: …
:KIND: trail
:END:
**** [[id:…][Onboarding funnel]]
**** [[id:…][Interview 14]]
**** The interview and the funnel disagree on where people stop.
:PROPERTIES:
:ID: …
:END:
**** [[id:…][Habit formation]]
**** [[id:…][Step 3 asks for commitment before value]]
```

(Times left out of the comment row's drawer.)

A trail's children are its stops, in order: placement lines for nodes that
live elsewhere, and rows of its own. A row of its own is a comment, Bush's
"comment of his own", linked into the main trail. A side trail is a trail
nested among the stops, with stops of its own. Emacs reads the whole thing
as a heading with links under it, so rule 4 of `CLAUDE.md` holds with no
companion.

A stop's children and note belong to the node, so they show everywhere the
node sits. A remark about a stop on this trail goes in a row next to it.

`TRAIL_KIND = 'trail'` joins `BlockKind` first (rule §3), then the loader,
the serializer's round trip, and a test.

### Making one by hand

The row menu's "Turn into trail" and "Turn into plain block", as for search
nodes. A plain block keeps its children, which become the stops. Code
blocks, search nodes and the system containers don't offer it. An untitled
trail reads "Untitled trail". Its bullet is three dots joined by a line,
a line glyph like the search node's, entered in `design-system.md` with it.

### Walking

Hoist a stop from a trail's page, and the stop's page shows a bar under the
breadcrumbs: previous, "Why step 3 loses people · 4 of 6", next. Previous
and next open the neighbouring stops with the trail kept in the view, so
the bar stays as you go. Cmd+Opt+↑ and ↓ step each way, held to step quickly
(Bush's lever, "rapidly or slowly"). The arrows read as the trail's page
lists its stops, top to bottom, and they sit beside Cmd+Opt+← and →, which
act on the whole view too. Arrows are the same on every layout. On a side trail the bar is the side
trail's, and its last stop offers the way back to the main trail.

The trail the view came by is view state: a field on `AppView`, beside the
path's start. It's in no file, and Back returns along it.

The bar is a decoration on the hoisted view (rule §10).

### Junctions

On any node's page, References lists the places the node sits. A place
under a trail reads "Why step 3 loses people · 4 of 6", and a click opens
the node with that trail in the view, so the bar appears. A node reached by
a jump shows every trail through it this way. This is a decoration on the
References entry (`ListedBlockEntry`, `ClonedBlockEntry`), per rule §10.

### A tag for new trails

*Superseded 2026-10-07 by one trail tag chosen in Settings › Trails (TR1 as
built, below).*

A tag's settings gain a row after the task rows: `◦ New trails · Add` (or
`Don't add`, the default). The drawer key is `:TRAILS: on`, after the task
keys, written only when on. Every trail made from then on carries the tag,
by "Turn into trail" or by Keep (TR3). A tag that extends this one doesn't
inherit the setting. `CLAUDE.md`'s list of a tag block's drawer keys gains
`:TRAILS:` in the same commit.

### Finding trails

A Kind criterion in search nodes: is a trail, a search node, or a code
block. It sits with the open question about types on blocks (`TASKS.md`,
Properties & tags), which it doesn't settle: a kind is what the block is
for, and a type was inferred from content.

### The path rename

The breadcrumbs' "trail" becomes "path": spec §11.12, the plan
[`library-out-of-paths.md`](./library-out-of-paths.md), `trailFrom`,
`jumpTrailFrom`, and their comments. No behaviour changes.

### TR1 tests

The org round trip for `:KIND: trail` and `:TRAILS:`; stop positions and
neighbours across comments and side trails; e2e: a trail made by hand,
walked to its end and back, and its junction in a stop's References.

### TR1 as built (2026-10-07)

Where the build differs from the text above, or settles what it left open:

- **The trail the view came by is the path.** The plan put it in a field
  on `AppView`. The path already is one: a page whose path ends at a trail
  is a stop on it, so a hoist from the trail's page, a step and a junction
  all open it that way, Back and Forward carry it, and a side trail is the
  entry before it. No new view state (`lib/trail-walk.ts`,
  `useTrailWalk`). One consequence: a jump into a row whose home is a trail
  (a comment) shows the bar too, since the trail is its parent.
- **Every child is a stop**, comments included: read in turn like the rest,
  and counted in "3 of 5".
- **A side trail is a branch.** On its own page, Next and Cmd+Opt+↓ go on
  along the outer trail; a stop hoisted from it enters it. Its last stop's
  "Back to <trail>" opens the stop after it on the outer trail, or the side
  trail itself when it is the last there.
- **On a trail's own page**, Cmd+Opt+↓ opens its first stop. No bar shows
  there.
- **The bar** is Previous, the trail's glyph and name (a crumb: it opens the
  trail), the place, and Next, with the `.btn` primitive the calendar's
  Previous day uses (design-system D57). A step cross-fades as a day to the
  next does, and the page waits for its bar as it waits for its rows.
- **The junction** is a chip on the trail's row in Cloned in, "2 of 5". It
  opens the page's own node under the trail's path, so it navigates by the
  path, as a crumb on an entry does.
- **The trail tag reaches the trails there are** (your answer, 2026-10-07,
  after "My first trail" stayed without `#diário`, which was set after it
  was made): choosing it tags every live trail outside the schema, in the
  same undo step; choosing another, or none, takes the old one from no
  trail. A trail never takes a tag from its stops.
- **A trail takes no Template rows** (your answer, 2026-10-07): a tag's
  Template would add rows that read as stops, so `seedLineageTemplates` and
  `broadcastTemplate` leave trails out, whoever tags them.
- **One trail tag, chosen in Settings** (your word, 2026-10-07: "I don't
  want to pollute the settings of all the tags just because of one or two
  that will be chosen for trails"). Settings › Trails picks one tag or
  none, or makes a new one from what is typed; the row left the tag's own
  settings. The file is unchanged: `:TRAILS: on` on that tag's drawer, now
  on one tag at most (`getTrailTag`, `setTrailTag`). The Settings pane drew
  over its own popovers, so it sits under every popover now (990).
- **The Kind clause** is `{"kind":"block-kind","is":"trail"}`, with search
  nodes and code blocks as the other two, and Not for the rest.
- **The rename** covers the code, its comments and spec §11.12;
  [`library-out-of-paths.md`](./library-out-of-paths.md) gained a note on
  the new word at its top, its text left as written, since a find-and-replace
  there collided with the "path" it already used for an entry's crumbs.

Tests: `org/src/trail.test.ts`, `services/trails.test.ts`,
`lib/trail-walk.test.ts`, the kept-index and writer cases, and
`e2e/trails.spec.ts`.

## TR2 — Recording (S, then two weeks of use)

TR2 records walks and shows nothing but a switch. TR3's numbers come from
two weeks of your own walks.

### What's recorded

More than TR3's first rules use, so a rule can change later with the data
already there:

- **Views**: every view change, with the node, the gesture (hoist, jump,
  Back, Forward, a section, a References entry) and the path. The renderer
  sends it from `pushView` through the data service, a call that returns
  nothing.
- **Peeks**: an Alt+click portal opening and closing.
- **Row focus**: the row holding the caret, as a span from entering to
  leaving.
- **Actions**: after a write channel returns, the dispatcher
  (`ipc/index.ts:57`) logs the channel, the block, its parent, and the page
  on screen. A map in the walk service names the write channels and how to
  read each one's block, and a new or renamed channel shows up as a test
  failure. Upkeep inside the services makes no calls of its own, so the log
  holds what you did.
- **Attention**: window focus and blur, and the system's idle time
  (Electron's `powerMonitor`) sampled while the window has focus.
- **Sessions**: launch and quit.

### Where

A table, `walk_events`: time, kind, block, page, and a JSON detail. A new
kind of event needs no migration. The table is a local convenience: it
joins the keep-list in `loadIntoSqlite`, stays out of
`kept-index.test.ts`'s comparison, and no writer trigger reads it. Events
older than 14 days go at launch. Leaving a workspace's recents deletes its
index, and the log with it. A new migration file creates it (rule §6).

A day of heavy use is a few thousand events, so 14 days is tens of
thousands of rows.

### The switch

"Record walks", on by default, with the app's other preferences. Off, the
log takes nothing.

### The replay script

A script reads a workspace's index (read-only, beside the running app) and
prints the last days' walks: the raw events, the walks under the current
rules, and with a second rules file, what changes between the two. Each
stop shows its title, its time, and what kept it. A tuning session: you
mark the walks you'd have kept, a rule changes, the script runs again.

### TR2 as built (2026-10-07)

Where the build departs from the text above, or settles what it left open:

- **The log is a file of its own, `walks.db`**, beside the index in the
  workspace's app-data folder, as `vectors.db` is (your pick, 2026-10-07).
  Two things in the code ruled out a table in the index. Every new build
  rebuilds the index into a fresh file (`rebuildInto`), so the log would
  have been copied across at every `pnpm package`, and lost to Rebuild
  Index or a corrupt index. And every write on the index's connection
  bumps `total_changes()`, the key of T7's tag-lineage cache, so each event
  would have emptied it. `walks.db` keeps its own schema version, with its
  migrations in `db/walks/` (rule §6). No rebuild touches it, and leaving a
  workspace's recents removes the folder, the log with it.
- **The gesture** is `via` on each view event, one word per way in:
  `hoist` (a row on the page), `reference` (a path you can see), `link`,
  `search`, `pin`, `graph-node` and `clause` (the jumps, by where they
  started), `up` (a crumb on the page's own path), `back`, `forward`,
  `section`, `day`, `trail` (a step), `tag`, `graph` (Show in graph),
  `follow` (the page followed its node after Move to…), and `launch`. TR3's
  rules group them.
- **Spans are one event**, written when they end: `at` is the start, and
  `ms` the length. A row holding the caret, an idle stretch, an undo or a
  redo. A span still open at quit is written then. A view change splits the
  row's span, so each part carries its page.
- **Idle** is recorded from 10 s up: while the window has focus,
  `powerMonitor`'s idle time is read every 5 s, and a stretch of 10 s or
  more is one `idle` span. Every rule TR3 might want sits above that floor.
  Screen lock, sleep and wake are events too.
- **An action repeated** on the same block by the same call, with nothing
  between, extends the last event (a count and a last time) so typing in a
  row is one event.
- **A write's page** is the page on screen when it landed. Text saves
  300 ms after the last key, or when its row goes, and the old page stays
  until the new one has loaded, so a save still pending when you leave
  lands on the next page. The row's span, split at the view, keeps the page
  it was typed on: TR3's rules read typing from the spans.
- **Undo and redo** tell the log as they start and as they end: the writes
  between carry the step (`step: undo`), and one span is kept. A save of the
  text a row already holds isn't logged, since an undo sets the editor's
  text and its save follows.
- **A save that changes only its links' labels** is marked `labels: true`:
  mostly a mention following a rename, which the renderer writes back
  (`useAutoRenamePills`), so it reached the log as an edit of the node
  that holds the mention (found in the first day's log).
- **The switch** is "Record walks", On or Off, in Settings › Trails. It's
  an app preference, in `app-preferences.json` in app data, since the main
  process records half the events. Off, nothing is written; what was
  recorded goes after 14 days as before.
- **The replay script** prints the raw log, day by day, with titles. The
  rules, and the comparison of two rules files, come with TR3, which
  writes the rules. `pnpm walks` in `packages/desktop`, with `--days`,
  `--only`, `--json`, `--workspace` and `--data`; it reads with Node's own
  SQLite, since better-sqlite3 there is built for Electron.

Tests: `walk-log.test.ts` (the page stamp, folding, a placement read before
it goes, idle stretches, the switch, retention, undo's writes),
`walk-channels.test.ts` (every channel named), `NavigationContext.test.tsx`
(each view with its gesture), and `e2e/walks.spec.ts` (views, a row, a
write and the switch, across a relaunch, in the packaged app).

## TR3 — Came by and Keep (M)

### The rules

One file, `services/walk-rules.ts`, holds every rule as data, each with a
line on why:

- **A stop** is a node you opened (a hoist, a jump, Back, Forward, a
  References entry) or peeked.
- **An action on a page** is a write to the page's node or to a row on it.
  It counts for the page.
- **Never stops**: section roots, calendar years, months and days,
  anything under Tags and Properties.
  You pass through them all day.
- **Dwell**: a stop with no action stays after 20 s of focus without idle.
- **Revisits**: A → B → A keeps A once, at its first visit, with the
  actions of both. A node sits once under a parent anyway.
- **A walk ends** after 30 minutes idle, or at quit.
- **A walk qualifies** when it ends in a node made or a link made, with at
  least 3 stops before it.
- **Retention**: 14 days.

The numbers are the first guesses; the two weeks after TR2 set them.

Compression is a pure function, `compressWalk(events, rules)`, run when
asked and never stored. A changed rule reads the whole log anew at once,
with nothing to migrate. With the raw log recorded generously, the rules
as data, and the replay script, a rule can be tried on the last two weeks
before it ships. Each rule has a unit test on a hand-written log.

### A walk, shown

One rendering of a walk serves the day's Walks section and Came by: a
closed row reading "Onboarding funnel → Step 3 asks for commitment ·
5 stops", with its time, and a mark when it ended in something made. Opened,
its stops show under it as node rows: `OutlineItem`, live and editable, tree
gestures refused, as a search node's results are (rule §10). The steps the
rules dropped show dimmed between them, and a click brings one in or takes
one out. "Keep as trail" sits at the foot. A kept walk reads by its trail's
name.

### Walks on the day

Each day's page in Calendar shows a Walks section below its outline, beside
References: that day's walks of 3 stops or more, newest first, the ones that
ended in something made marked. It's view state, in no file, and a day older
than 14 days shows none, as the log keeps no more. A day with no walks shows
no section. This is where a walk that made nothing is found: reading,
looking something up.

### Came by

On a node's page, a caption line under the title, as the other names show,
for the walks of the last 14 days that ended in something made on this
node: the node itself, a link, a row. A walk that only stopped here, idle,
shows on its day alone. The line is hidden when there are none and takes no
space.

Your answer, 2026-10-07, accepting the proposal: with one walk the line reads "Came by
5 stops", and a click opens its stops. With several it reads "Came by 3
walks", and a click opens them, newest first, each a closed walk with its
date. A kept walk shows by its trail's name: "Came by · Why step 3 loses
people", and "· 2 more walks" while others stay unkept.

### Keep

Keep makes a trail at the end of the day the walk was walked: today's for a
walk of today, that day's for an earlier one. The stops come in order, then
the node itself as the last stop. Its title starts as the node's text,
selected, so you name it by typing. It carries every tag set to join new
trails. One undo step takes it back.

Once kept, the walk reads by the trail's name in Came by and on its day,
and the junction shows it in References.

A walk that ended in a link, with no new node, is kept the same way: Came
by on the page it ended on lists it, with the page's node as the last stop.

### TR3 tests

`compressWalk` per rule; Came by's threshold and its count; the day's
Walks; Keep's trail on its day, its tags, and its undo; e2e in the hidden window (`ALEPH_BACKGROUND=1`): a
walk, a node made at its end, Came by, Keep.

### TR3 for the build (2026-10-07)

Planned against the code TR1 and TR2 left, the same day TR2 shipped.

**No two weeks first.** TR2's plan had two weeks of your walks set TR3's
numbers. You pointed out that your sessions while Aleph is being built try
features and test changes, and say nothing about real use. So the numbers
above stay first guesses, each rule is tested on hand-written logs, and the
replay script tunes them once Aleph is in real use. The log keeps
recording meanwhile.

**Your answers.**

- **Every making has its Came by, counted from the walk's start.** In a
  walk A → B → C → D (a row written on D) → E → F → G (a row written on
  G), D's Came by is A → B → C → D and G's is A → … → G. The walk goes on
  past D. The day's Walks section shows the whole walk once. A long
  stretch with no break makes a long walk; a cap is one rule away if that
  turns out noisy.
- **Keep happens in place.** The walk's row, in Came by or on the day,
  becomes the trail's own row, its text selected. You stay on the page.

**The rules** (`electron/main/services/walk-rules.ts`), as data with a
line each:

- **Breaks.** A walk runs between two breaks: the workspace opening or
  closing, recording turned off, or 30 minutes without input in Aleph (an
  idle span, the window away, the screen locked or the machine asleep).
- **Steps.** Each view of a node's page and each peek is a step. A
  section's page, a calendar year, month or day, a tag or a property's
  page, a tag's Fields and Template, and the graph are never steps.
- **Actions.** A write counts for the step whose page it was made on (the
  log's `page`); during a peek, a write to the peeked node or a row under
  it counts for the peek. Writes an undo or a redo replays don't count.
- **Stops.** A step stays when it has an action, or 20 s of focus without
  idle before the next step (for a peek, while it was open).
- **Revisits.** A node stays once, at its first visit, with every visit's
  actions and dwell.
- **Makings.** A node made (a row written, a node made from a link, rows
  pasted or duplicated) or a link made (a link typed into a row's text, a
  node placed by a clone, an unlinked mention linked, a value that names a
  node). A made node counts while it is live and has text, checked when
  the walk is read, so a row emptied, deleted or undone makes nothing.
  TR2's log gains `linked` on a text save, the nodes its new links name.
- **An ending** is a stop with a making. The walk to it is every stop from
  the walk's start up to it. It qualifies with at least 3 stops before the
  node it ends at.
- **The day's walks**: 3 stops or more, the ones with an ending marked.
  A walk belongs to the day it started.
- **Retention**: 14 days, as the log keeps.

`compressWalk(events, rules)` is pure: the raw events of one walk in, the
stops with their actions and makings out, and the steps it dropped in
place between them. The main process reads the log through it when asked.
Closed walks are kept in memory once read (the log never changes them),
so a page's Came by reads the open walk alone; whether a making is live
is read from the index each time.

**Came by.** On a node's page, under the title and its other names: the
walks to this node, from the last 14 days, that qualify. To this node
means an ending on its page (a row or a link made there), or the node
among what an ending made. The line is read when the page opens and holds
while you stay, so writing on a page doesn't push it down; you see it
the next time. "Came by 5 stops" with one walk, "Came by 3 walks" with
several, "Came by · Why step 3 loses people" when kept, with "· 2 more
walks" while others aren't. A click opens the walks under the line, in the
page, and closes them again: the rows are live, which a popover can't
host.

**The Walks section.** On a day's page, a "Walks" heading below the
outline, above References, styled as References is. That day's walks,
newest first. A day older than 14 days, or with no walk, shows none.

**A walk, shown.** One component for both doors. Closed: "First → Last ·
5 stops", the time (with the date in Came by), and a mark when it has an
ending. Opened: its stops as `OutlineItem` rows (`listingRow`), live and
editable, a hoist opening the node where it lives; the steps it dropped,
dimmed, in place between them. Each row ends in a small toggle on hover:
`+` brings a dropped step in, `−` takes a stop out. The choices last the
session. "Keep as trail" at the foot.

**Keep** (renderer, `services/trail.ts`, one undo step through recorded
calls, as "Turn into trail" is): the day the walk started, made if
needed; a row at the end of that day, its text the last stop's plain text
with each link reduced to its label (a row that is one link stands in for
its node); its kind `trail`; a placement of each stop, in order, with the
node Came by was opened on last when it isn't; and the trail tag. Then
`walks.db` remembers the trail against the walk (a second migration,
`kept_walks`: the walk's first event, its last stop, the trail). A kept
walk whose trail is trashed reads as a walk again. The walk's row is now
the trail's `OutlineItem` row, its text selected.

**The replay script** moves to TypeScript (`scripts/walks.ts`, run by
`tsx`) to share `compressWalk`: `--walks` prints the walks under the
rules, and `--rules other.json` prints what changes under other numbers.

**Tests.** `walk-rules.test.ts`: each rule on a hand-written log (breaks,
never-steps, dwell, peeks, revisits, the undo's writes, each making,
endings and the threshold, the walk's day). `walks.test.ts`: Came by's
walks and count against an index, a making gone, kept walks. The renderer's
Keep on a test data service: the trail on its day, its stops, its tag, one
undo. `e2e/walks.spec.ts` gains a walk recorded in the packaged app, Came
by on the node made at its end, the day's Walks, and Keep.

### TR3 as built (2026-10-07)

Where the build departs from the text above, or settles what it left open:

- **The walk to a node puts it last.** A page written on at a later visit
  (A → D → B → C → D, a row on D) runs A → B → C → D: the stops whose first
  visit came before the making, in order, the node moved to the end. A node
  made and never opened follows the page it was made on.
- **A text save counts where it was typed.** A save that lands on the next
  page (TR2 as built) counts for the page its row last held the caret on,
  read from the row's span.
- **A making stands while it is in the outline**: live, with text, and with
  a place that reaches Root through nothing trashed, so a row under a
  trashed row made nothing. A making on a day's page has no step; the nodes
  it made still reach their Came by.
- **The log names links.** A text save that adds links logs the nodes they
  name (`linked`), and a fold keeps every save's; a save that only relabels
  folds apart from edits, so an edit after one isn't lost with it.
- **What the rules ask of a node** is `walk-facts.ts`, over the part of a
  SQLite connection better-sqlite3 and `node:sqlite` share, so the replay
  script runs the app's own rules (`scripts/walks.ts`, by `tsx`). Each
  reading asks the log for the open walk's events alone: a closed walk's
  are kept in memory.
- **Came by's walks open framed**, as the inline References panel is: the
  walk's rows read apart from the page's own below them.
- **The toggle** is an outline chip at the row's end, there while the
  pointer is on the row, `+` on a dropped step and `−` on a stop. The node
  the walk ends at has none.
- **A kept walk's row** shows its stops and time at the row's end.
- **Kept again after an undo.** `kept_walks` keeps every trail kept from a
  walk, read newest first, and a walk reads by the latest live one.
- **Your notes after the build, the same day.** Three changes:
  - **Discard**, beside Keep (`btn--ghost`), drops the walk as a suggestion:
    it leaves the day's Walks and every Came by it would show, and a trail
    kept from it stays. By the walk's first event, in `discarded_walks`
    (walks.db's third migration), one undo step.
  - **A walk kept leaves the day's Walks.** The trail is in the day's
    outline above, and its text is selected there; on Came by the walk's
    row still becomes the trail's own.
  - **Came by ends with its trail.** A walk kept for a node shows by its
    trail while the trail is in the outline and holds the node as a stop;
    a trail deleted, or the node taken out of it, ends it, and the walk is
    offered no more. To tell that from an undo, Keep's note in the log is
    part of its undo step (a `keepWalk` command): undone, the note goes and
    the walk is offered again. A trail with a tag is filed in the Library,
    so deleting its row on the day leaves the trail, still holding the node.
  - Both doors read again on every way back to their page: a section keeps
    its page mounted, so a page returned to by its section showed what it
    had read before.
- **A stop opens where the node lives**, a jump, from the walk's rows and
  from a kept trail's rows alike: no trail bar. The trail's own page, and
  References' junction, walk it.
- `getBlockRows`, a batched `getBlockRow`, builds a walk's rows in one read.

Tests: `walk-rules.test.ts` (26: breaks, steps, dwell, peeks, revisits,
the undo's writes, makings, the walk to a node and its threshold, the day),
`walks.test.ts` (Came by and its count, a making gone, the day, a kept walk
leaving the day, a trail deleted or the node taken out, an undo of Keep, a
walk kept again, a discarded walk and its undo), `walk-log.test.ts` (`linked` across a fold, the
relabel fold), `walk-label.test.ts`, and `e2e/walks.spec.ts`: a walk in the
packaged app, Came by on the page written at its end, Discard and its undo,
Keep with its text selected, its undo, Keep again, the trail on today's day
in the file with its stops and the trail tag, the day's Walks empty of it,
and Came by gone once the node is taken out of the trail.

## Later phases

- **Phase 3, Open decisions**: a published trail. Its private stops need a
  public stand-in each before it publishes, since a gap tells a reader
  nothing. Its stops are live or pinned to a version (F1's embed modes), so
  the argument holds when a source changes. It reads on the plain web with
  previous and next, for readers without Aleph. And within one instance, a
  stop's author sees "on a trail by @…".
- **Phase 5, Decide first**: a trail you take in lands on the nodes you
  already hold, by address for published blocks and by a standard key for
  outside sources (URL, DOI, ISBN), so your notes on a stop meet the
  sender's trail where it arrives. And following a trail's author: their
  new stops arrive as changes you approve (F3, rule §11).

## Parked

- **Never record a block**, at your word: sharing's privacy features cover
  what leaves the machine, and the log holds IDs and times of nodes already
  on the same disk. Brings it back: a walk you'd rather Aleph hadn't kept.

## Out of this plan

- **Trails the machine proposes** (Bush's later "Memex II"): generative AI is
  parked. The meaning index could offer a stop near in meaning at a
  junction later.
- **Walking a search node's results**: a search node stays a search node,
  and its sort is an open item of its own.
- **A list of every walk** across days: the day's Walks section and Came by
  are the two doors. One more comes if both turn out too narrow, after the
  two weeks.
