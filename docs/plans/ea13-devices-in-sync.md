# EA13 — Devices in sync

The efficiency refactor's eleventh stage
([`efficiency-refactor.md`](./efficiency-refactor.md), EA13). Begun
2026-10-25 from EA7's measure of the buckets
([`ea7-the-crdt-measured.md`](./ea7-the-crdt-measured.md), The buckets,
measured), and planned in full 2026-11-04, after EA12's folder of org
files, which it projects to. Its questions are at the end, under Decide
first. The design below takes each recommendation and names the question
whose answer would change it.

## Platforms

Aleph will run on macOS, Windows and Linux, and on more than one kind of
phone. "Mac" below stands for any computer Aleph runs on, and "the phone"
for any phone: nothing in the design reads the platform. The document, the
logs, the base, the repairs and the role are files and rules every platform
keeps alike, and the rules a merge decides by are in `@aleph/shared` for a
phone to port. The platform shows in four places:

- **The folder's sync.** The measures here are iCloud Drive's (4 to 9 s for
  an edit, 15 minutes for 10,000 small files). Any service that syncs a
  folder carries the same files: OneDrive or Dropbox on Windows, Syncthing
  on Linux, which iCloud has no client for. Each file has one writer, which
  is what such services handle well. M8's direct path between devices needs
  none.
- **A device's name**: a Mac's as Sharing shows it, any other computer's
  its host name (`device.ts`).
- **A device's kind** in its `device.json`: `desktop` or `phone`. A
  computer can write the org files; a phone never does (§6).
- **The Devices group's label** (EA13c): the platform's own word for the
  computer you're on, "This Mac", "This PC" or "This computer" (Claude's
  call, 2026-11-05).

## What EA7 settled

- **The truth between your devices** is Loro in buckets (your answer of
  2026-10-25): the workspace as a fixed set of documents, a block's bucket a
  hash of its id (FNV-1a), never changing. The measure recommends 4,096
  buckets, the only count whose cold writes meet 10 ms at a million blocks.
- **A bucket holds** its blocks' records (a map each: text as a string,
  kind, note, task, times, tags by id, fields, hidden fields), the settings
  that belong to them, and their child lists. The Library keeps no list:
  each record carries a mark, and its order is its view's.
- **A move** removes the row's entry from one list and inserts one into
  another, naming where it came from. After a merge, a row moved two ways
  keeps the later entry, and a row put under its own descendant goes back
  where it came from; each repair is decided alike on every device and
  written by the device whose write lost, so the devices converge (measured
  with both crossings and two texts edited on both: no bucket differed).
- **A device** keeps a cache of 64 buckets, folds a bucket's updates into a
  snapshot of its own past eight, and folds its day into one update a
  bucket before others take it.

## What EA13 starts from

Found by EA7, each designed in below:

1. **Its own record of what changed.** EA6's change sets name what the
   windows show: a word typed into a node that 585 rows hold as a value
   named all 585 holders. The document keeps such a value by the node's id,
   so its write path records only what it keeps, by triggers of its own
   (§3).
2. **Every handle let go once used.** A container's handle holds its whole
   document in WASM until it goes, and WASM's memory never shrinks (§2).
3. **The CRDT work after the gesture's answer.** The index answers the
   window first; a cold bucket's 1 to 4 ms then never holds a key back. A
   worker, if the budgets ask for one (§3).
4. **Another device's day in 1 s.** Folded, it takes 1.06 s at 4,096
   buckets in one thread; split over workers, its 0.8 s of loads and imports
   is measured in EA13d.
5. **Calendar blocks two devices make apart.** A day made on two devices
   before they meet is two days with one date, unless its id comes from its
   date. A year's has since EA12c (`yearBlockId`); a month's and a day's
   follow (§2).

## The case

Your workspace on two Macs and the phone. Aleph is left open on a Mac at
home while you work on a laptop at a café, and on the bus the phone
captures "call Marta". Today one Mac at a time is safe (spec §4.3): two
Macs writing one file within iCloud's delay (4 to 9 s for an edit to reach
the cloud, EA12's measure) leave one write set aside where Aleph can't see
it. After EA13 each device writes its changes into files of its own in the
folder, every device merges the others' into its document, and the org
files stay what Emacs reads.

## The design

### 1. A device

- Each Mac makes a device id at its first open of a workspace and keeps it
  in app data (`workspaces/<key>/device.json`), with the Mac's name (System
  Settings › General › Sharing).
- Each process that writes the document takes a Loro peer id of its own at
  each start. Two writers with one peer id corrupt a document, and the
  backlog script runs beside a running Aleph.

### 2. The document

- **4,096 buckets** (question 6). What a bucket holds is EA7's, above, with
  what this stage adds:
  - **Labels derived** (question 4). A mention whose label follows its node
    (today's rule, `services/labels.ts`: the label is the node's main name
    or one of its other names) is kept as `[[id:X]]`. Each device writes the
    label from the node's current name into its index and its files, so a
    rename is one write. A label of your own is kept as written. A label
    that is one of the node's other names is kept as written too, since
    `[[id:X]]` would come back as the main name; an edit of that name
    writes the rows that show it, which is rare. A value's label and a
    trail's ends follow the same rule, and a block's tags, a binding's tag
    and a template copy's tag are kept by the tag's id, so a tag's rename
    is one write too.
  - **A rename edits only the renamed node** (question 9). Relabelling the
    rows that show its name leaves their edit time, so the document has
    nothing to send for them.
  - **Calendar ids from their dates.** A month's and a day's id come from
    its date, as a year's does, so a day two devices make apart is one day.
    Evalspace's months and days are converted once, their ids and the links to
    them, by a scratchpad script (the rule for dev-stage files). Like a
    year, a month and a day with such an id are quiet: the file writes their
    `:ID:` and no times, and a load dates them at their midnight in the home
    zone (Claude's call, 2026-11-05).
  - **The workspace's settings, graph positions and image widths** (§9).
- Each device keeps its buckets in app data, in a database of their own
  (`workspaces/<key>/document.db`, a row a bucket: its snapshot and the
  updates past it), with 64 loaded at most (EA7: about 40 MB at a million).
- Every handle is let go as soon as it is used, and a test holds WASM's
  memory flat over a long walk.

### 3. The write path

- The services write the index as today. Temporary triggers of the
  document's own, beside the writer's and the change sets', record what the
  document keeps: a block's row, its tags, its values by holder and node, a
  child list, a definition's or a tag's settings, a view, the trash.
- Once the call has answered the window, the translator reads those rows
  from the index and writes them into their buckets: a record's keys set
  where they differ, a child list brought to the index's order by the
  fewest moves, inserts and deletes, a move between parents a delete and an
  insert naming where it came from. Each bucket it touched commits once. A
  cold bucket costs 1 to 4 ms at a million (EA7), after the key's answer; a
  worker comes only if EA15's budgets ask for one.
- The commit's updates join the device's log (§4) once the saves settle,
  with the org files.
- Undo and redo are writes like any other.

### 4. The folder (question 2)

```text
.aleph/devices/<device>/device.json          its name, its kind, its state (§6)
.aleph/devices/<device>/log/2026-11/05.loro  its updates of a day
.aleph/document/<version>/manifest.json      the base: the version it holds
.aleph/document/<version>/pack-00.loro …     … and the whole document, 64 packs
```

- **Every file has one writer.** A device writes only into its own folder.
  The base is written by the Mac that writes the files (§6).
- **A day's log** is appended at each settle, a record a bucket touched,
  and folded into one update a bucket when the day ends (EA7: a heavy day
  1 MB, 0.56 MB folded). A month a directory, about 30 files.
- **The base** is the whole document, 64 packs of 64 buckets, refreshed
  once a month or when the logs past it pass 10 MB, in a new directory named
  for the version it holds; the old one goes once the new one is complete.
  A device's logs the base holds go after 90 days. In evalspace the base is
  about 5 MB; at a million blocks about 400 MB, the size of the org files.
- A file per bucket was weighed and passed over: 4,096 files would take
  iCloud about 6 minutes to upload at the conversion and on every new
  device (EA12: 10,000 small files took 15 minutes).

### 5. Another device's writes

- A watch on `.aleph/devices/`, with the 5 s poll the captures use, finds a
  log that grew. The device reads its new records, loads each bucket,
  imports them, and reads from Loro's events the records and child lists
  they changed.
- Those are written into the index the reload's way (EA11): only the rows
  that read differently, through the session's triggers. The change set
  reaches the windows, the kept searches, the semantic pass and the writer
  as any write's does.
- **The repairs after a merge** are EA7's: a row moved two ways keeps the
  later move, and a row put under its own descendant goes back where it came
  from, each written by every device that finds it (Claude's call,
  2026-11-05, in EA13b as built).
- **The upkeep a merge needs**: the follow-ups each gesture ran on its own
  device (a tag's Template seeded, a Template row's copies, a trashed row's
  cascade, a task box and its field) run again on the merged state, and two
  tags of one name made apart are joined, by the Mac that writes the files
  alone, so two devices never make the same copy twice (EA13b as built).
- **A row's text changed on two devices** keeps the later text, with the
  other beside it as a copy, as a live reload does (LR1). An edit you hold
  unsaved in a row another device changed meets the same rule.

### 6. The org files: one writer at a time (question 3)

- **The Mac in use writes the files.** Each Mac's `device.json` says when
  it last had a gesture. The one with the latest writes the org files and
  does the workspace's chores: the upkeep after a merge, filing the phone's
  captures, the phone's snapshot, the trash file, the JSON copies, History
  (question 5) and the base. The other Macs write none of them.
- **The role moves at a gesture.** A Mac you start using takes the role
  once it holds every version of every file the last writer named. Until
  then its edits wait in its document and its log, for iCloud's few
  seconds. A writer whose `device.json` hasn't moved in two minutes
  (asleep, quit, offline) gives the role to the next gesture anywhere.
- **Each write names what it wrote.** The writer records in its
  `device.json` each file it wrote, with its git blob id and the document's
  version it projects. A Mac that sees a file change to a named blob reads
  it as that device's write, and keeps it as the file's last written text
  (`LastWritten`, the base an outside edit is read against). A change
  nobody named is an edit made outside Aleph: Emacs, the backlog script.
- **An edit made outside Aleph** becomes the document's operations on the
  Mac that writes the files, through the reload by heading (EA11). A Mac
  without the role that sees one leaves it for the writer; with no writer
  fresh, it takes the role and reads it.
- **With no Mac running**, the phone's captures wait in the folder, as
  today, and its edits (M7) in its log; the files catch up at the next open.
- **A Mac cut off from the network** keeps writing. Once it's back, the two
  Macs' versions of a file can meet in iCloud. The document holds both
  sides' edits, the Mac that keeps the role writes the files again, and a
  copy iCloud made of a version a log names is removed. A copy no log names
  stays in the folder for you.

### 7. The seed

A workspace with no document (its first open after EA13, or
`.aleph/document/` and every log lost) is seeded from its org files and
trash file: every record and list written by one fixed peer id, in the
files' order. The seed is a function of the files alone, so two Macs that
seed the same files apart make the same operations, and their merge holds
one copy of each.

### 8. A new device

A Mac that opens a workspace it holds no index for loads the index from the
org files, as an open does today (17 s at 100k, the ledger's E14), then the
base and the logs, and applies to the index what they hold past the version
the files project (the writer's `device.json` names it). Reading every
bucket (10 to 16.5 s at a million, EA7) is how the phone builds its store
(M6); a Mac has the files.

### 9. The rest of `.aleph/`

| File | Today | After EA13 |
|---|---|---|
| `settings.json` | written by the Mac | the document's; the file its projection |
| `graph-positions.json`, `image-widths.json` | written by the Mac | the document's, by block; the files its projection |
| `trash.org` | written by the Mac | the projection of the document's trash |
| `snapshot.json` | written by the Mac | written by the writer, until M6 retires it |
| `captures/` | filed by the Mac | filed by the writer |
| `history/` | a bundle a month | question 5 |
| `trash.json` | left over from before EA4 | removed by evalspace's conversion |

Semantic vectors stay each Mac's own, as EA9's answer left them, until a
second Mac's first build is felt: about a minute at evalspace's size, 12
minutes at 100k in macOS's background band.

### 10. History (question 5)

One History. The Mac that writes the files commits each version as today,
naming the device that made the change (a Mac, the phone, or an edit from
outside); the other Macs fetch its bundles into their own repository, so
History on any Mac shows the same versions. The role moves only once the
new writer holds the last bundle the old one named, so the bundles keep one
line.

## What you see

- With one Mac, nothing changes on screen.
- Rows another device changes land as another window's write does (W1),
  with the motion rows take as they arrive and leave (U3b).
- A row whose text changed on two devices keeps the later edit, and shows
  the other beside it as a copy, as a live reload does: "Changed on
  Miguel’s MacBook Air at 14:03; Miguel’s iMac’s edit kept above". A row you
  are typing in keeps your typing, the other device's text beside it.
- A second Mac's first open shows the window at launch while its index
  loads, as today.
- A Devices group in Settings › Workspace (question 7). Each
  device is a row (its name, "This Mac" or its platform's word, when it was last heard from, and a
  mark on the one that writes the files), read-only; one device alone shows
  this Mac's row; a device unheard from for a day says since when. Its rows'
  text updates in place, with no motion.

## The build

Four parts, each its own run of commits, in this order:

| Part | What it does | Size |
|---|---|---|
| EA13a | The document on one Mac: the device, the buckets in app data, the document's triggers and translator, labels derived, calendar ids from their dates, the seed, the log and the base in the folder | L |
| EA13b | Another device's writes: the watch and the import, the index written from them, the repairs, the role and its handover, edits from outside | L–XL |
| EA13c | The rest of the folder: settings, positions and widths in the document, the trash, the snapshot and the captures by the writer, History, a new device, the Devices group | M–L |
| EA13d | Evalspace seeded and converted, the live check, the measure, the rules amended | M |

### EA13a, as built (2026-11-05)

The document holds what the files hold, and no more, so a seed of the
saved files and the document the session wrote are the same. Found while
building it, each taken as Claude's call:

- **A value written as its own line** (`:director: Directed by [[id:…][Ana]]`)
  is kept as that line, and its block has no record: the file names no id
  for it, and every load gives it a new one.
- **A year, month or day the files leave out**, holding no row, is left out
  of the document too, and of its parent's list.
- **Times to the minute**, as the files write them. A field's source (a
  tag's, or its own) is read from the block's tags, as a load reads it, and
  isn't kept.
- **A label is derived from the rows as they read**: a mention that says its
  node's name is `[[id:X]]`. A node renamed, turned into code, or edited in
  the file has the rows holding its old or new label read again, which is
  the relabel's own work. A record that reads the same as its projection (a
  hash kept beside the buckets in `document.db`) loads no bucket, so a
  rename writes one record and loads one bucket. A tag's rename is marked
  (`db/relabel.ts`) and records nothing on its carriers.
- **A tag kept by its block's id**: a tag block placed in Tags or taken out,
  trashed or restored has the carriers of its name read again, since the
  name may name another block now.
- **The open's writes** (a file edited while Aleph was closed, a rebuild) come
  before the document's triggers: the document records the files it last
  saw (`org_file_state`'s hash and the trash file's), and an open that finds
  others reads the index whole into it.

Measured on a copy of evalspace (6,800 blocks, 2026-11-05, the Mac busy
with a call): the seed takes 3,280 buckets, 5.7 MB, about 5 s, in ticks of
8 buckets (about 15 ms each), and the base 0.5 s more. What a write adds
after the window has its answer:

| Gesture | The document's work | Buckets loaded |
|---|---|---|
| A keystroke | 2 to 4 ms | 0 |
| A row made on today, the first write | 44 ms | 5 |
| Ximena renamed, 44 rows showing her | 65 ms | 2 |
| #bug renamed, 250 rows tagged | 5 ms | 2 |
| A row moved to Home | 11 ms | 1 |

A rename's cost is its rows' reads, about 1.5 ms a row: at a million
blocks, a node 5,000 rows link would take some 7 s. EA13d measures it at
each size, with the seed, which a worker takes at a million.

For EA13b:

- **A seed is a function of the files Aleph saved**, where every heading has
  its id. A heading typed in Emacs with none takes a new id at each load, as
  a load-made block does (a tag's `Fields`), so two Macs seeding such files
  apart would hold two records for it. The merge's repairs take them.
- **The cases a load builds otherwise by the file's design** (a row whose
  whole text is one link, a value's block linked from elsewhere, two fields
  whose drawer keys collide, a trashed row under a day the files leave out)
  hold the document to the index, and a seed to it only up to that step
  (`document.test.ts`, `SEED_STOPS`).

### EA13b, as built (2026-11-05)

**Another device's writes into the index** (§5). Each take reads what the
other devices' logs gained since the last (`heard` in `document.db`: a
log's size, time and the end of its last whole record; a log folded since
is read whole, and what it repeats imports as nothing), imports the records
into their buckets, and asks Loro's diff what they changed: records, child
lists and settings rows by owner. The session takes at its 5 s poll, beside
the phone's captures, and saves as after any write.

The index is written record by record from the document
(`document/applier.ts`), the reader's inverse: a record is compared with
the index read in the document's form and written where they differ, a
following label from its node's name, a tag's name from its tag block, a
value's line made a value block again, the Library's place from the
record's mark. A rename relabels the rows outside the import first, so a
row the import writes keeps a label of its own. The trash goes in before
the lists, which read it (a day whose last row went to the trash is left
out), and the other settings after them, which find a tag by its place
under Tags; a block the document no longer keeps goes only if the index,
with the rest written, still reads a record of it.

Claude's call, 2026-11-05: record by record, where the reload by heading
would have rendered the document's files and read them again. That costs a
month's file at each import, 40 to 100 ms a file by EA12's measures and
growing with the month, on the Mac in use whenever the phone edits (M7); a
record costs what it touches.

Found on the way:

- **A parent this Mac doesn't hold.** A day another device made and left
  out of the files before this Mac took it (its rows went to the trash
  first) is made from its date here; any other list waits for the import
  that brings its parent, and is written again at each take.
- **A moved entry's reference mark** went unwritten by EA13a's translator,
  which set it only on an entry left in order (`setList`); fixed.
- **A tag two devices made apart** is two tag blocks of one name, and the
  index keeps a row's tags by name. Each Mac read the name as the block it
  made first and wrote the rows back by its id, the other undoing it at each
  take. The name now reads as the first of its blocks under Tags, an order
  every device shares and a load reads the files in. The upkeep a merge
  needs joins the two blocks (below).
- **The walk's calendar.** `devices.test.ts` walks with `calendar: false`:
  the walk's workspace gives its years, months and days ids of its own,
  which the walk otherwise picks like a row's, trashing a year or moving a
  month, as the app never does.

**The repairs after a merge** (§5, `document/repairs.ts`). After each
take, every device reads the merged lists and decides each repair alike:

- **A list holding a row twice** (two devices moved it under one parent)
  keeps one entry: a move outranks a place never moved, and of two moves
  the later, by time and then by device.
- **Two entries of a row that continue one place** are one row moved two
  ways, and the later move stays. Each move's entry names where the place
  stood before its first move (`o`), carried through the moves after it, so
  a row moved twice on one Mac and once on the other is found too: EA7's
  test, two entries naming the parent they came from, missed it. A clone
  placed where its row once stood, then moved, would claim that place too:
  the move takes the older entry's stamp, which makes it a clone's place.
- **A row under itself** (two rows each put under the other): the latest
  move on the loop goes back to the parent it came from, at the end of its
  list; where that parent is gone, trashed or inside the loop, the next
  latest; with none, the row goes to Home.

Claude's calls, 2026-11-05:

- **Every device writes the repairs it finds.** The plan had the device
  whose write lost write them. A stray place now goes on every device as
  soon as it takes the merge, also while the device whose move lost sleeps,
  or the phone is offline. EA7 left them to that device because two devices
  putting a row back would put it back twice; that is now a list holding
  the row twice, which the first repair takes at the next take.
- **The case left**: a clone placed where its row once stood, moved on one
  device while the other moves the row's old place, in the same seconds.
  Both entries continue one place, and one goes: the clone loses that
  place, and the row keeps its other. Telling them apart needs an id on every place, about
  20 bytes on each of a million entries, for a case that needs four
  gestures to meet within iCloud's delay.

`devices.test.ts` makes each crossing on purpose, and the two-device walk
makes one every other round on top of its random writes: over three walks
of 1,000 steps, about 230 repairs, the devices reading alike after each
round and no row under itself.

**A row's text changed on two devices** (§5, `document.ts`, `lostTexts`;
`services/text-copy.ts`). Each device keeps, in `document.db`, the
operation by which it last set each row's text. At a take, a row whose text
the import changed is checked against it: Loro says whether the other
device's edit had seen this one. Seen, it was a later edit, and nothing is
kept. Unseen, the two were made apart, and this device, whose text the merge
set aside, settles it alone, so one copy is made:

- **The row keeps the later edit**, by when each was made, to the minute;
  within one minute, Loro's order. Loro's merge keeps the edit it orders
  last, close to a coin's toss for two edits made apart, so when this
  device's edit is the later, it writes it again over the merge, an edit the
  other device then takes as seen.
- **The other goes beside it as a copy**: a new row just after it, its first
  child saying "Changed on Miguel’s MacBook Air at 14:03; Miguel’s iMac’s edit
  kept above", in LR1's words with the devices' names.
- **A row typed in when the other device's text comes** follows LR1's rule
  for a reload: with no save waiting it takes the new text, the caret where
  it stood; with one waiting, the typing stands, and the window asks for the
  other device's text to be kept beside it (`keep_device_text`). A change
  set taken from another device's log says so (`device`), and the window
  lands it as a reload's: the rows not typed in take their text, and no undo
  step reverts it.

Claude's calls, 2026-11-05:

- **Only a plain row is copied.** A tag's, a field's or an option's name
  copied beside it would make another tag, field or option, and a day's
  title is its date. The edit set aside stays in History.
- **The note's words**: LR1's, with the device that made each edit named.

The main process's half is held by `devices.test.ts`, both ways round and
for an edit made after the other's. The window's half has no test of its
own until EA13d's live check, two sessions on this Mac.

Found on the way:

- **A day placed beside an empty day took its key.** The applier wrote a
  list's keys between the places the document holds, and a day the files
  leave out keeps its key in the index alone. A day another device placed
  after it could take the same key, and the next day made in that month
  failed halfway, its block made and never placed. The keys stop short of
  such a place now, and a calendar list is put in date order after, as a
  reload puts it (`writeList`, `inDateOrder`).

**Which computer writes the files** (§6, `document/role.ts`). Each
computer's `device.json` in the folder carries its part in the role:

- `seen`: when it last said it runs, every 30 s while it is open, and 0
  once it closes.
- `used`: when you last made a write in its window. A take, a reload, a
  filed capture or a repair is no gesture.
- `writes`: its time as the writer. Since when; when it gave the role up
  (`yielded`); each file it wrote or took in since, by its blob (null for
  a file it removed), and the trash file's hash; and how far its index had
  taken each device's log, its own included.

Every computer decides alike from these (`decideRole`). A computer is
fresh while its `seen` is under 2 minutes old, and a phone never takes
part.

- **The writer keeps the role** while no fresh computer was used after it.
  Once one was, it yields: its waiting saves are written, and `yielded`
  set.
- **The computer used last takes it** once no fresh computer holds it. It
  first checks that the folder holds each file the last writer named, as
  named, and that its index has taken each log as far as the writer's had.
  After 2 minutes of waiting it takes the role anyway.
- **A writer that finds another took the role drops it at once**: it slept
  past 2 minutes, or two computers opened within iCloud's delay.
- **With one computer**, it holds the role from its open.

A computer that doesn't hold the role:

- **Saves into its log alone.** Its save renders the files as the writer's
  does and writes none of them. The files its render reads otherwise than
  the folder are kept (`org_files_ahead`), and written by it once it holds
  the role. Its index counts as saved, since its log holds the edit.
- **Takes the writer's files as written.** A file changed to a blob a
  writer named is recorded as written, at the watch and at an open, and
  its text becomes the base an outside edit is read against
  (`LastWritten`). What it holds arrives by the writer's log.
- **Leaves an edit made outside Aleph to the writer**, which reads it by
  heading as today (EA11). The writer names the blob it read, and its
  operations reach the others by its log.
- **Does none of the workspace's chores**: History's versions and bundles,
  the phone's snapshot, the phone's captures. EA13c brings History's
  versions to every computer.
- **Reads the document into its index after a rebuild** (a new build's
  load, File › Rebuild Index). The writer reads its index into the
  document after one, as EA13a does. A computer without the role holds
  edits its files lack until the writer writes them, so its index read
  into the document would send their removal.

Claude's calls, 2026-11-05:

- **A gesture is a write from a window**, read where the window's call
  runs (`asWindow`). A filed capture or a take counted as one would pull
  the role to the computer that made it while you type on another.
- **A beat every 30 s**, a write of a file under 1 KB, while Aleph is
  open: what tells a computer asleep from one at rest.
- **The checks wait 2 minutes at most.** A file the last writer named that
  never arrives (removed by hand, or iCloud stuck) would otherwise keep
  every computer from writing the files. Taken without it, the new writer
  reads such a file as an edit made outside Aleph, by heading.
- **A computer alone in the folder writes no `device.json`.** Nobody reads
  it, and a beat every 30 s would be a write for nothing (E5). Once another
  computer's file appears, it writes what it holds and beats. The cost: the
  first time two computers meet, each may find no writer and take the role;
  the later keeps it, and the other drops it at its next poll, a few
  seconds in which both may write a file.
- **The watch takes `.aleph/devices/` as it lands**, 200 ms after the last
  change there: another device's log and the role's handover no longer wait
  for the 5 s poll.

Found on the way:

- **The open wrote the files too.** Its recovery of an index left dirty
  and its rebuild both write the folder's files. With another computer
  writing, they hold them back instead (`holdWorkspaceFiles`).
- **A rebuild on a computer whose files lack its edits** read the index
  into the document, which sent their removal to every device:
  `writer-role.test.ts` failed so ("Another note" where the edit stood)
  before the document was read into the index there.
- **One copy of Aleph per computer still holds** (`workspace-lock.ts`, a
  lock in the system's temp folder). EA13d's live check, two sessions on
  this Mac, lifts it for the run.

`writer-role.test.ts` holds the role with two sessions over one folder, each
with its own app data: the role follows your gesture both ways, the other's
edit reaches the files through the writer, an edit made in Emacs is read
once and reaches the other with one id, the rebuild above, and a writer's
close. `role.test.ts` holds the rule.

**The upkeep a merge needs** (§5, `document/merge-upkeep.ts`). Each
gesture runs its follow-ups on its own device's state: a tag given seeds
its Template on the block, a Template row's first text reaches every block
the tag is on, a trashed Template row takes its copies with it. A merge
joins two states each made without the other. The computer that writes the
files runs the same follow-ups on the joined state, over what the take
brought:

- **A tag given** brings its Template to the block. A row added to #book's
  Template on one computer reaches a book tagged on the other.
- **A Template row made, or given its first text**, and a tag whose lineage
  changed, bring the tag's Template to every block at or below it.
- **A Template row put in the trash** takes its copies, as the trash's
  cascade does. A copy new to this computer of a row in the trash goes the
  same way.
- **Two tags of one name**, made apart, are joined into the first under
  Tags. It takes the other's fields, Template rows, colour where it has
  none, its other settings, the tags that extend it and the links to it,
  and the other block goes. History keeps the version before.
- **A task box and its mapped field** are made to agree, by the box. A
  merge can keep one computer's box and the other's field, since each is a
  key of its own in the row's record.

The writer settles each take it makes. A computer without the role keeps
what its takes wrote in `document.db`, 5,000 ids at most, and settles it
once it takes the role: a writer that gave the role up before taking a
crossing would otherwise leave it to no one.

Claude's calls, 2026-11-05:

- **The gestures' follow-ups, and no other pass.** The reload (EA11) runs
  the load's repair passes over what it touched. At a take they would undo
  what you did on the other computer: a copy you removed from one book
  would come back seconds later, and a row that is one link would become a
  placement while you type in it. The two-device walk found a third: a
  clipping in two places took a Library entry its gesture hadn't given it.
- **The join keeps the first tag under Tags**, the one the index already
  reads the name as, with its colour.
- **Only a tag block new to this computer is joined.** Restoring a tag from
  the trash beside a tag of that name made since makes two tags of one name
  on one computer, with no merge in it. That case is filed in the backlog.

The cases left:

- **A block tagged on both computers apart** carries its Template's rows
  twice. Telling those copies from a copy you pasted under the same block
  needs the row's history; you delete one.
- **A Template row renamed on one computer while a block is tagged on the
  other** leaves that block's copy with the old name. A copy that never
  followed its row reads as one you edited.

Found on the way:

- **A block a take brought and the upkeep removed** stayed in the document:
  the translator held no record of having written it, and read that as
  nothing to remove. The take now hands its own writes to the translator
  before the upkeep runs.

`devices.test.ts` makes each crossing with each computer writing the files,
and each fails without the upkeep. It holds that a copy removed on one
computer stays removed. Its first walk has the taking computer write the
files, so the upkeep finds nothing to do after ordinary gestures: over four
walks of 1,000 steps it wrote nothing back.

**Two computers cut off from each other** (§6, a Mac cut off from the
network). A computer whose network goes keeps writing the files, and the
other, hearing nothing from it for 2 minutes, takes the role and writes them
too. Once they hear each other again, the later to take the role keeps it,
as for two that opened at once. Where both wrote one file, the sync keeps
one version and may put the other beside it (iCloud's `home 2.org`).

- **A computer that drops the role keeps its files named**, its tenure
  ended at the drop. It named nothing after a drop before, so the writer
  read its files as edits made outside Aleph, by heading from the writer's
  own last write, which took out the writer's own edits of the same hours.
- **The writer reads a file named by a computer that wrote alongside it**
  (a tenure still running after its own began) as that computer's write, as
  it reads a late file of the one it took the role from: recorded as
  written, and written again from its index, which takes the other's edits
  by its log.
- **A writer reads the devices' files before it reads a file as an edit
  made outside Aleph**, so one that has lost the role finds out first.
- **The writer takes away a sync's copy of a version a computer named**,
  into the system's Trash, and nobody is told of it. It is found by its
  text, a version a computer named under any path, and so by no sync
  service's way of naming copies. A copy no computer named stays, told as
  any file the layout leaves out.

The case left: the order the sync brings things in. A file another computer
wrote that arrives before the `device.json` naming it is read as an edit
made outside Aleph, with the loss above. The test brings both together.
EA13d's live check watches the order iCloud keeps, with the iPhone app
writing beside two sessions. No computer meets the case before a second one
shares the workspace.

`writer-role.test.ts` cuts two copies of the folder apart with a stand-in
sync service, and joins them again, keeping each computer's file in turn.
Before the fix, the first lost the second computer's edit, and the second
kept the sync's copy.

### EA13c, as built (2026-11-06)

Snapshot, captures and the trash file already waited for the computer that
writes the files (EA13b). EA13c built the rest of §8 to §10 and the Devices
group, in six commits (14b85815 to 1c11a006).

**The base** (§4). Every computer wrote a base of its own, and a base named
only its maker's log, so another device's logs never went. The computer
that writes the files writes it now, naming how far its index had taken
each device's log, and each computer drops its own logs a base has held for
90 days. A base begun by a computer that then gives the role up is dropped,
for the next writer to write.

**Graph positions and image widths** (§9). The document keeps a graph
node's place by its node and an image's width by its row. Their files in
`.aleph/` are its projection: the computer that writes the org files writes
them and names each version in its `device.json` (`copies`), and an open
or a write takes a version a computer named as read, its rows arriving by
that computer's log. A change nobody named is an edit by hand: the writer
reads it as before, and the others leave it to the writer.

- **Found: a write the org files don't hold reached no log.** A node
  dragged or an image resized asked for no save, and only a save wrote the
  log. The log now takes such a write once the writes pause, a second
  after the last.
- **Claude's call: a tag's node keeps its name**, `tag:<name>`, as the
  index and the file key it. A tag renamed leaves its place, as today.
- **The cost to measure in EA13d**: a node is its own owner, so a Reset
  layout, or the graph's first layout, touches a bucket a node. That's
  about 2,000 buckets in evalspace, and every one of the 4,096 at a million
  blocks: 4 to 16 s of the document's work after the gesture, in ticks of a
  frame.

**The workspace's settings** (§9). A session keeps them in its index, a
row a setting by its path (migration v23, `workspace_settings`), and
windows read and write them there (`keepSettingsIn`). `.aleph/settings.json`
is a third copy beside positions and widths, written and named as they
are. Settings another computer changed reach every window as they land.

- **Claude's call: a row a setting.** The document keeps each as its own
  owner, so two settings changed on two computers apart both stand, and
  one changed on both keeps the later edit. A row a section would have kept
  one computer's whole section: a site answered on one and read-ahead
  turned off on the other would lose one.
- **The Library's view is one of the settings** (EA12c). Its view row in
  the index is written from the setting, and the document keeps the
  setting alone. It kept both before, each of which could have merged
  apart.
- **An edit made in the file by hand** reaches the index when a window
  takes focus, on the computer that writes the files, as a sync's change
  did before. A new workspace starts from the open one's settings as its
  session holds them, which its file follows a second later.

**One History** (§10). The computer that writes the files commits the
versions and writes the bundles; the others commit none and read its
bundles in at each poll. Giving up the role commits what waits and writes
the bundle at once, naming the version it holds in the tenure (`history`).
A computer takes the role once it holds that version, so the versions keep
one line.

- **Found: two computers meeting for the first time** each keep a version
  at their open, before either sees the other: two lines. The computer
  taking the role follows the last writer's line, and keeps its own beside
  it, as a diverged line from a bundle is kept.
- **What you may notice**: History on a computer you aren't using shows the
  versions up to the writer's last bundle. Bundles go every half hour, at a
  handover and at a close. A write on that computer makes it the writer,
  and it holds every version before it writes one.

**A new computer** (§8). It made a seed of its own, which would have held
a second entry of every row in every list once merged. It now takes the
base's buckets as they stand, imports every device's logs, its own
included (a document lost from app data), and writes the document into the
index the org files loaded.

- **Claude's call: the document written in whole**, where the plan named
  only what the logs hold past the version the files project. The whole
  write also covers a base newer than the files and the blocks a load
  makes with a new id each time. Its cost: every bucket read once beside
  the index's load, 10 to 16.5 s at a million blocks by EA7's measure,
  once per computer. EA13d measures it.
- **Found on the way**: writing the document into the index whole now names
  every block the index holds, so one the document keeps no record of goes
  (a load gives a tag's `Fields` a new id each time; a rebuild on a
  computer that doesn't write the files met it too). An empty list of a
  block gone no longer waits for its parent.
- **The case left**: a writer that crashed between writing the files and
  its log leaves files that hold an edit no log does. A new computer
  takes the document's version until the writer's next open reads its
  index into the document.

**The Devices group** in Settings › Workspace (question 7). Each device
is a row, read-only, this computer first: its name, then "This Mac" (the
platform's word) for this one, "Open now" or when another was last heard
from, "Not heard from since 4 Nov" after a day's silence, and "Writes the
files" on the one that does. A closed computer's file says nothing of when
it ran, so its file's time does. The rows are read again every 30 seconds,
each computer's beat, and their text changes in place, with no motion.

For EA13d:

- **Evalspace's document is seeded again.** A document seeded before EA13c
  holds no positions, widths or settings, and no read brings them in.
- **A table the document gains after a release** needs every document read
  again, raised as `LOAD_VERSION` is. Not built: no document outside this
  Mac exists yet.

Tests: `devices.test.ts` (the base, a computer new to the workspace, and
the walks with a node placed, an image resized and a setting changed),
`writer-role.test.ts` (positions, settings and one History over two
sessions; the copies' case fails without the naming),
`workspace-leaves.test.ts`, `role.test.ts`'s device list and
`device-line.test.ts`.

### EA13d, as built (2026-11-06)

**Evalspace's document seeded again** at 13:34, by a scratchpad script's
steps (app data's `document.db` and the folder's `.aleph/document/` and
`.aleph/devices/` set aside, then an open): its 2,460 graph positions, 7
image widths and 24 settings match the index's. Its 181 blocks fewer than
the index are its 173 date values and 5 image values written as their
lines, and 2 days the files leave out, as EA13a has them.

**The live check** (your answer of 2026-11-06): two hidden sessions of the
packaged app over a copy of evalspace in iCloud Drive, each with its own app
data and temp folder (the workspace lock lives in the temp folder), driven
through the app's own calls. Three runs. What held: a computer new to the
workspace joined from the base and the logs and showed the other's row in
45 to 135 ms; each one's writes reached the other in 0.1 to 5 s; the role
followed the computer used, both ways; a row's text edited on both at once
kept both texts, one beside the row as a copy; a phone's capture, written
into `captures/` as the phone writes it, was filed once, by the computer
that writes the files, and its file went; History followed the last
writer's line on both.

Found, each fixed with a test that fails without it:

- **A quit macOS asks for left Aleph running** (f85657a3), since M2
  (2026-10-21), and not EA13's: Cmd+Q, the Dock's Quit and a logout call
  the quit from native code, and with no phone snapshot due the session's
  quit settled inside Electron's first quit, which marked the second one
  cancelled. The windows closed and the process stayed, idle, until
  another quit. Your Aleph did so at the seed's quit. `e2e/quit.spec.ts`.
- **A diverged line a copy carries again was kept again** (f559b369): the
  computer that stopped writing the files logged its own old line as kept
  at every bundle it read in. And the background commit the handover's held
  commit took said a version was not kept, though the handover had
  committed it. `workspace-history.test.ts`.
- **A field's value with no heading kept the load's times** (c739e6c3): a
  value its holders' lines name by link alone (`:sector:
  [[id:…][retalho]]`) has no heading in the files, so no times, and each
  load gave it the load's own. A computer that loaded the files in another
  minute than the seed's read every such value as changed: a join on
  evalspace's copy rewrote 407 blocks. The document keeps no times for them,
  as the files keep none. `document.test.ts`, loaded a day apart.
- **A computer's name was read once** (8b6e4ef3): a busy Mac's first open
  timed out reading the name Sharing shows, and kept the host name for
  good ("Miguels-MacBook-Air" in the Devices group). It is read at each
  open, which follows a rename too.

Seen and left as designed:

- **Two computers used at the same moment** each took the role for about
  half a second, and the one that found the other holding it dropped it
  (§6). Neither wrote an org file meanwhile.
- **Each index keeps its own position keys**: the two indexes held the same
  rows in the same order under different keys. The document keeps a list's
  order; a window computes its keys from its own index (P4).
- **A value written as its line has an id of each computer's own** (EA13a):
  179 date and image values differed by id alone.
- **A session closed under a test's debugger** aborted after Node's last
  step ("Waiting for the debugger to disconnect"); no crash report, and no
  quit without a debugger did so.

**What the check can't show**: both sessions read one disk, so iCloud
carried nothing between them. The order iCloud brings a file and the
`device.json` naming it waits for a second computer.

### EA13d, measured (2026-11-08)

On a quiet Mac, three computers over a copy of each grown folder in one
process: one writes and saves, one joins reading every block, one joins
past the base its files were saved with. The whole table is in the
ledger (`docs/efficiency-audit.md`, Devices in sync, measured).

| Blocks | A load of the files | Join, every block | Join, past the base | A typed word's document work | Another device's day taken |
|---|---|---|---|---|---|
| 6,862 | 0.7 s | 0.9 s | 0.25 s | 0.3 ms | 106 ms |
| 30,771 | 3.8 s | 4.6 s | 0.8 s | 0.5 ms | 181 ms |
| 54,695 | 8.0 s | 8.1 s | 1.4 s | 0.5 ms | 197 ms |
| 108,524 | 16.9 s | 17.2 s | 3.5 s | 0.5 ms | 287 ms |

The join past the base costs about what reading the base costs, as
question 10 estimated; no log had grown past the base here, and a real
join reads up to a month of logs beside it. On 2026-11-06 the join reading
every block took 40 s at 100k. One finding: another device's Reset layout
(34,543 nodes at 100k) is taken in one 5.5 s pass on the main process,
where the gesture on its own device works in ticks. It is E21 in the
ledger, filed under Performance.

The full unit suite, single worker, at the stage's end: the desktop's
2,316 of 2,317 (the activity log's channel map lacked EA13b's
`keep_device_text`, 6d7595d6), the org package's 244 and the shared
package's 229.

## Tests

- **`document.test.ts`**: after each write of a random walk through the
  services, the document read back equals the index (every record, list,
  tag, value and setting), and a seed of the files the walk saved equals
  it. A rename writes one record.
- **`devices.test.ts`**, the stage's property: two sessions, each with its
  own index, document and app data over one folder, make random writes
  apart, the crossings among them (a row moved two ways, a cycle, a text
  edited on both, a row tagged on both, a day made on both; the moves made
  on purpose every other round), then read each other's logs. Their indexes are equal, and the files the writer writes
  are byte for byte the ones the other would. An edit made in a file
  reaches the other session as operations.
- **The probe**: a write's added cost at 6k, 25k, 50k and 100k, and another
  device's day, in the ledger.

## Risks

- **Two processes with one peer id** corrupt a document: each start takes
  its own (§1).
- **The document's files** are what the folder can't lose. The org files
  seed a new document if they go, without its merge history (§7).
- **The base grows with the document's history**: a heavy year at a
  million blocks adds 200 to 370 MB (EA7). A shallow base trims it; its
  cost is that a device offline since before the base's version can't merge
  the edits it never sent. Built once the base passes a size EA13d
  measures.
- **An edit made in Emacs on one Mac while the other writes the same file**
  within iCloud's delay can be set aside by iCloud (§6).
- **A change set that misses a change** misses the document too: held by
  `document.test.ts` and `ALEPH_VERIFY_CHANGES`.

## Decide first

All eight answered 2026-11-04, each as recommended, and question 8 with no
second Mac. Question 9, found in EA13a's reading of the code, answered
2026-11-05 as recommended.

### 1. How your devices reach each other

Your note of 2026-10-24 asked for the devices to talk to each other
directly, and the answer of 2026-10-27 under it listed five catches and
proposed both ways at once, for this plan to settle.

Today the phone's captures reach the Mac through the iCloud folder, and one
Mac at a time is safe. A case: on the bus the phone captures "call Marta"
while the Mac at home sleeps; that evening you type under today on the Mac
with the phone open beside it.

| | Through the folder (iCloud) | Directly, device to device |
|---|---|---|
| The capture on the bus | waits in iCloud, filed when the Mac wakes | waits on the phone until the two meet |
| A change while both are open | 4 to 9 s to reach iCloud, then the other's download | under a second on the same Wi-Fi |
| Away from home | iCloud carries it | needs a server to carry it |
| A new Mac | starts from the folder | starts from another device that is on |

- **The folder now, a direct path later** (recommended). EA13 syncs
  through the folder; a stage after M7, when the phone edits, adds the
  direct path on the same Wi-Fi. EA13 keeps its size, and the direct path
  arrives when the phone, the device it helps most, edits. Until then a
  change takes iCloud's seconds.
- **Both, in EA13.** Two Macs on one Wi-Fi in step at once. EA13 grows by
  about half: pairing (a code or a QR you scan), encryption, finding each
  other, macOS's local-network prompt, each a new way to fail, caught only
  on two real devices.
- **The folder alone.** The least to build and keep; every change waits on
  iCloud, for good.
- **The devices alone, no iCloud.** A server to run for devices apart, the
  phone in step only while Aleph is open on it, and a new device starting
  from another that is on.

The folder is needed by every design that keeps a sleeping Mac and a new
device working, and the CRDT merges changes in any order, so a direct path
can join later without changing what EA13 builds.

**Your answer, 2026-11-04: the folder now, a direct path later.** The
direct path on the same Wi-Fi is M8, a stage of phase 2 after M7 (the
roadmap, and the backlog's item 0e516424).

### 2. What the folder keeps of the document

Today `.aleph/` holds the settings, the trash, the phone's snapshot, graph
positions, image widths and History. EA13 adds each device's changes, and
what a new device starts from. A case: in a year you set up a new Mac with
evalspace.

- **Logs and a base** (recommended). Each device writes its changes into a
  folder of its own, a file a day; the Mac that writes the files keeps a
  base, the whole document in 64 files, refreshed monthly. The new Mac
  reads the base and the month since. A new device's start stays the size
  of the workspace at any age, and changes older than 90 days go. It costs
  one more chore for the Mac that writes the files, and a refresh that
  sends the base to iCloud once a month: about 5 MB in evalspace, about 400 MB
  at a million blocks, as large as the org files there.
- **Logs alone.** Each device's changes kept for good, and no shared file.
  The least to build. The new Mac replays every change ever made: small in
  evalspace for years, 200 to 370 MB more each year at a million blocks of
  heavy use, never trimmed.

Logs and a base, since otherwise a new device's start and the folder grow
every year with nothing to trim them.

**Your answer, 2026-11-04: logs and a base.**

### 3. Which Mac writes the org files

Today one Mac runs, and it writes the files and does the chores: filing the
phone's captures, the phone's snapshot, the trash file and History. With
two Macs open, both would. A case: Aleph is left open on the Mac at home
while you work on the laptop, and you edit `calendar/2026-11.org` in Emacs
on the laptop afterwards. Aleph's window looks the same with either answer;
what differs is the files.

- **The Mac in use writes them** (recommended). The other writes nothing
  shared. The role moves at your first gesture on the other Mac, once it
  has received what the first wrote, a few seconds. Two Macs never write
  one file at once, and every chore has one place. Right after a switch, the
  new Mac's files show its own edits a few seconds late (Emacs and the
  backlog script read the files; Aleph's window doesn't wait). It costs a
  role passed between Macs through their files, with its handover, which
  the two-session test covers.
- **Each Mac writes its own edits' files.** The phone's captures, a
  merge's upkeep and the chores still go to one Mac by a fixed rule. Each
  Mac's files show its own edits at once. When both Macs change one month
  within seconds, iCloud keeps one write and sets the other aside; Aleph
  writes the right version after, but an Emacs edit made in that moment can
  be set aside with it. Two kinds of writer to build and test.

The Mac in use, since one writer at a time is the rule under which iCloud
sets nothing aside, and the delay it costs lands only at a switch and only
on what reads the files.

**Your answer, 2026-11-04: the Mac in use.**

### 4. Links' labels

Today a mention keeps its label in the row's text. Renaming Marta to "Marta
Tavares" rewrites each of the 22 rows that link to her (labels follow
renames). A case: you rename her on the Mac while the other Mac, or the
phone once it edits (M7), adds "lunch with Marta" and edits a row that
mentions her. The org files read the same with either answer: each mention
writes its label.

- **Derived** (recommended). The document keeps a mention that follows its
  node as a link alone; each device writes the current name into its index
  and its files. The rename is one write. After the merge the new row shows
  "Marta Pereira", and the edited row keeps your edit. The translator tells
  a following label from your own by today's rule.
- **Kept in the text.** The rename writes all 22 rows, each a change the
  other devices take (at a million, a node linked 5,000 times sends 5,000).
  The row edited on the other device ends with two texts, yours and the
  relabelled one beside it as a copy, and the new row keeps "Marta".

Derived, since it is the way a rename and an edit on two devices both
survive.

**Your answer, 2026-11-04: derived.**

### 5. History with two Macs

Today History keeps every version of the files in a repository in app data,
with its copy in `.aleph/history/`, a bundle a month (44 MB for October in
evalspace). A case: you work on the laptop all afternoon while the home Mac
sleeps; in the evening, on the home Mac, you open History on today's page.

- **One History** (recommended). The Mac that writes the files commits
  every version, naming the device that made it; the others fetch its
  bundles. The home Mac shows the afternoon's versions one by one. The
  role's handover waits for the last bundle too.
- **Each Mac its own.** Each commits the versions it sees. The home Mac
  woke to where the afternoon ended, and shows one version for it. The
  folder keeps a set of bundles per Mac.

**Your answer, 2026-11-04: one History.**

### 6. How many buckets

- **4,096** (recommended). Each gesture's document work stays within its
  10 ms at a million blocks (Tab 3.3 ms cold), and another device's day
  takes 1.06 s against its 1 s. Evalspace's document takes about 5 MB, and a
  new device's first read 0.4 s.
- **1,024.** Tab and Shift+Tab take 10 to 13 ms cold at a million, past
  their 10 ms, and another device's day 1.7 s. Evalspace's document about
  4 MB, a first read 0.2 s.

**Your answer, 2026-11-04: 4,096.**

### 7. Devices in Settings

Today nothing shows which devices share a workspace. A case: the laptop's
edits don't show on the home Mac, and you want to know whether it has heard
from the laptop at all.

- **A Devices group in Settings › Workspace** (recommended): read-only, a
  row a device (What you see, above). A small group on SettingsLayout's
  rows.
- **Nothing.** Sync stays invisible, and a stuck device shows only by its
  missing changes.

**Your answer, 2026-11-04: a Devices group.** Built in EA13c, its states
and motion as What you see has them.

### 8. A second Mac for the live check

EA13d checks the sync on real devices. With a second Mac signed into your
iCloud, the two run it. Without one, two sessions on this Mac share the
real iCloud folder, and the iPhone writes beside them to see what iCloud
does with two writers.

**Your answer, 2026-11-04: no second Mac.** EA13d runs two sessions on this
Mac over the iCloud folder, each with its own app data, and the measure's
iPhone app (`packages/mobile/CRDTMeasure/Host`) writes a file beside them.
The Devices group and the role's handover are checked with the two
sessions.

**Your answer, 2026-11-06: a copy of evalspace in iCloud Drive.** The live
check runs two hidden sessions over a copy of evalspace's folder in iCloud
Drive, deleted once the check is done. Evalspace itself only has its
document seeded again. Both sessions read one disk, so iCloud carries
nothing between them: the order iCloud brings a file and the
`device.json` naming it waits for a second computer.

**Claude's call, 2026-11-06:** the phone's part is a capture written into
the copy's `captures/` folder as the phone writes one. The measure's
iPhone app writes nothing into a workspace, and pointing the phone app at
the copy would change your phone's folder for the run.

### 9. A rename and the rows that show the name

Found 2026-11-05, reading the code EA13a touches. Today a rename stamps
every row that shows the name with a new edit time: the bullet's tooltip
("Edited 5 Nov, 14:03"), a field set to Last edited, and the `:UPDATED:`
line in the files. A case: renaming Marta to "Marta Pereira" marks the 22
rows that link her as edited now, and renaming #bug the 250 rows tagged
with it.

- **The renamed node alone is edited** (recommended). The 22 rows show the
  new name and keep their own edit times; their text changes in the files
  and their `:UPDATED:` lines stay. A rename is one change between devices
  however many rows show the name. "Edited" already means the row's own
  text and fields (`lib/block-times.ts`).
- **Every row that shows the name is stamped**, as today. A rename is one
  change a row (251 for #bug), and at a million blocks a tag on 50,000
  rows reaches nearly every bucket: 4 to 16 s of document work after the
  gesture, on every device.

**Your answer, 2026-11-05: the renamed node alone.**

### 10. A computer new to the workspace, and its first open

Found 2026-11-06 by EA13d's measure. A computer opening a workspace for
the first time loads the files into its index, then joins the document
(§8) before the window shows anything: the join reads every block in both
forms and writes what reads differently. It adds 0.6 s at evalspace's 6,800
blocks, 2.7 s at 31,000, 6.6 s at 55,000 and 40 s at 109,000, faster than
the workspace grows: minutes at a million.

- **Skip the comparison when the folder holds what the last writer wrote**
  (A): the base read alone, about 2.5 s at 100,000 blocks; the comparison
  whenever the files differ, as on a new Mac whose iCloud is still
  downloading.
- **Join behind the window** (B): the window opens once the files are
  loaded, and the document joins in ticks behind it; other computers'
  edits not yet in the files land a few seconds later, and an edit made
  meanwhile merges by the usual rules.
- **Leave it for EA15**: 40 s at 100,000 blocks until then.

**Your answer, 2026-11-06: what is best for the user.** Taken first as B
with A's check inside it. B left one case: an edit made during the join,
to a row the files show behind the document, would write the row's stale
text over another computer's newer text, so B needed either a read-only
outline until the join lands or a three-way merge of every field kind.

**Your answer, the same day: no hampered usage at any time; when
something blocks normal usage for long enough, show skeleton components
or progress bars.** So no read-only state: the join stays inside the
open, with A's check, which makes it short when the folder holds what the
last writer wrote, and the open, when long, shows the loading state of
the backlog's "The window shows at launch" (34929b34), the files' first
load and the join each a phase of it.

**Found building A's check, the same evening.** The short path reads only
what the logs changed past the base, so it needs a load of the files the
writer saved to give back the writer's index, read in the document's form.
A probe over 30 random walks found about ten kinds of difference, each in
a third to half of the walks: a tag with no fields has no `Fields` heading,
so each load gives it a new one; a row in two places reads its places in
another order; a select field's options take the load's time; tags sharing
a name lose a binding or their children's tag; a day whose id predates
EA13's dated ids loses its rows. The whole comparison absorbs them, and
without it the new computer's first edit to such a row writes its version
over the others'. The join's test, run at six seeds (one until then),
failed at three with the whole comparison too. Bounding the comparison's
bucket cache took it from 40 s to 20 s at 100,000 blocks, and from 686 to
527 MB.

**Your answer, the same evening: A, closing the gaps.** Each kind is fixed
at its source: the files write what the document keeps, or the document
keeps only what the files hold. A test holds a load of the saved files to
the writer's index over random walks, and the short path goes on once it
runs clean. The comparison's own failures go first.

**Closing the gaps, 2026-11-07.** A probe loaded the files after each step
of random walks and held the load to the writer's index in the document's
form; each difference went back to its source. Most were the app's own
bugs, which the files only showed:

- Two fields whose names slug alike, made within a minute, took one drawer
  key: a UUIDv7's first 8 characters are its time. A key takes as much of
  the id as tells it from the others'.
- A pinned row whose first place went, with a clone left, was written in
  full in Favorites; a load put the clone first, and the save after it
  moved the heading. A pin is home only when nothing else is reached.
- A tag's `Fields` could be dragged off the tag or deleted alone, losing
  its fields at the next load. Both are refused.
- A field holding a value twice lost one at a load, and the save after it
  rewrote the line. A load reads each value the line lists.
- A row trashed from a day that held nothing else came back in the
  Library: the files leave the day out. The trash's graft makes the day,
  its id holding its date.
- A restore filed its rows before the rows held with it came back, so a
  clone among them lost its Library entry; a row restored after its
  parent went to the trash showed nowhere; a restored tag didn't bind its
  fields again; undoing a paste could leave a node a cut kept in no place.
  Each is fixed in the service.
- A restored tag beside a live tag of its name made two tags of one name;
  a field renamed to another's name failed halfway when a row held both.

**Your answers, 2026-11-07:** a restored tag joins the live tag of its
name, as two Macs' tags join (`services/tag-join.ts`, from the merge's
upkeep), and leaves no undo step; a field's name another field has is
refused. Typed into a field's row, one save a keystroke, a name passes
through others on its way: that refusal waits for a check at the edit's
end, filed in the backlog.

The document now keeps what the files hold where the index keeps more: a
tag's child tag or parent in the trash is left out (`SETTINGS`' where), a
clone's places are its home and the rest by id, a closed time only on a
done task, and a value's label follows its node read flattened as the
file writes it. The rest of the trash's dormant links (a field bound to a
trashed definition, a binding, a task setting, a view or hidden mark naming
one) stay the index's until the next open rebuilds (EA4). `document.test.ts`
holds a load of the saved files to the writer's index over six walks; the
probe ran clean over 200 walks of 300 steps, and after every step of 20.
The join reading every block passes the late joiner at 20 seeds.

**The short path waits.** The late joiner reading past the base still
parts at 2 of 20 seeds, and not by the load: after a merge, the writer's
index can lag its own document (a clone's Library entry the document holds
and the index doesn't), and catches up later with no record in any log, so
a computer reading past the base never hears of it. Reading every block
masks it. The short path (`Tenure.held`, `sinceBase`, and a save naming its
files with no base while a row names something in the trash) waits on the
local branch `ea13d-join-short-path` until the writer holds its document
after every merge.

**The lag found, 2026-11-08: two gaps, both fixed.** A check added to the
two-device walk, each device's document against its own index after each
device's writes, parted at 10 to 12 of 20 seeds. And the join reading every
block failed too, about one run of 20 seeds in three: its passes at 20
seeds had been luck, since the ids hold the real clock and each run lays
the buckets out anew.

- **Operations waiting for one they build on were lost** (162284f2). A
  computer joining reads one device's log, then the next. The first
  device's operations that build on the second's wait meanwhile, and Loro
  leaves them out of a snapshot. A bucket folded between the two logs (as
  it left the cache with eight updates) lost them for good: the new
  computer held fewer operations than the others, and read otherwise. A
  fold keeps them past the snapshot as the bucket's one update, and the
  base writes them after the bucket's snapshot. `store.test.ts`.
- **The translator compared the index with a stale picture of the
  document** (675b10f7). It writes a record only where the index reads
  otherwise than the record's projection, the hash of what it last wrote,
  and an import changed records under it without one. A day another
  computer gave its first row kept its record here once emptied, and a day
  emptied there lost its record here though a row came into it. That is
  the lag the short path met. The applier sets each record an import names
  to what the document holds, and hands the translator the records the
  index reads otherwise even then: a day the merge left empty while each
  computer saw another row in it. It no longer drops a year, month or day
  whose record another computer took away while rows stand under it here;
  it dropped the day and left the rows under nothing.

`devices.test.ts` keeps the check: each device's document reads as its
own index after its writes and after each round, which fails at 6 of 20
seeds without the second fix.

With both fixed, the short path still parted at about 1 join in 60. A
probe loaded the files the writer would save after each write and each
exchange of the late joiner's walk, and held the load to the writer's
document. Every first difference came right after an exchange, never
after a device's own write: a state the merge left that no gesture makes,
which a load builds otherwise. Three kinds, each now settled by the
merge's upkeep on the computer that writes the files (`merge-upkeep.ts`,
77fbc965), as the gestures settle them on their own device:

- **The Library's filing**, a rule over a row's tags and places. One
  device took a clone's second place away, which unfiles it, as the other
  gave it a third: the merge left it in two places and out of the
  Library, and a load filed it. The upkeep files and unfiles the rows a
  take put in a list or took out, gave or took a tag, and what stands under
  a row in or out of the trash.
- **A field hidden on a row (×) on one device as the other gave it a
  value**: the merge kept the mark and the value, and a load shows the
  value, as it reads any drawer that holds both. The upkeep takes the mark
  away.
- **Two tags of one name**, where one device renamed a tag to the name the
  other gave a new one. The upkeep joined two tags of one name only when a
  tag was new to the computer, so the writer kept both, and its files wrote
  one's bindings under the other's name: a field bound to a second tag's
  `Fields` that a load left out. Tags a take renamed are joined too.

Each has a test in `devices.test.ts` that fails without it. A join no
longer hands the translator a record its index reads otherwise than the
document after the applier: there the document is right and the files
left something out, and writing the index's reading would carry the loss
to every device. The join logs them. The short path then passed the late
joiner's three cases at 40 seeds, and 60 more three times over with no
record left unheld, and is on `main`. The probe saw two more kinds,
neither of which parted a join:

- On the computer that doesn't write the files, a row's label that
  follows a node another device renamed reads the old name in the file
  that computer would write, until its deferred relabel lands. It writes
  no files while it doesn't hold the role; one that takes the role with
  the relabel pending would write the old label.
- Once in 40 walks, the writer's document held a field bound to a second
  tag's `Fields` that its files left out; the next exchange healed it.
  Likely the tags of one name above, seen before that fix.

Both are filed in the backlog under Org file & data integrity, the second
to close once the probe runs clean past it.

**The probe in the walk, 2026-11-18.** `devices.test.ts`'s walk apart
loads the writer's files at each round with `DEVICES_LOAD=1`. Its first
run at 40 seeds found 12 differing. Three kinds are closed, each with a
case of its own: a field bound to a tag the other device put in the trash
binds nothing, as `deleteTag` takes a tag's bindings (the second finding
above, `merge-upkeep.ts`); a year one device emptied as the other gave it
a day keeps its place in the Calendar's list (`applier.ts`, `writeList`);
and a Duplicate's undo takes the copy's value block with it
(`take-away.ts`). The rest arise only at an exchange, most where an undo
takes a pasted row away for good as the other device puts rows under it,
and wait on a merge rule (backlog, Org file & data integrity). The first
finding, a label waiting while you type when a computer takes the role,
is set aside there as a choice for you.

## What it changes elsewhere

- `CLAUDE.md`: the first rule (the document holds the truth, and the org
  files are its complete projection, read and edited in Emacs), the write
  path, and rule §11's upkeep (the phone's captures filed by the Mac that
  writes the files).
- `docs/spec.md`: §4.3, sync.
- `docs/roadmap.md`: EA13 shipped. M8, the direct path, joined phase 2
  with question 1's answer.
- The backlog: "Sync between your own devices" (35428956) and its question
  (0e516424) take the answers.
