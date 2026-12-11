# EA15d: waiting screens

The fourth part of EA15 ([`ea15-the-budgets.md`](./ea15-the-budgets.md), "Wait well"):
a wait no fix can cut gets a designed state, so the person always knows what
Aleph is doing, how far it has got and whether it is stuck. Designed with
Miguel on 2026-12-02; this plan builds nothing. A later session builds from it.

Strings follow [`../voice-and-words.md`](../voice-and-words.md). Motion follows
[`../design-system.md`](../design-system.md), Motion (seven rules, tokens
`quick` 120 ms, `base` 180 ms, `slow` 280 ms).

## 1. Decisions

### Miguel's answers (2026-12-02)

1. **The opening card is one line that grows** (option A). Nothing for 0.3 s, a
   line from 0.3 s, a count where one exists from 1 s, a thin bar from 5 s, the
   seconds so far after 15 s with no change. No list of steps.
2. **A large change of his gets a Cancel** (option A). A button in the line and
   Esc roll the whole change back. It leaves no Undo step.
3. **A large change arriving from another device gets a quiet line, and the
   window stays usable** (option B).

His earlier answer of 2026-11-22 stands: his own large change blocks the window
and shows its count.

### Claude's calls, to overturn

1. **One status model, three presentations (rule 10).** A words module
   (`src/lib/status-words.ts`) turns `{ phase or kind, done, total, unit,
   elapsed, secondsLeft }` into the line. Three surfaces show it, each a
   decoration of the same model: the opening card (a whole window), the bottom
   pill (`toast--status`) and Settings' index row. One `ProgressBar` element
   draws the bar on all three. `longWriteText`, `meaningLine` and
   `WorkspaceOpening`'s `phaseCopy` stop owning their own count and plural
   rules; `timeLeft` moves from `meaning-status.ts` into the words module.
2. **A count's unit is the thing the phase reads.** Files while reading or
   writing the folder (the disk matters there, so the voice guide allows the
   word). Nodes while settling and while changes land. Changes while a join
   imports another device's log. E104's decision 10 is closed by this.
3. **No time left in the opening card.** Its phases run at unequal speeds, and
   an estimate that jumps is worse than none. The pill shows "about a minute
   left" once a change has more than 15 s to go, and Settings' index row keeps
   its own.
4. **Counts follow files, and a lumpy count gets the seconds-so-far line.** A
   month at a million is one file of up to 164 M characters, so the count can
   stand still for tens of seconds. The seconds line is the sign of life. If the
   first measured run shows the bar stalling, weight it by bytes read; the words
   keep saying files. Not built until measured.
   *Overturned 2026-12-02:* part 2 measured the open, and the files are read in
   its first moments (42 ms of 10 s at 25,000 nodes), so neither a count of
   files nor a bar by bytes would move. Miguel's word the same day: the load
   and the join count nodes, part 6 (#1227).
5. **No automatic stop of a slow open.** A legitimate open at 500,000 nodes runs
   over two minutes. After 60 s with no change the card adds one sentence saying
   quitting is safe (a stop at any seam is repaired at the next open, part 8b).
6. **The bar is determinate only and steps at once with each report.** Motion
   rule 2 allows no loop, so no sweeping or spinning bar. Reports come at least
   100 ms apart, so a hairline stepping up to 10 times a second reads as
   continuous. A width is a size, but a tween on every report would trail the
   truth; rule 5's spring is for things that go somewhere.
7. **A ticking seconds count is text in place**, like the count, with tabular
   digits. It answers a state: the wait went on.
8. **An ended line says what happened, in the past tense** (voice guide, Toast):
   "Removed the tag from 5,110 nodes". Today it repeats the last count with a
   trailing ellipsis.
9. **A failure holds 8 s**, where a toast holds 3 s: a sentence with a
   consequence needs reading time. New constant `TOAST_FAILURE_HOLD_MS`.
10. **Background upkeep with no consequence stays silent**: the rebuild behind
    the window, the idle check, a rename's catch-up into the files. The person's
    own change already shows at once; the files follow.
11. **The pill with a Cancel uses the `toast--asks` width** (720 px), since "Removing
    the tag from 31,200 of 45,901 nodes, about a minute left…" with a button
    needs more than 480 px.
12. **The opening card has no exit animation.** The workspace replaces it (rule
    4: something the next view replaces has no exit).

## 2. The numbers behind the lengths

A wait's length decides its design: nothing under about 300 ms, a count past
about a second, a bar past about five. A screen frame is 16 ms; a delay feels
slow from about 100 ms.

| Wait | Length | Source |
|---|---|---|
| A quiet launch on a kept index | about 170 ms at 28k to 100k; 192 to 507 ms at a million | `efficiency-audit.md` E104 |
| A first open or Rebuild Index | 4.8 s at 6k, 5.7 s at 25k, 21 s at 100k, 133 s at 500k as the main process held it before the load moved into its own process (E28, E29); the work moved and did not shrink, so wall time is about the same: an estimate, to confirm | E28 |
| A join | 4.4 s at 6k, 9.6 s at 25k, 36 s at 100k, 257 s at 500k, same caveat | E29 |
| The settle after a large write, before opening | 1.6 s at 500k, 4.8 s at a million (22,951 and 45,901 nodes) | E104 |
| A tag deleted from many nodes | 5.5 s for 5,110 nodes at 100k, about 1 ms a node: 45,901 nodes is about 45 s (estimate) | E21, EA15b part 3 |
| A paste of 1,000 rows | 0.4 s at his size, 0.7 s at 100k, 1.5 s measured in one call | EA15b part 3 |
| A large take from another device | 5.5 s for 34,543 rows at 100k; 9 s for 4,675 rows | E21 |
| Search by meaning's first build | minutes to hours (`timeLeft` names them) | EA9 |

His workspace has about 8,000 nodes: a launch shows nothing, a rebuild takes
about 5 s, #bug (365 nodes) comes off in about 0.3 s and shows nothing.

## 3. The primitive

`src/lib/status-words.ts` (new). Pure functions, one test file.

- `countWords(done, total, unit)`: "1,200 of 4,000 nodes". Digits with thousands
  separators, `1 node` singular, `done` capped at `total`.
- `timeLeft(seconds)`: moved from `meaning-status.ts`: "about a minute left",
  "about 12 minutes left", "about 3 hours left".
- `secondsSoFar(ms)`: "20 s" under a minute, "1 min 20 s" after.
- `Status`: `{ title?, line, done?, total?, unit?, left?, soFar? }`.

`src/components/ProgressBar.tsx` (new). A 4 px track (`--rule`) and a fill
(`--accent`) in the card and Settings; 2 px along the pill's lower edge. It
carries `role="progressbar"` with `aria-valuenow`, `aria-valuemax` and the line
as `aria-label`. Its colours come from tokens, so both themes follow.

Reduced motion changes nothing for it: it has no travel.

## 4. The waits

Each wait lists its situation, states, motion, strings, whether it blocks,
whether it cancels, and its spec.

### 4.1 The opening state

**Situation.** The window at launch while a workspace builds or catches up: a
first open building the index, Rebuild Index, a zone change, a join of a
workspace another computer seeded, the settle of fields the last session owed
(E104), and a failure. A quiet launch on a kept index takes about 170 ms and
shows nothing.

**Surface.** `WorkspaceOpening` (today a plain card on `.workspace-setup`). The
failure stays in `WorkspaceSetup`, which keeps its card and gains the lines
below, so opening and failure are one card whose text changes in place.

**States.**

| State | When | What the window shows |
|---|---|---|
| Hidden | 0 to 0.3 s | The window's ground (`--color-surface-3`) alone |
| Line | from 0.3 s | The card: title, phase line |
| Count | from 1 s, where the phase has a count | The line carries the count |
| Bar | from 5 s, with a count | The bar under the line |
| Slow | 15 s with no change in the line or count | The seconds so far ends the line |
| Long | 60 s with no change | A second line under it, saying quitting is safe |
| Failed | the job ended with an error | Failure title, what it was doing, what to do |
| Ready | the workspace is ready | The workspace replaces the card |

**Motion.**

| What | Rule and token | Reduced motion |
|---|---|---|
| The card appears after 0.3 s | Rule 4, entrance: opacity 0 to 1 over `base` (`--ease-out`), with `animation-delay: 300ms` and `backwards` fill. No rise: the card sits where the first screen of the app sits | `base` falls to `quick`; a fade stays |
| Line, count, seconds change | Rule 2, no motion: text in place, tabular digits | Same |
| The bar appears | Opacity over `base` | Over `quick` |
| The bar steps | At once with each report (decision 6) | Same |
| The long sentence appears | Opacity over `base` | Over `quick` |
| Failed replaces the phase line | At once (rule 2: an arriving result, but the card keeps its size) | Same |
| Ready | No exit (decision 12) | Same |

**Strings** (title: `Opening {name}…`, as today).

| Phase | Line | Unit |
|---|---|---|
| Default, before any report | Getting the workspace ready… | none |
| History | Reading your notes’ earlier versions… | none |
| Load | Reading your notes: 312 of 843 files… | files |
| Join | Reading your other devices’ changes: 3,100 of 18,400 changes… | changes |
| Write | Writing your other devices’ changes into the files: 40 of 120 files… | files |
| Settle | Finishing your last changes: 12,000 of 45,901 nodes… | nodes |

A phase with no count shows its words alone. From 15 s, the line ends with the
seconds: `Reading your other devices’ changes… 20 s`, then `1 min 20 s`.

Long (60 s, no change): `This is taking longer than usual. Quitting is safe: Aleph picks up where it
stopped at the next open.`

Failure card (`unreadable`, as today) keeps its title, `Couldn’t read the
workspace`, and its body, and gains:

- the line `It stopped while {phase}.` with the phase in words: `reading your
  notes`, `reading your other devices’ changes`, `writing the files`,
  `finishing your last changes`;
- a button `Show the log` that reveals `startup-error.log` in Finder, beside the
  existing `Try again`. The body's last sentence, which sends the person to
  Aleph’s data folder, goes.

**Blocks input.** The card is the whole window; nothing else exists to take
input. **Cancel.** None: quitting is safe (decision 5), and a switch of
workspace is not offered while a job runs.

**What the job sends** (the plumbing is EA15b part 8; E104 sent no count):

- History: no count.
- Load: `done` and `total` in files, after the folder listing and per file read.
- Join: `done` and `total` in changes, from the importer's loop once it has
  counted its operations; the reading before has none.
- Write: `done` and `total` in files, per file written.
- Settle: `done` and `total` in nodes, per turn (the turns know their logged
  nodes: 1,000 a turn).
- `OpeningProgress` gains `unit: 'files' | 'changes' | 'nodes'`, so the words
  module owns the unit's word. The failure carries the phase it stopped in
  (`WorkspaceStatus.failedIn`).
- The card's timers (0.3, 1, 5, 15, 60 s) run in the window from the first
  `opening` status heard, and a new phase's first report does not reset the 15 s
  rule unless its line or count changed.

**Held by** `e2e/opening-card.spec.ts`: *a slow open shows nothing for 0.3 s,
then names its phase with its count, and the card is gone when the workspace
opens*. Slowed with `ALEPH_OPEN_PAUSE_MS` (new, read like `ALEPH_SLICE_PAUSE_MS`,
a pause per file read). Cases: the fade after 0.3 s (frames sampled), the count
at 1 s, the bar at 5 s, the seconds at 15 s, the long sentence at 60 s with the
pause raised, the failure card with `Show the log` and `Try again`, both
themes, and reduced motion. A unit test (`status-words.test.ts`) holds every
string above and the unit's plurals. `WorkspaceOpening` has a component test
for its timers with fake time.

### 4.2 A large change of the person's own

**Situation.** A tag deleted from thousands of nodes, a paste of thousands of
lines, a duplicate or a trashed page with many rows, the undo or redo of each.
The main process writes it in slices inside one transaction and tells the window
how far it has got. Miguel's answer of 2026-11-22 stands: the window blocks and
shows the count, from 0.3 s in when at least 0.3 s remains (`useLongWrite`,
`LONG_WRITE_SHOWS_MS`).

**Surface.** The toast pill with its status line (`toast--status`), driven by
`LongWriteGate`. The pill gains a Cancel, a bar and a time-left clause.

**States.**

| State | When | What the window shows |
|---|---|---|
| Hidden | under 0.3 s run, or under 0.3 s to go | Nothing; the window takes every key and click |
| Running | from 0.3 s with 0.3 s or more to go | The pill with the count and a `Cancel` button with its key, Esc. The root is inert; the pointer shows progress |
| Bar | from 5 s run | A 2 px bar along the pill's lower edge |
| Time left | from 5 s run, more than 15 s to go | `, about a minute left` after the count |
| Saving | the last slice done, the save runs (no Cancel from here) | The count at its total; `Cancel` leaves |
| Done | committed | The pill says the whole count in the past tense and fades out; the window takes input in the same commit |
| Cancelling | Cancel or Esc pressed | `Putting everything back…`; no button. It waits for the slice running |
| Cancelled | rolled back | `Cancelled. Nothing changed.`, held 3 s |
| Failed | a step threw, rolled back | the failure sentence, held 8 s |

**Motion.**

| What | Rule and token | Reduced motion |
|---|---|---|
| The pill appears | Rule 4: rises 8 px and fades in over `base` (as today) | Fade only |
| The count changes | Rule 2: text in place, tabular digits | Same |
| The bar appears and steps | Opacity over `base`; steps at once (decision 6) | Over `quick`; same |
| `Cancel` leaves at Saving | Opacity over `quick` (rule 4, exit) | Same |
| Text swaps to Cancelling, Cancelled, Failed | At once, in place | Same |
| The pill leaves | Fades over `slow`, as today | Same |
| Input returns | In the commit that ends the line, the caret back in its row (as today) | Same |

**Strings** (a status ends in …; an ended line is past tense, no ellipsis).

| Kind | While it runs | Done |
|---|---|---|
| add | Adding 412 of 1,000 nodes… | Added 1,000 nodes |
| delete | Deleting 3,200 of 5,110 nodes… | Deleted 5,110 nodes |
| restore | Bringing back 40 of 900 nodes… | Brought back 900 nodes |
| move | Moving 200 of 1,400 nodes… | Moved 1,400 nodes |
| untag | Removing the tag from 3,200 of 5,110 nodes… | Removed the tag from 5,110 nodes |
| tag | Putting the tag back on 3,200 of 5,110 nodes… | Put the tag back on 5,110 nodes |
| change | Changing 300 of 1,000 nodes… | Changed 1,000 nodes |

With time left: `Removing the tag from 31,200 of 45,901 nodes, about a minute left…`.

- Cancelling: `Putting everything back…`
- Cancelled: `Cancelled. Nothing changed.`
- Failed: `Couldn’t {the doing, infinitive} {count}. Nothing changed. If it happens again, quit Aleph and open it again.` for example `Couldn’t remove the tag from 5,110 nodes. Nothing changed. …`

The button reads `Cancel`, with `Esc` as its keys label in the pill's existing
`toast-action-keys` form.

**Blocks input.** Yes, as today, except what reaches Cancel: a pointer or key
event whose target is inside `.toast`, and the Escape key. The pill is a portal
outside `#root`, so inert does not reach it. `LongWriteGate`'s `HELD_BACK` list
passes events inside `.toast` and routes Escape to the cancel.

**Cancel.** Built (Miguel's answer 1, 2). Rules:

- It works from the first slice to the last. After the last slice the commit
  (about 120 ms at 100k) and the save have no Cancel.
- It rolls back the one transaction (`ROLLBACK`, which the failure path already
  runs) and ends the write with `outcome: 'cancelled'`.
- It leaves no Undo step: the history cursor moves only on a commit.
- A slice already running ends first. A single long slice (one duplicate or
  trashed page of thousands of rows, E48) can take seconds; the line says
  `Putting everything back…` at once.
- Kinds that cannot cancel: `outside` (its files already changed) and the take
  of 4.3. Their progress carries `cancellable: false` and no button shows.
- The rollback tells every kept list, search, count, filter and the Graph to go
  back to what they were. Each heard every slice's change set. The path is the
  one a failed step already takes; the builder confirms what that path does for
  each keeper and reuses it, or sends `sendEverything` as a reload does.
- The rollback is held to 1 s at 100,000 nodes (to measure; no figure exists).

**Shared types.** `LongWriteProgress` gains `cancellable: boolean` and
`outcome?: 'done' | 'cancelled' | 'failed'` (set when `ended`). A new IPC call
`aleph:long-write-cancel` takes the write's `id`. The service in `write-line.ts`
sets a flag the slice loop reads between slices.

**Held by**

- `e2e/long-write-cancel.spec.ts`: *a large change shows its count and a
  Cancel, and pressing Cancel or Esc puts everything back* (slowed with
  `ALEPH_SLICE_PAUSE_MS`, a 400-node tag). Frames sampled for the pill's rise
  and its leaving, both themes, reduced motion, and a measure of the button's ink
  beside the text (`e2e/ink.ts`, within 0.75 px).
- `long-write.test.ts` and `write-line.test.ts` gain: a cancel at the first, a
  middle and the last slice leaves the index equal to the index before, with
  `kept-index.test.ts`'s comparison of every kept view with a fresh build; the
  undo stack is unchanged; a cancel after the last slice does nothing; a
  cancel of an `outside` write is refused.
- `useLongWrite.test.ts` gains the past-tense ends, the cancelling and failed
  texts, the time-left clause and the bar's 5 s rule.

### 4.3 A change arriving from another device

**Situation.** Another computer's large change lands whole on this one: a take
whose log passes the job's threshold runs in the jobs process, then the session
applies its record into the index in slices of 200. Today the window shows
nothing and works on; saves wait behind it, and a page opened meanwhile can show
rows the take has not reached.

**Surface.** The same pill, as a quiet status: Miguel's answer 3.

**States.**

| State | When | What the window shows |
|---|---|---|
| Hidden | under 0.3 s run, or under 0.3 s to go | Nothing |
| Reading | the take runs in the job, no count yet | `Reading changes from Studio Mac…` |
| Counting | the slices begin | `Taking in 1,200 of 4,300 nodes from Studio Mac…` |
| Done | the take landed | `Took in 4,300 nodes from Studio Mac`, held 3 s, fades out over `slow` |

**Motion.** As 4.2's pill: it rises 8 px and fades in over `base`, the count
changes in place, it fades out over `slow`. Reduced motion: fades only. It adds
no inert root, no held keys and no pointer change.

**Strings.** The device's name is the one Settings › Workspace shows (an invented
`Studio Mac` here). With more than one device in the take, or a name not yet
known: `from your other devices`.

**Blocks input.** No. **Cancel.** No: the other computer's change is already
made, and the take's whole point is to follow it.

**With the others.** One pill at a time. The person's own large change takes
the pill from a take showing (its text replaces the take's, in place), and the
take's line returns when the own change ends, if the take still runs. An
`outside` reload and a take cannot overlap (both land through the same turns);
the watch keeps one entry per id and shows the blocking one first.

**Shared types.** `LongWriteKind` gains `device`; `LongWriteProgress` gains
`from?: string` and `blocking: boolean` (true for every kind but `device`).
`LongWriteGate` shuts the window only for a blocking write.

**Held by** `e2e/device-take-line.spec.ts`: *a large change from another device
shows a quiet line while the window stays editable* (two sessions in one folder,
the second slowed with `ALEPH_SLICE_PAUSE_MS`; a key typed in a row lands while the
line shows). A unit test holds that a take under the 0.3 s rule draws nothing,
and the pill's order of blocking over quiet.

### 4.4 Search by meaning, and the other jobs the window can see

**Inventory (what exists today).**

| Surface | Where | Words today |
|---|---|---|
| The index row | Settings › Workspace (`meaning-status.ts`) | `Getting ready: 1,200 of 4,000 nodes, about 3 minutes left… Aleph does this in the background.` |
| The related section | `RelatedSection.tsx` | `Search by meaning is getting ready…` |
| The search box's footer | `GlobalSearch.tsx` line 270 | `Indexing: 1,200 of 4,000 blocks` |
| The search setup panel | `SearchSetupPanel.tsx` | reads the same status |
| Moving unused files | `storage-words.ts` | `Moving 12 files to the Trash…` |
| Reading a page, where you are, the Graph | `WebEmbed`, `PlacesSection`, `FeaturesSection` | one-phrase placeholders |

**The finding.** The opening card, the pill and the index row are three
renderers of one idea: a status with a count, a unit and a time. They become
one model and one words module (decision 1). The search box's footer breaks
two voice rules (`Indexing`, `blocks`) and gets the same line.

**What changes.**

- `meaningLine` calls `countWords` and `timeLeft`; its sentences stay.
- Settings' index row gains the shared `ProgressBar` under the line while a
  build or check runs (a 4 px bar, from the first report: the build lasts
  minutes).
- The search box's footer reads `Search by meaning is getting ready: 1,200 of
  4,000 nodes.` (a whole sentence, one voice).
- The related section's line gains the count: `Search by meaning is getting
  ready: 1,200 of 4,000 nodes.`
- The one-phrase placeholders (`Reading the page…`, `Reading where you are…`,
  `Building the Graph…`) stay as they are: each is under a second or sits in
  the place it will fill, and none carries a count.

**Motion.** Settings' bar: rule 2, steps with each report, no travel. Its
appearance: opacity over `base`. Reduced motion: over `quick`. The text lines
change in place.

**Blocks input.** None of these. **Cancel.** None.

**Left silent, by decision 10.** The rebuild behind the window, the idle check
and a rename's catch-up into the files. **Left out and filed:** a quit during a
long save (item below).

**Held by** `meaning-status.test.ts` (the lines through `countWords` and
`timeLeft`, unchanged output where it was whole) and
`e2e/settings-workspace.spec.ts` gains *the index row shows a bar while search
by meaning builds*.

### 4.5 The phone

**What the phone shows today** (`packages/mobile/Aleph`, SwiftUI; its strings
are its own and share nothing with the desktop's).

| Situation | Today |
|---|---|
| First read of the snapshot, or a refresh | A system spinner; with iCloud's state, `Snapshot not downloaded` or `Snapshot current` (`RootView.swift`, `SnapshotReader.downloadStatus`) |
| The snapshot cannot be read | `Can’t read the workspace`, with the reason and `Try Again` |
| The workspace is past what the phone holds | `Workspace too large for the phone` |
| A capture | A sheet with `Lands under today on the Mac. #words become tags.`; no wait to show, since the capture is a file written at once |
| The desktop filing a capture, and the snapshot being written | Nothing on the phone; the footer says `As of {time}` |

**What needs designing.** Only the first read. A first join of a large workspace
means iCloud downloading a snapshot that grows with the workspace (3.4 MB at
his size; M6 retires the snapshot, so a design built on it is short-lived).

**What the phone inherits** from the desktop's decisions:

- Nothing for the first 0.3 s, then a line (decisions 1 and 2).
- The words: `Opening {name}…`, and a count only where iCloud reports one.
- No Cancel: a read the phone makes writes nothing.
- No time left, and the failure sentence as in 4.1, with `Try Again` kept.

**What it does not inherit.** The pill, the bar's CSS, the seconds timer in
JavaScript and the toast: the phone uses its own components. A single change
for the build: `ProgressView("Snapshot {status}")` becomes `Opening {name}…`
with the iCloud state in the words (`Downloading the snapshot…`, `Reading the
snapshot…`) and a `ProgressView(value:)` when iCloud reports bytes. The
phone half is small and waits for the desktop build to settle the words, then
rides with M6, which retires the snapshot. It is filed here and built later.

## 5. Order of the build

Each part is a commit; one stage, one PR (roadmap convention). Routing lines are
proposals for Miguel's confirmation before dispatch.

| Part | What | Routing | Work |
|---|---|---|---|
| 1 | `status-words.ts`, `ProgressBar`, and the three surfaces moved onto them (4.4's wording, Settings' bar) | Sonnet, medium | S |
| 2 | The opening card: timers, strings, the job's counts and unit, the failure lines, `Show the log` (4.1) | Sonnet, high | M |
| 3 | The pill: past-tense ends, bar, time left, the failure hold (4.2 without Cancel) | Sonnet, medium | S |
| 4 | Cancel: flag, rollback, the keepers told, the gate's exemptions, the types (4.2) | Opus, high | M |
| 5 | The arriving change's line (4.3) | Sonnet, high | S to M |
| 6 | The opening card counts nodes through the load and the join, its bar weighted by each pass's share (#1227, added 2026-12-02) | Opus, high, planned first | M |

Claude-Code-paced, the whole is about two days, the opening card and Cancel
being most of it. Parts 1 to 3 do not depend on Cancel and can land first.

## 6. Risks and stop conditions

- **A kept view apart after a cancel.** Any `kept-index.test.ts` difference after
  a rollback: stop and name the keeper. The fallback is a reload of every kept
  view, as a take does.
- **The undo cursor moved by a rolled-back write.** The test above catches it.
- **A line that never clears.** Every write ends with `ended` and an outcome,
  on a commit, a cancel and a throw; the spec holds each.
- **Counts that stand still.** The load's and the join's time is in passes over
  every node, not in reading the files (part 2, measured): part 6 counts nodes.
- **A timer's reading.** The card's 0.3, 1, 5, 15 and 60 s run on the window's
  clock; a window opened late (hidden, then shown) measures from the first
  `opening` status it heard.
- **The pill under a held row.** `LongWriteGate` holds the caret's row; Cancel
  must not release it before the rollback ends.

## 7. Docs and efficiency checks

- `docs/design-system.md`: a D-entry for the status line, the bar and the
  card's timers, with each state's motion (rule 7 of this plan's table).
- `docs/engine.md`: the long-write section gains the cancel and the `device`
  kind.
- `docs/copy-audit.md` and `voice-and-words.md`: the strings in 4.1 to 4.4, and
  `changes` and `files` in the glossary's Words table (the disk matters while a
  workspace opens).
- Gestures: Cancel joins the efficiency catalogue (`audit/gestures.spec.ts`) with
  its budget (the rollback, 1 s at 100k, to measure), in the same commit.

## 8. Items to file

For the main session, once the backlog has moved:

1. **Build EA15d** parts 1 to 5 above, with this plan.
2. **The phone's opening state**: `ProgressView("Snapshot …")` to the words of 4.5,
   with M6.
3. **A quit during a long save.** Cmd+Q waits for a large save or a rename's
   catch-up (56 s at a million after E107), and the window shows nothing. Measure
   how long the wait holds at 100k and a million; past 1 s, show the pill's line
   (`Saving 3 of 12 files… Aleph quits when it’s done.`).
4. **The search box's footer** says `Indexing` and `blocks`: rewrite to the guide
   (done by part 1 if it ships first).
5. **The opening card counts nodes through the load and the join** (#1227,
   filed as a bar by bytes, rewritten 2026-12-02 at Miguel's word): part 6.
6. **A rollback's cost at 100k** to measure, for Cancel's budget.

## 9. Built

**Part 1, built 2026-12-02** (a cloud session, at Miguel's word). `lib/status-words.ts` (`digits`, `amount`, `countWords`, `timeLeft`, the last moved from `meaning-status.ts`) and `components/ProgressBar.tsx` (design-system D145). `meaningLine` and `longWriteText` count through the words module, their output unchanged. Settings' row is `settings/SemanticIndexGroup.tsx` now, its bar under the line while a build or a check runs. The search box's note, Related and a search node's setup share one line, `gettingReadyLine`: `Search by meaning is getting ready: 1,200 of 4,000 nodes…`, the words alone before the first pass counts and once every node is in. What differs from the plan:

- The line ends in …, where 4.4 wrote a full stop: the voice guide's status ends in one, and the plan's strings follow the guide.
- A search node's setup took the line too (`SearchSetupPanel`), which 4.4's inventory lists and its changes left out: it said `Indexing` and `blocks` as the search box did.
- Related reads the status only while its line shows (`RelatedGettingReady`), so a page open makes no read for it.
- The row's bar is held by a component test with the status stubbed (`SemanticIndexGroup.test.tsx`), in place of `e2e/settings-workspace.spec.ts`: the cloud's container can't fetch the model, and on the Mac a first build of a small workspace ends before a spec can see it.

**Part 3, built 2026-12-02** (the same session; committed before part 2, which touches the open's plumbing). `LongWriteProgress.outcome` (`done` or `failed`, with `ended`), reported by the write line on its commit, its rollback and a reservation's own end. `useLongWrite` hands the gate the write with how long it has run (`ShownWrite`, `LongWriteWatch.ran`); `longWriteText` says the time left from 5 s in with more than 15 s to go, the end in the past tense and the failure; `longWriteBar` draws the bar from 5 s in. The toast carries the bar while it holds (`showStatus(text, bar)`) and a failure as a toast of its own kind (`clearStatus(text, true)`: `.toast--failed`, held `TOAST_FAILURE_HOLD_MS`, 8 s). `e2e/large-write.spec.ts` holds the past-tense end and, slowed to about 24 s, the bar along the pill's edge and the time left; `e2e/live-reload.spec.ts` passes unchanged (the reload's toast takes the line's place before its end would show). What differs from the plan:

- `outside` has words of its own for the end and the failure, which 4.2's table leaves out: `Took in 1,465 nodes changed outside Aleph`, `Took in what changed outside Aleph` for a reload that ended before it counted, and a failure that leaves out "Nothing changed", since the files had changed already.
- The failure's sentence wraps to two balanced lines at the asking toast's 720px where it must (`.toast--failed`): at about 110 characters, the longer kinds can run past one line of 720px at the caption size.
- No e2e makes a step fail in the packaged app; the failure's words, its hold and its class are held by `useLongWrite.test.ts`, `toast.test.ts` and `ToastLayer.test.tsx`, and the write line's `outcome: 'failed'` by `write-line.test.ts`.

**Part 2, built 2026-12-02** (the same session). `WorkspaceOpening` on a clock of its own (`hooks/useOpeningClock.ts`: the card's 1, 5, 15 and 60 s, the 15 and 60 counted from the last change of phase or count) and the card's words in `lib/opening-words.ts` (`openingLine`, `stoppedWhile`, `OPENING_LONG`); `secondsSoFar` joined `status-words.ts`, and the unit is `@aleph/shared`'s `CountUnit`, which `OpeningProgress.unit` carries. The settle's turns report `done` and `total` in nodes (`startOwedSettle`'s `progress`, at most every 100 ms; the first turn's count rides the first `opening` status). A failed job leaves the workspace `unreadable` with `failedIn`, the phase it stopped in, and the failure card says it and offers `Show the log` (`revealStartupLog`, `aleph:reveal_startup_log`), which shows `startup-error.log` in Finder; the four places that wrote the log write it through `startup-log.ts`. Design-system D145 holds the states and motion. Deviations, for Miguel to overturn:

- **The job's phases send no count.** Measured on a folder grown to 25,000 blocks (2,942 files) in the container: the open's load took about 10 s, of which reading the files took 42 ms; the rest went to the parse (0.5 s), the inserts (2.3 s), the kept graph (3.3 s), the repairs (1.1 s) and the write after (1.2 s). A second computer's join of the same folder took about 10 s more, 9.6 s of it comparing every node between the document and the index (`intoIndex`), and 0.14 s reading the base and the logs; the write after it took 0.8 s, one render of every file with only the changed ones written. A count of files read, of changes taken in, or of files written would reach its end in the first moments and stand there under a full bar, so the load, the join and the write show their words and, once the line has stood still 15 s, the seconds so far. The settle is the one phase whose loop is its work: its count is in nodes, a turn of 1,000 at a time. A count that follows the time would count nodes through the load's and the join's passes. Miguel's answer, 2026-12-02: the card can't stay so, and the count goes in the backlog; #1227, filed as a bar by bytes, is rewritten to count nodes, and is this stage's part 6.
- **History's line** is `Reading your notes’ earlier versions…`, the §4.1 table's, where the card said `Reading its earlier versions…`.
- **The seconds are the whole wait's**, from the card's first status, shown once the line has stood still 15 s: a new phase hides them until it has stood 15 s in its turn.
- **`ALEPH_OPEN_PAUSE_MS` pauses once**, as the load starts, where the plan read a pause per file read: the read is a few milliseconds of the open, and one pause slows it the same.
- **The failure in the spec is the jobs process killed mid-load**, as one out of memory would stop (E28): nothing else in the packaged app makes an open fail on purpose. The spec checks the stopped phase, `Show the log` beside `Try again`, and the log's text; Finder itself isn't opened.
- **`Show the log` is a big button like `Try again`**, its icon `document` at 24px (added to the icon manifest), its line under it `The file that says what went wrong, in Finder` (`FILE_MANAGER` off the Mac). The main process refuses it with words of its own when the log is gone.
- **The bridge's type moved to `lib/bridge.d.ts`.** `lib/ipc.ts` stood at its file-size ceiling (1,921 lines), and the bridge's new method needed a line there; the declaration is a file of its own, and `ipc.ts` shrank by about a hundred lines.
- **The card's sentence moved into `SetupSentence`** in `WorkspaceSetup.tsx`, to keep its function under the complexity limit with the stopped phase added.
- **Not in the spec**: the count at 1 s and the bar at 5 s, which only the settle sends, need a workspace that owes more than 1,000 nodes' fields; `WorkspaceOpening.test.tsx` holds them on fake time, and `open-settle.test.ts` the reports. Both themes and reduced motion follow from the tokens and are not run.

**Part 4, built 2026-12-02** (the Mac's session, by a subagent). Cancel, §4.2. `WriteLine.cancel(id)` (`services/write-line.ts`) sets a flag the next slice reads before it runs, and the write rolls back on the path a step that throws takes, its end `outcome: 'cancelled'` and its call refused with `LONG_WRITE_CANCELLED` (`@aleph/shared`, with `isLongWriteCancelled`). `aleph:long-write-cancel` reaches it outside the line. `LongWriteProgress.cancellable` is true from the first slice to the last for a write of your own, false for `outside`, once the steps ended and at the end. The window: `useLongWrite` gives the gate `cancelling` and `cancel()`; `LongWriteGate` puts `Cancel` with Esc's keys on the pill (`showStatus`'s actions, `ToastAction.gone`), lets events inside `.toast` through and takes Esc for the cancel; `clearStatus(text, 'cancelled')` holds the cancelled line 3 s as a toast. Held by `write-line.test.ts` (a cancel at slices 1, 150, 300 and 301 of 300, every table as before; one past the last slice refused; none for `outside`, another id or a write waiting to start), `long-write.test.ts` (a cancel at the first, a middle and the last slice: the rows, `graphOf`, the kept list counts, the kept days, the files and a fresh build of them as before; a cancelled undo and redo of a paste leave the rows held for a redo as they were), `change-sets.test.ts`, `history-cancel.test.ts`, `useLongWrite.test.ts`, `toast.test.ts`, `ToastLayer.test.tsx`, `LongWriteGate.test.tsx` and `e2e/long-write-cancel.spec.ts`. No `kept-index.test.ts` difference after a rollback. What differs from the plan:

- **Cancelling keeps a faded button.** §4.2's Cancelling state has no button; here `Cancel` fades out over `quick` and keeps its place, as at Saving, so the pill keeps its width while its text swaps in place.
- **A Saving report.** The plan's Saving state had no report to show it: the write line now sends one at once after the last slice, its count at its total and `cancellable: false`, and the button fades on it.
- **The keys read `⎋` on the Mac.** The plan wrote `Esc`; the pill's `toast-action-keys` writes keys as each system does (`formatKeys`, the voice guide's Keys), `⎋` on the Mac and `Esc` elsewhere.
- **A cancelled undo or redo keeps its step, with a caveat.** The history store swallowed every failed call of a replay and moved the step between its stacks, so a cancelled undo would have moved the cursor. A replay now stops at a cancelled call and the step stays where it was (`replay-skip.ts`). A step that replays several calls (a tag's delete: the tag block back, then the tag on its rows) keeps what the calls before the cancelled one committed: the tag block comes back while its rows stay untagged, and the next undo replays the step whole. One transaction for a whole step's replay would close it; that is beyond this part. Closed 2026-12-11 another way (backlog #1243, `docs/plans/undo-cancel-whole-step.md`): the replay puts back the units it applied before the cancel.
- **The change sets' check after a rollback.** A rolled-back write's slices had told the windows their change sets, and the e2e harness's check (`ALEPH_VERIFY_CHANGES`) then found the rollback's undoing named by no change set. `ChangeSets.dropAll` settles as a drain does, empties the record and starts the check again from the tables, since every window reads everything again. A refused write takes the same path; no spec had made one fail in the packaged app before.
- **A cancelled call is logged as a failed call.** `ipc/index.ts` logs `[ipc] <channel>(…) failed:` for it as for any refusal, and the main process logs the cancel's own line, `[org] a large write (…) cancelled at N, after K slices: its rollback X ms, its end Y ms`, as `console.warn` (the lint allows warn and error alone). In the window a cancelled tag delete or selection Delete rejects with no toast; an edit made at the key rings no bell.
- **The pill gives `Cancel` the pointer** under `data-long-write`, whose `cursor: progress` covered every element.
- **The rollback measured at 100,000 blocks** (2026-12-02, this Mac, a folder grown to 100,203 blocks with `pnpm grow-workspace`, a scratch build with its model set aside): the largest tag's delete, 3,003 nodes, cancelled from the window's bridge at its first report (after 3 and 4 slices, 132 and 180 nodes), at about 1 s (27 slices, 1,152 nodes) and at about 1.6 s (42 slices, 2,684 nodes). The `ROLLBACK` took 2 to 3 ms and the session's end under 1 ms each time; from the cancel asked to the end heard in the window, 41 to 50 ms, most of it the slice running ends first (40 ms a slice). The plan's 1 s holds with room. The windows' read of everything after `sendEverything` is not in these numbers. The gesture is in the catalogue since 2026-12-03 (`cancel the tag deleted`, run when the largest tag holds 2,500 rows or more, so at 100,000 blocks and up; probed on 102,597 blocks: cancelled at 780 nodes after 19 slices, 171 ms felt, rollback 2 ms), and its ceilings wait for the next whole `test:budgets --set` run, which the quiet Mac gives: `pnpm test:budgets --set` writes every gesture's ceilings from a whole run.

**Part 5, built 2026-12-04** (the Mac's session, by a subagent). The quiet line, §4.3. `LongWriteKind` gained `device`, and `LongWriteProgress` gained `blocking` (false for `device` alone) and `from`. The session's `TakeLine` (`document/take-line.ts`) reports a take on `aleph:long-write` under an id from `WriteLine.nextId`: reading at once as the import starts in the jobs process, then the count after each step of the landing, then its end. The window's `LongWriteWatch` holds one entry per id and shows the blocking write before a quiet one; `LongWriteGate` shuts the window for a blocking write only and shows a quiet take as the same pill with no Cancel, no bar and no time left. Held by `take-line.test.ts`, `take-progress.test.ts` (the name and the count from the document), `useLongWrite.test.ts`, `LongWriteGate.test.tsx` and `e2e/device-take-line.spec.ts` (two sessions on one folder, from the first a tag removed from 600 pages). Nothing under `org-sync/` changed. What differs from the plan, and what the plan left open:

- **The count is the ids the take's record names**: blocks, child lists and settings rows (`idsNamed` less `idsLeft`), worded as nodes. A change that only moves rows or settings would otherwise show no count.
- **A take that fails ends in a held sentence**, which 4.3's table has no state for: `Couldn’t finish taking in the changes from {device}. Aleph tries again shortly.`, held 8 s. The import or a step that threw leaves the record, and the next poll or open lands it again, so the sentence says what is true. A take the session stopped (a switch or a quit) ends with `outcome: 'cancelled'` and its line leaves as it was; so does one whose import found nothing.
- **Done holds 3 s as a toast does**, through a new `StatusEnd` value, `held` (`lib/toast.ts`): `done` leaves at once and `cancelled` says nothing changed, and neither fits.
- **No bar and no time left**, as 4.3's table lists none; a long take (45,000 nodes is about a minute at 25 ms a step of ten) shows its count alone.
- **A write of yours takes the pill in place**; the end of a quiet take that comes while a write shows is not given (the window stays shut for the write), and the take's line returns with its next report after the write ends. The write's own end shows first, and the take's line replaces it with its next report: two toasts swap within a few frames, so the write's end does not hold its 3 s.
- **`ALEPH_TAKE_TICK_MS` and `ALEPH_TAKE_PAUSE_MS`** slow a landing for the spec, as `ALEPH_SLICE_MS` and `ALEPH_SLICE_PAUSE_MS` slow a write (`take-line.ts`).
- **The device's name is read before the import** (`takeImportAsk().from`), from the folder's `device.json` for the one device whose log has bytes unheard, and from the record's peers once it lands. Several devices or a blank name read `your other devices`.
- **File ceilings**: `workspace-session.ts` stands at 3,984 lines (ceiling 3,985; the three branches that ended a take the same way became one `endTake`), `document.ts` at 1,669 (ceiling 1,670), the new code in `take-line.ts`.
- **The e2e's "Reading" state** has no frame in the spec: the import of 600 pages takes under 0.3 s in the jobs process, so only the unit tests hold its words. Its pixel check is the capital of `Taking` against the pill's vertical middle: 0.35 px high in both themes. No gesture was added to the efficiency catalogue: a take is not something the person does, and `audit/take.spec.ts` measures it already; the report that built this part lists the one line a budget would need.
