# The engine

How Aleph's engine works, area by area: the folder's files, the index, and what keeps
them in step. Read an area's section before changing it. Each section ends with the rules its
area keeps and the tests that hold them (moved here from `CLAUDE.md`, 2026-11-30):
an area's new rule goes into its section. `CLAUDE.md` gains a line only for a rule
every session needs.

The session that holds a workspace open is `electron/main/workspace-session.ts`: the lock, the
status, an open in the jobs process, quit and close. What an open sets going is in
`electron/main/session/`, one part a file (since 2026-12-04, code health CH3): the writer's role
(`role.ts`), what starts on the index (`services.ts`, `document.ts`, `kept.ts`, `copies.ts`), the
flags and the write line (`state.ts`), the save (`save.ts`), a rename's catch-up (`catch-up.ts`),
History's versions (`versions.ts`), the idle check (`check.ts`), the files changed outside Aleph
(`outside.ts`), the reload (`reload.ts`), the index swapped (`swap.ts`), the devices' changes
(`devices.ts`) and the watch (`watch.ts`). They share one context an open makes
(`context.ts`, `SessionOpen`): a part reads another's through it, and imports none.

## Where the truth lives

The stores a workspace keeps, which of them are the truth, and how they agree (written down
2026-12-13, `docs/plans/source-of-truth.md`, at the user's answer).

| Store | Where | What it holds | Rebuilt from |
|---|---|---|---|
| The org files | the workspace folder (synced) | every block, its place, text and drawer | nothing: they are the record |
| `.aleph/` copies | the folder | the settings, Graph positions, image widths, the trash file (`trash.org`) | nothing: kept with a copy in the index, reconciled at each open |
| The document | `document.db` in app data; its base in `.aleph/document/`, each computer's log in `.aleph/devices/` | the same content, in Loro, in 4,096 buckets, with the history of who changed what | a computer's own: the base and the logs. With neither: a seed from the files |
| The kept index | SQLite in app data | the same content, shaped for queries | a load of the files |
| History | `history.git` in app data; a bundle a month in `.aleph/history/` | every version of the files | the bundles |
| Aleph's last writes | `written/` in app data | each file as Aleph last wrote it | the next save |
| The semantic index | app data | vectors for Related and search by meaning | the index |
| Cards' pictures, small | `card-pictures/` in app data | a copy of each big picture a card shows, at a card's size (`services/card-thumbs.ts`, `docs/plans/page-icons-and-covers.md`) | the pictures in `assets/`, as cards ask |
| The phone's snapshot | `.aleph/snapshot.json` | what the phone reads | the index |
| The phone's captures | `captures/<id>.json` in the folder | captures not yet filed | nothing: they are input until the desktop files them |

Three of these are the truth: the files, the `.aleph/` copies and the document. The captures
are input still to land. The rest can be thrown away and rebuilt.

1. **What you made is the files.** A load of the files and the `.aleph/` copies rebuilds the
   index, the semantic index and the snapshot. `kept-index.test.ts` holds the kept index equal
   to a rebuild.
2. **How your computers' edits combine is the document.** Every write reaches it as the
   computer's own operations (`translator.ts`). Another computer's operations arrive by its
   log, merge in Loro, and are written into the index (`applier.ts`, then `repairs.ts`). The
   document holds nothing the files and the `.aleph/` copies can't: `document.test.ts` holds
   its projection equal to the saved files (`reader.ts`).
3. **One computer writes the files.** The one you're using holds the writer role (`role.ts`).
   It writes the files, the copies, History and the snapshot. Another computer saves into its
   log alone.
4. **The files can be behind.** An edit made on a computer without the role lives in that
   computer's index, document and log until the writer lands it. A phone capture waits until
   the desktop files it. In that window the files lack it, so Emacs doesn't show it either.
5. **An edit made outside Aleph enters through the writer.** The writer's watch reads a
   changed file by heading against Aleph's last write of it (LR1, EA11). The difference
   becomes the writer's operations in the document, and reaches the other computers by its
   log. A computer without the role leaves the file to the writer.
6. **The document can be rebuilt from the files, but its history can't.** A seed from the files
   makes a document whose merges agree with any other seed of the same files. Two computers
   that seed apart are two lineages and merge three ways at a rejoin (`rejoin.ts`).

In one sentence: the org files are the record of what you made, the document is the record of
how your computers' edits combine, and everything else is derived. The exception is point 4:
an edit still on its way to the writer.

**A shared node (phase 4)** extends points 2 and 5 (the user's answer of 2026-12-13): its own
Loro document, on the server, is its record, and each member's files hold a projection of it,
kept in step as the document changes. An edit to that projection in Emacs enters through the
member's writer, as any outside edit does, and becomes that member's operations in the shared
document. What this leaves open (where it lands in a member's files, what a member keeps on
leaving, whether the server reads the content, whose History holds its versions, how a pending
edit shows) is phase 4's Decide first in `docs/roadmap.md`.

## The file's four rules

The format's rules every session needs, moved here whole from `CLAUDE.md` on 2026-12-13
(`docs/plans/lighter-process.md`, item 6), where a line each stays.

These rules govern how the SQLite state is written back to the `.org` files.
They exist to keep the org files valid Org, readable, and stable across a
load and a save. See `packages/org/src/serialize.ts` and `folder.ts` for the
format contract.

1. **Every block heading carries a property drawer**, with its `:ID:`,
   its `:CREATED:`, and `:UPDATED:` where it says something, as Emacs
   writes them, in the workspace's home zone wherever the Mac is (since
   2026-11-04, `docs/plans/home-time-zone.md`): `timeZone` in
   `.aleph/settings.json`, the Mac's zone at an open that finds none. The
   Calendar's years, months and days write no times (since 2026-11-25,
   `docs/plans/leaner-files.md`): their date is their time, and a load
   gives them their date's midnight. Their drawer holds their `:ID:`, as
   every block's does. The clipboard is the Mac's, in its zone. Since 2026-09-29
   (`docs/plans/row-ids-and-times.md`) every block has a stable identity and
   keeps its times across launches: plain rows, tag blocks, calendar years,
   months and days, containers, definitions and anchors alike. Since EA12c
   (2026-11-04, `docs/plans/ea12-the-folder-of-org-files.md`) a new block's
   id is a UUIDv7 holding when it was made, from `@aleph/shared`'s
   `newBlockId`, the one maker every caller uses. `:CREATED:` is written on
   every heading but the Calendar's, whatever the id holds, so plain Emacs and any other Org
   tool show when a row was made: since 2026-11-21, at the user's answer of
   2026-11-20, which reversed EA12c's trim (written then only when the id
   held no time or another minute). `:UPDATED:` is written only when its
   minute is not the creation's. A node's edited time moves with its own text and with its fields: adding, replacing, removing or
   reordering a value, or typing in a value of the field's own, sets it (`services/field-edited.ts`, backlog #1664;
   `field-edited.test.ts` holds it); a load writes the files' times and never calls it. The drawer's other keys follow in a fixed
   order (`docs/engine.md`, Times, ids and the drawer). An empty field writes
   nothing: a block's fields are read from its tags. A note (body text under
   the heading) follows the drawer. The trash file alone closes a drawer with
   `:TRASHED:` and its `:TRASHED_FROM:` lines (EA4); the org file never
   writes them, and a load ignores them there. A node's values are its
   Properties outline (since 2026-11-24, `docs/plans/fields-as-rows.md`):
   its Properties heading (`:KIND: properties`), whose drawer holds that
   marker alone, no `:ID:` and no times, and under it a heading per
   property, one line linking its definition, `[[id:<definition id>][name]]`,
   with no drawer (since 2026-11-25, `docs/plans/leaner-files.md`). Neither
   is a block.

2. **Placement lines stay bare.** A heading with no drawer whose whole text
   is one link is how the file marks a placement: a node's own placement
   elsewhere (`[[id:…]]`), a reference placement or a `Fields` binding
   (`[[ref:…]]`), a pin, a value whose node is written elsewhere, under its
   property heading. Never give one a drawer: it would load back as a
   block of its own holding the link, and the placement would be lost.
   Inside a Properties outline a heading that is one link is no placement:
   a property heading links its definition, as a `Fields` binding links its
   field, and a value's line names its node.

3. **One heading per `:ID:`, across the folder.** Aleph writes each block
   once, in full, at its home placement, in the file that holds it, and link
   lines everywhere else. A second heading with an `:ID:` already loaded,
   which only an edit outside Aleph makes, loads as a copy with a fresh ID,
   in the file read second (the files are read in the layout's order). A
   value whose node has no place of its own is written in full, its
   heading with its id, times, note and rows, in its first holder's
   Properties outline, by id; every other holder writes its link line. A
   value holding a web link with a label writes its own line, as one
   holding a file link does, since its label alone would lose the address.

4. **The file outlives the app.** Read the file in plain Emacs with Aleph
   gone. A feature that leaves it unreadable or unnavigable there, or loses
   what the user made, needs a written reason in its plan. `ref:` links,
   which need a small elisp companion, are the standing example. A drawer
   key is written only when it differs from the default, a definition's
   `:TYPE:` and `:MULTI:` among them (since 2026-11-25).

## The folder and its files

The workspace is a folder of `.org` files (EA12a, `docs/plans/ea12-the-folder-of-org-files.md`):
`home.org`, `tags.org`, `properties.org` and `favorites.org` at its root, a file per
month in `calendar/`, and the Library's pages in a file per month of their making in
`library/`. The Calendar, the Library and a year have a file of their own
(`calendar.org`, `library.org`, `calendar/2026.org`) only while it says something a load
wouldn't make anyway (EA12c, `@aleph/org`'s `quietTop`). Together they are the canonical store for
the private graph; a folder holding `home.org` is a workspace. A load reads them joined
into one text (`@aleph/org`'s `joinFolder`), so the load and its passes read the folder as
they read one file; the writer cuts the same walk into the files (`serializeFolder`).
SQLite is a derived index, one per workspace, kept between launches: it must always be
what a load of the org files would build. Anything the user makes must reach the files.

The folder's layout (`@aleph/org`'s `folder.ts`, EA12a): each of Root's anchors, each
year and each month starts a file named for it, which holds the node's own lines at
its top (the drawer, Org's file-level one, then its heading as `#+title:`) and its
children as level-1 headings; a heading's level is its depth under its file's node.
The Calendar's, the Library's and a year's file is written only while it holds
something beyond its id and title: their ids are fixed or their date's
(`yearBlockId`), their times say nothing, and the join makes them where no file
holds them (EA12c). A node whose children are files (the Calendar, a year) and that holds values
writes its Properties outline first in its file; the join puts that outline before the
files under the node, where the one text holds it (`outlineFirst`, found by the
writer's walk in FX2 step 6).
A node's values are its Properties outline, the first of its children (Times, ids and
the drawer). The Library's pages are written in a file per month of their making, and the Library
keeps them in the order they were made; rows go in a day, never straight under the
Calendar, a year or a month, and a year, a month or a day stays at its date: a move
of one is refused, as a new heading or other names for one are (#1308,
`calendar-stays.test.ts`). The window offers none of it (#1334): a year, a month or a
day takes no drag, and Tab, Shift+Tab, a move and Move to… on a selection holding one
ring the bell, from the row's decoration (`placeFixed`); a paste or Enter on Calendar's,
a year's or a month's page rings too (`e2e/calendar-stays.spec.ts`). The folder is Root, which no file holds: a load makes it
from Home's creation. Files the layout doesn't name are left out of the load.

A place or a file Aleph can't read is unread (#1345, `workspace-folder.ts`):
`calendar/`, `library/` or the folder that won't list, a listed file whose size and
time won't read, or a file whose size or time moved that won't read, with any error
but a missing one (`EACCES`, `EIO`, an iCloud file that couldn't download). A file
iCloud keeps online only is unread too (#1363, `listPlace`): on macOS 13 a hidden
`.<name>.icloud` stands where the file was, and the listing names the file unread with
`CLOUD_ONLY` while the file itself is not there. Aleph asks iCloud for it
(`askCloudForFile` in `platform.ts`) at its first note and at each retry, the listing
judges it at every pass, and the 5 s poll reloads when one appears, comes due or goes
(`cloudNews`). The window hears of it once it has stood a minute (`CLOUD_NOTICE_MS`).
A rebuild asks for it too, and the open job's rebuild waits up to two minutes for it
(`waitForCloud`) before it refuses. A placeholder of `home.org` holds a workspace's
`home.org`. On macOS 14 and later a file kept online only keeps its name, size and time, and a read downloads it, holding
the reader meanwhile (TN3150). A file whose size takes no blocks on disk and whose flags say so (`SF_DATALESS`,
`isOnlineOnly` in `platform.ts`, asked once a stamp) is online only (#1399, `withOnlineOnly`). A reader of what
changed, in the session or at a kept open, names one whose size or time moved unread with `ONLINE_ONLY`, and
reads it once it is down. No one reads one as recorded, as before. A `/bin/cat` of its own downloads it
(`downloadByReading`), at its first note and at each retry; the rest follows the placeholder's path above, the
minute before the window hears of it included. A file in `.aleph/` online only is away likewise (Copies in
`.aleph/`). A rebuild reads every file, one online only too: in the jobs process it waits for the download
there, and the reload's rebuild and an open's fall-through to one still hold the main process while one
downloads. Only a missing file is gone. An unread file keeps its rows, its record and Aleph's copy of
it: an open keeps the index's rows of it, and a reload leaves them alone. Every pass
tries it again: the watch, the 5 s poll and each save list the folder, and a file
whose read failed is read again after 5 s, then after twice the wait each time it
fails again, up to a minute (`listFolder`, `noteUnread` in `session/outside.ts`).
Each failure is logged once, and its end once. No save writes an unread file
(`holdUnread` in `session/save.ts`): it leaves the landing and waits in
`org_files_ahead`, as a computer that doesn't write the files holds its own, and once
it reads again the writer renders it, after the reload that merges by heading what
changed in it outside Aleph (`releaseHeld`). The window says so once a session for each
file (#1362): the first failure goes through `createUnreadNotices` (`unread-notice.ts`)
to every window as a failure toast, a window that starts later asks for what it missed
(`takeUnread`), and a file that reads again and fails again says nothing more. The saves' checks against a full render
and the idle check's full render leave an unread file out (#1361, `checkFull` in
`session/check.ts`): its record names the file as last read, so it is no divergence. A load of the whole folder refuses a
place or a file it can't read (`wholeListing`): a rebuild, the reload's rebuild and
the scripts. A held file found changed at an open is taken as an edit the files lack:
History keeps the index's version, and the index is built again from the files.

A heading with no drawer whose whole text is one link is a placement line
(`CLAUDE.md`, rule 2): `[[id:…]]` places its node, `[[ref:…]]` places it as
a reference, and a tag's `Fields` binding is one. Aleph writes each with its
node's name as the label. A link with no label typed alone on a heading
(`[[id:X]]`, as Emacs lets one be typed) reads the same, its label empty, and
the next save writes the name in (the user's answer of 2026-11-26,
`@aleph/org`'s `parsePlacementLine`, `LOAD_VERSION` 33). So do a property
heading linking its definition and a value's line naming its node, in a
Properties outline. Every reader of a file's heading lines goes by it: the
load, the reload's cut, History's sections and pages, the merge, the trash's
places and a paste. The drawer alone tells a place from a row: a heading with
a drawer whose text is one link is a row holding the link. A row's text, once
in the index, reads as one link only with its label (`parseSolePlacementHeading`).

## Copies in `.aleph/`

Graph positions, image widths and covers' places, which a load can't rebuild, live in the index with a
copy of each in the folder's hidden `.aleph/` (positions in 64 files by group,
`graph-places.ts`, EA14d part 5; widths in `image-widths.json`; a cover's place,
per block and picture, in `cover-positions.json` since 2026-12-17, the two files
made by one `perImageCopy` in `workspace-files.ts`), reconciled at every open, beside the
workspace's settings (V2, `docs/plans/v2-self-contained-workspace.md`), which a session
keeps in its index too, a row a setting (`workspace_settings`, `keepSettingsIn`, EA13c).
The document between your devices keeps all of them, but a run of the whole graph's
layout, the neighbours a drop's settle moved and the new nodes an open's settle places (E84), which only its files carry (`graph_layout`, by slot), and the computer that writes the
files writes their copies, naming each version in its `device.json`: an open or a write
takes a named version as read, and a change nobody named as an edit by hand
(`workspace-files.ts`, `CopyRules`). Each of their writes asks for the sync, as
any write does (`requestOrgSync`), so one made alone reaches this computer's log
once the writes pause: an image's width since backlog #80, and a cover's place
(`writer-role.test.ts`, the folder's copies). A new table of this kind joins
`OWNED` in `taken-rows.ts`, the bare row's check in `removed-rows.ts`, Delete
for good (`trash-view.ts`), a rename's relink (`asset-links.ts`), the document's
`SETTINGS` and triggers, `local-state.ts`'s carry and `org-sync/test-support.ts`'s
graph, as `cover_positions` does.

The open reads the workspace's zone without a write (backlog #1346): the zone
the settings file records, else the one the kept index was read in
(`keptIndexZone`), else the Mac's. A folder that records none has it recorded
once the session keeps its settings in the index. Before, the open recorded the
zone through a write made before the session registered its store, and a file
that was unreadable or missing then was written over with the defaults, which
the open's reconcile took over the index's rows: every setting reset. A
settings write with no session open never replaces a file it could not read;
only a missing file counts as gone, as for the org files (#1345).

A settings file whose JSON is no object, or an object with keys none of which
names a setting, is another file's (backlog #1367, `readSettingsFileJson` in
`workspace-settings.ts`), as a widths file whose entries all fail to read is
(V2): it reads as unreadable. Before, it read as every setting at its default,
and the open, Rebuild Index and the session's next settings write each
replaced the index's rows with it, and the document carried the loss to every
device.
`{}` is still the defaults, and a setting's key whose value doesn't read is
that setting at its default.

A file in `.aleph/` that iCloud keeps online only is away (#1400, `readText` in
`workspace-files.ts`): on macOS 13 a hidden `.<name>.icloud` stands where the file
was, and every read through `readText` that finds it reads the file as `away`. The
index's copy stands, its record stays, and Aleph asks iCloud for it (`askAway`, at
most once a minute, the files met in one turn in one request). Nothing writes over
it: the open's settle, the session's next write and the places' groups leave it, and
write it at their next write once it is back. The settings file read with no session
open reads it as unreadable, and writes nothing.

The same rule holds for `.aleph/document/` and `.aleph/devices/` (#1392,
`document/folder.ts`):
- A base is whole only when every pack is on disk at its size and downloaded. It is
  kept when each pack is either that or kept online only (a placeholder, or a dataless
  file at its size). Joining and rejoining need whole: a read of a dataless pack would
  download it inside the reader. `baseState` reports a kept base as arriving, counting
  the packs downloaded, and never asks.
- The writer counts a kept base of its own lineage (`latestBase(lineage)`), so it writes
  no new base when iCloud evicts its packs, and `finishBase` keeps an older lineage's
  kept base.
- The two that wait on a base ask for it (`askForBases`): the first open's wait, each
  second, and an apart computer, at each role tick.
- The wait and the rejoin also wait for the other devices' logs past the base that are
  kept online only (`logsAwayPast`, from the day the base names for each device,
  inclusive), and ask for them: a join without them would show older text until a take.
  The open's job joins no base while one is away, and the wait holds it.
- A device file kept online only reads as none and is asked for, and its owner writes
  nothing over its own.
- A log kept online only is listed with `away` (a placeholder at size 0 and time 0, a
  dataless log at its own), asked for, and taken once back; one heard before it was
  evicted is left alone. An own past log kept online only is not folded, and
  `removeLog` removes a placeholder with its log.

A window's check of the settings file (backlog #1403, `checkSettings` in
`workspace-files.ts`), at its boot and at each focus, on the computer that writes
the files, takes an edit made in the file by hand by the open's rules. It stamps
the file by its size and time, and reads it only when the stamp moved since the
last check: a check that finds the file as it left it is one `stat`, and runs no
statement. A file changed since this computer last wrote or read it wins, and is
recorded as read; where the index's text differs from it, the session's write
follows a second later. A file another computer named is recorded as read. A
missing or unreadable file leaves the index's settings, loses its record, and the
write a second later puts the index's copy back (an empty copy with no file makes
none). A file kept online only is read again at every check until it is back,
since its download keeps its size and time. A hand edit taken reaches the
document's log, and the Library's view follows its setting. Before, the check went
through the session's write, which reads the file only once the index has moved
past its record, so a hand edit waited for the next change made in Aleph or the
next open.

The rules this area keeps, and the tests that hold them:

- **Tests for what a load can't rebuild.**
  A state the session keeps that a load would not rebuild is
  settled at the next open (`org-sync/kept-index.test.ts`, which holds the
  kept index equal to a rebuild): extend it when adding such a state.
  A field's row is settled from `fields_owed` (migration v46): a write
  that can leave one as no load builds it joins the log's triggers and
  `services/fields-owed.test.ts`. A new settle at the open reads a log its
  triggers keep: an open with nothing logged reads no large table whole
  and writes no row (`statement-scans.test.ts`). `open-settle.test.ts`
  holds the turns: a relaunch owing more than a turn shows the opening
  state, then serves an index the settle of every row leaves alone.
- **The settings at an open** (`workspace-files.test.ts`'s relaunch cases and
  its settings file of keys Aleph doesn't know, `workspace-settings.test.ts`,
  `open-workspace.test.ts`'s `keptIndexZone` and its Rebuild Index case,
  `e2e/workspace-settings.spec.ts`'s relaunch with such a file): the open
  reads its zone without a write. A settings file that is unreadable, missing
  or another file's leaves the index's settings, at an open, at Rebuild Index
  and at the session's next write, and the copy writes them back. A write
  with no session open leaves a file it could not read, or another file's, as
  it was.
- **A file in `.aleph/` kept online only** (`workspace-files.test.ts`,
  `workspace-trash.test.ts`, `graph-places.test.ts`, `workspace-settings.test.ts`,
  their #1400 and #1399 cases): a new reader of a file in `.aleph/` reads it through
  `readText`, and a new writer writes nothing over a file it read as `away`. The
  bases, device files and logs follow the same rule (#1392; `folder.test.ts`,
  `devices-away.test.ts`, `devices-seeded-apart.test.ts`, `open-offload.test.ts`,
  `e2e/opening-base.spec.ts`).
- **The window's check of the settings file** (`workspace-files.test.ts`'s #1403
  cases, `e2e/workspace-settings.spec.ts`'s hand edit at focus): an edit made by
  hand reaches the index at the next check whatever the index holds, by the open's
  rules; a check whose file kept its size and time reads nothing. A new copy in
  `.aleph/` that a window checks follows the same pattern: a stamp, then the open's
  rules.

## The trash

The trash keeps its blocks' rows in the index across opens, and as Org in `.aleph/trash.org`, each entry
written as the org file writes the block where it stood, with `:TRASHED:` and the places
it held; a rebuild loads it with the org file, and a session writes it before the org
file. A row that hangs only under a trashed block has a trash row of its own naming that
block (`root_id`, settled by `settleTrashHeld`), so every statement that leaves the trash
out leaves it out too (EA4, `docs/plans/ea4-trash-from-the-index.md`). A node that lives in a
field of a trashed node is held as that node's rows are, with the rows under it, and comes
back with a restore; a value a live node's field holds too, or one with a row outside the
trash, lives on (`docs/plans/values-as-places.md`).

A trash file kept online only (#1400) is away: the index's trash stands, its record
stays, and nothing writes it until it is back; then the next save that touches the
trash, or the idle check, writes it. A rebuild that finds it away loads the index's own
trash, or none on a new computer, and the next open joins the file once it is back.

Delete for good (`compactUnwritten`) leaves what a load of the files
builds: what a field, a tag or an option gone held goes with it (its
definition's row, its bindings, per-tag settings and hidden marks; a tag's
colour, Extends, task, clippings and child tag), a view's sort or group on a
field gone goes, a tag's checkbox mapped onto a field gone keeps no field,
done or todo, and a row's value of a field gone stays as a field of its own
by the same name. On a node that holds a live field of that name, or a field
of its own by it, the row joins that one, its values after the field's own
(`fieldsOfGoneDefinitions`, `moveFieldValues`; backlog #1374), as a load of
the files reads the name. Its writes reach the record through the triggers, as any
write's. Every foreign key to a block or a field is in `GONE_KEYS` or
`KEPT_FOR_STUBS` (`trash-view.test.ts`): a new one joins them (2026-11-30).

A field whose definition is in the trash stays that definition's field: in the session, in the files and after a load (backlog #1366, 2026-12-05). Its holders' property headings link the definition, labelled with the field's name, as a live one's do (`setDrawer`, the row's own key giving the name); the trash file holds the definition, and a load binds the heading's key to it (`fieldOfKey`, `services/drawer-fields.ts`). A key names a definition in the trash by its id alone; a slug and a tag's binding name live definitions only. The field shows on no row while its definition is in the trash (`getBlockProperties`) and comes back with its values on Restore, before a relaunch and after one. Until then the writer named such a field by its drawer key and a load read it as a field of its own: `prop@<id>` for a name with no slug, the slug for another, and a live field of the same slug took its values. A heading whose link names a definition neither file holds (the trash file missing at a rebuild, a definition taken out by hand) stays a field of its own keyed `prop@<id>`, which keeps the id for a trash file that arrives later. The writer links a definition only when one of the two files holds it, live or in the trash (`trashedDefIds` in the writer's globals): a row an index still binds to a definition deleted for good, as an index from before the delete for good set its holders loose kept it, is written by its name with no link, which a load reads as the field of its own the delete leaves (backlog #1384, 2026-12-06). A view and a hidden mark keep such a field too (backlog #1376, 2026-12-07): the writer names it `prop@<id>` in `:SORT:`, `:GROUP:`, `:SHOW:` and `:HIDDEN:` (`fieldKey`), the load, the paste and the reload read the key through `fieldOfKey`, and the open that keeps the index drops a sort, a group, a shown place or a hidden mark only for a definition gone for good (`settleFieldSources`, `settleViews`). Until then the writer left them out and the kept open dropped them, so Restore brought back a list in your order. `test-support/scenarios.ts`'s case for #1366, `properties-outline.test.ts`'s field in the trash, its field whose definition neither file holds and its view and hidden mark naming a field in the trash, `e2e/trashed-field-names.spec.ts`, `reload-drawer-keys.test.ts`'s two moves and `devices.test.ts`'s join of a document still holding such rows hold it.

A field in the trash holds no name: a live field may take it while it is away (`isFieldNameTaken`, `services/property-definitions.ts`, counts live fields only). Restore gives the field back the first free `<name> 2`, `<name> 3` when a live field has its name, or one of its holders holds that name as another field (`freeRestoredFieldName` in `services/trash.ts`, after the tag join; backlog #1375, 2026-12-09). Its holders' keys follow, as a rename moves them. Saved searches keep naming the live field, so none is rewritten. A free name comes back unchanged. Until then Restore left two live fields of one name. `trash.test.ts`'s field back under a taken name, `test-support/scenarios.ts`'s case for #1375 and `e2e/trashed-field-names.spec.ts` hold it.

Its rows hold no name either (backlog #1374, 2026-12-09). A node holds one row per definition, and one loose row (a field of its own, no definition) per name: the index's uniqueness is by identity since migration v51 (`uq_block_properties_block_field`, `uq_block_properties_block_adhoc_key`), where it held a row's name unique on its node. That a node holds one live field of a name is kept in code. A value of a field refuses a node that holds the name as a field of its own or a live field's (`ensureFieldRow`, `services/tag-fields.ts`); a field in the Trash leaves it free, so a new field of its name takes a value on a row that held it, beside the trashed one's row. A rename refuses a name one of its holders holds as a field of its own or a live field's, by its settings and by its row alike (`assertNameFreeOnHolders`, `services/properties-anchor.ts`): “Can’t rename this property to “Venue”. A node that holds it has another property called “Venue”.” A rename onto the name of a field in the Trash goes ahead. Restore's free name counts the same holders (`isNameHeldOnHolders`). The load and the paste find a row by its definition, or a loose one by its key. The semantic index's documents read a node's rows of one name in row order, so a read by id and a whole read list them alike. Until then such a value was refused with “Another field on this block is called …”, and such a rename failed with SQLite's own error. `tag-fields.test.ts`'s field in the Trash leaving its name free, `db/index.test.ts`'s v51, `test-support/scenarios.ts`'s case for #1374, the corpus's second Venue and `e2e/trashed-field-names.spec.ts` hold it.

An empty row never enters the trash (2026-12-01, `docs/plans/empty-rows-skip-the-trash.md`). An empty row's text passes `emptyRowText`, and nothing is on it or under it but rows already in the trash (`bareRow`). `trashBlock` removes such a row for good (`takeAwayEmpty` in `take-away.ts`), moving those trashed rows out to where it stood. The session holds its rows by block id, with no cap, every column of each (`taken-rows.ts`), and `restoreBlock` makes it again first (`bringBackEmptied`), so every undo and redo path works unchanged. A row of one link swapped for its node (`convertToClone`) is held there too, marked swapped, and only its undo (`restoreRemovedRow`) makes it again from there, where the window's receipt carried 5 of its columns (backlog #156); the trash and the paste's guards read it as gone, or a paste's redo made it again beside its node, at its node's position. A large write that rolls back puts the store back as it was (`markTaking`, `refusedTaking`); an entry whose row the index holds again, which a preview or an edit refused at a later op leaves, is stale and reads as none, in this store and in the rows an undo holds for a redo (`isEmptied`, `isHeld`; backlog #157). `removed-rows.test.ts` holds it. A step records its writes in the order they run, and its undo takes them back in reverse: a write to a row the step then takes away is undone once the row is back. Recorded after the take, its undo meets no row, and the replay skips it (`skippedOnReplay`); Paste as Clones of an address into an empty row lost the address that way until 2026-12-03 (`recordAddressAsClone`, `address-as-clone.test.ts`). A paste aimed at an empty row takes the row only once a row has landed after it (`placeRootsSteps`): a paste whose every row is refused leaves the row, and the address the window writes back into it, and records no step (`paste-rows.test.ts`, `paste-step.test.ts`).

## Where a node stands

A node's places are its rows, in `placements`, and the fields that hold it, in
`block_property_values` (`docs/plans/values-as-places.md`, 2026-11-26). The SQL that asks
where a node is, what holds it and what is under a node is written once, in
`services/node-places.ts`, as text a caller builds its statement from: the count of the
fields that hold a node, the test for one, its holders, and the arms of a walk up and
down. `services/value-parity.test.ts` holds each reader's answer for a node in a field to
its answer for a node in a row, on one workspace where each has a twin.

A node's holders as References lists them, its "Appears as" groups and its named
sections, are read by `HOLDER_VALUES_SQL` and its two companions in `node-places.ts`
(EA15b part 9): the field's name, its definition, the holder, the value and the holder's
last edit, light; `services/holders.ts` sorts them by the field's name, the newest edit
first, and picks each holder's place (`CANONICAL_ORDER`) for a window's rows alone. A
section is read once per field when no tag sets one.

- **A node with no row of its own lives in its field.** Its holders are its parents: its
  path runs through the first live holder, the one whose value was made first
  (`firstLiveFieldHolder`), and a walk up or down passes through that field
  (`fieldAboveArm`, `ownFieldsBelowArm`). The file writes it in full in that holder's
  Properties outline.
- **A node with a row is, in a field, one more place.** It counts there, for the clone
  count, the Library's filing and References, and no walk passes through the field to it.
  A walk up tests the node being climbed before the join: tested on each value row, a walk
  from a node 106,470 holders name cost 16 ms at a million blocks, and 0.3 ms this way;
  through every field that holds a node it cost 392 ms.
- **Liveness passes through every field** (`everyFieldBelowArm`, `liveBlocks`,
  `liveAmong`): a node whose only row is in the Trash lives on while a live node's field
  holds it. Delete for good asks the same question, so a field outside the deleted set
  that names a node keeps it, row or no row.
- **The Trash holds the values that live nowhere else**, as held rows (`trash.root_id`),
  so the statements that leave the Trash out leave them out with no rule of their own.
  Temporary triggers on `block_property_values` mark the held rows stale on four kinds of
  write: a value naming a node in the Trash, a value on a holder in the Trash, a value
  naming a node with a row there, and a value taken from a node with no row that a
  trashed node's field holds too (`services/trash-held.ts`). One on `placements` marks
  them stale when a node's last row goes while a trashed node's field holds it, as a
  merge's or a reload's delete leaves it (backlog #98, `value-parity.test.ts`); a gesture's
  delete files such a node in the Library.
- **No SQL view joins the two tables.** SQLite reads a view over both whole whenever it
  is joined, counted per row or walked: 3.6 s for a page's 200 counts at a million blocks,
  where two counts take 0.1 ms.

What reads a field's own values by its holder keeps its SQL: the Graph, trails, kept
lists, filters, kept searches, `list_rows`, the semantic index, the phone's snapshot and
the document. Search's "Descendant of" and "Ancestor of" walk through a field to a node with no row of its own, as the arms above do, and a kept search's re-test reaches the rows under a value moved with the rows under a row (`BELOW_SQL`, `ABOVE_SQL`, `ABOVE_ROW_SQL`, `rowsBelow`; backlog #97, `docs/plans/descendant-through-fields.md`); a search lists rows, so the value itself is no result, and "Child of" and "Parent of" stay with rows. History's Restore lists a node's children by its rows, so it counts
an edit to a value under its holder and leaves the value's text as it is.

The rules this area keeps, and the tests that hold them:

- **Where a node stands** (`services/value-parity.test.ts` holds each
  reader's answer for a value to its answer for a row): a node's places are
  its rows and the fields that hold it. A new read of where a node is, what
  holds it or what is under a node takes its SQL from
  `services/node-places.ts` and joins the test. A walk passes through a field
  only to a node with no row of its own.

## The Calendar's level tags

Settings › Calendar names a tag for every year, one for every month and one for every day
(backlog #59, `docs/plans/calendar-tags.md`): `calendarTags.{year,month,day}` in the
workspace's settings, each the tag block's id, so a rename keeps the level (CLAUDE.md, rule
12: the tag is the user's own, found by its id). The tag reaches each node of the level as a
row of `block_tags` with `implied = 1` (migration v53, with the partial index
`idx_block_tags_implied`), under the tag's current name. No file writes it: it is derived
from the setting, the node's place in the Calendar (one, two or three levels under it) and
the tag block being live, so a load, which reads the settings before it ends, builds the same
rows (`settleCalendarTags`, the load's step 13d).

`services/calendar-tags.ts` keeps the rows. `settleCalendarTags(db)` makes the whole
Calendar's rows what the setting says, in one delete and one insert a level, and returns
before either when no level names a live tag and no implied row exists. It then settles the
stored source of the properties those nodes hold (`settleStoredSources`), as a load does for
every other. `settleCalendarTagsOf(db, ids)` does the same for the nodes one write touches.
The callers: the load; an open on the kept index (`installServices`, `carryLocalState`); the
settings' write and their check against the folder's file (`workspace-session.ts`); a day,
month or year made (`findOrCreateCalendarChild`); the level tag's Trash and restore
(`trash.ts`) and its delete (`deleteTagSteps`); a tag removed by hand (`removeTag`); a reload
(`reload-settle.ts`); another device's changes (`document/applier.ts`, whole when the
settings' `calendarTags` rows or a level's tag arrive); a version restored
(`history/restore.ts`). The setting's ids are cached a database (`forgetCalendarTags` drops
them); the names are read at each use, since a rename changes them.

Two kinds of reader:

- **What a node shows** reads `block_tags` as it is: the properties a tag gives, the Tags
  page's counts, the tag's page list, formulas, the Graph, the tag for new children.
- **What is written, copied or kept** reads `implied = 0`: the files and the snapshot
  (`serialize-data.ts`), the document between devices (its reader, its triggers' `only`, the
  applier's `writeTags`), the chips (`tags_csv`, `getBlockTags`, `tagsOf`), the Template's
  carriers (`blocksAtOrBelow`), the Library's filing, what makes a calendar node hold
  something (`org-file-state.ts`, `removed-rows.ts`), the clone rule, default values, link
  colours, the semantic documents, a tag's delete and replace, and History's restore.

A real row of the same node and name stands alone: adding the level's tag by hand turns the
implied row into the node's own (`addTag`), and removing it settles the implied row back.

**Rules.** A new read of `block_tags` picks its kind, and one that writes, copies or keeps
filters `implied = 0`. A new way for a calendar node to appear, for a tag block to change
its name or leave, or for the settings to change, calls a settle. No statement on a
gesture's path may scan `block_tags` for implied rows without `idx_block_tags_implied`.

**Tests.** `calendar-tags.test.ts` (past days, each level, the files untouched, no chip, no
Library filing, no Template copy, the Tags page, a rename, Trash and restore, the own tag
beside the implied one, properties shown, filled and left behind, the statements' plans, the
settings file changed while closed); `document/devices-calendar-tags.test.ts` (two devices:
the record holds no implied tag, each derives it); `org-sync/reload-calendar-tags.test.ts`
(the reload catalogue's edits with a tag on each level, against a fresh load);
`e2e/calendar-tags.spec.ts` (Settings › Calendar, the day's page, the files, a relaunch on
the kept index).

### The Template rows a day draws

A day whose level has a tag shows the rows of that tag's Template, and of the Templates of
the tags it extends, where their copies would stand, and holds no block for any of them
(backlog #1586, `docs/plans/calendar-tags.md`, part 3). Days only: a row straight under a
year or a month would be read as a month or a day (Where the truth lives, rows go in a day).

- **Which rows** is the main process's answer, `get_drawn_template`
  (`services/drawn-template.ts`, `drawnTemplateOf`). It runs the Template's own copying
  (`broadcastTemplate`) for that one day inside a savepoint, reads the rows it made
  (`getChildUnder`), and rolls back: the drawn rows are the rows the copying would write, so
  the order, the nesting, the declines and the copies already made follow one rule. The
  answer names what it read (`reads`: the day, the Templates' rows, the lists), and a change
  set naming any of it reads the answer again (`useDrawnTemplate`, the topic `drawn:<day>`).
  The cost is one pass over the day's own rows and the Template's, a day on screen. With no
  tag on the days' level a day asks nothing.
- **The ids.** The window gives each drawn row the block id and the placement id its copy
  will take, one pair a day and Template row while the window lives (`lib/drawn-rows.ts`).
  A drawn row is in no list the main process reads. It is drawn while the answer names it
  and the list it stands in holds no row of its ids. The visible-rows model takes the drawn
  rows merged into each list by position (`withDrawnRows`, in `usePageRows` for the day's
  page and `useRowStructure` for a day's row and the rows under a drawn row), so the copy,
  landing under the same ids, takes the drawn row's place with nothing remounted and the
  caret kept. A long day read in parts shows its drawn rows as a group above the window
  (`RANK.drawn`).
- **A gesture makes the copy.** An edit at the key naming a drawn row gets `drawn` ops ahead
  of its own (`DrawnOp`; `drawnAhead` in `services/drawn-edits.ts`, called by `editAtKey`):
  one for the row, for each drawn row it stands under, and for the drawn rows above it in
  its list, so the Template's order holds while some rows are written and some drawn. A row
  placed among drawn rows makes those before its place and the one after it. The op lands
  as a row made (`applyOutlineOps`, `drawnRowMade`) and the main process writes it through
  the copying's own writer (`makeDrawnCopy`, `copyTemplateRow`), marked `:TEMPLATE_TAG:`
  and `:TEMPLATE_SOURCE:`, refusing a row the day's tag doesn't give, a second copy, a
  declined row and a parent that is no copy of the source's parent. Its undo is the undo of
  a row's making (`trash` with `made`), which takes the copy away for good, and the row is
  drawn again.
- **The other writes.** A write that goes the main process's way makes the copy first
  (`makingDrawnRows` in `services/drawn-writes.ts`, a wrapper over the data service and the
  `record*` helpers with the list of writes that name a row), in one undo step with the
  write (`historyStore.batch`). Typing and a note call `makeDrawn` before their save, and
  typing's copy joins the typing's undo step. A drawn row's page opens once its copy is made
  (`openingRow`).
- **A row written below the drawn rows** makes none of them: a day you write in keeps its
  Template rows drawn (`placed` in `drawn-edits.ts`).
- **A search in the Template** is drawn like its other rows (part 4). The answer carries
  its query, the Template search's own (`DrawnRow.query`), and the data service's wrapper
  answers the drawn row's two reads while it has no copy (`drawnSearchRead` in
  `drawn-writes.ts`): `getSearchQuery` from the drawn row, and `executeSearchQuery` through
  `execute_drawn_search` (`drawnSearchResults`), which is `executeSearchQuery` with
  `DrawnAt`: run whole, as if the search stood under the block the drawn row stands
  under (`DrawnAt.under`: "this node" is that block, and it and the blocks above it are
  never listed), its "this day" the day that draws it (`DrawnAt.day`, #1587), in
  the Template search's view, with nothing asked of the kept searches (`ctx.searches`). So
  a thousand days of one Template search cost nothing until a day is on screen. No change
  set names a search nobody keeps: the row reads again when a change set names a result it
  shows, when the Template search's query changes (the hook compares `drawnQueries` at each
  read), and once writing has paused for a second (`GRAPH_SETTLED_TOPIC`; `unkept` in
  `useSearchResults`, which also leaves it out of the window's check). A change to the
  search on a day (its name, its query, its view) makes its copy, with the query
  (`copyTemplateRow`), a search node of the day's own, kept like any other.
- **A delete** makes the row's copy alone and trashes it, which records the decline
  (`:TEMPLATE_DELETED:` on the day, `template-declines.ts`): `templateTargetOf` takes a day
  carrying the tag from its level as the node its copies belong to.

**Rules.** A drawn search is never asked of `ctx.searches`: a read of a drawn row's
results goes through `DrawnAt`. A new write that names a row by its block or placement joins `NAMES_A_ROW`
(`drawn-writes.ts`), or a drawn row reaches the main process under ids it holds no row for
and is refused. A new op of `OutlineOp` says in `namedBy` (`drawn-edits.ts`) which rows it
names and where it places. Nothing writes a drawn row but a gesture on it.

**Tests.** `drawn-template.test.ts` (the answer writes nothing; no month, year or own-tag
day; a copy writes the day and reads back as the window landed it; a nested row; a second
copy refused; undo; the decline; a lineage's rows; a seeded walk of makings, deletes, undos
and own rows over four days, each Template row in one state after every step, the index
equal to a load's; a drawn search's query, its results with the keeper never asked, and its
copy a kept search node); `src/services/drawn-edits.test.ts` (the kept ids, the merge by
position, which rows an edit makes, the wrapped writes, a refusal, typing's step, a page
opened); `e2e/calendar-template.spec.ts` (drawn rows and untouched files, typing as one
undo step, a relaunch on the kept index, Enter, a tick, a delete, a load of the files, the
tag taken off, a page opened, a drawn search listing its results, catching a new one up
and becoming the day's own); `org-sync/kept-index-calendar-tags.test.ts` (the kept index equal to a rebuild after a
tag chosen, a copy made and the copy deleted); `history/restore.test.ts` (a day restored keeps its level's
tag, takes a tag of its own back, and gets the level's tag back where the version held
none of its own). The cost of a day opened: `audit/day-template-search.spec.ts`
(`docs/efficiency-audit.md`, A day that draws a Template search).

## The phone's snapshot and captures

The phone reads the graph from `.aleph/snapshot.json`, which the desktop builds on a
thread of its own and writes once its saves settle (`org-sync/snapshot-builds.ts`, EA12b),
and sends each capture as `captures/<id>.json`, which the desktop files
under its day and deletes once the file holds it (M2, `docs/plans/m2-snapshot-and-captures.md`).
Past 400,000 blocks (`SNAPSHOT_MAX_BLOCKS`, EA15b part 13) nothing is built: the blocks are
counted first, on the snapshot's thread and in `flush` at a switch or quit, and the write
writes `.aleph/snapshot-stopped.json` when it is missing or names another limit, leaving
`snapshot.json` as it was. The phone reads the marker beside the snapshot and says the
workspace has grown past what it reads. A snapshot written again takes the marker away.
Both go when M6 retires the snapshot.

## Views in the files

A view the user configures (a search node's query, a sort, filter or group, a trail)
is something they make: it is a block in the file. Transient view state (collapse,
scroll, window) stays out of it. The Library's view is the exception (EA12c): the files
hold its pages in the order they were made, whatever it shows, and its view lives in
the settings (its `library` section, in the drawer's words), which every open and every
take of another device's settings bring into its view row (`applyLibraryView`); a load
gives it Created, newest first. The section holds its filter's query too (`where`, the
`:FILTER_QUERY:` text as one string, since 2026-11-25, `docs/plans/library-filter.md`).

A view's lines name a field by its drawer key, and a field in the Trash by its id,
`prop@<id>` (backlog #1376): the sort, the group and the shown place stay while the
field is there, across a save, a load and a relaunch, and Restore finds them as they
were. A field deleted for good names nothing, and its sort, group and place go.

## Times, ids and the drawer

Each heading's times are written in the workspace's home zone (`CLAUDE.md`,
Org File Serialization Rules, rule 1). The index records the zone it read the files in, every render writes them
in it, and an open whose home zone is another reads the files again; a
load dates a calendar day at its midnight there. A load reads a missing `:CREATED:`, in a file an older build
wrote, from the id, to the minute, and a missing `:UPDATED:` as the
creation.

A node's values are written as its Properties outline (since 2026-11-24,
`docs/plans/fields-as-rows.md`): the first of its children, after its drawer
and note, is a heading titled `Properties` with `:KIND: properties` and no
`:ID:` in its drawer; under it, a heading per property that holds values, in
the table's order, one line linking its definition, `[[id:<definition
id>][name]]`, with no drawer (since 2026-11-25, `docs/plans/leaner-files.md`;
a key no live definition names is its title alone, verbatim; a name that
flattens to nothing keeps its `:PROPERTY:` drawer); under each, its values in
order. Neither the Properties node nor a property heading is a block. A
value whose node has no place of its own (a typed value, a node made in a
Nodes cell) is written in full as any row, its heading carrying the node's
`:ID:`, its times, its `:KIND:` (a formula value's, which a load keeps:
`OrgBlock.valueKind`, load version 38), its note and its rows, under its first holder by id
(`setValueHeadings`); every other holder, and every holder of a node that
stands elsewhere (a picked node, an option, a page), writes a bare link
line, `[[id:…][label]]`, the placement line a clone writes (rule 2; one
typed with no label reads as its node's, The folder and its files). A
value the line says whole (a Date's stamp, a web link with its label, text
holding pills) is a bare heading holding the line, which each load makes a
block of again with a fresh id and its holder's times. Every value in
the index names a node, as every value a load reads does: a value added
with none (`addPropertyValue` given no ref) gets a block of its own, placed
nowhere, holding its text (#1324; until then the index held such a value as
bare text, and a load of the file it wrote held a block). The trash file
writes an entry's outline as the org file does; rows copied to the
clipboard write every value as its line (`serializeSubtree`).

`@aleph/org`'s `parse` folds the outline into the holder's values
(`foldPropertiesOutlines`), so the load reads them as it read drawer lines
and FD5's `:KIND: value` headings, which it still reads (History's older
versions, a line typed by hand) and the next save writes as an outline. A
property heading is named by its `:PROPERTY:`, which older files and
History's versions hold, else by a title that is one `id:` link, else by its
title verbatim. A reload's cut (`readInPart`) reads an outline as its holder's
own lines, wherever it stands among the holder's children, so a part holds
all of a node's values or none. The save's cut (`scanHeadings`) keys
nothing in an outline but a value written in full: the Properties node, a
property heading and a value's link line are no blocks and no placements,
so a node's edit never drops the holders' lines that name it, and a value
written in full keys its node, its rows rows. A save of a value renders its
first holder's file
(`touchedFiles`, `FileScope.valueHeading`). A property heading's title is a
label that a definition's rename catches up by steps (A rename's
catch-up).

Every value's times are its heading's. A node a value or a text names with
no heading of its own (an older file's drawer line, an edit outside Aleph)
is dated the same at every read (`namedTime` in `org-sync/load.ts`): by its
id, to the minute; when its id holds no time, by the earliest holder of a
value naming it, which it can't be older than; else by the load. The save
after the load writes its heading with that time. Two loads of one older
file so make one document (EA13d). A code block's code names nothing (C3):
the writer, a load and a reload read no link there, so a link written in
code to an id with no heading (an empty day the files leave out, a block
deleted for good) makes no row (#1307, `code-block-links.test.ts`).

A year of the
Calendar takes its id from its date (`yearBlockId`), and since EA13 a
month and a day theirs (`monthBlockId`, `dayBlockId`), so two devices
that make a day apart make one; their id holds their date's midnight in
the home zone, as a UUIDv7 holds its time. The Calendar, the Library and
a year write no times (`isQuietNode`), so their files stay unwritten
while they hold only their id and title. The Calendar, the Library and
every year, month and day write no times, their drawer holding `:ID:` and
their other keys (since 2026-11-25, `docs/plans/leaner-files.md`). A
calendar heading's times are its date's midnight in the home zone, and a
load leaves aside any it finds written. A month or a day typed by hand with
no drawer reads as its date: a load gives it its id (`datedId`), the
writer's cut and the read in part key it by its heading (`scanHeadings`,
`fileTopNode`), and the trash's calendar chain finds it by its heading. The
index holds a calendar block's `updated_at` at its `created_at`
(`calendar_times_hold`, migration v45).

After its times, the drawer carries whatever else the block has, in a
fixed key order: `:ALIASES:` (its other names, in org-roam's quoting,
`docs/plans/other-names.md`), `:ICON:` and `:COVER:` (the emoji drawn before
its name, and its page's cover as a file link into `assets/`, the `icon`
and `cover` columns of `blocks`, migration v55,
`docs/plans/page-icons-and-covers.md`; a tag, a field, a Calendar node and an
image or video node take neither, `takesLook`, and one written on them by
hand is kept in the file, written after their times by their own writers,
and drawn nowhere; Rename file… moves a cover with its file and the
clean-up counts it as a use, `node-looks.test.ts`), `:ORIGIN:` and `:CHANGED_BY:` (where it
came from when it wasn't typed in Aleph, and the app that changed it
since your last edit, `docs/plans/mcp-and-api.md`), `:KIND:`, `:QUERY:`, `:FROM:` and `:TO:`
(a trail's question, each a link, `docs/plans/trail-queries.md`),
`:NOTER_PAGE:` (a
clipping's place in its PDF, org-noter's location) and `:NOTER_DOCUMENT:`
(the PDF a clipping came from, kept on the clipping and on the row it was
made under, and on any heading that names one,
`docs/plans/media-figures.md`), a list's view
(`:SORT:`, `:GROUP:`, `:FILTER:`, `:SHOW:`, `docs/plans/views.md`, and
`:LAYOUT:`, `docs/plans/document-view.md` and `docs/plans/page-layouts.md`;
under `:LAYOUT: cards`, `:SHOW:` is written whenever Show names a list or
none, since a card's default is its own first fields; and `:CARD_PICTURE:`,
where a card's picture comes from, `none`, `cover` or `field <key>`, then
`fit`, written only when it isn't the cover cropped and kept under any
layout, the `card_picture` and `card_picture_property_id` columns of
`block_views`, migration v57, a field gone for good leaving it as it leaves
a sort, `card-pictures.test.ts`; a picture over 300 KB is shown as its
copy, drawn on a worker in the window and kept in the app's data folder,
named by the picture's path, size and time, served at
`aleph-asset://thumb/`, `card-thumbs.test.ts`), the template
marks, `:REQUIRED:`,
`:HIDDEN:` (the tag fields × took off this block, by their drawer keys, a
field in the Trash by `prop@<id>`,
`docs/plans/p3-tag-changes-without-a-row-per-block.md`),
`:TEMPLATE_DELETED:` (the rows of its tags' Templates whose copies you
took out of it, as links, `docs/plans/template-rows-you-delete.md`). Its
values are its Properties outline, above. A tag block's drawer carries its own
keys after the times: `:COLOR:`, `:EXTENDS:` (the tags it extends, by
name, `docs/plans/t7-tag-inheritance.md`), `:CHILDREN:` (the tag a row
made under one of its blocks takes, by name), and its task setting,
`:TASK:`, `:TASK_FIELD:`, `:TASK_DONE:`, `:TASK_TODO:`
(`docs/plans/t9-tag-driven-tasks.md`), then `:CLIPPINGS: on` on the
one tag every new clipping takes (Settings › PDFs), then `:ALEPH_ROLE:`
on a tag Aleph relies on (rule 12); a field's drawer ends with its own
(`:TYPE:` only when it isn't Free, `:MULTI:` only when single).

**What a Date field shows** (`docs/plans/date-display.md`, #1668). A Date definition holds `:DATE_SHOW:`
`day` or `time`, written only then, after `:FROM_PARENT:` (`property_definitions.date_show`, migration
v58; `block-properties.ts` carries it to each value row as `propertyDateShow`). It is a display: the
stored value, the stamp in the file and the index's `bpv.value` are as they were, and a switch back shows
what was hidden. Every cell labels through `dateValueLabel(v, show)` in `@aleph/shared`. A Day field's
picker adds no time to a value that had none; a Time field's picker has no month, takes today's day for a
time picked on an empty value, and moves an end earlier than its start to the next day. `LOAD_VERSION` is
unchanged at 42: no file written before the key holds it, and the corpus's digest moved with the column
alone (`load-version.test.ts`). Held by `drawer-keys.test.ts`, `date-value.test.ts`,
`property-definitions.test.ts` and `e2e/date-display.spec.ts`.

## History

Version history is git, kept out of sight: one repo per workspace in app data
(`workspaces/<key>/history.git`), each version a tree of the folder's org files, a commit
hashing the files that changed since HEAD alone (a large version's changed files are
scanned for its message in the jobs process, `history/version-scan.ts`, beside its
queue), and every version carried in the folder
in `.aleph/history/`, a git bundle a month holding what the months before it lack (EA12d),
from which an open with no repo rebuilds it, reading them in order (V2).
With other computers in the folder there is one History (EA13c): the computer that writes
the files commits the versions and writes the bundles, naming the version its last bundle
holds; the others commit none and read its bundles in, and a computer takes the role once
it holds that version. Both ends of the role's hand-over run git in child processes (E103):
the computer giving the role up writes its month's bundle on History's chain
(`handOver`, built as `history-handover-background.bundle` and renamed in through the
thread pool, only while its tenure still holds), and the one taking it asks
`checkVersion`, which answers at once and reads the folder's bundles in, in a child
process, while the role waits. Its branch then follows that version in its turn on the
chain (`follow`), so a quit runs a follow still waiting. A close's hand-over still holds
the process (`handOverNow`).
What Aleph last wrote to each file has a copy beside the index (`workspaces/<key>/written/`,
`LastWritten`), the base a file changed outside Aleph is read against. The version that
takes every file the index records (`catchUp`: at an open whose HEAD lacks Aleph's last
write, and after a rename's catch-up or a large save) reads no text into a heap: git
hashes each copy where it lies (`hash-object --stdin-paths`, `LastWritten.fileOf`), and
the jobs process scans the version from the repository (E107, #1304).

## The write path and saves

The write path is (`docs/plans/org-sync-refactor.md`):
User edits in the UI → local data service → a main-process service writes SQLite →
a debounced writer saves the folder's files (1 s after the last write, and on quit). It
keeps no model of the workspace (EA12b, `docs/plans/ea12-the-folder-of-org-files.md`,
§3): temporary triggers record what the writes touched, `touchedFiles` finds the files
that reaches, and each is rendered alone from the index, the last few files written
kept with what they read (`HeldFile`, `org-sync/file-scope.ts`), so a save reads again
only the blocks it named; it writes only the files whose text changed, each through
app data and a rename, several behind a list an open finishes (`workspace-folder.ts`,
EA12a). Its texts' blob ids are hashed and their files staged through the thread pool,
and the save lands in one tick, the renames with their record (`save-flight.ts`,
EA15b): anything that reads the folder, its record, Aleph's copies or History's
pending versions lands a save in flight first (`settle` in `session/save.ts`),
and a large file is written in one request (`writeWhole`), or, for a Library month
a rename's catch-up rendered by its pages, from its parts a chunk at a time (A
rename's catch-up, below). A save that names more than 500 blocks and lists, or reaches more than 8 files, or several whose sizes pass 64 MiB, renders in the jobs process (`save-job.ts`, EA15b part 3): the writer hands over what its triggers recorded (`away`), the job finds the files with the writer's `touchedFiles`, renders each whole with `renderFiles`, 8 at a time, stages them, and the session lands them in one tick as any save. While it runs it is the save in flight; `settle` stops it, gives the writer its record back (`giveBack`) and renders here. Its version is History's to take from Aleph's copies (`historyOwed`). The job reads no file, so its landing asks first whether a file it would write changed outside Aleph meanwhile (`outsideAmong`): with one changed nothing of the flight lands, the writer takes its record back, and the file loads through the reload in place, whose save renders again, after the end of a take landing in ticks when one is, as the watch's reload waits (`saveOwed`, backlog #88); a flight `settle` stops asks about the whole folder before it renders, and leaves the edit to the merge its caller takes next (`save-away.test.ts`). A save whose bytes flew through the thread pool asks the same at its landing, whoever lands it (the pool, or `settle`), of the files it would write (`metOutside`): its caller read the folder before the render, and the flight lands some turns later. With one changed nothing of it lands, its edits are the next save's, whole, as after a write that failed, and the save armed there reads the folder first, so the file loads through the reload in place, merged with what Aleph holds; a caller that asked for the landing (a quit, History opening) takes the merge itself (`save-pool.test.ts`). A save that lands at once asks the same before it writes, once it has held the process 100 ms (`askAgainMs`, `ALEPH_SAVE_ASK_AGAIN_MS`; backlog #90): a long render is the stretch in which another app can save the file. With one changed nothing of it lands, as for a flight; a quit takes the close's merge, and History opening reads the file in and saves once more (`save-at-once.test.ts`). `org-sync/org-writer.test.ts` holds every file of the folder, after each save,
equal to a full render, and joined into the text the index renders whole: extend it,
and the triggers and `touchedFiles` in `org-writer.ts`, when a heading's text reads a
new table or another block's fact; `touchedFiles` reaches a tag whose task setting
names a changed block. Each write records each file it wrote in the index
(`org_files`): its git blob id, size and time. The idle check renders the files the
saves wrote since it last ran, each alone from the index (`org-sync/file-scope.ts`,
`renderFiles`: a file's blocks found from its node down, with what their text reads
from other files read exactly), and `org-writer.test.ts` holds every file rendered
alone to the full render: a fact a heading's text reads from another block joins
`SerializeModel.loadFiles`. The check reads the folder before it starts, and waits
while a file changed outside Aleph; its render runs in the jobs process, so a check
that finds a file apart reads the folder again before the full render that heals it,
and with a file changed outside meanwhile it writes nothing: the watch loads the
file, and the reload's landing asks for the check again (`idle-check.test.ts`). The
job reads its render and the files' records in one read transaction, one moment of
the index: a reload or a save landing during a render of tens of seconds would
otherwise leave the render from before it and a record from after (E102).

The rules this area keeps, and the tests that hold them:

- **Saves** (`org-sync/org-writer.test.ts` holds every file of the folder,
  after each save, equal to a full render, joined into the text the index
  renders whole, and every file rendered alone to the full render): when a
  heading's text reads a new table or another block's fact, extend it, and
  the triggers and `touchedFiles` in `org-writer.ts`; a fact a heading's text
  reads from another block joins `SerializeModel.loadFiles`. Anything that
  reads the folder, its record, Aleph's copies or History's pending versions
  lands a save in flight first (`settle` in `session/save.ts`). A large
  save reads `touchedFiles` and `renderFiles` in the jobs process, and
  `save-job.test.ts`, with `org-writer.test.ts`'s walk through the job, holds
  it to a full render. A save rendered away from the main process asks, at
  its landing and when `settle` stops it, whether a file it would write
  changed outside Aleph (`save-away.test.ts`). A save that flew through the
  thread pool asks the same at its landing, whoever lands it (`metOutside`,
  `save-pool.test.ts`), and the idle check's job asks the folder again
  before the render that heals (`idle-check.test.ts`). A file the last pass
  couldn't read is the exception to the full render: no save writes it, and
  it is held until it reads again (`holdUnread`, `unread-files.test.ts`).

## A rename's catch-up

A value whose label follows its node writes the node's name, so a rename writes the
node's row alone (EA15b part 2): the save writes the node's heading, `labels_behind`
lists the node, and once the writes pause the session asks the writer for its
holders' headings a step at a time (`stepLabels`, a few files a step, sized to its
files, a node's first steps smaller; a step renders its holders into the writer's
kept files and writes nothing, and one save lands what the steps rendered about once
a second, at eight files, or at their end (`landSteps`, `landNow` in
`org-sync/step-costs.ts`), after asking the folder as any save does; a write in
between going first, its save taking them too, a large month's aside, below). A node
leaves the list with the landing of the save that wrote its last holder (`landed`);
the rows rendered and not yet written live in the writer alone (`unsaved`,
`ahead()`), so a crash loses no more than a second of rendering, or a large month's
pages ahead (below), and everything that
waits for the list waits for them too (`labelsBehind`). A quit, which writes as far
as half its hold allows, or a crash resumes at the next launch, or on a computer
that doesn't write the files then, once it takes them, with or without a writer
before it (`took`, `writer-role.test.ts`). While a node is
listed, the names its holders' files may still hold are kept in
`labels_behind_names` (migration v42: the name from before by the trigger, each name
a render writes by the writer), and written out as `.aleph/labels-behind.json` by
the computer that writes the files, before the files of each save and after the
landing that clears a node. A label read from a file for a listed node follows it
when it is one of those names (`followBehind`, `services/labels-behind.ts`): a load
takes the note as `behind`, a reload reads the index's list and lists a rename it
makes itself (`listBehind`). The index is what a load of the files with the note
builds: `reload-plan.test.ts` holds a reload to that, and `labels-catch-up.test.ts` a
rebuild after a quit mid-catch-up. What reads
the folder whole waits for the list to empty as it waits for a save in flight: the
idle check and the check at quit, History's next version (`versionWaits`: no version
holds a file half caught up, and the one after the catch-up takes every file the
index records), and a rebuild from the files (Rebuild Index writes the holders first,
the rebuild behind the window starts after). `org-writer.test.ts` holds the files
before the catch-up to a full render but for those holders' labels, and after it to
the render; `labels-catch-up.test.ts` holds the session's steps, quit, waits and
relaunch, and `labels-steps.test.ts` the landings, a write and an edit from outside
between steps, and the quit.

A step in a Library month renders only the pages its holders are in (E107,
`docs/plans/e107-catch-up-memory.md`): the writer keeps the month as the text it
holds, cut by heading, with each page rendered again since beside it
(`HeldFile.pages`). A page's text is the same alone or in its month, since a
month writes its pages one after another under the Library with nothing between
them. A page's render takes each subtree from the cut the walk found it in, the
month's text or another page rendered since (`CutSet`). A step whose writes changed
the month's list of pages, the definitions or what reaches a block, named a page new
to the month, or a page heading two of its level-1 headings, renders the month
whole, as every other file's step does, and so does a month with no copy to start
from; `planStep` charges a held month no render per MB. A large month, one too large
to read, cut and render in one step, is caught up one at a time: the steps first find
the file of each of a node's holders (`resolveChunk` a step), render the small files,
then each large month's holders by page, the pages a step renders bounded by
`stepChars` (one page at least), and the month lands, and is let go, before another
large month is read (`landOwed`, a `'landing'` step). A large month lands at the end
of its holders' steps, or once its pages ahead pass `landChars`, 64 Mi characters (the
user's answer of 2026-12-02, `docs/plans/e107-large-month-landing.md`): the second and
the eight files leave it. A save nothing waits for (a typed word's, a reload's whose
caller goes on) leaves it ahead unless its writes reach the month's file (`render`'s
`keepMonth`); a save something waits for (a quit or a close, History opening, the
hand-over's flush, Rebuild Index, a catch-up's own landing, a capture filed from the
phone) takes it with everything else. The small files the steps rendered land before a
large month's first step. So the writer holds one large month ahead at a time. At a
million blocks the 163 MiB month was written four times in a catch-up (2026-12-02):
a page that places many holders is rendered again after each landing, and counts
again towards `landChars`.

A month lands from its parts and is never joined (#1304, 2026-12-03). The save
that takes it as the steps left it takes the spans of its text between the pages
and the pages, in order (`HeldFile.taken`, a `TextParts` in
`org-sync/text-parts.ts`); the pages stay beside the text, no longer ahead
(`pagesAhead` counts the pages rendered since a save last took it). The save writes
the month's file and Aleph's copy from the parts a chunk at a time, 1 Mi characters
at most (`PART_CHUNK`), and hashes its blob id from the file written (`PartsFile`,
`parts-file.ts`): on the save thread, each chunk sent once the one before is
written (`SaveBytes.writeParts`), or on the main process when the save lands at
once, `settle` lands it, or the thread fails (`writePartsSync`). What the save
carries is read from the text's cut beside the pages' cuts (`HeldFile.carries`,
`HeadingCut.carriesBeside`). History takes no text from such a save: its version,
after the catch-up, takes the files from Aleph's copies where they lie, as a large
save's does (`fromCopies` in `commit`; History, above). A save whose writes reach the month renders it whole by
heading, joining its text and pages once (`fold`, keeping the cut's block index when
every page kept its headings, `HeadingCut.spliced`). So a landing holds a chunk of
the month at once, whatever its size: at a million blocks, a landing had joined
the month into a new string of 164 M characters and sent it whole to the save
thread, whose copy ran out the heap cage the main thread and its worker threads
share (`Aleph-2026-12-03-175546.ips`, E107).

A field's holders write its name as the title of their property heading
(`docs/plans/fields-as-rows.md`, decision 7), so a definition's rename catches up
the same way: the save writes the definition, migration v44's trigger lists it, and
the steps render its holders, those of its values first and then the property rows
naming it (`gatherHolders`, `Catching.fields`). The rename moves every holder's
`block_properties.key` in the index at once, which the writer's triggers don't
count as a change to the holder's file while the definition is live
(`whenChanged`): a live definition's heading reads its name from the definition.
A definition into or out of the trash leaves its holders' headings as they were:
a heading links a definition in the trash as it links a live one (backlog #1366), and the save renders none of them. The heading's
`:PROPERTY:` names the definition by its id throughout, so a read of a holder still
behind takes no old name, and the label note keeps nothing a load needs for it.

The rules this area keeps, and the tests that hold them:

- **A rename's catch-up** (`labels-catch-up.test.ts`, `labels-steps.test.ts`
  beside `org-sync/step-pages.test.ts`, and `org-writer.test.ts` before and after it): what reads the folder whole
  waits for `labels_behind` to empty as it waits for a save in flight, and no
  History version holds a file half caught up (`versionWaits`). A month lands
  from its parts, never joined, and what it carries is read from them
  (`step-pages.test.ts`, "a large month lands from its parts"); no message to
  the save thread holds more than a chunk of it, and the file written is the
  joined text's, byte for byte (`save-bytes.test.ts`, "a text held as parts";
  `org-sync/text-parts.test.ts`); the version after the catch-up reads no copy
  whole and holds each file as the folder does (`labels-steps.test.ts`, the
  first case).

## Change sets and what windows show

Each call's writes reach every window as one change set, what they changed by kind
(EA6, `docs/plans/ea6-every-write-says-what-it-changed.md`), recorded by temporary
triggers beside the writer's (`change-sets.ts`): a table a window shows joins
`WATCHED` there and `TABLES` in `change-set-check.ts`, and `change-sets.test.ts`
holds each change set to what a window shows. A window lands them through one map
(`src/lib/land-changes.ts`, in `DataVersion`), with the edit that made them: a hook
that shows something new subscribes to the topics the map notifies, says what a
list of entries shows (`useShowBlocks`), and registers with the window's check
(`useShownCheck`, `lib/shown-check.ts`), which the e2e harness runs. A list's
rows bring what they draw (`RowFacts`: their counts, fields, own list and the tags
of the nodes their links point at, and whether an empty field fills as a tag comes,
which a field's fill settings name its carriers for, `fillSetting`), so a row reads
nothing as it mounts: a new read
that lists blocks gives its rows the same (`completeRows`), and `row-facts.test.ts`
holds each fact to the read it replaces; a row with no list reads its own.

The Calendar's days arrive by their own global alone (E110,
`docs/plans/calendar-days-list.md`). The drain names `days` when a list of the
Calendar, a year or a month changed, or when a day's heading changed its date
(`dayText`, which only an edit outside Aleph makes). It says which years' days to
read again (`daysIn`), and the session takes that off for the days' kept list before
the windows hear the rest. A write to a day's own row (its note, its times, a row that
links to it alone) reads no list of days.

An editor not being typed in takes its block's text from each change set that names
it, once the writes pause (`docs/plans/open-editors-take-their-text.md`, 2026-11-21):
`showTextInEditors` in `src/services/local-data-service.ts` reads the named blocks'
text from the index 50 ms after the window's own change sets, a reload's or another
device's, and hands it to every editor of the block, rows, value cells and a page's
title, in the page and in the side pane (`BLOCK_EDITORS`). Each editor decides by one
rule (`src/lib/outside-text.ts`, through `useOutsideText`): it agrees when it already
shows the text; it skips while it is busy (a save waiting or under way, a
composition, a menu open, a row held), keeping another device's text as a copy; it
skips its own last save's stored form (a link's trailing space); otherwise it takes
the text, a focused editor keeping its caret at its offset. The per-path mirrors
(`mirrorBlockTexts`, `setBlockDomContent`) stay under it.

The rules this area keeps, and the tests that hold them:

- **Change sets** (`change-sets.test.ts` holds each change set to what a
  window shows): a table a window shows joins `WATCHED` in `change-sets.ts`
  and `TABLES` in `change-set-check.ts`. A row carries what it shows from
  another table (its view), so a write there names the row's block as well
  as its list, whether or not the block's own row moves. A reload writes a
  row again by deleting and inserting it: a task row inserted names its
  parents' lists, as a tick does, so a task ticked in a file redraws their
  counts (backlog #1327). A place that takes another block (Keep it where
  it is pointing a place at its copy, and its undo pointing it back) names
  that block's row and tags, so the window draws the block it now holds
  (backlog #63, `test-support/scenarios.ts`'s tagged Library row kept where
  it is). A hook that shows something new
  subscribes to the topics `src/lib/land-changes.ts` notifies, says what it
  shows (`useShowBlocks`) and registers with `useShownCheck`. A row reads
  nothing as it mounts (`row-facts.test.ts`): a new read that lists blocks
  gives its rows their `RowFacts` (`completeRows`). An editor not being typed
  in takes its block's text from each change set that names it, once the
  writes pause (`showTextInEditors`, `useOutsideText`; `e2e/open-editors.spec.ts`):
  a write path that changes a row's text needs no mirror of its own.
- **The Calendar's days**: a write that changes a day's date or place without
  naming the Calendar, a year or a month in `lists` joins the drain's `daysIn`
  (`change-sets.ts`). `change-sets.test.ts` holds the `days` global to every
  change of the list.

## Long lists

A list past 500 rows is read by window (EA10, `docs/plans/ea10-long-lists-by-window.md`):
`read_children_windows` (`services/list-window.ts`) and `read_entries_windows`
answer its length and the rows of a window, and the window holds it as runs
(`src/lib/held-list.ts`, `DataVersion`'s `shownRows`; `useListWindow` for a list of
entries). A new kind of list reads by window, and `list-window.test.ts` holds each
window to its slice of the whole read; an edit at the key lands in a run only where
its rows place it (`fitEdit`).

A list's length is kept (EA15b part 5b, `docs/plans/ea15-the-budgets.md`): `list_rows`
(migration v43) holds, for each node with rows under it, how many rows it has, how many
of them are tasks and how many done, and the same three for its rows in the Trash, which
a list leaves out and a trashed node's own list shows. Nine triggers on `placements`,
`trash` and a block's `task_state` move the counts of the lists a write touches by what
that one row is then, so every write path keeps them with no call of its own: a gesture,
a slice of a large write, a reload, another device's take. A block's task state leaves
the counts before its row goes (`BEFORE DELETE`), since its placements go after it by
the foreign key. A load rests the triggers and counts every list once as it ends
(`fillListRows`, `services/list-rows.ts`). A window's length (`countChildRows`) and a
row's count of its own list (`batchChildFacts`) read their row; a count under a filter
(the Library's orphans, a filtered list's shown rows) still counts. In a list in your
order the rows before a window's anchor are counted from both ends a stretch at a time,
the end its caller's index says is nearer first (`rowsBeforePlace`): the first count to
stop inside its stretch is exact, since the two sides add up to the length. A jump by
index walks in from the nearer end (`last`). So a window at a list's start or end costs
a window, and one at its middle half the list (E64). `list-rows.test.ts` holds the table
to a count of the tables after each write of the writer's walk, at each slice of a large
write, and after a load; the reload's, the devices', the kept index's and the gestures'
walks hold it after theirs (`listRowsApart`, `test-support/list-rows.ts`). A page read
ahead of its view (`usePrefetchPage`) takes its list's first window, as a section's page
does.

A long list a view sorts or groups keeps its order in
the main process (`services/list-kept.ts`), each change set moving the rows it
changed: a new sort key, or a write that changes one without naming its row, joins
its re-test, which `list-kept.test.ts` holds to a sort of the whole list after each
write of a walk.

A node's holders are kept the same way once 500 values name it
(`services/holders-kept.ts`, EA15b part 9): sorted once on the search thread, and each
change set tests again the holders it names, starting from the holder (`holdersAmong`,
0.02 ms a holder at any size). A change to a definition or a tag's settings, a value
block coming to mention the node, or a change past 2,000 ids lets the node's list go,
and its next read sorts it again; the followers the edit's end names move nothing.
`read_entries_windows`, `get_block_references` and `get_inverse_relations` wait for the
sort (`entries-window.ts`); a call inside the main process reads the kept list or reads
whole. A call for several windows of a node's holders reads them one at a time, the main
process let go between two (a scroll through the list asks several at once). `holders-kept.test.ts` holds each kept list to a whole read after each write of
the walk, with the sort answered at once and late.

A page's Unlinked mentions are kept too once the index matches its names in more
than 500 rows (`services/unlinked-kept.ts`, EA15b part 10): read once on the search
thread, light (each mention's place, block and last edit), and each change set reads
again the rows it names in `blocks` and `places` by the list's own query, the index
asked of each row by its rowid (`readUnlinked`, about 1 ms for 60 rows at 500k). A row's
text, kind, places, last edit and trash are its own, so a write that changes one names
the row. The page's names changed, a change to the definitions, or a change past 2,000
ids lets the list go. `get_unlinked_mentions` and an unlinked window wait for it; a page
of the list and a pause in the writes read the kept list. The whole read tests a row's
text only when it may hold a link or an address: a row with none says what the index
holds for it (Search words). The page's other lists wait for its Unlinked mentions
100 ms at most, then show, and Unlinked mentions land when they come. `unlinked-kept.test.ts`
holds each kept list to a whole read after each write of the walk, with the read answered
at once and late.

The two keepers share one base (`services/kept-entries.ts`, `KeptEntries`, CH3,
2026-12-08): the lists kept and the reads out, the move (a block's entries out of
their places, then back by a binary search each, one by one up to 16 and in one pass
past them), and the lists asked least lately let go past 4 lists or 500,000 entries.
Each keeper says when a block is heavy enough to keep, how its list is read whole and
read again for some blocks, its order, and what else lets a list go.

The main process's request threads share one supervisor (`threads.ts`, CH3,
2026-12-08). A thread starts at the first ask. Each ask goes with the next id and
is answered by the reply that carries it, and the asks still waiting are settled
when the thread fails. The search, places and snapshot threads restart
(`restartingThread`): an ask the thread can't answer answers null and its caller
does the work on the main process, and a thread that exits starts again at the
next ask, three times a session at most. The map's cuts and the save's bytes
reject (`rejectingThread`): the waiting asks reject when the thread fails, exits
or is stopped, and the thread is unreferenced. A new request thread takes one of
the two. `threads.test.ts` holds what each family does when its thread ends; the
callers' tests (`search-runs.test.ts`, `graph-places.test.ts`,
`snapshot-thread.test.ts`, `save-bytes.test.ts`) hold the restarts and the work
done on the main process.

The Calendar's days are kept in the main process (`services/days-kept.ts`, E110).
They are read once on the search thread, as the years in the Calendar's order, each
with its days in the order the whole read gives (`readCalendarYears`). After that,
each change set that names `days` reads again in place the years its `daysIn` names,
at most 366 days a year, or the list of years when the Calendar's own list changed.
`list_calendar_days` answers from the kept list (`calendarDays`), and a past version
reads whole. With `ALEPH_VERIFY_CHANGES`, each update is held to a whole read, and a
difference goes to `change-set-misses.log`. `days-kept.test.ts` holds the kept list
to a whole read after each write of the walk, read at once and read late.

The file nodes are kept in `file_nodes` (E106, migration v50): a row for each
block whose whole text is one file link and whose kind is null, its path and its
label unescaped, kept by triggers named `block_links_file_node_*`, which a load
rests and `fillLinks` fills. A trashed block keeps its row. `list_file_nodes`
reads the table, the trash left out, in one statement. A write path that changes
a block's text or kind needs no call of its own: the triggers keep it.
`file-nodes.test.ts` holds the table to a whole read after each write of a
walk, after a load and after an upgrade.

The rules this area keeps, and the tests that hold them:

- **Long lists** (`list-window.test.ts`, `list-kept.test.ts`): a list past
  500 rows is read by window, and a new kind of list reads by window. A new
  sort key, or a write that changes one without naming its row, joins the
  re-test in `services/list-kept.ts`. A node's holders, as References and the named
  sections list them, are kept in `services/holders-kept.ts`: a write that
  changes them without naming the holder or the node joins its `take`, which
  `holders-kept.test.ts` holds to a whole read. A page's Unlinked mentions
  are kept in `services/unlinked-kept.ts`: a write that changes a row's
  text, kind, place or trash without naming the row in `blocks` or
  `places` joins its `take`, which `unlinked-kept.test.ts` holds to a
  whole read. A list's length and a row's count of
  its own list are read from `list_rows` (`list-rows.test.ts`), which
  triggers keep: a new read of how many rows a node has reads it; anything
  that rests triggers for a bulk write fills it after (`fillListRows`); a new
  walk of a write path holds it with `listRowsApart`. The Calendar's days are
  kept in `services/days-kept.ts` (`days-kept.test.ts`).
  The file nodes are kept in `file_nodes` (`file-nodes.test.ts`). A table
  of the index kept by triggers joins `KEPT_FROM` (`taken-rows.ts`), `graphOf`
  (`org-sync/test-support.ts`) and its own walk.

## Filters

A list's filter (`:FILTER_QUERY:`, docs/plans/view-filter.md) is kept in the
main process too (`services/list-filter.ts`): each change set re-tests the
rows it names under a filtered list and names the lists whose shown rows
changed in its `lists`; a window under it reads with `within`.
`list-filter.test.ts` holds the kept rows to a fresh build after each
write of a walk.

The Library's filter (`services/library-filter.ts`, `ListFilters.library`,
docs/plans/library-filter.md) tests the Library's own nodes alone, and keeps
a set of the ids it matches. Its first build runs on the search thread,
the query joined with "a child of the Library", and the writes made while
it ran are re-tested once it is back; a large write holds its whole runs
back, as the kept searches' and orders' are held. After that each change
set re-tests the ids it names (its blocks, tags, fields, references,
places, and the nodes whose lists changed), and names the Library when the
nodes it shows or their count changed. A window under it is cut from the
Library's kept order (`ListKeeper.kept` with `shows`), the nodes it doesn't
show skipped, with no second sort; with no kept order, the read takes the
shown ids as `only`. A read under the Library at any other depth reads
whole. `list-filter.test.ts` holds the set to a fresh build after each
write of a walk, and `list-kept.test.ts` the cut to a whole sort.

The rules this area keeps, and the tests that hold them:

- **Filters** (`list-filter.test.ts` holds the kept rows to a fresh build
  after each write of a walk): a filtered list is kept in
  `services/list-filter.ts`.

## Kept searches

A search node's results are kept in the main process (EA8,
`docs/plans/ea8-search-kept-current.md`): `services/search-kept.ts` re-tests the
blocks each change set names against the queries it could change and names the
nodes whose results changed in the change set's `results`, and a query run whole
goes to the search thread (`search-worker.ts`). A new clause kind joins
`keptByRetest` in `@aleph/shared` and the queries of `search-kept.test.ts`, which
holds every node to a run of its query, and the window to reading it again, after
each write of a walk. A clause that reads the node a value names (its text, its
links, its place) joins `valueReadsOf` there: a write to such a node runs those
queries whole once writing pauses, and re-tests none of its holders (EA15b part 2). Its re-test reads the rows it tests and builds no list from
the tables, which `statement-scans.test.ts` holds (P5,
`docs/plans/p5-every-search-node-kept.md`); a count a query reads is kept in
`services/kept-counts.ts`, held by `kept-counts.test.ts`. Which fields name a node is
kept there too (`value_fields`, migration v47): a count per node and definition, kept by
triggers that a load rests and refills. A write to a node many values name reads it, and
none of the holders; the save counts a node's values from it too. The clone rule's count of a node's places (`batchPlaceCounts`)
reads `block_places`, settled first, and the stand-ins of an id it holds no row for; a
node past 1,000 values is counted again from its values' index, less the values its
trashed holders hold. While a load rests the count triggers, the clone rule counts from
the tables.

A window's search reads go one at a time (`readSearchResults`, EA15b part 11): each
waits for the one asked before it, then for a turn of the event loop, and reads in the
write line's turn. Home asks its search nodes in one round trip, and read together
their rows held the main process for all of them at once. The snapshot, the
connections and the fields' mentions call `executeSearchQuery` as they did. A read that
waits for a keeper (a node's holders, a page's Unlinked mentions) reads in the write
line's turn too (`inLine`): the keeper can answer while a large write of your own is in
its slices.

What a query reads from where its search node sits is named before the query is keyed
and compiled (`searchHere` in `services/search-here.ts`): "this node" and "this node's
parent" by the blocks above the node, and "this day" (backlog #1587,
`docs/plans/day-search-clause.md`) by the date of the nearest Calendar day at or above
the block the node sits under, walked through first places (`thisDayOf`, at most 100
steps). With no day above, the clause becomes an empty Any and matches nothing; one left
unresolved that reaches the SQL anyway (a view's filter edited outside Aleph) matches
nothing too. The kept key holds the day's date, so two days' copies of one Template
search are two kept queries, each kept by re-test as any literal date. The keeper
records the day each asking node read (`dayOfNode`, `nodesOnDay`) and names the node
when a change set's `blocks` holds that day: a day's heading rewritten outside Aleph
changes the date it reads. A move of the node, or of a row above it, is named as any
move above a node is. "Is" on a Date field with one day or moment starts from the
holders of the values on that day (`DATE_HOLDERS_ON_DAY_SQL`, migration v38's two
indexes), never from every holder of the field.

The rules this area keeps, and the tests that hold them:

- **Kept searches** (`search-kept.test.ts`): a new clause kind joins
  `keptByRetest` in `@aleph/shared` and the test's queries. A clause value read
  from where the search sits resolves in `services/search-here.ts` before the
  query is keyed, and the keeper names the node when what it read changes
  (`this-node.test.ts`, `this-day.test.ts`). A clause that
  reads the node a value names joins `valueReadsOf`. A re-test builds no list
  from the tables (`statement-scans.test.ts`); a count a query reads is kept
  in `services/kept-counts.ts` (`kept-counts.test.ts`). Which fields name a node is
  read from `value_fields`, which its triggers keep; the clone rule's place
  count reads `block_places`.

## Formulas

A formula is a node of kind `formula` (FX2, `docs/plans/fx2-formula-rows.md`; the language is FX1's, in
`packages/shared/src/formula/`). Its text is the formula with its `=` (`=SUM(ABOVE)`, or `Rent =800`), its
drawer says `:KIND: formula`, and the file never holds a result. Nothing about a formula lives only in the
index, so a load builds all of it: no migration, no table kept by triggers, and the one load change was
`LOAD_VERSION` 37, from the labels below.

**The stored form.** `formulaStoredText` (`formula/stored.ts`) is the one text the file, the index and every
device hold, whatever the Settings say: function names and words in capitals, `;` between arguments,
numbers with a point always (`FILE_FORMULA_OPTIONS`), and Org's escape, a zero-width space after any marker
(`= ~ * / + _`) where Org's rule would open a span that swallows a link. The lexer drops a zero-width
space inside a quoted string and `splitFormula`'s name drops it, so an escape never changes a value or a
name. `formulaShownText` is the display form (the workspace's marks, no escapes). The window and the main
process run the same two functions: the editor shows the display form and saves the stored one, and
`updateBlock` stores a formula's text in the stored form whoever writes it (`services/formula-text.ts`,
marks read from the index's `workspace_settings`). A formula is parsed with the file's options and
evaluated with the workspace's, since text and numbers convert by its decimal mark. A name stays as typed:
`Isto=20` and `Isto =20` are each stored as typed, and Emacs reads both as text.

**The numbers settings.** `WorkspaceSettings.numbers` (`{ decimalMark, separator }`, null until an open
records the Mac's region, as `timeZone` is) is kept in `.aleph/settings.json`, the index and the
document's leaves. A change rebuilds the keeper and writes the snapshot again. `;` is always read.

**A node's label.** `labelOf(content, kind, plain)` (`row-text.ts`) is the one place a node's label is
computed: a code block by its first line, a formula by its name (`Rent` for `Rent =800`, its text after the
`=` when unnamed, `SUM(12;12)` for `=SUM(12;12)`), anything else by its text. The serializer's and the trash file's link lines, the document's
reader and applier, value labels, the clipboard, the Graph and a clone's wrapper all go through it, so
a label follows its node and is never rewritten at a recalculation. A new place that names a node
calls `labelOf`.

**The world.** `services/formula-world.ts` answers FX1's `FormulaWorld` over the index; `rowValue`
(`formula/row-value.ts`) is the one rule for what a plain row yields (a number by the workspace's mark, a
date, a boolean, a lone link's target, else its text), and `services/formula-cells.ts` gives each row's
cell. A node's rows come in their order in the file, whatever a view hides, done tasks included; a search
node's rows are its kept results; `ABOVE` reads the rows before the node in its oldest live placement
outside the Library and Favorites; `today` is today in the workspace's home zone. A property read is
FX4's, below (Formulas in properties).

**The keeper.** `services/formula-kept.ts`, `FormulaKeeper`, lives in the main process and holds each
formula's parse, value (or pending), what it read and its parents, with reverse maps from a node's value,
a list's rows and the clock to their readers. Each list a formula reads is kept as columns
(`services/formula-columns.ts`): per row its identity (its placement's rowid, or its block's for a search
node's results), its cell's kind and number, a 32-bit hash of its block's id (FNV-1a, `rowHash`) and its
place in the rows sorted by that hash: 24 bytes a row and 23 MB at a million rows read. A change set's id
finds the rows that may be its own by a binary search on the hash, with no statement, and the read that
fetches their cells confirms each by its identity, so two ids sharing a hash never give a row the other's
value. Only a formula row keeps its id. No row keeps text (FX4 step 7): a row's kind says it is a number,
a date, a truth (each held in its number), text, a link or another value, and the numbers are made only
once a row holds one, so a list of words keeps 17 bytes a row. `SUM`, `COUNT`, `COUNTA` and the other
aggregates read a list at once from the kinds and the numbers (`RowsView`, `formula-column-view.ts`) and
read no text. A formula that needs a row's text, a link's target or an error (a criterion, a comparison,
`&`) reads it from the row's block by its rowid, the rows after it with it in one statement: 16 rows, then
four times as many at each miss, up to 512, one window held for the evaluation (`RowsAsked`,
`formula-rows-asked.ts`, `readCellsAt`). A splice of four rows or fewer (a row made, deleted or moved, a
node tagged) moves the rows after it in place: each array has room for a 64th more rows, and a hash order
is renumbered in one pass (`formula-row-arrays.ts`), 2 ms at a million rows; a larger one makes the arrays
again in one walk.

- **`take(ctx, changes)`** runs in the session's `keeping.drain` (`session/kept.ts`) right after
  `searches.take`. With no formula it returns at once. A formula written, made or unmade is parsed again; a
  node whose value is read, or a row of a kept list, marks its readers stale; a list named is read again
  (whole up to 500 rows, the rows the change set names past that, the search thread past 5,000 rows); the
  stale set is closed over the reverse maps and each stale formula evaluated once. A formula met again while
  it is evaluated is a cycle: each formula on the way shows `#REF!`, and so does each that reads one.
- **The change sets name formula rows** by a raw kind of their own from the temporary triggers of
  `change-sets.ts`, carried as `formulaRows` and dropped in the drain, and hand the windows
  `formulas`, the ids whose values changed, or the global `'formulas'` (read every shown value again). A
  search node's results or a long list's thread read that land later reach the windows in a change set of
  their own.
- **Other triggers.** A reload, a whole take and a rebuild build the keeper again, in 8 ms tasks after the
  window shows; each formula is pending (`…`) until its value lands. At local midnight a formula that reads
  the clock is worked out again, and the snapshot is written again.
- **The windows** get a value through `RowFacts.formula` on every formula row a list read brings, then
  `read_formula_values({ ids })` (one call a turn, answering formulas and any node), into
  `src/lib/formula-values.ts`, read by `useFormulaValue(id)`.
- **The phone's snapshot** carries each formula node's `formula` (`name`, and `value` or `error` with its
  token and words), taken from the keeper at the thread's write; a formula still pending writes none.
  `formulaRowShown` (`formula/row-shown.ts`) shows a formula the same on the Mac and in the snapshot. A
  formula's title there is its text as typed, its links by their labels (`formulaTitle`, through
  `typedPieces`, which a chip's body reads too): no emphasis is read in it, so `=2 *3* 4` keeps its stars
  (`snapshot-title.test.ts`, backlog #1569).
- **Efficiency.** A write that names nothing a formula reads runs no statement, a digit in a `SUM` over 1,000
  rows runs one, and the keeper's heap is 24 bytes a row, equal statement counts at 100,000 and 1,000,000
  blocks (`docs/efficiency-audit.md`, Formulas (FX2)).

**Picking and pointing** (FX3, `docs/plans/fx3-picking-and-pointing.md`). Typing a word in a formula opens a
picker of what fits the place under the caret; a click on a row on screen links it. Nothing of it is written
to a file or kept in the index: no migration, no `LOAD_VERSION`.

- **The place under the caret** is `formulaSlotAt(text, caret, options)` (`formula/slot.ts`), a pure function
  of the editor's text and the caret's offset: the slot (`value`, `list` or `either`, and what it takes,
  `number`, `test` or `any`), the bare word the caret ends, and the innermost call with its argument index.
  It lexes the text up to the caret and walks a stack of calls and groups, so a formula that doesn't parse yet
  still has a place. `signatureParts` (`formula/signature-parts.ts`) writes a function's signature from its
  arguments, marking the current one. `@` is the editor's: `formulaAtQuery` (`lib/trigger-query.ts`) finds it,
  and the slot is asked at its offset; the @ menu itself never opens in a formula.
- **One fit rule for the list and the click** (`formula/fit.ts`). Every argument in `FORMULA_SIGNATURES` says
  what it takes; `fitAs(node, slot)` answers `'link'`, `'sum'` (a node with rows or a search node in a number
  place, put in as `SUM(link)`) or null, from the node's cell kind, its row count and whether it is a search
  node; `wordCandidates(word, slot)` does the same for functions and words by what they give. The picker's
  nodes (main process) and pointing's clicks read `fitAs`; the window reads `wordCandidates`. A formula fits
  every number and test place whatever it shows now. The formula being edited and every formula that reads it
  (`dependentsOf`) are never offered.
- **Three channels**, all `READ` in `activity-channels.ts`, built in `services/formula-candidates.ts`:
  - `formula_candidates({ self, query, slot })` answers up to 20 nodes with their values and counts in the
    same trip. A typed word runs the picker's own search (`searchBlocks`, S5's rule) with the place's SQL
    prefilter (`formula-fit-sql.ts`) applied inside every one of its reads, so hits that don't fit never crowd
    out ones that do; `fitAs` confirms each from its cell. A number row is found by its parent's words: the
    first 10 hits are read as parents, each by one statement over its first 200 rows, keeping 5. `@` with
    nothing typed lists the nearest 200 rows on each side of the formula that fit, then its parent's siblings,
    the Calendar's years, months and days left out (a formula in a day never lists the days beside it), then
    the workspace's named formulas, its variables (backlog #1513): a formula row whose text has a name before
    its `=`, live and placed, last changed first, up to 20 not listed already, each with its value and path.
    They are one read on `idx_blocks_kind`, the formula rows alone, never the workspace's other rows; their
    paths a level of the tree a statement. A typed word finds a named formula anywhere by its search, as any
    node, nearest first.
    Ranking is an exact name, then tree distance from the formula, then the search's order. One statement reads
    every candidate's cell, kind and row count (`readNodes`). A list the formula is a row of counts its rows
    without it, as its sum adds them (`placesOf`, the read that finds its first place).
  - `formula_fits({ self, slot, ids })` answers what a node fits, for pointing: one statement, no target read.
  - `formula_preview({ self, body })` works out a list's sum for the highlighted row alone. The keeper
    evaluates `SUM(...)` as `self` on a transient map of lists and keeps nothing (cells, lists and reverse maps
    as before). A list it doesn't keep is read when its `list_rows` count is 5,000 or less; past that, or past
    100,000 rows for a kept list, it answers `{ tooLong: true }` after one statement. A tag it doesn't keep is
    read as the keeper reads one, its carriers, 5,000 or fewer (`listKindOf`, `readTagColumns`; backlog #1567).
- **The rarer side** (`block-search.ts`, `formulaFitSourcesSql`): in a number or test place, when the typed
  words are held by more rows than a walk reads and the indexes name fewer rows that may fit (dates, formulas,
  search nodes, nodes with rows, rows with other names), those rows are read newest first and tested by the
  search rule in code. A word half the blocks hold then costs 16 statements at 100,000 and at a million
  blocks. At a million the near rows' read of the dictionary (S5, shared by every search) leaves it at 33 ms
  against 25 until macedotavares/aleph-backlog#1504 lands; its test holds 40 ms.
- **The window** (`lib/formula-assist.ts`, `FormulaAssist`): one store per formula editor, outside React, so a
  keystroke draws the picker, the signature and the rows' buttons and not the row. Functions and words come
  from the window at the key, nodes 150 ms after the last key (a sequence number drops a late answer), a
  list's sum 150 ms after the highlight rests, again after each input. The picker opens on typing only and
  stays shut after a pick or Esc until the next input. A pick goes in through `INSERT_EVENT`
  (`lib/insert-link.ts`: canonical text and a visible range), the one insertion Cmd+F's link shares.
  `FormulaPointing` (`lib/formula-pointing.ts`) is armed while the caret is at a place that takes a value:
  a primary mouse press on another row, link or page title that fits links its node and keeps the focus in the
  formula; a bullet folds as ever; a modifier makes the press ordinary. What fits is asked at `pointermove`
  and cached by the slot's shape.
- **Efficiency** (`docs/efficiency-audit.md`, Formulas: picking and pointing (FX3)): a word typed at 60 ms a
  key makes no call; every statement count outside the search's own walk is equal at 100,000 and 1,000,000
  blocks; FX2's six formula gestures stay inside their ceilings.

**A reference to a property, drawn as a chip** (backlog #1562, `docs/plans/formula-field-chips.md`). The
window draws each reference a formula's text spells (`[@Price]`, `THIS[Price]`, `list[Total]`,
`CHILDREN[Total]`, `ABOVE[Total]`) as one chip; nothing of it is written or kept, and the text, the file, the
index and `LOAD_VERSION` are as they were. The references come from the spelling, never from a parse, so a
formula being typed keeps them: `formulaFieldRefs(text, from, options)` (`formula/field-refs.ts`) walks the
lexer's tokens and takes the forms a pick writes, every token touching the next; a unit test holds its spans
to the parser's for every text that parses. A formula's text is drawn as typed in every place it shows (a
formula row, a property's formula, a sentence's open formula, a formula's page title): no emphasis, inline code
or auto-linked address is read in it, so `=2 *3* 4` keeps its stars (`formulaTextParts`,
`lib/formula-field-dom.ts`). The chip wraps the ordinary pills and keeps the brackets as hidden text, so
caret offsets, the save, the picker and a rename's labels read the reference as spelled. After each input and
each insert, `repairFieldChips` (`lib/formula-field-edit.ts`) draws a scope again from its text when its
chips no longer match it, the caret put back; `fieldChipKeyDown` takes ← and → against a chip, and
Backspace and Delete beside it remove it whole through the editor's insert path, so it saves and undoes as
typing. **A chip is selected as an image's chip is** (backlog #1642, `lib/formula-field-select.ts`): ← or →
against it, or a single press on it, sets `data-selected` on it and leaves the caret parked beside it, hidden;
the selected chip's keys come before every other key of the editor (`fieldChipOpenKeyDown` asks
`selectedFieldChipKeyDown` first): a further arrow puts the caret beside it on its side, Enter opens it,
Backspace and Delete remove it whole through the insert, Esc puts the caret after it, and any other key steps
out and is the editor's. The state lives in the DOM alone: a press, the caret leaving its side
(`followSelectedFieldChip` at each change of the selection), the blur and a draw of the editor clear it, and
no text changes, so nothing is saved for it.
A chip opens in place (backlog #1640, `lib/formula-field-open.ts`) on a double press, or Enter with it
selected: its class and attributes change, its text does not, so nothing is saved; the caret stands after its
opening bracket and `FIELD_OPEN_EVENT` has the picker read as a typed `[`. A pick replaces the property the
brackets hold after the caret (`fieldOpen`, `formula-assist.ts`) through the insert, one undo step, and the
repair closes the changed chip first (`settleOpenFieldChip`); Enter, Esc, the caret leaving it and the blur
close it as it stands. While open, the caret's offsets count its characters one by one. Its pills take no
pointer: a chip's names open no node.
Held by `field-refs.test.ts`, `formula-field-dom.test.ts`, `formula-field-edit.test.ts`,
`formula-field-open.test.ts`, `formula-field-select.test.ts`, the formula cases of `editor-dom.test.ts`, `selection-atoms.test.ts` and
`formula-assist.test.ts`, and `e2e/formula-field-chips.spec.ts`.

**A link in a formula's text, drawn as a pill** (backlog #1653, design-system D166). Every link a formula's
text holds draws as the ordinary pill dressed by the stylesheet in a formula's scopes (`.is-formula`,
`[data-formula-text]`, `.inline-formula`): the name on a reference chip's ground and, while the formula is
edited, the value `linkValues` already sets as `data-formula-value`, faint inside it. Nothing is written, read
or kept for it, and the DOM is the pill's, so caret offsets, the save, copies, the picker and a rename's labels
read the label alone. A selection grows each formula pill and each reference chip to its line while it covers
them, so the band is the line's in every column; `atomsInRange` gives the band to a closed chip once, its pills
none. Held by `selection-atoms.test.ts`, `e2e/formula-name-pills.spec.ts` and the band test of
`e2e/formula-field-chips.spec.ts`.

**Formulas in properties** (FX4, `docs/plans/fx4-formulas-in-fields.md`). A property's value can be worked
out by a formula, as a spreadsheet's calculated column works out each row: a value that is a formula, a
property set by a formula for every node that has it, and references to properties inside a formula.

- **The file.** A property set by a formula writes `:SET_BY: formula` in its definition's drawer, and its
  formula is the definition's first live child of kind `formula` (`firstFormulaChild`,
  `services/field-formula.ts`), stored as every formula is: `=[@[[id:…][Price]]]*[@[[id:…][Qty]]]`, each
  link followable in plain Emacs. Set by · Formula makes that row when there is none (`createFieldFormula`,
  the channel `create_field_formula`, written last under the definition by `writeDefinitionRow` in
  `services/definition-rows.ts`), in one undo step with the setting (`property-set-by-<id>`); Set by turned
  back keeps the row, hidden, and the values the nodes held before stay in the file, unread. That row stays
  a formula whatever its text (backlog #1555): `setBlockKind` refuses to make a definition's first formula
  row anything else (`assertKindChangeAllowed`), Backspace on its lone `=` rings, and emptied it takes its
  `=` back when the caret leaves, never put in the Trash as an empty row is. A value that is
  a formula is a value block of kind `formula` in its holder's Properties outline, `:KIND: formula` in its
  drawer beside the value marker; a load keeps that kind (`OrgBlock.valueKind`, `writeTreeSteps`;
  `LOAD_VERSION` 38). No migration: `set_by` is free text. The file never holds a value a formula works out.
- **Set by** is `FieldSetBy` (`@aleph/shared`): a system variable or `'formula'`, read by
  `fieldSetBy(raw, type)` (`property-definitions.ts`), `'formula'` on every type. Every rule for a property
  set by something holds for it: no Default, no Fill from the parent, Multi off, never required
  (`getMissingRequiredProps`), left out of search's property clause, and out of Sort and Group (Show lists
  it). In a node's Properties it shows once it has a value: a system variable that yields none for the
  node (Task done while its task is open) leaves it out of the table and out of the tray, since it has
  nothing to type, and the tick brings its row (`lib/property-tray.ts`, `property-tray.test.ts`, backlog
  #1558).
  The values such a field held before stay in the file, unread, by every reader: a node's References
  (`READ_FIELD` in `node-places.ts`) and the Graph's date edges (`DATE_FIELD_SQL`) skip them, so a day never
  lists a row under "Appears as" for a value the field no longer shows (`set-by-references.test.ts`, backlog
  #1670).
- **Who has a property**: a node a tag it carries binds it on, through Extends, or a node holding a row of
  it. A node without it reads it as empty.
- **References.** `[@Price]` reads THIS's Price; `list[Price]` reads Price across a list's rows: a node's
  rows, a search node's results, or a tag's nodes. A link to a tag where a list is taken stands for its
  carriers, the live nodes carrying it or a tag at or below it, each once, in `blocks.rowid` order
  (`formula-tag-lists.ts`). A name typed in brackets with no link is a `field-name` node, `#NAME?`
  (`unknown-field`); a property in the Trash is `#REF!` (`field-gone`); a property's own formula read as a
  value is `#VALUE!` (`per-node`). A Multi property gives its first value.
- **THIS.** For a computed value, the node it is for. For a formula value, the formula's own place when it
  has one, else the first live holder of the value (`selfOf`), else itself.
- **Reading a property** (`KeptFields`, `formula-fields.ts`), in this order: the definition gone, `#REF!`;
  the node without the property, empty; set by a formula, its cell; set by Created or Updated, that date
  in the home zone; else its first value block's value through the world's `value`, so a text edit reaches
  its readers through `byValue` with no new statement.
- **Cells.** A value a property's formula works out is a cell, never a block, keyed `holder + ' ' + def`
  (`formulaCellKey`, `cellKeyParts`; an id holds no space). A `KeptCell` holds its value and the ids of the
  first two value blocks it read; any other read (a list, the clock, another node) keeps a `Reads` of its
  own: about 440 bytes a cell. A cell is made when something reads it (a window's `read_formula_values`
  with keys, `[@Total]` or `X[Total]` on one node, Show on a list) and kept until a rebuild or until its
  node stops having the property. A window reads a key once and then only as a change set names it, so a
  key with no cell that a window may still show is remembered (`lapsed`: a cell let go, and a key read that
  kept none while its definition is set by a formula), and a change set naming its node or changing its
  definition makes its cell again, which names it (backlog #1556): Set by back to Formula, a formula row
  made anew, a node tagged again, a property restored. Its node's slots (whether it has each property its formula links, and
  the first value's block) come with its evaluation, one statement for every cell of one definition a pass
  works out (`prefetch`), and are kept nowhere. `fieldNow` and `fieldsNow` work values out keeping
  nothing, for the connection and the snapshot. The keeper's reverse maps keep a lone reader as itself and
  a set only from the second (`Readers`, `formula-readers.ts`).
- **The take** hears `fields`, `tags` and `tagNames`, and two raw kinds of the main process's own, dropped
  in the drain: `formulaDefs` (a definition changed) and `formulaTags` (a tag block placed, or its Extends
  changed). A definition named is read again in one statement, and a changed one marks its readers
  (`byDef`, `cellReads`), its cells and its columns stale; a node named finds its cells by their keys and
  marks its readers (`byHolder`). A write that names nothing a formula reads runs no statement.
- **Columns.** A property read across a kept list is a column of it (`FieldColumn`,
  `formula-columns.ts`): a stored property keeps a kind byte, a number, its value block's hash and its place
  in the hash order (17 bytes a row); a computed one a kind byte and a number (9), with the text or error of
  a row that is no number. The evaluator reads a field across a list at once (`across`, `ColumnView` in
  `formula-column-view.ts`), and `SUM`, `COUNT` and the other aggregates read the column's kept numbers
  (the count, sum, least and greatest, kept by each change while every row is a whole number under 2^47).
  A stored column past 5,000 stale rows is read on the search thread and lands whole (`FieldColumn.fill`).
  A computed column is worked out a row at a time by one world moved from row to row
  (`RowEvaluating.moveTo`), its rows' slots read 64 to a statement, in the keeper's 8 ms slices past 500
  rows; it stands on the cycle stack as `list:<list> <def>`, so a row reading its own column is a cycle. A
  change set stales the rows it names, found by their hashes with no statement, and they are read or worked
  out again when next read. A tag's list places a node tagged by a binary search on rowid, with no whole
  read, and a splice of four rows or fewer moves the columns with the list in place.
- **The windows.** The keys of cells whose values changed go out in the change set's `formulas` array
  beside the formula ids; `landFormulas` gives a key the topic `formula:<key>` and reads its node's row
  again where it is on screen. Set by shows on every type, with Formula among its choices, and the
  formula row is drawn under it (`definitionRows`' `under`); `ComputedFieldValue` (`PropertyField.tsx`)
  draws a computed value read only, `…` while it is worked out. `=` typed in an empty value of a Free or
  Number property whose Values are Freeform and whose Set by is You makes it a formula
  (`equalsMakesFormula`, `takesFormula`).
- **The property picker** (`formula_fields`, `services/formula-field-candidates.ts`) opens inside a
  property's brackets: THIS's properties in three statements, in the order its Properties show them
  (`SOURCE`, `OWN_DEFS`, the slots), with their values; a list's properties from its first 200 rows, the
  most common first; a tag's in binding order. `]` typed on a name the list holds exactly picks it. A `[`
  typed where a value is due opens THIS's brackets as `[@` does (`formulaSlotAt`), and the pick writes the
  `@` with the link, so the file holds the one spelling (backlog #1556). In a property's own formula THIS
  is every node with the property, and the list holds the properties of the tags that have it, with no
  value. Tags join the node picker where a list is taken, with their carriers' count, after the nodes; a tag
  whose own block the nodes hold takes the block's row where the ranking put it, since the block's link stands
  for the carriers, and the window lists the Tags ahead of the nodes when a tag is ranked first, highlighted
  (`inGroups` in `formula-assist.ts`; backlog #1567).
- **A property picked in a property's own formula** (backlog #1556, `services/formula-own-fields.ts`) means
  each node's own value: `@` and a property's name, a click on a property's row, and a click on one node's
  value of it all write `[@link]`, as `[` does. The formula knows it is a property's own from its first
  place, under a definition (`placesOf`'s `column`, in the statement it already ran). The node picker then
  offers the properties of the tags that have it first, under Properties, the property itself left out, and
  a node found that is a definition or a value (`standingFields`, one statement) goes in as its property;
  `formula_fits` answers such a node `{ as: 'field', id, name }`, the property's id and name, so pointing
  writes the property's link whatever was pressed. Each fits by what its type yields (`fieldCellKind`, the fit
  rule's `field` case): a Number after `*`, never a Free property there, a date where a number is taken, any
  where a value is taken, none where a list is. A property's name as text is typed in quotes. Anywhere else
  (a formula row, a formula value, a sentence) a property's row and a value are rows like any other.
- **Show, the connection and the snapshot.** Show on a list reads each row's cell through the keeper's
  `valuesOf`, keeping it, and a formula value's result (`view-formulas.ts`). `read_node` gives a computed
  value and a formula value's result through `computedForApp` (`connection-formulas.ts`), keeping nothing;
  `set_property` and `clear_property` refuse a property set by a formula. The snapshot's computed values
  come from columns the keeper holds across the lists of the tags binding each such property, from one
  snapshot to the next (`formula-snapshot-reads.ts`, `org-sync/snapshot-computed.ts`), so a snapshot after
  a typed digit works out the rows it changed; they cross to the snapshot's thread as columns,
  `{ def, rowids, texts }`.
- **Efficiency** (`docs/efficiency-audit.md`, Formulas in properties (FX4)): a digit in a value a kept cell
  reads runs one statement; with a SUM over a tag's property kept on a million carriers, three statements
  and 1.4 ms; the keeper's heap is about 60 bytes a row with two stored columns and one computed; statement
  counts are equal at 100,000 and 1,000,000 blocks.

**Formulas in a sentence** (FX5, `docs/plans/fx5-formulas-in-a-sentence.md`). A row's text can hold `{=…}`:
"we have {=[[Left]]} left" reads "we have 1 240 left" at rest and shows its formula under the caret. The file
holds the formula and never its value.

- **The form.** `{=`, the body in FX2's stored form with no `=` of its own (capitals, `;`, a point, links as
  `[[id:…][label]]`), then `}`. A formula ends at the first `}` at brace depth 0 outside a link and outside a
  string; braces nest; a `{=` with no such `}` is text. Reading left to right, the leftmost wins: a link that
  starts first holds a `{=` in its label as label text, a formula that starts first holds its links
  (`readInlineFormulaAt` and `inlineFormulaSpans` in `link-spans.ts`, beside `linkEndAt`). A zero-width space
  between `{` and `=` makes a literal `{=`, and `escapeCodeBody` writes one inside inline code. A formula
  lives in the text of a row whose editor takes mentions: plain rows, tasks, quotes, a value that is a plain
  row, a page's title. A formula row, a code block, a tag's name, a property's name (#1580) and a search node's query hold none
  (`tokenize(content, { formulas: false })`, `takesInlineFormulas` in the window).
- **The escapes.** `writeInline` writes a formula piece whole, then `escapeInlineFormulas`
  (`formula/inline.ts`) compares two readings of the heading by Org's span rule, Emacs's (links whole) and
  Aleph's (links and formulas whole), and adds one zero-width space at a time until they agree: after a marker
  that opens inside a formula, after an outside marker whose span would close on a formula's `=`, before a
  closing marker inside one, after a `^` or `_` that would make a superscript or a subscript reach into one,
  and before a `{` that follows `^` or `_`. A piece's body never holds an escape: `tokenize` drops them
  (`withoutEscapes`), so the editor never shows one, and the writer puts them in again at each write. A body is
  parsed only after `withoutEscapes`, since an escape can sit inside a name. `packages/org`'s `flattenBytes`
  reads a formula as `flattenLabel` does, and uniorg's parse of every escaped heading holds no markup that
  starts or ends inside a formula but links (`inline-formula-crosscheck.test.ts`).
- **One stored form.** `storedInlineText(content, options)` (`row-text.ts`) reads the text as pieces, puts each
  body through `storedInlineBody` and writes the whole with `writeInline`; a text with no formula comes back
  as the same string. The window's serialiser stores each chip's body by `keptInlineBody`, and `updateBlock`
  stores every row that is no formula, no code and no tag's name by `storedRowText` (`services/formula-text.ts`,
  marks read only when the text holds `{=`), so the MCP and a paste write what the editor writes. Applied
  twice it equals once at both decimal marks. Text typed or pasted becomes a row's text by `textToContent(text,
  options)` (`org-inline.ts`), the editor's rule: backtick pairs as code, then each whole `{=…}` outside code a
  formula, its body read at the workspace's marks and stored, as the editor's repair wraps one. A paste of
  several lines, in a row or as rows (`textFragmentRoots`, in the window and in `paste-rows.ts`), reads every
  line so (backlog #1570); until then each line after a row's own held its `{=…}` escaped, as text. The rest of a row that holds a formula is written as its next
  edit would write it. `LOAD_VERSION` is 39, with three corpus headings holding formulas.
- **Its plain text** is `{=` + the body with links flattened to their labels + `}` (`inlineFormulaText`,
  `flattenLabel`, `contentToPlainText`). The stored labels (`[[id:…][we have {=Left*2} left]]`), the Graph's kept
  labels, the semantic documents and the search words hold this, so none of them is rewritten at a
  recalculation. Search finds the row by its words and the formula's own words, never by its value.
- **What a surface naming the row shows** (backlog #1641, `lib/shown-text.ts`): the row's text with each formula
  as its value, its error's token or `…` while pending (`shownPlainText` in `row-text.ts`, each value by
  `inlineValueText`, the closed chip's own rule), and as its text for an empty result. Every surface that names
  another row goes through the one function, `shownText(id, text, subscribe, content?)`: a link's pill in a row,
  a title, a row that is one link and a group's head (`useShownLinks`, `lib/shown-links.ts`), the link picker's
  and the pickers' rows and their paths (`SuggestionRow`, `pathCrumbs`), a search's results, the crumbs, a tab's
  title, the node tabs, the sidebar's names, the trail tool's titles, the Trash's question and the Library's
  toast, and the Graph's labels (`GraphNames`, `relabel`). A text with no `{=` is returned as it is, with nothing
  read or heard. A surface holding the node's text passes it; a label alone is matched to its node's text read
  by `read_sentences` (`services/sentence-texts.ts`: one statement and one call to the keeper for every node
  asked before the next microtask), kept for the window's life and read again at `block:<id>`. A label that is
  no longer its node's plain text (a label of its own, an older name) shows as it is. The values are the
  window's store's, held and heard, so a value that changes draws again wherever it shows, with no list read.
- **The stored label keeps the formula** (#1641's decision). A pill's label is its node's plain text (the
  file's rule since FX5 2.8, kept in step by auto-rename and the main process's relabel), and a value is never
  written into it: a pill draws its value by CSS from `data-shown`, its label hidden in
  `.inline-link-label`, so its text, the editor's write, the caret's offsets (`locateVisibleOffset` counts a
  pill's inner span as the pill) and auto-rename's comparison all read the label. No file changes. A pill inside
  a formula (a formula row, an open chip) shows its label as written there; a value that is a plain row in a
  view's shown fields (`RowDetails`), a search clause's values and the formula picker's rows keep the text,
  since they carry no node to read; the phone's snapshot waits for an iOS build.
- **A clone reads as its first place** (backlog #1644). A node placed twice draws each place as a pill
  (`PillWidget`), from its own text by `renderLinksHTML`, so its formulas are closed chips there too. The pill
  paints them as a row's editor does, through `useInlineFormulas` read-only (no caret, no opening), the same
  hook a group's head uses, so every place of the node, a pill linking it and a sole-link row show one text.
  Until then nothing painted a pill's chips, and a clone showed the formula's text with its references' chips
  (`pill-formula-value.test.tsx`, `e2e/formula-clone.spec.ts`).
- **The cells.** `KeptInline` (`services/formula-inline.ts`, behind the keeper's `entry`, `take`, `valuesOf`,
  `reset` and `sizes`) holds a cell for each formula a reader asks for, made at the first read of a window's
  list or of the snapshot and kept until its row's text drops it or the keeper is rebuilt; no scan of the
  workspace at open. The key is `<row id>=<hash>` (`inlineCellKey` in `formula/cell-key.ts`): two FNV-1a 32-bit
  passes (`fnv1a32`, which `rowHash` now calls) over the body with labels and escapes dropped
  (`bareInlineBody`), each seven base-36 digits, so a key stays the same when a formula is typed before it or a
  linked node is renamed, and two equal bodies in one row share a cell. `inlineKeyParts` reads it back; a key
  holds no space, so `cellKeyParts` answers null. A row's cells are one cell or an array; a cell holds its key,
  text, THIS, value and what it read (the linked ids alone when it read nothing else), about 580 bytes, and its
  parse is made again at each evaluation. THIS is the row, or the first live holder of a value with no place
  (`firstHolderOf`, `formula-fields.ts`); a link to the row itself yields the row's text and is no cycle.
  `take` reads the rows named that have cells or keys waiting in one statement, drops a cell whose body the
  text no longer holds, makes a waiting key's cell, and reads THIS again for a row named in `places`. `Pass`
  moved to `formula-pass.ts`.
- **Three ways a value travels.** With the row's list: `RowFacts.inline`, a record of key to value on each row
  whose text holds a formula (`batchInlineFacts` in `attachRowFacts`, the keeper's `inlineFacts`, one call for
  the list). By `read_formula_values` when a change set's `formulas` names a key: `landFormulas` raises
  `formula:<key>` and reads no list. By the same call when a chip closes on a body with no value held. A key the
  main process can't find in the row's text yet (the save hasn't landed) answers pending and waits; the row's
  next change set makes the cell and names it. While a chip is open its result is a preview,
  `formula_preview({ self, body, inline: true })` with an empty cycle set, as it opens and 300 ms after the last
  key (`lib/inline-formula-live.ts`); no cell is made until it closes. A preview after typing that can't be
  read yet (`[@`, `SUM(`) shows `→ …`, as a formula row's result does; the preview as it opens shows the error
  and its words (backlog #1575).
- **The snapshot and the MCP.** A formula is a `text` run whose `s` is its plain text and whose `formula` holds
  the value or the error worked out (`{}` while none), so a row's runs joined still equal its title and an
  older phone draws the text; the version stays 1. The snapshot reads the sentences after the properties,
  128 at a time, giving the loop a turn once a slice has run 8 ms (`inlineValues` in
  `org-sync/snapshot-inline.ts`), and `withInline` fills each run only while its `s` is the formula's. A write
  with no time to wait reads for a quarter second at most (`inlineValuesNow`). `read_node` adds `formulas`, one
  entry per formula with its body at the workspace's marks and its value, its error or `calculating`
  (`inlineFormulasOf`, `connection-formulas.ts`).
- **The editor.** A formula is a chip of the row's own text (`inline-formula-dom.ts`), a decoration as a link
  pill is: `<span class="inline-formula">` holding two marks, `{=` and `}`, closed to typing, and a body of
  text and pills in the shown form. Closed, it is `contenteditable="false"`, its children hide and CSS draws
  `data-formula-value` in their place; with no value its text shows faint. Opening and closing change
  attributes and one class (`is-open`, `data-formula-open`) and replace no node. Visible offsets count the whole
  formula in both states, with a zero-width space at an edge that holds a pill. `useInlineFormulas` paints the
  chips after each draw, at each change of the value store and when the editor's nodes change, and runs the
  keys of the plan's 2.21, the press, the selection's rules and the `{=` gesture (`inline-formula-edit.ts`); `repairInlineFormulas`
  runs where `repairInlineCode` runs. A `}` typed at the end of an open body closes the chip when it ends the
  formula by 2.2 (`closeTypedBrace`): inside a string, inside a brace the body opened, or before the body's
  end it is a character of the formula. An open chip carries FX3's picker, signature and pointing through
  `FormulaAssist`'s `place` (`host`, `lead`), on the row's handle (`useAssistHandle`). A copy writes the
  plain text with each chip as its value and `application/x-aleph-text` with the formula (`copiedSelection`).
  The page title takes the same hook with no picker, and the row's one listener for text put in from
  outside (`takeInserts` in `insert-link.ts`), which the `{=` gesture writes through.
- **Efficiency** (`docs/efficiency-audit.md`, Formulas in a sentence (FX5)): a list of 1,000 sentences' facts,
  2 statements and about 7 ms the first time, none after; a digit in a number one sentence reads, 1 statement;
  a write naming nothing a formula reads, none; equal counts at 100,000 and 1,000,000 blocks; the snapshot's
  read of 10,000 sentences in slices whose longest turn is under 11 ms.

**The nodes above** (#1576, `docs/plans/formula-ancestors.md`). `PARENT` and `ANCESTOR(n | tag)` find a node
above the formula and stand where a link to it stands; `node[@Field]` reads one node's own property.

- **The language.** `PARENT` is a word and `ANCESTOR` a call, both parsed as a reference
  (`{ kind: 'ancestor', by }`, `FormulaAncestorBy` `{ levels }` or `{ tag }`); the evaluator asks
  `FormulaWorld.ancestor(node, by)`, which answers `{ node }` or `{ none }` with `top`, `untagged`,
  `not-a-tag` or `gone`, each its error and words (`formula/words.ts`, `ancestorMissingWords`). A level
  count that isn't a whole number of 1 or more is `#NUM!` before any read. `[@Price]` is `THIS[@Price]`
  written short; after a link, PARENT or ANCESTOR, `[@Price]` reads that node's own property and `[Price]`
  follows the link's rule (one value where one is taken, its rows' where a list is).
- **One statement** (`formula-world.ts`, `readAncestor`, `CHAIN`): a recursive read that steps up a node's
  first place (its oldest placement whose parent is neither the Library, the Favorites nor in the Trash),
  stops at Root, which is no level, and at the guard of `ANCESTOR_LEVELS` (100). A tag is found by the
  node's tags against the tag and the tags at or below it by Extends, read once in the same statement. A
  value with no place of its own (a property's value, a formula value) walks from its first holder.
- **What a read records** (`Ancestry`: `placed`, `tagged`, `lineage`) and what stales it: the keeper's
  `KeptAncestors` (`formula-ancestors.ts`) indexes each formula's walk; a change set's `places` naming a node
  walked (a move, a trash or a restore, which names the node's children), `tags` naming a node checked, or
  `blocks`, `places` and `formulaTags` naming a tag of the lineage (a rename, a trash, a move, an Extends
  changed) mark the formula stale. A change set naming none of them costs Map lookups and no statement.
- **A computed column's batch** (`formula-field-columns.ts`, `batchChains`): `ancestorReadsOf(body)`
  (`formula/tree.ts`) names the reads a property's formula makes with a literal count or tag, and
  `readAncestorsOf` reads every row's chain of a batch in one statement, sharing a parent's chain among its
  children (`first(...) AS MATERIALIZED`). The rows' evaluations answer from that map (`RowEvaluating.chains`).
  A column hears the union of its rows' walks, so a move of any carrier stales the whole column.
- **The picker.** `formula_fields` answers `{ fields, missing? }`: after `PARENT[` or `ANCESTOR(…)[` the found
  node's own properties with `@`, or the error's words with no node to read. `#` where a tag fits
  (`TAG_FIT`: a list's place, ANCESTOR's) opens the tags alone; elsewhere it types as a character.
- **The chip** (`field-refs.ts`, `formula-field-dom.ts`): PARENT and `ANCESTOR(…)` own a reference as THIS
  does, `data-field-of` `parent` or `ancestor`, `data-field-own` where the reference reads one node's own.
- **Efficiency** (`docs/efficiency-audit.md`, Formulas reading the nodes above them): a PARENT read costs what
  a link's does; a tag read one statement more; a digit or a row move no reader holds, none; a page move,
  a tag added or an Extends changed under 1,000 tag readers 25 to 39 ms; a column of 100,000 carriers
  2.4 µs a row more than with a link; equal counts at 100,000 and 1,000,000 blocks.

The rules this area keeps, and the tests that hold them:

- **A new thing a formula reads joins the world and the keeper's take**: a kind of row, a place, a list or a
  setting that a value depends on is read in `formula-world.ts`, named in `take`'s stale rules and its
  reverse maps, and added to `formula-kept.test.ts`'s walk, which holds every kept value to a keeper built
  from scratch after each write (number rows, formulas reading links, `CHILDREN`, `ABOVE` and search nodes,
  clones, moves, trash and restore, text edits, a cycle made and broken), with ids that share hashes. A write
  that names nothing a formula reads runs no statement there.
- **A formula that reads the tree is held by the walk with moves, tags and Extends**
  (`formula-ancestors.test.ts`: two seeds of 200 steps moving, trashing, restoring, tagging and changing
  Extends under PARENT, `ANCESTOR(n)` and `ANCESTOR(tag)` readers, each step's values equal to a keeper
  built from scratch; the chain read's skips and its one statement; `formula-ancestors-columns.test.ts`, a
  column's chains in one statement a batch at every size).
- **The kept columns hold no id strings and no text** (`formula-kept.test.ts`, `formula-perf.test.ts` through
  `test:perf`): a change in what a list holds per row meets 2.4's 64 bytes a row. A row's text is read from
  its block when a formula asks for it, and the aggregates read none (`formula-fields.test.ts`, a row's text;
  `formula-columns.test.ts`; `formula-rows-asked.test.ts`).
- **A node's label goes through `labelOf`** (`row-text.test.ts`, `formula-lines.test.ts`, the writer's and the
  document's walks, `load-version.test.ts`).
- **A surface naming another row shows it through `shownText`** (#1641), and a new one joins it there; no surface
  works a formula's value into a name of its own, and none writes one into a label (`shown-text.test.ts`: one
  call for a thousand labels, a new value with nothing read, a label of its own as it is; `shown-links.test.ts`:
  the pill's text, the editor's write and the caret's offset keep the label; `sentence-texts.test.ts`, one
  statement; `graph-names.test.ts`; `row-text.test.ts`; `e2e/formula-shown-links.spec.ts`).
- **The stored form is one form** (`stored.test.ts`: each heading's escape finds no span in Aleph's scanner,
  parse trees equal before and after; `formula-text.test.ts`: `updateBlock` and `applyText` with `rowKind`
  store it; `canonical.test.ts`, `shown.test.ts`, `words.test.ts`, `row-value.test.ts`).
- **Typing makes a formula by one rule** (`typedFormula`, `formula/typed.ts`; backlog #1511): a typed `=`
  that is the first in a plain row's text, alone or after a name, makes the row a formula through `formulaEdit`,
  its kind and its stored text one write; text already after the caret is the formula's body, so a line gone back
  to gets its `=` as one typed at the end does. The `=` is typing, so undo leaves the text plain with it, and Backspace on
  that `=` is `unformulaEdit`. A paste, a second `=`, and a name in a property's value stay text.
  The shape is read only on a typed `=` (`typed.test.ts`'s list of examples; `outline-edits-formula.test.ts`;
  the renderer's `outline-edit` and history-store tests; `e2e/formula-rows.spec.ts`).
- **The files stay what a load builds** with formula rows in them: `org-writer.test.ts`, `kept-index.test.ts`,
  `reload.test.ts`, `document.test.ts` and `devices.test.ts` hold walks that carry formula rows, with the
  corpus's Budget page.
- **A new place in the language joins `slot.test.ts`, and a new function its `takes`** (`functions.test.ts`
  holds each argument's `takes`; `fit.test.ts` holds the node table and the word cases). The list and the click
  agree by construction (`formulaFits` against the candidates in `formula-candidates.test.ts`), and the SQL
  prefilter admits every node `fitAs` keeps (`picker-hits.test.ts`: the rarer side, the list and the walk give
  the same rows in five places).
- **The picker and pointing** are held by `formula-candidates.test.ts` (an invented budget page, statements
  equal at two sizes), `formula-kept.test.ts` (`dependentsOf` against a fresh keeper; a preview keeps nothing),
  `formula-assist.test.ts`, `formula-pointing.test.ts`, `formula-picker-values.test.ts`,
  `statement-scans.test.ts`, `formula-perf.test.ts` (`ALEPH_PERF=1`), `e2e/formula-picker.spec.ts` and
  `e2e/formula-pointing.spec.ts` (behaviour, ARIA and the pixels of D150 in both themes).
- **Every kept cell and column equals a keeper built from scratch** after each write
  (`formula-fields.test.ts`'s walk at four seeds: values typed, added and removed, tags added and removed,
  Extends toggled, rows moved under a carrier and among a list's rows, the column formula edited, Set by
  toggled, the definition trashed and restored, a formula value made and unmade, a cycle made and broken, a
  shared value with two holders; with the keeper's lengths lowered and every read landing late through
  stand-ins of the thread, and with ids that share hashes). It fails with `byHolder`'s lookup taken out. A
  new thing a property's value depends on joins it. A column's kept numbers and its splices are held to its
  rows after each of hundreds of changes (`formula-columns.test.ts`).
- **A computed value is never written, and the file round-trips**: `field-formula.test.ts` (the drawer's
  `:SET_BY: formula` and its formula heading, load, save and load again equal, a rename of a property it
  reads relabels the formula, a formula value's kind through a load, undo and redo), with the corpus's
  invoice headings walked by every file test.
- **A surface that shows a computed value reads it through the keeper**: `valuesOf` where it is kept,
  `fieldNow` and `fieldsNow` where it is not (`views.test.ts`, `connection-formula.test.ts`,
  `snapshot-format.test.ts`, `formula-field-candidates.test.ts`, statements equal at two sizes). The window's
  side is `e2e/formula-fields.spec.ts` (Set by · Formula, a computed value, `=` in a value, the property
  picker, Show, ARIA and D152's pixels in both themes) and `land-changes.test.ts`; the numbers are
  `formula-perf-fields.test.ts` (`ALEPH_PERF=1`) and the catalogue's six gestures.
- **A formula in a sentence reads the same in Emacs and in Aleph**: every heading `writeInline` writes holds
  no bold, code, verbatim, superscript or subscript that starts or ends inside a formula
  (`formula/inline.test.ts`, section 1's measured table in `inline-samples.ts` and 200 seeded headings;
  `inline-formula-crosscheck.test.ts` in `packages/org`, uniorg's parse and the two flatteners); write then
  read gives the same pieces, and `escapeInlineFormulas` and `storedInlineText` applied twice equal once
  (`row-text.test.ts`, `org-inline.test.ts`, at both decimal marks). A new piece kind or marker the writer
  learns joins the samples. The corpus's three headings and `LOAD_VERSION` 39 hold the load.
- **Every sentence's value equals a keeper opened after each write** (`formula-inline.test.ts`: the plan's
  cases, statements counted, and two walks of 300 steps over the writer's operations, one with the lists past
  the keeper's lengths and read late). A text with no formula is stored byte for byte
  (`formula-text.test.ts`, `connection-formula.test.ts`). The keys' landing is `land-changes.test.ts` and
  `row-facts.test.ts`; the snapshot's runs `snapshot-inline.test.ts` and `snapshot-format.test.ts`, the phone's
  drawing `FormulaTests.swift` and `ContractTests.swift`.
- **The chip is the row's text** (`inline-formula-dom.test.ts`: content to DOM to content byte for byte, the
  visible count equal to `contentToVisibleText`'s; `inline-formula-edit.test.ts`: each key of 2.21, wrap,
  repair, unwrap, copy; `inline-formula-live.test.ts`; `useTitleEditor.formula.test.tsx`;
  `e2e/formula-in-a-sentence.spec.ts`: the value at rest, every key with the caret read back, the picker in a
  body, the live result, copy both ways, the title, and D153's pixels in both themes). The numbers are
  `formula-perf.test.ts`'s sentences' describe (`ALEPH_PERF=1`) and the catalogue's five gestures.
- **The words an error shows** live in `@aleph/shared`'s `formula/words.ts` and are written to
  `docs/voice-and-words.md`; the snapshot's `formula` field is checked by `snapshotProblems`
  (`snapshot-format.test.ts`).

## The Graph

The Graph is kept in the index (EA14b, `docs/plans/ea14-the-graph-at-a-million.md`):
persistent triggers (migration v24) log each block whose edges a write can
change into `graph_pending`, and `settleGraph` (`services/graph-kept.ts`)
reads those blocks' edges again, by the rule `projectGraph` applies whole,
before every read of the graph and every change set, which carries what it
changed by slot (`ChangeSet.graph`); a window's copy
(`src/lib/held-graph.ts`) opens from the kept chunks and takes them. The
window holds the graph by slot, reading ids and labels by slot as it needs
them (`src/lib/graph-names.ts`, EA14d part 3), and saves the places it
finds by slot (`saveGraphPlaces`), naming the change set its copy held,
so a slot another node took since keeps none: a new write by slot names
it too. A value that lives only in its field draws no node: its links
are drawn from the rows holding it (`drawnAs`, `graph_folded`,
`docs/plans/graph-values.md`). A new
kind of edge, or a write that changes what one reads, joins both rules and
the triggers, and `graph-kept.test.ts`, which holds the kept graph to a
whole projection, and a window's copy to it, after each write of a walk.

A node's place is its own (`graph_node_positions`, which the shared document
keeps) or its layout's (`graph_layout`, by slot, which only this computer and
the places' files hold), and a window sees the own place first. The saves by
slot are in `services/graph-place-saves.ts`. A drop (E84,
`docs/plans/e84-graph-drag-saves.md`) saves the node dragged the moment it
lands, as its own place. Its settle's end then names the nodes a person
placed (`GraphPlaces.hand`: the node dragged and the nodes pushed from under
it, `src/lib/graph-drop.ts`): they are saved as own places, and so is any
neighbour that holds one already. The other neighbours the settle moved are
layout places, patched into their chunks and written in one statement, so a
drop runs the same statements whatever its neighbourhood's size. The windows
hear each by its slot's record, read from the chunks a statement a chunk
(`placedRecords`), so the change set follows what moved; a run of the whole
graph's places sends its chunks whole. Those layout
writes mark no group of the places' files (`layoutIsQuiet`): the drop writes
the groups of its own places, and the close or a workspace switch writes the
rest (`PlacesCopy.owed`). A second computer sees the neighbours move once it
reads those files. An open that finds up to 2,000 new nodes beside placed
ones settles them there, and its settle names no one as having placed them
(`movementSavedAs`, `src/lib/graph-saves.ts`; the user's answer of
2026-12-02): they are layout places, saved by the same path, and the shared
document keeps none of them.

A layout run's places go up in batches of 20,000, each after the answer to
the one before, in one line per window that a drop's save joins too
(`placesSaver`, `src/lib/graph-saves.ts`, E105): the main process answers other
calls between them, and a run's older place never lands after a later drop's.
Each batch is written in a constant number of statements (`saveLayout`,
`writeLayoutRows`).

The window's Graph builds its scene in one effect that runs outside React
(`GraphView.tsx`, `docs/plans/split-graphview.md`), around one run record,
`GraphRun` (`components/graph-view/run.ts`). `createRun` makes it from the
shape: the scene and its constants (the canvases, `n`, `m`, the radii, the
ranks, the edge flags, the hover's grid, `applyVisibility`), the parts the
concerns share (the paints, the GPU's layer and layout, the labels'
measures, d3's drag and zoom), the state more than one concern reads or
writes (the camera, the selection, the hover, what moves the places, the
badge's progress), the refs and calls the component hands in, and a slot
for each function another concern calls. Each concern is one installer,
`installX(run): () => void`, in a file of its own under
`components/graph-view/`, and they run in the build's order:
`installFrames` (`frames.ts`: frames, paints, tints, the WebGL context, the
canvas's size and the observers), `installLabels` (`labels.ts`: the
measures, the names forgotten, where each label shows), `installDrag`
(`drag.ts`: the drag, saving places), `installHover` (`hover.ts`: click and
double click, hover, the tooltip, the Alt preview, the pointer),
`installCamera` (`camera.ts`: bounds, fit, the zoom's floor, d3-zoom, the
wheel, presses on the background), `installFocus` (`focus.ts`: Show in
graph, the local graph's return and framing, the search's highlight),
`installLayoutWhole` (`layout-whole.ts`: the GPU's runs, the badge's
progress, levels, the finish), `installLayoutLocal` (`layout-local.ts`: a
drag's hold, a neighbourhood's settle, a local graph's open and the map's,
tuning, a switch's reflow, the rest while hidden) and `installSnapshot`
(`snapshot.ts`: the probes' snapshot, the picture a scene leaves). The
same folder holds `run.ts`, the card and the tooltip
(`GraphControls.tsx`, `GraphTooltip.tsx`), and the progress badge
(`LayingOutBadge.tsx`). The badge holds the layout's percent itself and
hands its setter to the run, so a step of a whole layout draws the badge
alone: about 190 steps on a first layout of the 28,000-block budget
workspace drew the whole view and its card each, 3,843 renders, and draw
536 since (backlog #1629, `LayingOutBadge.test.tsx`). The effect creates the run,
installs each concern in that order, and returns their cleanups in
reverse. An installer writes its slots onto the run before any of its
statements runs, and calls the others' through `run.`. A concern
destructures the run's constants once, and reads the state through `run.`
at every access: a copy goes stale the moment another concern moves it.

The rules this area keeps, and the tests that hold them:

- **The Graph** (`graph-kept.test.ts` holds the kept graph to a whole
  projection, and a window's copy to it): a new kind of edge, or a write that
  changes what one reads, joins both rules (`settleGraph`, `projectGraph`)
  and the triggers. A new write by slot names the change set its copy held.
  A drop's settle writes own places for what a person placed alone, and its
  statements don't grow with its neighbours (`graph-kept.test.ts`); its
  neighbours' layout places reach the files at the close
  (`graph-places.test.ts`, `e2e/graph-drag.spec.ts`). An open's settle
  writes no own place, and its statements don't grow with the new nodes
  (`graph-kept.test.ts`, `graph-saves.test.ts`, `e2e/graph-drag.spec.ts`).
  A run's save writes a constant number of statements a call
  (`graph-kept.test.ts`) and goes up a batch at a time (`graph-saves.test.ts`).
- **The window's build** (the graph specs, `e2e/graph-*.spec.ts`, on a
  build): a name two of its concerns share lives on `GraphRun`, typed, in its
  group, and is read through `run.`; only the run's constants are copied out.

## The semantic index

The semantic index takes what each change set names (EA9,
`docs/plans/ea9-semantic-index-by-change.md`): the session gathers it,
and once the saves settle the worker builds by id the documents it
reaches (`semantic/indexer.ts`, `reachOf`) and names the Related lists
and meaning clauses its vectors changed. A document that reads something
new joins `reachOf`, and `indexer.test.ts`'s walk and rule tests, which
hold every pass to a whole one; what it writes joins `DOCUMENTS_VERSION`.
The pages above a row climb as a path does (`pageParentsOf`): a row under a
typed value, a node with no row of its own, reads the value and then the
first node whose field holds it, and `reachOf` takes a node's values as a
level under it (`services/value-parity.test.ts`, `indexer.test.ts`).

The rules this area keeps, and the tests that hold them:

- **The semantic index** (`indexer.test.ts`): a document that reads something
  new joins `reachOf`; what it writes joins `DOCUMENTS_VERSION`.

## Search words

Every place a search is typed matches by one rule, `@aleph/shared`'s
`search-words.ts` (S5, `docs/plans/s5-one-search.md`), and reads one
full-text index, `search_words`, which its triggers feed with each row's
words as the rule cuts them (`db/search-words.ts`): a new search calls the
rule and the queries of `services/search-match.ts`, and a list held in
memory ranks by `rankByWords`. `db/search-words.test.ts` holds the index to
the rule after each write of a walk; a change to how a row's text is cut
goes through `db/search-words.ts`, and a short search reads the newest rows
it lists (`services/newest-walk.ts`), never every match.

The rules this area keeps, and the tests that hold them:

- **Search words** (`db/search-words.test.ts`): every place a search is typed
  matches by `@aleph/shared`'s `search-words.ts` and reads `search_words`. A
  new search calls the rule and the queries of `services/search-match.ts`; a
  list held in memory ranks by `rankByWords`; a change to how a row's text is
  cut goes through `db/search-words.ts`. A short search reads the newest rows
  it lists (`services/newest-walk.ts`), never every match.
- **A formula's place reads the rarer side** (`services/picker-hits.test.ts`):
  in a formula's place, a word held by more rows than a walk reads is looked
  for among the rows that may fit, when the indexes name fewer of them
  (`formulaFitSourcesSql` in `services/formula-fit-sql.ts`, FX3 step 5). Those
  rows are tested by the rule in code, as the walk tests its rows; the test
  holds the rarer side, the list and the walk to the same rows in the same
  order. A new way for a row to fit a place joins `formulaFitSourcesSql` with
  its index.

## Row gestures at the key

A row's gesture lands at its key first (P4, `docs/plans/p4-instant-row-move.md`):
the window computes its edit from the lists it shows (the rules in
`@aleph/shared`'s `outline-edits.ts`), lands it in the key's commit
(`DataVersion.landEdit`), and sends it as one call, `apply_outline_edit`, which
runs it through the same services in one transaction and refuses it whole when
the window's rows were stale. A rule returns null for anything it can't make
exactly, and the gesture goes the way above. `outline-edit.test.ts` holds each
rule to the main process's read over a random walk: a gesture or a write path a
rule reaches joins it. A row a day draws from no block is made by a `drawn` op ahead
of the gesture's own (The Calendar's level tags, The Template rows a day draws),
held by `drawn-template.test.ts`'s walk. A Duplicate of rows a plain copy leaves (tags, fields,
dates, a view) goes as one copy op (`copyEdit`, `CopyOp`), which the main process
runs through the paste's own code (`copyRowsAt` in `paste-rows.ts`) with the
window's ids, positions and time (`docs/plans/every-paste-at-the-key.md`).
A paste is read by one reader on both sides (since 2026-12-04, CH3 step 3): Aleph's
own rows by `readRowsClipboardPayload` (`@aleph/shared`'s `rows-clipboard.ts`), null
for anything else, another version among them, and text by `textFragmentRoots`
(`@aleph/org`'s `fragment.ts`): Org headings as the file reads them, the lines before
the first as rows ahead of them, and any other text as an outline by its indent and
list marks. The window's plain paste (`lib/plain-paste.ts`) and the main process's
(`services/paste-rows.ts`) both call them. A pasted drawer's keys resolve through
the load's own reader (`readFieldLookups`, `services/drawer-fields.ts`, backlog
#1346), as a load reads them: a live definition by any of its keys, one in the
trash by its id alone (`fieldOfKey`, #1366), in a value's key, a hidden mark and
a view alike (#1376).
A list some of whose rows are drawn elsewhere or hidden (a field's search and
Options under its Values setting, `lib/definition-rows.ts`) gives a row its
whole list as siblings, for positions, and the rows drawn beside it
(`drawnSiblings`): Cmd+Shift+↑/↓ steps past the row drawn above or below,
over the others, and lands right beside it in the file (`swapNeighbours`,
`swapEdit`, both ways the gesture goes). A merge across the field's settings
rings, and a drop beside one of its own rows, or of one within its field, is
refused.

The rows' toolbar (backlog #112, `docs/plans/rows-toolbar.md`) acts on a selection of two or
more rows. Its tags and its properties go through three calls sized by the selection, each in
LONG steps from `LONG_ROWS` blocks (`ipc/index.ts`): `add_tag_to_blocks` (`addTagToBlocks`,
`services/tag-edits.ts`) tags every block that lacks the tag, recorded as a run of `addTag`
commands; `remove_tag_from_blocks` takes a tag off the blocks that carry it, recorded as a run of
`removeTag` commands, which the undo puts back in one call; `set_field_on_blocks`
(`setFieldOnBlocks`, `services/selection-fields.ts`) sets a property to one value on every block
that has it (a tag gives it, or a value of it) and skips the rest, recorded as one
`setFieldOnBlocks` command whose receipt holds each block's property row and values as they were.
A value's node that lived in it alone goes to the Trash, as a removed value's does; the undo,
`undo_set_field_on_blocks`, takes the set's own value nodes away, brings those back and puts the
rows back (`putFieldRowsBack`, shared with a hidden field's undo). The pickers read the
selection's tags and properties in one call, `selection_facts`, with the blocks that hold each and
what they hold: one value, "Mixed" or none. A property a formula or a variable sets is left out,
and refused. A tag picked on a selected row's own tag input goes the same way (`useTagBlocks`).

Repeat (backlog #144, `docs/plans/repeat-last-action.md`, Cmd+Shift+Y, `row.repeat`) does the
last tag added or taken off, Move to…, Bring back on… or property set again, on the caret's row or
on a selection of two or more rows. The window remembers it in memory (`lib/last-action.ts`), set
by the gesture sites once their write resolves (`useTags`, `useTagBlocks`, `useMoveTo`,
`moveSelectedTo`, `useSetField`), never written to the files or the settings.
`hooks/useRepeatLast.ts` does it through the recorded service in one `historyStore.batch` named
`repeat-<kind>`; a tag goes on or off in one call, and a property is set through
`setFieldOnBlocks` (`hooks/useSetField.ts`), the toolbar's own path. Typing, formatting, a paste
and an undo leave the memory as it is. A row that already has the tag, already stands under the
node or is already on the day, or lacks the property, is skipped, and the bell rings when no row
changed; a property set on some rows and not others says so in a toast ("Set Due on 4 of 6
nodes"). A tag, node or property gone since makes the repeat ring and forget.

The rules this area keeps, and the tests that hold them:

- **Repeat** (`last-action.test.ts`, `e2e/repeat-last-action.spec.ts`, `e2e/rows-toolbar.spec.ts`):
  each remembered gesture repeats on a row and on a selection as one undo step; a repeat that changes
  nothing, or has nothing remembered, rings the bell and writes nothing.
- **The rows' toolbar on tags and properties** (`selection-fields.test.ts`,
  `history-store-runs.test.ts`, `e2e/rows-toolbar.spec.ts`, the walk's case for backlog #112 in
  `test-support/scenarios.ts`): a tag goes on the blocks that lack it and off those that carry it;
  a property set replaces the values of the blocks that have it and skips the rest; each is one
  undo step; the set's steps leave what one go leaves, and so does its undo; an index after either
  is the one a load of the saved files builds.
- **Row gestures** (`outline-edit.test.ts`): a gesture lands at its key first
  through the rules in `@aleph/shared`'s `outline-edits.ts`. A rule returns
  null for anything it can't make exactly; a gesture or a write path a rule
  reaches joins the test.
- **A drop onto a collapsed row** (backlog #1572, `e2e/collapsed-nest-drop.spec.ts`):
  a row's nest line stands one indent right of it whether the row is open, childless
  or collapsed (`placementTargetFromAnchor`), so one gesture nests anywhere. Dropped
  on a collapsed row that holds children, the rows go after its hidden children
  (`insertBefore` null, `intoCollapsed` on the target) and the row stays collapsed:
  no expansion, no focus pending on a row that is not drawn. Hovering a collapsed
  row for 500 ms during a drag still opens it, as before.
- **One paste reader** (`fragment.test.ts`, `rows-clipboard.test.ts`,
  `plain-paste.test.ts`, `paste-rows.test.ts`): the window and the main process
  read a paste with `readRowsClipboardPayload` and `textFragmentRoots`, never a
  copy of their own. A paste resolves a drawer's keys with the load's
  `readFieldLookups` (`paste-rows.test.ts`'s pasted drawer, held to a load of
  the saved files).

## A large write of your own

A write whose size a selection or a tag's use sets (a paste of rows, a selection's Delete, a tag deleted from its rows, the undo and redo of each) runs in slices once it reaches 100 rows (EA15b part 3, `docs/plans/ea15-the-budgets.md`). Its service is written as steps (`WriteSteps`, a generator), and the write line (`services/write-line.ts`, one a session, `ctx.line`) runs them inside one transaction held open across ticks: 40 ms a slice, its steps and its change set together, the event loop turning between. Every other call waits its turn behind it, in the order made (`turn`: the window's calls, a connection's, a capture's filing), so no answer holds half a write. The session parks what would write the index or read it whole (`writing`, beside `taking`): the save, a rename's catch-up, the document, a take, the watch's reload, the role, the folder's copies, the idle check, the snapshot, a swap. The kept lists, searches, holders, Unlinked mentions and days start no whole read on the search thread while it runs (`WriteHold`, `services/write-hold.ts`): the thread reads through a connection of its own, which sees committed rows alone, so a read begun in the middle of the write would miss the slices already made. A read out when it began stands, its `since` naming every slice. It ends in one commit; the commit is a task of its own after the last slice, and the WAL's checkpoint another after it (`wal_autocheckpoint` off for that commit), the line still held: together they cost what the commit did, in two tasks; a step that throws rolls everything back and every window reads everything again; a quit finishes it first (`finish`); a crash leaves nothing. A write waits for a save in flight and for a take applying. The rows an undo takes away are kept by step (`beginTaking`, `services/take-away.ts`), so a redo finds them all. The undo and the redo of a tag's delete are one call each (`put_tag_back_on_blocks`, `remove_tag_from_blocks`). The line reports each write's count to the windows (`aleph:long-write`), which show it once it has run 300 ms with as long to go, and take no input until it ends (`useLongWrite`, `LongWriteGate`; `e2e/large-write.spec.ts`). Its end carries how it ended (`outcome`: `done` once committed, `failed` once a step threw and it rolled back; EA15d part 3), which the window's line says in the past tense or as a failure it holds 8 s. A write of your own can be cancelled from its first slice to its last (EA15d part 4, `docs/plans/ea15d-waiting-screens.md`, §4.2): the window's `Cancel` or Esc calls `aleph:long-write-cancel` with the write's id, outside the line, and `WriteLine.cancel` sets a flag the next slice reads before it runs. A slice already running ends first. The write then rolls back on the path a step that throws takes: `ROLLBACK`, the rows held for a redo put back (`refusedTaking`), the tags' lineage forgotten, the kept searches, lists, holders, Unlinked, days and filters let go (`clearKept`), every window told to read everything again (`sendEverything`), the change sets' record dropped with its check started again from the tables (`ChangeSets.dropAll`), and the end told with `outcome: 'cancelled'`; its call is refused with `LONG_WRITE_CANCELLED`, so it leaves no Undo step. Each progress carries `cancellable`: true from the first slice to the last for a write of your own; false for a reload from outside, whose files changed already, for a take from another device (below, and EA15d part 5), and once the steps ended. A report at once with the count at its total and `cancellable: false` tells the windows the last slice ran: the commit and the save take no cancel, and a cancel asked for then is refused and the write lands whole. A cancel's cost is logged as `[org] a large write (…) cancelled at N, after K slices: its rollback X ms, its end Y ms`. In the window, an undo or a redo whose replay meets a cancelled call stops there, puts back the units of the step it applied before it, replayed the other way, last first, and its step stays on its stack: the step undoes all of itself or none (`replayUnits`, `skippedOnReplay`, `history-store.ts`; backlog #1243, `docs/plans/undo-cancel-whole-step.md`). A unit is one call: a run of rows trashed together, a run of rows untagged, or one command. One skipped for a stale target is not put back, and a cancel while putting back runs that unit again. `services/write-line.test.ts` holds each service's steps to its call in one go (a tag's delete undone and redone, `tag-deletion.test.ts`), and `long-write.test.ts` what the session parks.

The rules this area keeps, and the tests that hold them:

- **A large write** (`services/write-line.test.ts`, `long-write.test.ts`): a
  write whose size a selection or a tag's use sets is written as steps and
  joins `LONG` in `ipc/index.ts`, and `write-line.test.ts` holds each one's
  steps to its call in one go, but for a tag's delete undone and redone
  (`putTagBackSteps`, `removeTagFromBlocksSteps`), which
  `tag-deletion.test.ts` holds with the workspace their cases share. A step never yields with a statement's
  iterator open, and reads nothing through another connection. Anything in
  the session that writes the index on a timer or an event waits while
  `writing`. Anything that makes the window inert holds the caret's row
  first (`lib/row-hold.ts`), so the row's blur runs nothing. A cancel rolls
  back on the refusal's path: `write-line.test.ts` holds a cancel at the
  first, a middle and the last slice to every table as before and one past
  the last to nothing, `long-write.test.ts` the kept views, the files and a
  fresh build of them as before and the rows held for a redo, and
  `change-sets.test.ts` the check after a rollback (`dropAll`). Something new
  the rollback must undo in memory joins `end(false)` in
  `session/state.ts`.

## Devices in step

Each write reaches the document your devices keep in step (EA13a,
`docs/plans/ea13-devices-in-sync.md`): Loro in 4,096 buckets, a block's
bucket a hash of its id (`@aleph/shared`'s `document.ts`), kept in app data
(`workspaces/<key>/document.db`) with this device's log and the base in the
folder's `.aleph/devices/` and `.aleph/document/`. Temporary triggers of its
own (`document/triggers.ts`) name what a write changed of what it keeps;
once the call has answered, the translator (`document/translator.ts`) reads
each again in the document's form (`document/reader.ts`: what the files
hold, a name another block shows kept by id, a value written as its own line
kept as that line, a year, month or day the files leave out left out, times
to the minute) and loads a bucket only where a record reads differently from
its projection. A value's block is its holder's line only out of the trash:
one that goes in or out of it is read again with its holders (#1406). The open installs those triggers on the kept index before its first write (`openWorkspaceIndex`, backlog #114, `docs/plans/open-drops-reach-the-record.md`): what it drops (the blocks the files leave out, `compactUnwritten`) and what it reads again by heading from files changed while Aleph was closed are named as a session's writes are, and the document takes them once it opens (`installDocument`). Before, its read of the whole index named only what the index held, so a block the open removed kept its record, and its trash row, in every computer's document, and a computer joining later brought it back (`open-drops.test.ts`). A rebuild at the open loads a fresh index, which no trigger watched: its removals are still not named. A tick translates 10 ids at a time for 25 ms, and a save that comes due with more than 20 ids still to translate waits for the translator (`whenCaughtUp`), so this device's log holds what its files hold when it names them (`role.wrote`). The log's timer follows the translator the same way. `document/document.test.ts` holds the document to the index
after each write of a walk and to a seed of the saved files after each of
the writer's cases: a table, column or rule the files gain that the document
must keep joins the reader, and the write that changes it the triggers.
Another device's writes come in by its log (EA13b): the session takes what
each log gained at its poll and as `.aleph/devices/` changes, writes the
index from the records (`document/applier.ts`), then the repairs a merge
leaves (`document/repairs.ts`), and on the computer that writes the files
the upkeep a merge needs (`document/merge-upkeep.ts`). A take of 16 KiB of unheard log or more, some 55 rows, is imported in the jobs process and lands in steps (EA15b parts 8c and 7): the job writes the buckets, the heard offsets and a record of what to apply in one transaction of `document.db`, each bucket's frontiers before the import among it (`TakingRecord.based`), and the session lands the record on its own connection (`WorkspaceDocument.landing`, driven by `takeStep`, 25 ms a step). A landing is units of work: the ids ten a part, each part a transaction, records first, then lists, then settings rows, a value's node the take has still to make joining its holder's part; then what the parts left to settle, the fields' sources 200 blocks a unit and the trash's held rows; then the tail a one-pass take ends with, the repairs 50 lists or blocks a unit, the lost texts 20, the take's own writes read by the translator, and the merge's follow-ups a step a transaction (`settleMergeSteps`, which `settleMerge` runs whole for one pass). A lost text keeps the text its part left in the row (`LostText.theirs`): a row typed over between that part and the tail keeps the typing, the latest edit of all, and this computer's earlier text goes beside it as a copy (backlog #110, `docs/plans/lost-text-typed-since.md`, `devices-lost-text.test.ts`); before, the tail wrote that earlier text back over the typing when it was later than the other device's. The session parks the saves, the translator's ticks, the role and the watch until the landing ends (`taking`), drains the change set after every step for the semantic index, and at the end clears the kept searches and lists and sends every window one whole change. A call of yours made meanwhile runs at once. What it wrote is read into the document before the next unit, in that unit's task (`readLocal`): a record, list or settings row the take has still to write into the index is read against its bucket as it stood before the import (`Beside`, `forkAt` the recorded frontiers), written there, and merged into the bucket as another device's update is, so the index then takes the merge of both. The take's own writes into the index are named apart (`applyLanding`, `Landing.echo`) and read once the index holds the take. A value naming a block the index holds no row of is left out of the index, and the translator writes it out of the record. A list's entry whose block the index doesn't hold yet waits for the import that brings it (backlog #111, `docs/plans/waiting-entries.md`): the applier writes the list without it and names its block (`Applied.awaited`), and the translator, writing that list, keeps every entry whose block waits, after the entry it follows (`withWaiting`), so an edit of the list here takes the entry out of no computer. The lists waiting and their blocks outlive a restart, in `document.db`'s meta (`waiting`, `document/waiting.ts`), which the translator reads as it writes a list; the lists are read again at each take and at the open's read into the index. `devices-waiting.test.ts` holds it. A field's definition is written before the fields and hidden marks that name it, in place: a delete and an insert of its row took the tags binding it away on both computers, and failed where a row held its value (2026-11-30). In a landing, a field's definition the take has still to write joins its holder's part, as a value's node does. What the record names that the index doesn't hold is left out of it, as the foreign key's cascade would leave it, and named in one log line (`Applier.writeSettings`, `writeFields`, `writeHidden`): a settings row naming a block or a field gone, a field or a hidden mark naming a definition gone; a key that sets null on delete is set null. A field whose definition is gone keeps the row a load of the files made of it, a field of its own by the same name. Before a definition leaves the index, the fields that hold it become fields of their own (`fieldsOfGoneDefinitions`), as a load reads them. The record is left as it is: it keeps no record of a year, month or day the files leave out, so a row naming a block the index lacks is no proof the block is gone (2026-11-30). A stop mid-landing leaves the record, and the next open lands the take again from its start; while a record waits with no landing running, the translator reads nothing (`stalled`). The window hears the take as a quiet line (EA15d part 5, `docs/plans/ea15d-waiting-screens.md`, §4.3, `document/take-line.ts`): the session's `TakeLine` reports it on `aleph:long-write` as kind `device`, `blocking: false`, `cancellable: false`, under an id the write line hands out (`WriteLine.nextId`) and with `from`, the name of the one device whose change it is (`takeImportAsk().from`, read from the folder's `device.json` before the import; none when several devices or no name yet, which the window words `your other devices`). It tells reading at once with no count (`total: 0`) as the import starts in the jobs process, then `done` of `total` in the ids the record names (blocks, child lists and settings rows: `takeProgress`, `idsNamed` less `idsLeft`) after each step of the landing, at most every `LONG_WRITE_PROGRESS_MS`, and its end at once with `outcome`: `done` once landed (`done` at its total), `failed` when the import or a step threw (the record waits for the next poll or the next open), `cancelled` when the import found nothing or the session stopped (a switch or a quit; the next open goes on). The window shuts for a blocking write only: a take takes no key, click or pointer and carries no Cancel (the other computer's change is made already). A write of your own that starts while a take shows takes its pill in place, and the take's line returns with its next report when the write ends and the take still runs (`LongWriteWatch`, one entry per id, the blocking one shown first). A take that ends under 0.3 s, or has under 0.3 s to go when it could show, draws nothing. `ALEPH_TAKE_TICK_MS` (how long a landing step works, 0: one unit of ten ids) and `ALEPH_TAKE_PAUSE_MS` (the wait between two steps) slow a landing for `e2e/device-take-line.spec.ts`, as `ALEPH_SLICE_MS` and `ALEPH_SLICE_PAUSE_MS` slow a write. `take-line.test.ts` holds what it reports and when, `take-progress.test.ts` the name and the count from the document. `devices.test.ts` holds a row typed in and a row made in a list during the import and during the landing, a value's node made by the same take, a walk on both devices with writes between a landing's steps, and the count of a unit's statements. One computer writes
the files and does the chores, the one in use (`document/role.ts`, each
computer's part in its `device.json`). Another saves into its log alone,
holds back the files its render reads otherwise (`org_files_ahead`), and
takes a file a writer named as written. A writer giving the role up hands it over in phases, a tick each at least, the
process held by none (E103, `docs/plans/e103-role-handover.md`, `roleHooks.handOver`):
its own last writes land through the saves and the catch-up it runs every day, with no
cap on their time, and it takes no other device's log meanwhile (`writing`); a read of
changed files still in the jobs process isn't waited for, its save lands past it as
the close's does, writing no file changed outside Aleph (LR1), and the read's older
answer is dropped as it comes. Then its files are sealed: `role.writing` is false while
its tenure stays open (`role.holding`), so the other computer keeps waiting, and History
commits what is pending and writes the month's bundle in a child process (`versions`).
The role passes once that version is named, or past two minutes with the version named
so far; a gesture on it meanwhile calls the hand-over off (`kept`), and the files a save
held back while they were sealed are written. Settings' Devices list marks it the writer
while its tenure is open. The computer taking the role reads no file to check what the
writer named: a file its index records otherwise goes to the watch, which takes it as
named, and the role waits; nor does it copy them again once it takes it. Only your own
writes move the role: a window's call that is your gesture (`isGesture` in
`services/activity-channels.ts`, `inWindow`), a write the activity log keeps, a drag on
the Graph or Reset layout; a read or Aleph's upkeep (today's page made as the Calendar
opens) moves none. At a close the yield still writes what it holds while the process
waits (`roleHooks.flush`), after a look at the folder: a save that would write a file
changed outside Aleph is left unwritten, the next writer reads that file, and the edit
held goes by this computer's log (LR1). Anything that writes the folder's
shared files asks `role.writing` first: the base, History's versions and
bundles, and the `.aleph/` copies too (EA13c). The one exception is the hand-over's
bundle, written while the tenure is open and its files sealed, and moved into the
folder only while the tenure still holds. A computer new to a workspace
another has seeded joins its document from the base and the logs, never
seeding its own (`WorkspaceDocument.join`): into an index loaded from files
a writer named with the base (`Tenure.held`) it reads what the logs changed
past it, else every block. That holds while a load of the files a writer
saved reads as its index in the document's form, which `document.test.ts`
holds over random walks: a state the index keeps and the files can't
joins the reader's projection, or `namesTrashed` (EA13d).
A base is joined only whole (`DocumentFolder.baseState`, backlog #1346): its
manifest names each pack's size in bytes (`sizes`), and a base counts as whole
once every pack is there at that size, since sync tools land a file whole
through a rename. Sync brings `.aleph/document/` file by file, so a manifest can
come before its packs; joined then, the packs still to come read as empty, and
the join took every block they hold out of the new computer's index, Home
among them, and its first open wrote the files without them. The newest whole
base is joined, even while a newer one arrives. A computer with no document of
its own that finds a base still arriving, or no whole base while another
computer's lineage stands (below), waits for it on the opening card, up to two minutes (`base-wait.ts`,
Launch below); skipped, or run out, it seeds its own document. A seed reaches no log, so each
computer's edits build on a seed the other lacks and wait there as pending,
and the two would never take each other's writes; their lineages tell them
apart (below). A computer whose document is apart joins the workspace's again
once a whole base of the workspace's lineage is in the folder (backlog #1378, #1435,
`rejoinDue`, `document/rejoin.ts`), as a take: the take job with a `rejoin`
field, in the jobs process (in the session's with no jobs host), builds the
joined document (the base, then the other devices' logs) beside its own in
`document.rejoin.db`; for every record, child list and settings row its own
document changed since its seed, it merges three ways (`document/three-way.ts`)
against the state both documents share: the later of the two seeds, read from
files the other lineage's writer wrote (`forkAt` that seed peer's frontiers).
That is its own seed when the base is of an older lineage, and the base's seed
when it comes back to a base written while it was away (#1435). The merge:
a key it changed takes its value, any other keeps the joined one, a list keeps
the joined order less what it removed plus what it added after the entry it
followed, and a text both changed keeps the joined text with both handed to
`keepLost`. The merged values are new operations of this computer, in its
outbox. What then differs from its old document, bucket by bucket, is named in
a take's record with the old value of each (`TakingRecord.rejoin`), and one
transaction of `document.db` replaces every bucket, the outbox, the heard
offsets and the lineage. The session lands the record as a large take, on the
quiet line naming the base's writer; a write of yours to a name still to land
is merged three ways against that old value (`Beside.was`), so it keeps your
edit and the other computer's. The store takes a new peer (`forget`): the
others may hold the old peer's operations still. Its old log retires once the
landing ends (`retireLogs`: past days removed, today's written again empty and
folded, so the others read it whole again), again from `writeLog` if a stop cut
it off (`apartLogs`). A
manifest from before the sizes reads as not whole, and the
writer writes a new base at its next upkeep. A document names its lineage
(`document/lineage.ts`, backlog #1378): the seed's peer and when the seed was made,
`seed` and `seededAt` in its store's meta, its base's manifest and its `device.json`.
The device file also names `base`, the version of the base its document holds, from
the moment it holds one (#1435).
A seed records its own as it begins, and names it in the device file then (#1390):
the seed's peer comes from the files' signature, so it is known before the first
bucket is written, and `seededAt` is when the seed began. A join copies the base's.
A log names its lineage too (#1391): one written since starts with `ALG2`, its 4 flag
bytes and its seed's peer in 64 bits, little-endian; an `ALG1` log, from before,
names none and belongs to any lineage. A document takes only its own lineage's logs
(`unheardLogs`, `unheardDevices`, `importLog` read a log's head first): another's is
recorded as heard at offset 0 with nothing taken, and read from its start once it
changes, which its owner's rejoin does as it retires it. Before, each computer took
the other lineage's operations and held them pending for good, in every base after. A manifest that names no lineage
reads as not whole. Of the whole bases, the newest of the oldest lineage is the one
a computer joins (`baseState`), a base's `finishBase` keeps any whole base of an
older lineage, and the writer's upkeep counts its own lineage's bases
(`latestBase(lineage)`). A store with a seed and no time reads its time as 0; one
with no seed (joined before lineages) has none and writes no base. The workspace's
lineage (`workspaceLineage`, #1435) is the lineage of the whole base a computer
joins, when the folder holds one; else the oldest lineage that stands. A lineage
stands for this computer's own document, and for another computer's whose
`device.json` names a base or that runs (seen within `ROLE_STALE_MS`,
`lineageStands`). A lineage no base holds, of a computer that closed, crashed or
lost its app data before its first base, can be joined by nobody, and counts for
nothing. A computer whose document has a lineage and holds no base writes its file
at each beat, alone in the folder too, and `seen` 0 at its close, so a computer
opening beside it reads whether it runs. Once its document holds a base it stops
beating. Once its role has written the file alone, its close writes it once more
(`told`), so a computer that holds a base by its close still leaves `seen` 0 and
its tenure ended, and a quiet open that never wrote leaves the folder as it was
(`nothing-for-nothing.test.ts`).
A computer whose lineage is not the workspace's is apart: `decideRole` never gives
it the role, past `ROLE_WAIT_MS` too, a writer that finds itself apart drops it,
and the writer never yields to an apart computer, so no computer writes the files
from an index that lacks the others' edits (`role.test.ts`, `writer-role.test.ts`).
A whole base wins over an older lineage no base holds: a computer that comes back
to a base written while it was away joins it, and the computers in use change
nothing. A computer taking the role from a tenure of another lineage checks the
files and the trash it named, and leaves out how far it heard logs: no document
takes another lineage's logs (#1391, `ofMyLineage`). A pack the manifest names that is
missing is an error (`readPack` throws), so a join never reads on past it.
Storage's list of unused attachments and its Clean up read the index, which names a file only once this computer has taken the log that does, and sync can bring a file before that log (backlog #1353). Both ask `assetHold` (`session/asset-hold.ts`): a computer that does not write the files (`role.writing`), whose document is apart (`role.apart`), or that has a log of another device unheard or a take waiting to land (`WorkspaceDocument.inStep`) lists nothing as unused and moves no file, and `AssetStorageStats.held` and `TrashedAssets.held` say why (`not-writer`, `not-in-step`). `asset-storage.test.ts`, `devices-in-step.test.ts` and `asset-hold.test.ts` hold it.
A write the org files don't hold reaches the log once the writes pause.
`devices.test.ts` holds two devices alike after each crossing of a walk,
each device's document to its own index, and a third joining late, and
`writer-role.test.ts` holds the role with two sessions, cut off from each
other too. A take sets the projections of the records it changed to what
the document holds (`Applier.project`), and a state a merge leaves that no
gesture makes, which a load of the files would build otherwise, joins the
merge's upkeep (`merge-upkeep.ts`): the Library's filing, a hidden field
given a value. A take also settles what the document's records don't carry
and a load computes (`devices-after-a-take.test.ts` compares the taker with a
load of its own files): a date value's text (`settleDateValues`), the key a
renamed field's holders keep (`block_properties.key` follows the definition),
and the settings rows a trashed owner kept hidden for an undo
(`SettingsTable.undoKept`: `tag_extends`, `tag_children`), which the taker drops
as a load does. A take that only trashes a tag leaves the taker no local undo
of its extends row; the writer's undo names the row again and it returns.

The rules this area keeps, and the tests that hold them:

- **Devices in step** (`document/document.test.ts`, `devices.test.ts`,
  `writer-role.test.ts`, `document/role.test.ts`): a table, column or rule the files gain that the
  document must keep joins the reader, and the write that changes it the
  triggers. A state the index keeps and the files can't joins the reader's
  projection, or `namesTrashed`. A state a merge leaves that no gesture makes
  joins the merge's upkeep (`merge-upkeep.ts`). A take past 16 KiB lands in
  units (`WorkspaceDocument.landing`): a new write of the take into the
  index goes through `applyLanding`, a new unit reads this device's writes
  first (`readLocal`), and a new follow-up joins `settleMergeSteps` at its
  place in the order; `devices.test.ts` holds a walk with writes between a
  landing's steps and the count of a unit's statements. Anything that writes the
  folder's shared files asks `role.writing` first: the base, History's
  versions and bundles, and the `.aleph/` copies too (EA13c); the hand-over's
  bundle alone is written while the files are sealed, and lands only while
  the tenure holds. The role passes in phases and no git runs while the
  process waits (`role.test.ts`'s phase cases, `writer-role.test.ts`'s role
  passing with slow git under 250 ms, `found-reload.test.ts`'s hand-over
  during a read in the jobs process); only a gesture moves it
  (`isGesture`, `activity-channels.test.ts`). A computer new
  to a workspace joins its document from the base and the logs, never seeding
  its own (`WorkspaceDocument.join`). A base is joined only whole
  (`baseState`, `document/folder.test.ts`, `devices-joining.test.ts`); a pack
  the manifest names that is missing is an error.
- **Lineage and the rejoin** (`devices-seeded-apart.test.ts`,
  `three-way.test.ts`, `role.test.ts`, `writer-role.test.ts`,
  `open-offload.test.ts`, `e2e/seeded-apart-rejoin.spec.ts`): a document
  names its lineage (`document/lineage.ts`) in its store, its base and its
  `device.json`; a computer whose lineage is not the workspace's
  (`workspaceLineage`: the whole base's, else the oldest that stands) is
  apart: it takes no role and writes no base, and joins the workspace's base
  once whole (`rejoinDue`, `rejoin.ts`), its edits since its seed made again
  three ways against the later of the two seeds (`three-way.ts`). A lineage
  stands for a computer that runs or whose file names a base, and a computer
  whose document holds no base says it runs, alone too, its file kept current
  to its close once written (#1435; `role.test.ts`, `base-wait.test.ts`,
  `devices-seeded-apart.test.ts`, `trash-view.test.ts`, `open-offload.test.ts`,
  `writer-role.test.ts`, `e2e/opening-base.spec.ts`). While it waits the take line
  says what you write stays on this computer (`TakeLine.holding`), and the
  rejoin's take follows it under the same id. `listRowsApart` is empty on
  both computers after a rejoin in every test. A computer still seeding is
  apart from its first tick beside an older lineage: it takes no role and
  writes no base (#1390; `devices-seeded-apart.test.ts`, `writer-role.test.ts`).
  A base, a log past it or a device file a sync service keeps online only is
  asked for and waited for, never read here (#1392; the `.aleph/` copies above).
  A document takes only its own lineage's logs; another's is heard at offset 0
  and read from its start once it changes; a log from before #1391 belongs to
  any (#1391; `folder.test.ts`, `devices-seeded-apart.test.ts`,
  `devices-joining.test.ts`).

## Launch, reload and the kept index

At launch (`docs/plans/p1-index-outlives-launch.md`), a folder whose every file has its
recorded size and time opens the kept index with no load and no file read (a file whose
size or time moved is read, and is no change while its blob is the recorded one); one
another version of the load built
(`org-sync/load-version.ts`, EA11, `docs/plans/ea11-a-reload-that-takes-what-changed.md`)
serves while a worker builds a fresh one behind the window (`rebuild-behind.ts`), which
takes what the session wrote meanwhile by heading and swaps in. The swap carries the
records of the folder's files with what a load can't rebuild (`carryLocalState`): the
org files' (`org_files`) as well as the `.aleph` copies', so its first save, a render of
the whole folder, writes only the files whose text it changed (backlog #100,
`docs/plans/rebuild-keeps-file-records.md`, `rebuild-behind.test.ts`); with none, it wrote
every file, and iCloud uploaded the workspace again at each `LOAD_VERSION` raise. That
save asks the folder first, as a flying save's landing does (`outsideAmong`): a file
changed outside Aleph since the swap's last read is read in by heading before it is
written (`saveOrMerge`, backlog #89, `rebuild-behind.test.ts`); a save that lands at once
asks nothing, and the swap's synchronous stretch, as long as its catch-up, wrote over it. A commit that changes
what a load builds from a given file raises `LOAD_VERSION`, and `load-version.test.ts`
fails until it does, for what its corpus (`org-sync/corpus/`, a workspace folder) holds:
a heading shape a load gains joins the corpus. Files changed while Aleph was closed open
by heading. A file changed outside Aleph is never written over (LR1,
`docs/plans/live-reload.md`): a watch on the folder reloads it in place, by heading,
from what Aleph last wrote to it (EA11, `org-sync/reload-plan.ts`; by file, `reload-files.ts`: the
load's walks read both texts, and only what reads differently is written, through the
session's triggers; `reload-plan.test.ts` holds it to a full load over random edits, so a
heading shape or pass the load gains joins its edits). It reads the changed files and
the files of the nodes above them (`reloadByFiles`, EA12a); what the others hold is
the index's (`IndexFiles`), and where the comparison needs another file it writes
nothing and asks for it (`NeedFiles`): a new place the reload reads another file's
blocks joins those asks, and `reload-files.test.ts`'s walk by file, held to a full load of
the folder. A changed file is read in part (EA15b part 4, `docs/plans/ea15-the-budgets.md`): its text and the text Aleph last wrote to it are cut by heading and walked together (`@aleph/org`'s `readInPart`), and the reload reads the headings that differ and the ones above them; under a heading whose children changed, the children that differ and one alike neighbour on each side (part 4c, below). A heading kept with children left out is `ajar`: the reload holds it to be one heading under one parent in both texts and writes no list of it. Where the comparison needs what a part leaves out (a heading the index holds there, a place of a block placed again, the heading of a value's node placed again, a text linking a stub, a row a Trash entry names) it asks for that file again, by the headings it can name (part 4c, below) and whole where it can name none. A value's node lives in its field, its heading under its first holder: a link line that places it makes it a page the Library may file, and pages made in one minute stand in the order a load makes their blocks, which that heading's place says. `tags.org` and `properties.org` are always read whole. `reload-files.test.ts`'s walk by file reads every changed file in part and holds the result to a full load. A value's node lives in its field, its heading under its first holder: a link line that places it makes it a page the Library may file, and pages made in one minute stand in the order a load makes their blocks, which that heading's place says. A page the filing places in the Library whose heading the read leaves out (a node of one row that a field read anew now holds) would be filed after every page the reload files: where it files another page made at that time too, the reload asks for that heading in the file it is in, taken before the filing (which answers by the Library's month for a page filed), and the next try files them in the load's order (`askFiledTogether`, backlog #102, `reload-files.test.ts`). `tags.org` and `properties.org` are always read whole. `reload-files.test.ts`'s walk by file reads every changed file in part and holds the result to a full load. A heading gone that a value still names (a value's node deleted from under its first holder, another holder's line naming it) is made again as a load makes it, with the name the holders' lines hold (`writtenName`): their labels are stored empty, so the reload keeps the name as it drops the heading. Holders whose lines hold different labels for such a node, which only an edit outside Aleph leaves, name it as the line a load reads first: the reload orders the values by their holders' places in the load's order, asking for a holder's heading the read leaves out, and a label stored empty for the name the node no longer has is written out, so each holder shows what its line holds (backlog #103, `reload-files.test.ts`). An unsaved edit that reaches none of the files read leaves them read in part (`OrgWriter.reaching`). Changed files of 16 MiB or more are read in the jobs process (`found-job.ts`): it hashes each, cuts it against Aleph's copy, stages the copy of the file as found and stores its text in History's repository, and the session lands the parts in its turn (`reading`), saves waiting meanwhile. Before the copy moves to the file as found, the writer holds the file from the text its last save wrote (`prime`), so the save after a reload renders the headings the reload wrote; a file whose render is the text found has its copy marked the writer's again. A reload that writes 100 headings or more runs through the write line in slices (`planReload`, kind `outside`). What a reload needs of the files it left out it asks before its first write (EA15b part 4b): the lists it writes are planned from the index's places, and the places of a block placed again and the texts linking a heading gone are asked for, before any step runs; a step asks only for what the writes alone can tell (a field renamed, a link a heading read anew gained), and then its try rolls back. A reload goes in turns once a try asks for more files, reads a text past a million characters, or writes 100 headings or more: the write line is held from the first turn to the landing (`WriteLine.reserve`, `slicing`), each try is a task of its own, and a large text is parsed and compared in pieces (`parseInChunks`, `planReloadSteps`). The window shows the line from the first turn, with no count until the comparison has one. The writer's role waits for the landing: between two turns no tick passes it to another computer, which would read the same change again (`writer-role.test.ts`). The passes after the writes run a chunk a step: the Library's refile reads the pages that stay into a table once and finds each moving page's neighbours there (`refileInLibrarySteps`), the filing, the stubs, the sources and a list's places go 50 to 200 a step, and the day clones are read from the blocks touched. The refile places the pages the text placed in the Library and the stubs the reload filed there, which `makeStub` puts last, each at its creation's place, as a load's sort does (found in FX2 step 6). The calendar's date order is sorted again in each list the reload wrote and in each list holding a heading read anew: a month retitled outside into no date leaves its year's list as it was, and goes after the dated months, as a load's sort puts it (found in FX4 step 3). A row that is one link to a node stays a link while the node has no other place, and becomes a placement of it once the node has one; a row linking the node alone or holding it as a value is such a place (`convertSoleLinkWrappers`): the reload reads again the rows that are one link to a node placed again, and to a node a row read anew links or holds as a value, so a row it didn't write turns as a load turns it, in a file the read leaves out too (found in FX4 step 3; backlog #1512, `reload-plan.test.ts`, `reload-files.test.ts`). The save after a reload in turns is the debounced one: it follows the document's translator and reads the folder first. The reload a debounced save makes runs the same way, its large files read in the jobs process. A list whose children changed at one end is read by its window (EA15b part 4c): the alike children at its start and its end are left out, but for one neighbour on each side, and the list is written between the neighbours' keys; a windowed list is never written whole, its file read whole instead. Three guards keep a window equal to the whole list: a list that holds a block twice, as a heading and as a link line, takes no window (`placedOnce`); a Trash entry with a place under a windowed parent asks for that parent's file whole, the Library aside, whose pages a load sorts by creation (`trashRead`); and a windowed list that spans no files is written only when the index's rows between the two neighbours are the text's middle and no others (`rowsBetween`), its file read whole otherwise. What a reload needs of a file it left out it asks by heading where it can name them (`NeedFiles`' headings): the Trash's ids and places, the places of a block placed again, the texts linking a heading gone. Such a file is cut to those headings and the ones above them, changed or not, and a heading kept in a window's left-out run widens the window to it. A file asked again for headings its part was already cut to keep is read whole. A heading asked for comes back `ajar` when rows of it are left out, and a Trash entry with a place under it then asks for its file whole. The Library is not ajar in a month read for a few of its pages: its list spans files, and the refile places what moved. A try asks for everything the index can name at once: the Trash's asks are followed to their end, and the comparison runs beside them, on the Trash's entries that ask for nothing, its asks by heading joining theirs. Trash entries trashed in one minute, which the trash file can't tell apart, stand in the file's order, as a load seeds them: a reload that seeds an entry, gained or moved to another minute, seeds that minute's entries again when the index holds them in another order, read from the whole trash file's `:TRASHED:` stamps where the read holds only some of them (`seedInFileOrder`, `ReadScope.trash`; backlog #105, `reload-files.test.ts`). A Trash entry's place is read with its parent's rows (EA15b part 4d): the parent is asked for by its heading with every row of it, each by its own lines (`readInPart`'s `open`), where the texts leave it out, hold it with rows left out, or hold its list by a window; asked so already, its file is read whole. The Library is never asked so: an entry that reads alike in both trash files asks nothing for its place under the Library held with pages left out, and the Library is not ajar once a month of the read reads its list as changed. A Library month's window does not widen to a heading asked for (`topSpans`): the Library's list is written between two neighbours whatever lies between them. Where such a write places again a row that stays, the pages the index holds between the two neighbours, in a file read in part, are asked for by their headings first (`runAsks`): pages made in one minute stand in the order a load makes their blocks, which only their headings say. The comparison run beside the Trash's asks is a task of its own. It merges by heading with an edit Aleph holds
unsaved, a heading changed on both sides keeping Aleph's text with the file's beside
it as a copy; a launch loads it, and History keeps every version. A state the session keeps that a load would not rebuild (a trashed
block's rows, a field's `trashed` source, a field row whose last value went) is settled at the next open, and
`org-sync/kept-index.test.ts` holds the kept index equal to a rebuild: extend it when
adding such a state. The open drops the blocks the files leave out and makes again, as a load makes it, each that a link or a value still names (`compactUnwritten`, Delete for good's path too). A value's node with no row of its own, sent to the Trash while values name it, is one: the labels that follow its name are stored empty, so the compaction writes its name into them as it drops it, and the node is made again with the name its holders' lines hold (backlog #64, `kept-index.test.ts`). Before, it came back with no name. The fields' rows are settled from a log (EA15b part 6, migration v46): triggers write into `fields_owed` what a write can leave with a row no load builds. A field's row made, or given another block, definition or source, a value deleted or moved, and a tag given, taken or renamed on a block log the block (`b`). A binding made, taken or changed logs the tag's name (`t`). A tag's Extends changed logs the tag's block (`x`), and a tag's block placed under Tags or taken from it, renamed, trashed, restored or deleted logs its block and its name. `settleOwedFields` reads each logged name and tag block as the blocks carrying that tag or a tag that extends it, down the Extends edges as they stand, settles those blocks' rows with the logged blocks', and empties the log. A load rests the triggers and leaves the log empty. An index made before the log holds `all` and settles every row once. An open with nothing logged reads no large table whole and writes no row (`statement-scans.test.ts`), the folder's copies recorded only when their text changed. `services/fields-owed.test.ts` holds the log's settle to the settle of every row over random writes, through the services and straight to the tables, and holds each trigger by its own write. When the log holds more than a turn's nodes (`OWED_CHUNK`, 1,000) or a tag to read in, the session settles it before the open, in turns (`open-settle.ts`, E104). The first turn reads the logged tags in as their carriers and settles a chunk, inside the open. The rest go a chunk a turn, each in its own transaction, the window showing the opening state, and the open, a task after the last turn, finds the log empty. A turn settles a node's rows or leaves it logged, so a switch or a quit between turns leaves the rest for the next open. The window hears how many nodes are settled of how many after the first turn and then at most every 100 ms, which the opening card counts (EA15d part 2, `docs/plans/ea15d-waiting-screens.md`). An open the jobs process runs reports each phase as it starts (`history`, `load`, `join`, `write`) with no count: each phase's time goes to passes over the whole workspace, and a count of the files read or the changes taken in would reach its end in the first moments. A computer with no document of its own waits for the workspace's base before it seeds one (backlog #1365, #1378, `base-wait.ts`): after the job gate, `baseComing` reads the folder (a whole base is joined in the jobs process at once; a base arriving, or no whole base while another computer's lineage stands, that is it runs or its file names a base, holds the open; a computer that closed or crashed before its first base holds nothing, #1435), and the wait reads it again every second, reporting phase `base` with the base's files counted while they arrive, until the base is whole, the window's skip (`aleph:skip_base_wait`), or `ALEPH_BASE_WAIT_MS` (two minutes) runs out; a switch or a quit stops it. The continuation re-enters `open` with `waitedForBase`, which may run the join in the jobs process, and what the job before the wait built rides along to it (`openedBoth`). A computer whose document is seeded never waits (`open-offload.test.ts`, `e2e/opening-base.spec.ts`). A job that fails leaves the workspace `unreadable` with the phase it stopped in (`WorkspaceStatus.failedIn`), and what went wrong in `startup-error.log` in app data (`startup-log.ts`), which the failure card shows in Finder. The Map's pins hear a field's source only when it turns to or from `trashed`, the one source they read (migration v49). A year, month or day the files leave out (one holding no row that nothing
links, names or holds as a value, the writer's `isEmptyCalendarSubtree`) is
gone at the next open, as a load of the files leaves it out (backlog #1350):
the kept open drops it with what else the last save left out (`org_unwritten`,
`compactUnwritten`), and a rebuild from the files makes none. The continuous calendar
then shows its date as a day never made, folds it into a run of empty dates, or ends above it when it was the oldest (`docs/plans/continuous-calendar-reach.md`). One the Trash's rows name as their
place stays, since a load makes it again for them to go back to (`graftTrash`):
the trash file's render counts it as held (`RenderedTrash.held`). While a
session runs, a day it made stays, and so does one the swap behind the window
carries (`carryLocalState`), so a page open on today, empty, keeps its day. A
date written on again, or a tab kept on its page, makes the day again by its
date (`getOrCreateDate`, the windows' `heldBlocks`), with its date's id
(`dayBlockId`). `empty-days.test.ts` and `kept-index.test.ts`, which holds the
kept index's Calendar to a load's, hold it.

The tags' lineage is kept (backlog #1526, migration v52). `tag_lineage` holds each live
tag (a block with a name, placed under Tags, out of the Trash) with each tag it reaches up
its Extends links, itself at depth 0, by block id and by name, at its least depth.
`effective_tag_properties` holds, for each tag, each property it has through that lineage,
from its nearest binding, Required when a binding at that depth is. Both were views until
v52, and a statement naming either walked every live tag whatever it asked: 2.8 ms with
100 live tags, 26 ms with 300, 109 ms with 600. As tables, a read seeks its rows by an
index and costs the rows it returns: 0.001 to 0.009 ms at each of those sizes, for a
tag's ancestors, an ancestor's tags, a tag's properties and a property's tags. Every
reader's statement stands as written, on the main connection and on the search thread's.
Triggers named `tag_lineage_*` keep both tables inside the statement that moves a tag, on
every connection, so a read in the middle of a transaction finds them current: a tag's
block placed under Tags or taken from it, named, left with no name, renamed, trashed,
restored or deleted; an Extends link made, taken or given other ends; a binding made,
taken or changed. A tag no link names costs its own rows (0.15 to 0.35 ms a tag made, with
its transaction). A link made adds the pairs it joins, each tag at or below the one that
extends with each ancestor of the one extended (0.10 ms). A binding settles its property
over the tags at or below its tag (0.08 ms at every size). A link taken or given other
ends, and a linked tag made live or taken from the live ones, make both tables again from
two views that say what they hold (`tag_lineage_walk`, the walk the old view made, and
`effective_tag_properties_nearest`): 0.5 ms with 100 tags, 1.8 ms with 300, 3.8 ms with
600, 21 ms with 3,000, the one cost here that grows with the tags. No trigger's statement
carries a conflict clause: an outer statement's would replace it (v24). A load rests the
triggers and fills both tables once its tree and its links are in, before its repair
passes, which read them (`restLineageTriggers`, `services/tag-lineage.ts`); a reload and
a take write through the triggers. A reader that walks `tag_extends` in its own statement
starts from the tags it asks about and finds each live tag by its own kept row
(`tag_id = ancestor_id`), as the property picker's `OWN_DEFS` and the snapshot's
`BINDERS` do: a statement that lists the Tags' rows to learn which tags are live costs
every tag again.

The rules this area keeps, and the tests that hold them:

- **Launch and reload** (`load-version.test.ts`, `reload-plan.test.ts`, `reload-files.test.ts`): a commit
  that changes what a load builds from a given file raises `LOAD_VERSION`; a
  heading shape a load gains joins the corpus (`org-sync/corpus/`) and the
  reload's edits. A file changed outside Aleph is never written over (LR1,
  `docs/plans/live-reload.md`): a watch reloads it in place. A new place the
  reload reads another file's blocks, or what a part of a file leaves out,
  asks for the file (`NeedFiles`); `reload.test.ts`'s walk by file reads every
  changed file in part, and a heading shape or pass the load gains joins its
  edits. Anything in the session that writes the folder or reads it whole
  waits while a changed file is being read (`reading`), as it waits for
  `taking` (`found-reload.test.ts`), and while a reload runs in turns
  (`reloading()`). A file the reload's comparison needs is asked for in
  `planReload`, before its first write; a step asks only for what its own
  writes reveal (`long-reload.test.ts`). A pass of the reload over the
  blocks it touched yields between chunks (`settleSteps`): a new pass takes
  its ids a chunk a step, or says why it runs whole. A new place the reload
  asks for a file asks by the headings it needs (`NeedFiles`' headings), or
  says why it needs the whole file; a list read by its window is never
  written whole (`windowed`). A heading whose list the reload goes on to
  read is asked for with its rows (`open`); a list written between two
  neighbours from files read in part holds every row the index places
  between them where a row that stays is placed again (`runAsks`).
- **A file the reload can't read** (`unread-files.test.ts`,
  `unread-notice.test.ts`,
  `workspace-folder.test.ts`, `found-job.test.ts`, `found-reload.test.ts`'s
  unread case, `open-workspace.test.ts`'s unread cases, `platform.test.ts`'s
  iCloud cases, `workspace.test.ts`'s placeholder case,
  `e2e/icloud-placeholder.spec.ts`; for #1399, `unread-files.test.ts`'s and
  `workspace-folder.test.ts`'s cases, `platform.test.ts`'s and
  `e2e/online-only.spec.ts`, on a Mac signed in to iCloud Drive, with
  `ALEPH_E2E_ICLOUD=1`): only a missing file
  is gone. A new place that lists or reads the folder's files takes any other
  failure as unread, keeps the rows and joins `noteUnread`, which tells the window. A new path that
  writes the folder's org files leaves out the unread ones (`holdUnread`,
  `writeWorkspaceFiles`' `unread`). A new reader of the folder's names takes an
  iCloud placeholder as its file, unread. A new reader of the folder's files in
  the session or at an open takes its listing through `withOnlineOnly`
  (`s.listFolder` does), and a new reader of one file asks `onlineOnlyFile`
  first, so no read on the main process downloads a file.
- **The tags' kept lineage** (`services/tag-lineage-kept.test.ts`,
  `db/kept-fills.test.ts`'s v52 case, `formula-perf-fields.test.ts`'s case
  with 300 tags, `graphOf` in `org-sync/test-support.ts`): `tag_lineage` and
  `effective_tag_properties` hold the rows the baseline's views gave, after
  each write through the services, after a load, and after each write of two
  seeded walks made straight to the tables (cycles, two tags of one name,
  rows replaced, foreign keys off). A write to `placements`, `blocks`,
  `trash`, `tag_extends` or `tag_properties` needs no step of its own: the
  triggers keep the tables. A new condition for a tag being live, or a new
  table that decides it, changes the two views and the triggers in one
  migration, and joins the walk's writes. A place that rests the triggers for
  a write in bulk fills the tables after it (`restLineageTriggers`). A new
  statement that reads a tag's lineage seeks it by an index, with no walk of
  the Tags' rows, and joins the plans the test reads; the walks that hold a
  kept index to a load (`reload-plan.test.ts`, `kept-index.test.ts`) compare
  both tables by name.

## The window's own page

Every Aleph window shows Aleph's page and nothing else (S1 of CH0's security audit,
2026-12-01). The preload runs in whatever page a window holds, so a web page that
reached one would hold the whole bridge: every note, the local API's switch, a file
written into `assets/` and opened. Aleph's page is the dev server's origin in
development and the built `index.html` at any hash in the packaged app
(`electron/main/app-page.ts`, set once at start). Three layers keep it alone:

- **The main process refuses the way in** (`window-guard.ts`). One `web-contents-created`
  handler gives every web contents in the default session a `will-navigate` handler
  (a web address goes to the browser, anything else nowhere), a `will-redirect` handler
  that refuses a main-frame redirect away, and a window-open handler that sends a web
  address to the browser and opens no window. Keep page's windows load the web by
  design, in a session of their own with no preload, and are left out by their session.
  Each runs the page with every check on; its copy is folded by the main process,
  which reads only the public http(s) stylesheets and images it names (S2,
  `keep-page.ts`).
  Electron's windows load no dropped link or file (`navigateOnDragDrop` off by default),
  and no window turns it on.
- **Every channel answers Aleph's page alone** (`ipc/guard.ts`). Channels are registered
  through `handleFromApp` and `onFromApp`, which check the sender's frame
  (`event.senderFrame`) is a top frame showing Aleph's page; a call from any other page
  or a frame inside it is refused before its handler runs, a synchronous one answered
  with `null`. `ipc/guard.test.ts` fails when a file in the main process calls
  `ipcMain.handle` or `ipcMain.on` past them (the audit's counters aside).
- **A channel that takes a folder, a path, an address or a past version's id checks it
  before use** (S5, `packages/shared/src/ipc-arguments.ts`). The app-level channels
  (`aleph:open_workspace_dir`, `create_workspace`, `rename_asset`, `open_asset`,
  `reveal_asset`, `reveal_assets`, `keep_page_estimate`, `keep_page`, `link_preview`,
  `site_icon`) are checked in `handleFromApp`; the registry's `history_open` is checked in
  `registry.ts` where it dispatches. A refusal is an invalid-input error whose message is
  the reason. A workspace folder is an absolute path, an attachment's path is `assets/…`
  with no `..`, a web address is http or https, a site is a host name, a commit is 40
  lowercase hexadecimal characters, and no text holds a NUL. `openVersion` checks the
  commit again, and both git calls put `--end-of-options` before it, so git reads it as
  an id and nothing else. A new channel that takes one of these joins the checks in
  `ipc-arguments.ts` with a good and a bad value in `ipc-arguments.test.ts`. The
  pickers' channels (`pick_existing_workspace`, `pick_new_workspace_folder`) take no
  argument: the path comes from the system dialog.
- **The renderer cancels a drop where nothing takes it** (`src/lib/drop-guard.ts`, both
  windows): a drag over such a place shows the no-drop cursor. A place that takes a drop
  cancels the event itself and is left alone, as is an editor, where dropped text lands
  as typing does. The video players' frames (`WebEmbed.tsx`) are sandboxed: their own
  scripts, storage, fullscreen and new windows (which go to the browser), and no way to
  lead Aleph's window anywhere.

`e2e/foreign-pages.spec.ts` holds it: a web link dropped on the sidebar, the title bar
and the quick-capture window leaves each on Aleph's page; a drop that Chromium loads
(a window with `navigateOnDragDrop` on) is refused by the main process; a link the page
follows goes to the browser and a `file:` address nowhere; and a web page loaded into a
window by the main process itself can call no channel. `app-page.test.ts` holds what
counts as Aleph's page.

## Updates

The update service (`electron/main/updates.ts`, plan `docs/plans/test-releases.md`) keeps Aleph current from the public releases repository `macedotavares/aleph-releases`.

- **One seam.** `createUpdateService` holds the states (`UpdateState` in `@aleph/shared`: off, idle, checking, available, downloading, ready, failed) and takes an `UpdaterPort`. The real port (`updater-port.ts`) is electron-updater; a fake stands in under test. The service checks 30 s after opening and every 6 hours, and a failed check tries again at the next one.
- **A build that can't update itself** is `off`: an unpackaged build, and every e2e run (`ALEPH_UPDATES=0`, set by `e2e/workspace.ts`). `ALEPH_UPDATE_STATE` (a state as JSON) starts the service in a given state, for the button's spec.
- **Update automatically** is this computer's (`preferences.updates`, on unless turned off). On: a found version downloads at once. Off: it waits as `available` for the person's Download. A downloaded build installs at the next quit as well as at Restart to update.
- **A ready build stays ready.** A later failed check changes nothing about it, and a new check is not started.
- **Never an older build** (`allowDowngrade` off): migrations are forward-only (rule 6).
- **Signing.** An everyday build (`pnpm package`, the e2e runs) is ad-hoc signed. `pnpm release` (`scripts/release.ts`) signs with the Developer ID, turns on the hardened runtime and the entitlements of `resources/entitlements.mac.plist`, notarizes, checks with `codesign`, `spctl` and `stapler`, and publishes. `pnpm release --check` lists what is missing.
- Held by `electron/main/updates.test.ts` and `e2e/update-button.spec.ts`. The download and the restart into a signed build are checked by hand on the first release.

## Names Aleph relies on (rule §12)

Moved here whole from `CLAUDE.md` on 2026-12-13 (`docs/plans/lighter-process.md`, item 6),
where the rule itself stays.

Every tag, field and value Aleph makes for a feature takes any name the
user gives it, in Tags, in Properties, on its row or in Settings, and the
feature keeps working from the moment of the rename, with no step in
between where it falls short (the user's rule, 2026-11-17,
`docs/plans/own-tags-and-fields.md`). Today that is #place and the places'
part-of field, #page and a kept page's Address, Kept, Archived at, Local
copy and Picture, and the places the lookup names.
- Aleph finds a tag or a field it relies on by its role, `:ALEPH_ROLE:` in
  its drawer (`blocks.role`, `services/own-roles.ts`; the roles are
  `OWN_TAGS` and `OWN_FIELDS` in `@aleph/shared`). Its name in the code is
  only the one it's first made with. A new one joins those lists.
- A value Aleph matches against an answer from outside (the lookup's
  "Porto") matches the node's other names too, and a rename keeps the old
  name there (a place, `relabelRename` in `labels.ts`).
- A tag replaced by another hands its role on, inside the replace's undo
  step (`setOwnTagRole`).
- `places.test.ts` and `keep-page.test.ts` rename each one and run the
  feature again: what a new feature makes joins them.

## Writing the workspace from outside

Since 2026-10-19 (`docs/plans/backlog-in-aleph.md`), a script can change the workspace through
Aleph's own services, beside a running Aleph or with none.
`packages/desktop/scripts/backlog.ts` is the one that does: it loads the folder's
files and the trash file into a throwaway index, makes its ops with the main-process
services (`createBlock`, `movePlacement`, `updateBlock`, `setBlockNote`, `addTag`,
`removeTag`, `addPropertyValue`, `setTaskState`, `deleteRendering`, and for a
new field or search node `createPropertyDefinition`, `addTagProperty`,
`setSearchQuery`, `setBlockView`, and a field's settings
`updatePropertyDefinition`), renders
them with the serializer, checks that a save of the result writes them back
unchanged, and writes the trash file, then each org file it changed, by a rename,
several behind a list. It refuses files
that changed while it ran, or ones a full render would rewrite elsewhere. A running Aleph reloads the
result (LR1), and History keeps the version before. Its ops take any block;
only its named refs are the backlog's. A field whose values are nodes takes a
value by its ref; text is refused. It is the base of an API. Its limits:
nothing in the app answers a caller, it runs from the repo, the app's undo
never reaches its changes, and a heading the user holds unsaved keeps their
text with the script's beside it as a copy. Its writes skip rule §11's approval
only because a session the user directs is the user's hand. A feature that
writes the workspace from outside (the API and MCP server Parked in the
backlog, import) starts from this path and from rule §11, and moves the ops out
of the backlog's script once a second caller needs them.
