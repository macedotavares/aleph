# Locations by position

The backlog's item 01a1f93a-4af4 (Map, #improvement, App: Desktop and Phone): "A note keeps the spot where it was made, and a place is an area that gathers the notes made inside it, as a day gathers the notes dated on it; a place shows its Coordinates, Reach and Name as fields Aleph sets." Planned 2026-11-20 from your decision round of the same day, from the code and from measures taken on this Mac. Its five questions were answered the same day (Your answers, at the end), and the plan is written for those answers.

Paths are from the repo root, `/Users/migueltavares/Documents/claude/aleph`.

## What this reverses

- `docs/plans/where-made.md` (2026-11-04, built 2026-11-16): a note linked to a place and held no coordinates (`:MADE_AT: [[id:…]]`, `blocks.made_at`). A note now holds its own spot, and the index finds its location.
- `docs/plans/map-section.md` (2026-11-17): every pin was a place. Notes holding a spot that no location contains now draw on the Map too.
- `docs/plans/phone-capture-place.md` (2026-11-20, planned, unbuilt): its filing needed the lookup to answer. The capture's spot is now stored as sent, and the phone becomes stage 4 here. Its decisions 8 to 12 and its third question fall away.
- The design sketch this plan started from kept `blocks.made_at` as a derived column. Measured below, that breaks; the derived location lives in a table of its own.

## Read and measured

**The workspace** (read only): five locations under your tag `lugar` (Casa 150 m, Trabalho 150 m, Aleixo 1 km, Porto 10 km, Portugal 500 km; Aleixo, Porto and Portugal all stand on Casa's point, 41.1557, -8.6475). 23 rows carry `:MADE_AT:`: 8 at Casa, 15 at Trabalho; 22 in `library/2026-11.org`, 1 in `calendar/2026-11.org`. One computer in `.aleph/devices/`. This Mac's precision is Address.

**SQLite**: better-sqlite3 13.0.3 bundles SQLite 3.53.4 with R*Tree, Geopoly, FTS5 and the math functions compiled in (`pragma compile_options`, run under Node).

**Emacs** (`emacs --batch -Q`, Emacs 31.1, Org 9.8.7):

| Form | What Org does |
|---|---|
| `:LAT: 41.1527` and `:LON: -8.6094` | compares them as numbers: `+LAT>=41.1+LAT<=41.2+LON>=-8.7+LON<=-8.5` finds the heading |
| `:MADE_AT: geo:41.1527,-8.6094;u=12` | reads it as text; finds it by a pattern on that text (`SPOT={geo:41\.15}` matched in the probe); no numeric compare |
| `[[geo:41.1527,-8.6094]]` | no `geo:` link type exists; the brackets read as a search inside the file |
| `:GEO:` in an iCalendar export | `ox-icalendar.el` knows `LOCATION` and has no `GEO` |

**The sketch, on the real schema** (a scratch index, 100,000 rows, the session's change-set and writer triggers on): rewriting `blocks.made_at` took 988 ms, named 100,000 blocks to the windows and 100,000 blocks to the writer, logged 100,000 pin changes, and the drain took another 961 ms. The gesture budget is 250 ms.

**The design below, at size** (a scratch index holding the spots table alone, 4,441 nested locations, 40% of the notes at one address):

| Measure | 100,000 notes | 1,000,000 notes |
|---|---|---|
| A load's whole fill: every spot resolved and written | 0.22 to 0.24 s | 3.7 to 4.7 s |
| The resolver built from the locations | 2 ms | 2 to 4 ms |
| One note's write: spot resolved, stored, count moved | | 0.07 to 0.11 ms |
| Made here, its first 50 rows | under 0.1 ms | 0.1 ms |
| Made here, 50 rows from the 200,000th | | 5 to 7 ms |
| A location of 402,289 notes trashed, or brought back, its notes visited in the order of the location index | | 1.2 to 2.0 s in all, in steps of 2,000 notes: 5 to 10 ms a step on average, the longest 20 to 45 ms |
| The same notes visited in the order of their coordinates | 0.3 to 0.6 s (41,140 notes) | 30 to 62 s, the longest step 1.3 to 2.1 s |
| One location's count read again from its index | 1 ms | 10 ms |

A screen frame is 16 ms; a delay feels slow from about 100 ms. Found on the way: better-sqlite3 refuses a write while a statement on the same connection still iterates, so each step reads its page whole before writing.

## 1. Goal and non-goals

**Goal.** A note's file line holds the spot it was made at, exact, as the device read it. A location is an area, a centre and a reach. The index finds, for every spot, the smallest live location that contains it, and keeps that answer current as notes are written and as locations are added, resized, trashed and restored. Everything that showed "Made in" before reads that answer: the page's line, the bullet's tooltip, Made here, the Map's counts, the search clause, the Library's orphan rule, the phone's snapshot. A location's page shows Coordinates, Reach and Name as fields Aleph sets, Reach editable. A spot the lookup couldn't name is asked about later. A phone capture carries its spot.

**Non-goals.**
- A Location field type (a venue picked on a map). Room is left for it (decision 24).
- Dragging a pin to move a location. Coordinates stay locked.
- A search "within N km of a point" (01a1a7a0-447e-79). What this unlocks is in section 6.
- The Location rename of labels and of Settings › Places (`docs/plans/copy-rewrite.md`'s label pass). Strings this plan writes or rewrites use "location".
- Renaming code that says `place` (`places.ts`, `place_pins`, `MapPin`). New code says `location`.
- A "Made in" line on the phone's node page, a Locations screen on the phone.
- Any code that reads the old `:MADE_AT: [[id:…]]` link. Your files are converted once by a script from the scratchpad.
- A location's reach read from the lookup's own outline of the area.

## 2. Decisions

**The file**

1. **A note's spot is one drawer line, `:MADE_AT: geo:41.1527,-8.6094;u=12`**: an RFC 5870 address, latitude and longitude in degrees to 6 decimals with trailing zeros dropped, `u` the reading's accuracy in whole metres, left out when unknown. It sits where `:MADE_AT:` sits today, after `:CHANGED_BY:` (`packages/org/src/serialize.ts`, the block's drawer). Reason: one line a note, a web standard, and the accuracy kept (answer 1).
2. **The key stays `MADE_AT`.** It is reserved already, so no property of yours changes its key.
3. **The index keeps the line as written** (`blocks.spot TEXT`). A value that reads as no spot (something typed in Emacs) is kept, written back as it was, and gathered by no location. Reason: nothing typed in the file is lost.
4. **A location gains two keys, after `:QUIET:`**: `:GEO_NAME:` (what the lookup calls it) and `:GEO_GRAIN:` (`address`, `neighbourhood`, `city` or `country`, on a location the lookup's grains made; none on a location of yours). Both written only when set. `:GEO:`, `:RADIUS:` and `:QUIET:` stay as they are.
5. **Why `:GEO_GRAIN:`**: today the code tells a location of yours from the lookup's by its radius (`GRAIN_RADII` in `services/places.ts`: 50, 1,000, 10,000 and 500,000 m). An editable Reach breaks that test, so the grain is written down.
6. **`LOAD_VERSION` rises from 26 to 27** (`org-sync/load-version.ts`), and the corpus gains the new lines.

**The rule**

7. **A note's location is the smallest live location whose circle contains its spot.** Among equal reaches, the nearest centre; among equal distances, the lowest id. One function decides it everywhere: `LocationIndex.resolve` in `services/locations.ts`, with `metersBetween` moved to `@aleph/shared` (`geo.ts`). SQL never computes a distance, so a whole fill and a step give the same answer bit for bit.
8. **Live** means out of the Trash, with coordinates that read and a reach. Quiet locations count: quiet governs what new notes record (answer 4).
9. **A reading inside any quiet location records no spot** (`quietAround` in `services/places.ts`). Today only the smallest location around a reading was asked. Reason: quiet is the way to keep a spot out, so it wins over a location inside it.
10. **A note in the Trash, or a block that is itself a location, counts in no location** (`spots.counts`).

**The index**

11. **The derived answer lives in a table of its own, `spots`**, never in `blocks`. Reason: every write to `blocks` names its block to the windows, the writer and the document (measured above). `blocks.made_at` is dropped.
12. **Plain tables, no R*Tree.** An R*Tree's hidden tables depend on the order of the writes, so a kept index would differ from a rebuilt one. The steps below read by the location index alone.
13. **Persistent triggers log, a settle applies**, as the pins do (`settlePins`): migration v42's triggers write `location_changes`; `settleLocations` runs before every read of a note's location and before each change set. A load rests the triggers and fills whole.
14. **A change to a location's area re-sorts by owner, in steps.** The spots whose answer can change are the location's own, the spots of every location at least as wide whose box meets its box, and the spots with no location. Each such owner is queued in `owners_behind`; a step visits up to 2,000 of an owner's spots in the order of `idx_spots_location` and resolves each afresh. A settle takes one step. The session takes the rest once the gesture has answered, 12 ms at a time. Reason: 1.2 to 2.0 s for 400,000 notes against 30 to 62 s by coordinates.
15. **`owners_behind` is in the index**, so a quit or a crash resumes at the next open. The files hold no derived answer, so the writer, History, the idle check and the document wait for nothing.
16. **The pins' tables keep their shape with one change**: `place_notes` holds the notes that name a location (`how` 2) and no made rows; `place_pins.made` is counted from `spots`. Reason: a million made rows copied into `place_notes` were written twice at every re-sort.

**Windows and searches**

17. **A re-sort names no note.** A row's fact is its spot (`RowFacts.spot`), which a re-sort never changes; its tooltip asks the main process for the location around that spot (`get_made_in_spots`) and asks again when a change set says areas changed (`ChangeSet.areas`). The locations whose counts moved go out in `pins`, as today, and join `refs` so the Library's orphans follow.
18. **The search clause "made at X" reads `spots`** and still follows the part-of chain (`relationSql` in `services/search.ts`). A kept search holding it runs whole once writing pauses after `areas` (`pastChanged` in `services/search-kept.ts`); a filtered list holding it is let go (`ListFilters.take`).

**The lookup**

19. **The spot is stored in the gesture, with no lookup.** The lookup is asked after, only when no location of yours and no location of the chosen grain contains the spot (`placeAround`, now read from `locations`).
20. **A location the lookup makes takes a reach wide enough for the spot that made it**: its grain's reach, or the distance from its centre to that spot plus 50 m when that is longer. When the lookup names a location you have for a spot outside its circle, nothing of that location changes: the note reads the next circle out, and from stage 3 its cell is marked as asked (decision 21). Aleph never changes a Reach by itself; it is yours to widen (answer 2).
21. **A cell the lookup has answered for, and that still needs asking, is marked, and asked once.** After an answer, a spot that still tests "ask" (the lookup names nothing at that grain there: a house with no street in OpenStreetMap, the open sea, or a location you have whose circle the spot sits outside) leaves a row in `lookups_asked (cell, precision, asked_at)`, migration v43, stage 3. A cell is the spot's coordinates rounded to the grain's size: 3 decimals at Address (about 110 m), 2 at Neighbourhood (about 1.1 km), 1 at City (about 11 km). The mark is keyed by the precision too, since "no street here" says nothing about the neighbourhood. The gesture's own lookup and the catch-up both skip a marked cell, so a row typed at such a house makes no request, where today each gesture makes one. A failed request leaves no mark. The marks are this computer's memory of what OpenStreetMap said: they live in the index, are written to no file and reach no other device, and a rebuild carries them as it carries image widths (`LocalState.asked`, read by `readLocalState`, written by `buildIndex` and `carryLocalState` in `open-workspace.ts`). They are lost only when an index is made with no old one to read (a new computer, app data wiped); the re-ask is then bounded by the cells that still test "ask", each asked once. Until stage 3 the gesture asks as it does today.
22. **The catch-up asks about every spot the gesture's own test would ask about** (`Places.catchUp` in `electron/main/places.ts`, stage 3): a spot that no location of yours and no location of the chosen grain contains (`placeAround` answering `'ask'`), in an unmarked cell. That covers a spot with no location and a spot held only by a wider circle, the tram captures inside Porto among them.
    - **Where it runs**: on the computer that writes the files (`role.writing`), while the switch is on. Turning the switch on is the yes (rule 11); the helper text says so.
    - **How it finds them with no scan of `spots`**: by owner, through `idx_spots_location`, newest first, every age. The owners that can hold a candidate are the spots with no location (`''`) and every location whose grain differs from the chosen one. A location whose whole circle sits inside a location of yours or of the chosen grain is left out (the distance between the centres plus its reach is at most the other's reach). Each visited spot is tested in memory against the `LocationIndex`, and its cell against the marks.
    - **A tick**: one page of up to 2,000 spots from the pass's cursor, ending at the first spot to ask. That spot goes to `locationFor`, through `nominatimTurn` (one request every 1.1 s; a new chain of locations costs up to four). A tick that asked arms the next at once; a tick that found none arms it 100 ms later.
    - **What a tick costs**: the probe visited 101,000 spots with nothing to change in 57 ms, about 0.6 µs a spot, so a page of 2,000 is 1 to 3 ms, inside a 16 ms frame. A pass over 100,000 spots that all sit in marked or settled cells is 50 ticks, about 5 s of wall time and no request; over a million, 500 ticks and about 50 s.
    - **How it ends**: a pass that asked at least once is followed by another, since an answer's re-sort moves spots between owners. A pass that asked nothing ends it. It starts again at a session's open, at the switch turned on, at a change of How finely, when this computer takes the writing role, and when a gesture's own lookup fails.
    - **A failed request** waits 60 s, doubling to 15 minutes, the cursor held; the first answer returns it to one request every 1.1 s.
23. **A change of How finely reaches back over the notes you made before** (answer 5). The catch-up's test reads the chosen grain, so a finer choice makes every past spot it would ask about a candidate: one request every 1.1 s, a cell at a time, each answer making the locations it names. 300 past spots are about 6 minutes; 3,000, about an hour; they run behind your work and stop with the switch. A coarser choice asks nothing, since the wider locations exist already, and the finer ones made before stay until you delete them. How finely's helper text says what a finer choice does (stage 3, step 5).

**Fields and later**

24. **Room for a Location field type**: the `geo:` reader and writer and the resolver take coordinates and know nothing of notes (`@aleph/shared` `geo.ts`, `LocationIndex`). A later field type writes a value's line as a `geo:` address, as a Date value writes a stamp, and resolves it the same way. Org's `:LOCATION:` stays free for it.
25. **Coordinates, Reach and Name are three fields found by role** (`location-coordinates`, `location-reach`, `location-name` in `OWN_FIELDS`), each set by a system variable of the same name (`system-variables.ts`), bound to the locations' tag when Aleph makes a location. The variables are Aleph's own: `liveVariablesFor` leaves them out, so no other field's settings offer them.
26. **These three are made new, never adopted by name** (`ownField`, a `fresh` mark on the role). Reason: `ownField` gives a role to an existing field of the same first name, and a field of yours called Name would be taken.
27. **Reach is typed in metres or kilometres** ("150", "150 m", "1.5 km"), shown as "150 m" under 1,000 m and "1.5 km" from there, from 10 m to 5,000 km (`@aleph/shared` `reach.ts`). One undo step.
28. **A location of yours is one with no grain.** Settings' list of your locations (`namedPlaces`) reads that. Today it lists everything under 1 km, the lookup's street addresses among them.

**The Map and the phone**

29. **Notes with no location draw as loose spots**, grouped by coordinates to 3 decimals, to 2 when that gives past 5,000 marks, then 1, then 0 (`looseSpots` in `services/place-pins.ts`). They join the pins' grouping as members (answer 3).
30. **The snapshot's `madeAt` keeps its meaning**: the location's id, read from `spots`. The phone's Made here needs no change.
31. **The phone's capture keeps phone-capture-place's contract** (its decisions 1 to 7 and 13 to 22): `location: { lat, lon, accuracy, at }` at version 1, the 10-minute rule, the snapshot's `places`, the iPhone asking at the first Capture, the phone following the Mac's switch. The Mac stores that spot in the filing's own write.

**Your files**

32. **One script, from the scratchpad, run once with Aleph quit and a backup**, on the path of `packages/desktop/scripts/backlog.ts`. It is never committed.
33. **The centres of Portugal, Porto and Aleixo (01a1ec4c-d1e0) ride in the same script**, as its second step. Reason: areas now decide "Made in", and three areas centred on Casa's doorstep gather the wrong notes; the files, the quit and the backup are the same.

## 3. Steps

Four stages, one commit each, the item ticked after the last. A worktree when another agent builds (`docs/testing.md`). Read `docs/architecture-audit.md` before stage 2, `docs/design-system.md` before stages 2 and 3, `docs/efficiency-audit.md` before stage 1, `docs/voice-and-words.md` before any string.

Sizes at Claude Code's pace: stage 1, a day and a half to two days; the conversion of your files, one to two hours with you; stage 2, half a day to a day; stage 3, about a day and a half; stage 4, about a day.

### Stage 1. The spot, the areas, and everything that reads them

**1.1 Shared types** (`packages/shared/src`).
- New `geo.ts`: `Spot { lat, lon, accuracy? }`; `parseSpot(text): Spot | null` (accepts `geo:lat,lon`, an altitude and any parameters, reads `u`; latitude in [-90, 90], longitude in [-180, 180]); `formatSpot(spot): string` (decision 1); `parsePoint("lat,lon")`; `metersBetween` (moved from `services/places.ts`, unchanged); `boxAround(lat, lon, metres)` (a longitude span of the whole world when the box would cross ±180 or the cosine falls under 0.01). `geo.test.ts`: each form both ways, out of range, a round trip, the box at the poles and at 180.
- `types/block.ts`: `RowFacts.madeAt` becomes `spot?: string`.
- `types/map.ts` and the change set's type: `ChangeSet.areas?: true`.
- `types/search.ts`: `readsMadeAt(filter): boolean`, beside `keptByRetest`.
- Check: `pnpm typecheck` in `packages/shared` fails only where `madeAt` was read.

**1.2 The format** (`packages/org/src`).
- `types.ts`: `OrgBlock.madeAt` keeps its name, its comment now "the spot, as written"; add `placeName: string | null`, `grain: string | null`; `RESERVED_KEYS` gains `GEO_NAME` and `GEO_GRAIN` after `QUIET`.
- `parse.ts`: two arms after `:QUIET:`; `fragment.ts`'s `plainOrgBlock` gains the two fields.
- `serialize-types.ts`: `places` map's value becomes `{ madeAt, geo, radius, quiet, name, grain }`.
- `serialize.ts`: `:MADE_AT: ${place.madeAt}` (the text as kept, no brackets added), then `:GEO:`, `:RADIUS:`, `:QUIET:`, `:GEO_NAME:`, `:GEO_GRAIN:`.
- Tests in `packages/org`: each key read and written only when set; a `:MADE_AT:` holding other text kept as written; `leaf.test.ts`: a field named "Geo name" takes a `slug@id` key.

**1.3 Migration v42** (`packages/desktop/electron/main/db/migrations/v42.ts`, added to `index.ts`).
- `ALTER TABLE blocks ADD COLUMN spot TEXT`, `place_name TEXT`, `geo_grain TEXT`.
- Drop `pin_changes_block_insert`, `pin_changes_block_delete`, `pin_changes_made_at`, `pin_changes_trash_delete` and `idx_blocks_made_at`; then `ALTER TABLE blocks DROP COLUMN made_at`; make the three triggers again without `made_at`.
- `CREATE TABLE locations (id TEXT PRIMARY KEY, lat REAL NOT NULL, lon REAL NOT NULL, reach INTEGER NOT NULL, grain TEXT, quiet INTEGER NOT NULL) WITHOUT ROWID`.
- `CREATE TABLE spots (block_id TEXT PRIMARY KEY, lat REAL NOT NULL, lon REAL NOT NULL, created_at INTEGER NOT NULL, counts INTEGER NOT NULL, location_id TEXT) WITHOUT ROWID` and `CREATE INDEX idx_spots_location ON spots(location_id, counts, created_at DESC, block_id)`.
- `CREATE TABLE location_changes (block_id TEXT NOT NULL, area INTEGER NOT NULL)` and `CREATE TABLE owners_behind (owner TEXT PRIMARY KEY, at INTEGER, id TEXT) WITHOUT ROWID` (owner `''` for the spots with no location; `at` and `id` the cursor).
- Triggers `location_changes_*`: on `blocks`, an insert or delete logs `(id, 0)` when it has a spot and `(id, 1)` when it has `geo`; an update of `spot`, or of `created_at` on a block with a spot, logs `(id, 0)`; an update of `geo`, `radius`, `place_quiet` or `geo_grain` that changes one logs `(id, 1)`, and `(id, 0)` too when `geo` came or went on a block with a spot. On `trash`, an insert or delete logs `(block_id, 0)` when the block has a spot and `(block_id, 1)` when it has `geo`.
- `DELETE FROM place_notes WHERE how = 1; UPDATE place_notes SET how = 2 WHERE how = 3; UPDATE place_pins SET made = 0, notes = named; DELETE FROM place_pins WHERE notes = 0`.
- It fills nothing else: `LOAD_VERSION` 27 rebuilds every index.
- Check: `db/index.test.ts` opens a baseline index and reaches the new version.

**1.4 The derived state** (new `electron/main/services/locations.ts`, with `locations.test.ts`).
- `class LocationIndex`: built from `locations`. Locations up to 2 km of reach in a grid of 0.02 degree cells, each in the cells its box covers; wider ones in a list sorted by reach then id. `resolve(lat, lon): string | null` by decision 7: the cell's locations first, the wide list only when the cell gave none.
- `locationIndex(db)`: one per connection, built again after any write to `locations`.
- `settleLocations(db): { pins: Set<string>; areas: boolean }`, a no-op on a read-only connection, in one transaction:
  1. Read and empty `location_changes`.
  2. For each id logged with `area = 1`: its row in `locations` against what `blocks` and `trash` say now. Where they differ: write or delete the row; queue the owners of decision 14 into `owners_behind` (a queued owner's cursor is cleared); `areas = true`. A change of `quiet` or `grain` alone queues nothing.
  3. For each id logged with `area = 0`: write or delete its `spots` row from `blocks.spot` (`parseSpot`), `created_at`, and `counts` (decision 10); `location_id` from `resolve` while it counts, null otherwise; the move goes through `applyMoves`.
  4. One `stepAreas(db, 2000)`.
  5. Answers the locations whose counts moved, with those the session's steps moved since the last answer.
- `stepAreas(db, visits): boolean` (whether owners remain): the first row of `owners_behind`; one page, read whole with `.all()`, of `SELECT block_id, lat, lon, created_at FROM spots WHERE location_id IS ? AND counts = 1 AND (created_at < @at OR (created_at = @at AND block_id > @id)) ORDER BY created_at DESC, block_id LIMIT ?`; each resolved; the changed ones through `applyMoves`; the cursor moved on, or the row deleted when the page came short. `EXPLAIN QUERY PLAN` must show a search of `idx_spots_location` with no temporary sort.
- `applyMoves(db, moves)`: writes `spots.location_id`, and moves `place_pins` by the rule in 1.5; answers the locations touched.
- `fillLocations(db)` and `restLocationTriggers(db)`, for a load: `locations` from `blocks`, then every spot resolved by pages of 20,000 by `block_id`, `owners_behind` and the log emptied.
- `settleLocationsWhole(db)`: settle, then `stepAreas` until none remain; for tests and for a close that has the time.
- `locations.test.ts`: the rule (smallest, nearest among equals, lowest id; quiet counts; trashed and reach-less left out; the pole and the 180 line); after each write of a random walk (a spot stamped, a location made, moved by a file's reload, resized, trashed, restored, a note trashed and restored, a note redated), the kept tables settled whole equal a brute-force resolve of every spot against every location; a re-sort past 2,000 spots leaves `owners_behind` non-empty after one settle and empty after the steps, a reopened connection finishing it; `wholeScans` shows no scan of `spots` in a step.

**1.5 The pins** (`services/place-pins.ts`, `place-pins.test.ts`).
- `pairsSql` loses its made branch. The counts, as the test's from-scratch read states them: `made` = spots with `location_id` the location and `counts = 1`; `named` = its rows in `place_notes`; `notes` = `made + named`, less the notes that both name it and are gathered by it; a row only while `notes > 0`.
- `settlePins` calls `settleLocations` first and joins its `pins`. `settleNote` and `move` keep the named side and read `spots` for the overlap; `settlePlace` counts `made` from `spots`.
- `madeHerePlacements` reads `spots` by `idx_spots_location`; `madeHereCount` reads `place_pins.made`.
- `place-pins.test.ts`: its walk gains a location resized and a location trashed with notes inside a wider one.

**1.6 Load, save, document** (`electron/main`).
- `org-sync/load.ts`: the insert's columns (`spot` as written, `place_name`, `geo_grain`; `madeAtId` goes); `restLocationTriggers` beside `restPinTriggers`, `fillLocations` before `fillPins`.
- `org-sync/serialize-data.ts`: the row type, the `SELECT`, and `d.places.set` with the six facts.
- `org-sync/load-version.ts`: 27. `org-sync/corpus/workspace/library/2026-09.org`: the `:MADE_AT:` line becomes `geo:38.7372,-9.1431;u=20`, and its location gains `:GEO_NAME:` and `:GEO_GRAIN: neighbourhood`. `load-version.test.ts`: the new digest and a line for version 27.
- `org-sync/test-support.ts`: the digest gains `locations` and `spots`, settled whole.
- `services/take-away.ts`: `KEPT_FROM` gains `locations`, `spots`, `location_changes`, `owners_behind`.
- `document/reader.ts`: in `OWN`, `['spot', 'spot']` takes the place of `made_at`, and `['place_name', 'placeName']`, `['geo_grain', 'grain']` follow `quiet`; the `SELECT` in `block()`. `document/triggers.ts`: the same three names in `changed(...)`.
- `test-support/writer-workspace.ts`: three cases (a spot stamped on new rows; a location made with a name and a grain; a Reach changed), so `org-writer.test.ts`, `change-sets.test.ts` and `document.test.ts` hold them. `reload.test.ts`'s random edits gain a `:MADE_AT:` line added, changed and removed. `kept-index.test.ts`: a case with a location trashed while notes sit inside it.

**1.7 The services that read it.**
- `services/places.ts`: `places()` reads `locations` joined to `blocks` for the name; `placeAround` answers `'quiet' | 'settled' | 'ask'` by decisions 9 and 19; `rowsMadeSince` tests `b.spot IS NULL`; `stampMadeAt` becomes `stampSpot(ctx, ids, spot)`; `placeFor` becomes `locationFor`, which makes the chain as today, writes `geo_grain` and `place_name` on what it makes, sizes a new location by decision 20; `placeFound` matches `place_name` too; `addWorldPlace` and `namePlaceHere` write the grain and the name by decision 28; `namedPlaces` reads `grain IS NULL`; `madeIn(ctx, id)` reads `spots.location_id`; `placeChains` becomes `madeInSpots(ctx, spots: string[]): Record<string, { id; name } | null>`.
- `electron/main/places.ts`: `after()` stamps in the same tick (`quietAround`, then `stampSpot`), then, when `placeAround` says `'ask'`, awaits `locationFor`, asking as it does today until stage 3. `READING_MAX_AGE_MS` stays where it is until stage 4.
- `services/row-facts.ts`: `batchOriginFacts` reads `spot`. `row-facts.test.ts` follows.
- `services/library-filing.ts`: `madeThere` iterates `SELECT block_id FROM spots WHERE location_id = ? AND counts = 1`.
- `services/search.ts`: the clause becomes `EXISTS (SELECT 1 FROM spots sp WHERE sp.block_id = b.id AND sp.counts = 1 AND (sp.location_id = ? OR sp.location_id IN (…the part-of chain…)))`; its candidates `SELECT block_id AS id FROM spots WHERE location_id IS NOT NULL`.
- `services/search-kept.ts`: `PastReads.areas`; `pastChanged` true when it is set and the change set carries `areas`. `services/list-filter.ts`: a kept filter whose query `readsMadeAt` is let go on `areas`. Their walks (`search-kept.test.ts`, `list-filter.test.ts`) gain a made-at query and a location resized.
- `change-sets.ts`: the two `refs` names on `made_at` and the trashed rows' `made_at` lookup go; `drain` takes `{ pins, areas }` from `settlePins`, adds `pins` to `refs`, and sets `areas`. `change-sets.test.ts`: a re-sort names its locations and no note.
- `org-sync/snapshot.ts`: `madeAtOf` from `spots` where `counts = 1` and `location_id` is set.
- `ipc/registry.ts`: `get_place_chains` becomes `get_made_in_spots`. `services/activity-channels.ts` follows.
- `workspace-session.ts`: `armAreas()`, armed by `noteWrite` when `owners_behind` holds a row: a timer that runs `stepAreas` for 12 ms, re-arms after 4 ms while owners remain, and calls `notifyGraphChanged()` every 200 ms and at the end. It runs on every computer, since each derives its own.

**1.8 The window** (`packages/desktop/src`).
- `lib/place-lines.ts`: keyed by the spot's text; `getMadeInSpots`; a line read again when the topic `made-in` moves, or `block:<location id>` as today.
- `lib/land-changes.ts`: `areas` notifies `made-in`. `land-changes.test.ts` follows.
- `components/OutlineItem.tsx`: `usePlaceLine(item.facts?.spot)`. `components/Outliner.tsx`: the page's line reads again on `made-in`.
- `components/settings/PlacesSection.tsx`, with `docs/copy-audit.md`: the switch's helper becomes "Each new node keeps the spot where it was made. Its page and its bullet’s tooltip name the location around it."; the group's note becomes "Aleph records where a note was made. Later edits leave it as it was. Turned on, your location goes to OpenStreetMap, which names the location around it, and {system} asks once whether Aleph may read it."; a location's row reads "Notes made here keep no spot." or "Notes made here are gathered by it."

**1.9 E2E** (`e2e/where-made.spec.ts`, `e2e/map.spec.ts`, `e2e/search-criteria.spec.ts`), with the emulated location and the stand-in lookup they use today:
- a row made with the lookup failing keeps its `:MADE_AT: geo:` line and gains its location once the lookup answers for a later row there;
- a location trashed: the rows inside read "Made in" the next one out; restored: they read it again;
- a location named where you stand gathers rows written there before it existed;
- the Map's counts and Made here follow each; the place clause finds a re-sorted row.

**1.10 Docs, same commit**: `docs/spec.md` ("Where it was made", and the places' paragraph); a line at the top of `docs/plans/where-made.md` and `docs/plans/map-section.md` naming what this plan reverses; `docs/efficiency-audit.md` (1.11); CLAUDE.md's write path gains the paragraph for the kept locations (`services/locations.ts`, v42's triggers, `locations.test.ts`), through the main session, since CLAUDE.md is yours.

**1.11 The efficiency ledger** (`audit/gestures.spec.ts`, `scripts/grow-workspace.ts`): `grow-workspace` gains `--spots`, which gives every grown row a `:MADE_AT:` line over ten points, 40% at one, with a location on each. `pnpm efficiency` measures, at the four sizes: a row made with the switch on; the location holding the most notes trashed, then restored, with the longest step and the time until `owners_behind` empties; that location's page opened; the Map opened.

**After stage 1, with the script run (section 3.5), you see**: the same "Made in Casa" on your 23 rows, the same Map. Trash Casa and its 8 notes read "Made in Aleixo"; restore it and they read "Made in Casa". A location you name today gathers notes written there last week.

### Stage 2. Coordinates, Reach and Name

1. `packages/shared/src/types/own-roles.ts`: the three roles, `Coordinates` and `Name` of type `free`, `Reach` of type `number`, each `fresh: true`. `services/own-roles.ts`: `ownField` makes a `fresh` role's field new.
2. `packages/shared/src/system-variables.ts`: `coordinates`, `reach`, `location-name`, each `live: true`, `copies: false`, `own: true`; `liveVariablesFor` and `defaultVariablesFor` leave `own` ones out; `SystemVariableContext` gains `geo`, `radius`, `placeName`; `resolveSystemVariable` answers a text for these three ("41.15566, -8.64745", `reachLabel`, the name), null when the block has none. New `reach.ts`: `parseReach`, `reachLabel` (decision 27). Tests: `system-variables.test.ts`, `reach.test.ts`.
3. `services/blocks.ts`: `liveVariable` accepts an own variable on the field carrying its role; `getBlock` and `getChildren` bring `geo`, `radius` and `placeName` on a block that has them.
4. `services/places.ts`: `locationFields(ctx)`, on `partOfField`'s pattern: the three fields found or made, their `set_by` set, each bound to the locations' tag; called wherever a location is made. `setLocationReach(ctx, id, metres)`: checks the block is a live location and the range, writes `blocks.radius` and `updated_at`, `requestOrgSync`. `ipc/registry.ts`: `set_location_reach`; `activity-channels.ts`.
5. `src/components/PropertyField.tsx`: `SystemFieldValue` draws a text value for the three; for `reach`, the row's content is an input in the row's own type (states below), still through `BlockRowShell` with the inert bullet. `src/services/history`: a step `setReach { id, before, after }` in `types.ts`, `history-store.ts`, `recorded-data-service.ts`, `touched.ts`. `src/components/PropertySettingsRows.tsx`: a field carrying one of the three roles shows "Set by · Aleph", fixed.
6. Tests: `places.test.ts` (the three fields made once and bound; each renamed, and the tag, then a location made: no second field, rule 12; a field of yours named "Name" left alone; `setLocationReach` re-sorting notes between Casa and Aleixo; a refused reach; a location the lookup names for a spot outside its circle keeping its Reach). `e2e/field-defaults.spec.ts`: the three rows on a location's page; Coordinates and Name refuse a click; Reach typed "300" then Enter writes `:RADIUS: 300`, Made here's count moves, Undo restores both; with `e2e/ink.ts`, Reach's digits and its bullet within 0.75 px of a sibling value's, light and dark.
7. Docs: `docs/plans/system-variables.md` (the three), `docs/plans/own-tags-and-fields.md` (the roles, `fresh`), `docs/design-system.md` (the editable value Aleph sets), `docs/copy-audit.md`, `docs/spec.md`, CLAUDE.md rule 12's list through the main session.

**After stage 2 you see**: on Casa's page, Coordinates "41.15566, -8.64745", Reach "150 m", Name empty; on Porto's, Name "Porto". Type 300 in Casa's Reach and the notes written between 150 and 300 metres from it move from Aleixo's Made here to Casa's.

### Stage 3. Spots with no location: the Map and the catch-up

1. `packages/shared/src/types/map.ts`: `MapPin.loose?: true` (its id `spot:<lat>,<lon>`, its `made` and `notes` the count); `ChangeSet.spots?: true`.
2. `services/place-pins.ts`: `looseSpots(ctx): MapPin[]` (decision 29), each at the mean of its notes' coordinates; `settleLocations` reports when a spot with no location came or went, and `drain` sets `spots`. `ipc/registry.ts`: `map_spots`. `place-pins.test.ts`: the groups against a from-scratch read; past 5,000 marks the coarser grid.
3. **The catch-up and its marks.**
   - `db/migrations/v43.ts`: `CREATE TABLE lookups_asked (cell TEXT NOT NULL, precision TEXT NOT NULL, asked_at INTEGER NOT NULL, PRIMARY KEY (cell, precision)) WITHOUT ROWID`. No raise of `LOAD_VERSION`: a load fills nothing of it.
   - `open-workspace.ts`: `LocalState.asked?: Array<{ cell; precision; asked_at }>`, read by a `readAskedIfAny` on the pattern of `readLayoutIfAny`; `buildIndex` writes it before the load; `carryLocalState` replaces the new index's rows with the old one's. `services/take-away.ts`: `ELSEWHERE` gains `lookups_asked`. `org-sync/test-support.ts`: the digest gains its rows, so `kept-index.test.ts` holds the carry.
   - `packages/shared/src/geo.ts`: `lookupCell(spot, precision): string` (decision 21's rounding), with its cases in `geo.test.ts`.
   - `services/places.ts`: `markAsked(ctx, cell, precision)`, `isAsked(ctx, cell, precision)`, and `candidateOwners(ctx, precision): string[]` (decision 22: `''` first, then the locations by id, the enclosed ones left out). `LocationIndex` gains `settled(lat, lon, precision): boolean`, the test `placeAround` makes.
   - `electron/main/places.ts`: `after()` skips a marked cell; after `locationFor` answers, a spot that still tests `'ask'` is marked; a request that fails starts the catch-up's wait. `Places.catchUp(getCtx, writing)`: the pass, its cursor (owner, `created_at`, `block_id`) held in memory, the page read whole with `.all()` before anything is written, the timers of decision 22. The session starts it at open and when it takes the writing role, and stops it at close; `set()` starts it at the switch on and at a change of precision, and stops it at the switch off.
   - `ipc/index.ts`: `aleph:name_place_at` (a name, a point), which makes a location of yours of 150 m there, under the neighbourhood the lookup names when it answers.
4. `src/hooks/useMapPins.ts`: reads `map_spots` beside the pins, again on `spots`. `src/lib/map/clusters.ts`: a loose member's footprint; `clusters.test.ts`. `src/components/map/MapPins.tsx` and `map.css`: the loose mark. New `src/components/map/SpotHere.tsx`, on `PlacesHere`'s pattern.
5. Copy (`docs/copy-audit.md`): the tooltip "1 note with no location yet" / "{n} notes with no location yet"; the popover "1 note made here has no location yet." / "{n} notes made here have no location yet."; the button "Name this location…", its field's placeholder "Home", its button "Name it"; Settings' group note gains "A spot OpenStreetMap couldn’t name at the time is asked about later."; How finely's helper becomes "Neighbourhood is about a kilometre; address about fifty metres; city about ten. A finer choice also names the notes you made before, about a spot a second."
6. **Tests.**
   - `places.test.ts`, with a stand-in lookup that counts its requests and a stand-in clock:
     - three spots inside Porto's circle with the lookup failing keep their spots and read Porto; with the lookup answering, the catch-up asks once for each cell, makes each street's location, and the three read their streets;
     - a spot is asked whatever its age: one with no location, and one a wider location holds;
     - a cell where the lookup names nothing at the grain is asked once and marked; a second pass, a second session on the same index, and a row typed there make no request;
     - the same cell at another precision is asked again, once;
     - a location whose circle sits inside one of yours is skipped as an owner, its spots never read;
     - a failure waits 60 s, then 120 s, up to 15 minutes, and the first answer resumes at one request every 1.1 s;
     - a pass that asked is followed by another; a pass that asked nothing ends, and no timer stays armed;
     - a change of precision to a finer grain starts a pass that asks about the older spots a wider location holds; to a coarser one, a pass that asks nothing; the switch off stops a pass midway;
     - no request on a computer that isn't writing;
     - a tick reads at most 2,000 spots, and `wholeScans` shows no scan of `spots`.
   - `kept-index.test.ts`: an index with marks, rebuilt through `buildIndex` with its `readLocalState`, holds the same marks.
   - `db/index.test.ts`: a baseline index reaches v43.
   - `e2e/map.spec.ts`: rows made with the lookup failing, where no location holds them, draw one loose mark with their count; Name this location… turns it into a pin holding them; with the lookup answering, the mark goes and a pin's count rises; the count centred in its ring within 0.75 px (`e2e/ink.ts`), both themes.
   - `e2e/where-made.spec.ts`: a row made inside an existing city's circle with the lookup failing reads "Made in" the city, and reads "Made in" its street after the lookup answers, with no further row written.
7. `pnpm efficiency`, with the stand-in lookup (`ALEPH_PLACES_URL`) and `grow-workspace --spots --unnamed 0.2`, which leaves a fifth of the spots held by their city alone: the catch-up's longest and mean tick, the wall time of a pass that asks nothing, and a row typed while a pass runs, at the four sizes. Target: every tick inside 16 ms, the row's gesture inside 250 ms as without the pass. Also the Map opened with 10,000 spots with no location. Docs: `docs/design-system.md` (the loose mark), `docs/plans/map-section.md`, `docs/spec.md`.

**After stage 3 you see**: three captures typed on the tram near Trindade with OpenStreetMap out of reach read "Made in Porto", the circle around them. Once it answers, about a second a spot later, each reads "Made in" its street. Notes written where no circle holds them, on a train abroad, show on the Map as a ring with "3" until then. Choose a finer How finely, and the notes you made before take finer locations over the next minutes.

### Stage 4. The phone's capture

Phone-capture-place's steps 1, 4, 7, 8 and 9 as written there, with these changes:
1. `packages/shared/src/types/capture.ts`: as its step 1; `READING_MAX_AGE_MS` moves here from `electron/main/places.ts`.
2. `services/quick-capture.ts`: `CaptureLanding.spot?: Spot`; `fileCapture` writes `blocks.spot` with `formatSpot` inside its transaction, after `origin = 'phone'`. `phone-captures.ts`: `fileAll` passes `captureLocation(c)` when the switch is on and `quietAround` finds no quiet location; after the pass, `Places.ask` for each new spot. No plan, no batches cut by lookup.
3. `workspace-session.ts` and `index.ts`: the session's `places()` for the snapshot's flag, `placesSwitched()`; `Places` takes its `switched` callback.
4. `org-sync/snapshot.ts`, `snapshot-builds.ts`, `snapshot-worker.ts`: `withExtras` and `places?: true`, as its step 4. A location's node gains its three fields' values as text in `fields`, read by the roles, so the phone's page shows them with no change to the phone's drawing.
5. The phone (`packages/mobile`): its step 8 unchanged (`CaptureWriter.swift`, `Snapshot.swift`, `LocationReader.swift`, `CaptureSheet.swift`, `RootView.swift`, `DiagnosticsView.swift`, the purpose string, `ContractTests.swift`, `CaptureTests.swift`).
6. Tests: `phone-captures.test.ts` (a fresh location stores the spot with no lookup; none, a stale one, the switch off, or a point inside a quiet location: no spot; a lookup that fails leaves the spot, and the catch-up names it); `quick-capture.test.ts`; `snapshot.test.ts` (the flag on every write path; a location's three fields); `e2e/where-made.spec.ts` (a located capture's row holds `:MADE_AT: geo:` and its page reads "Made in Alvalade").
7. Docs: `docs/formats/snapshot-and-captures.md` (`location`, `places`, `madeAt`, both versions stay 1), `docs/plans/phone-capture-place.md` marked folded into this plan, `docs/spec.md`, `docs/copy-audit.md`.

**After stage 4 you see**: a capture typed on the tram near Trindade lands on the Mac with its spot, 41.1527, -8.6094, and reads "Made in" its street once OpenStreetMap names it, or "Made in Porto" until then.

### 3.5 Your files, once (the main session, with you, after stage 1 is built and before the new build opens the workspace)

A script in the scratchpad, on `scripts/backlog.ts`'s path (`readFiles`, a throwaway index, the services, `render`, the check that a save of the result writes it back unchanged, `writeOrgFiles` by rename):
1. Quit Aleph. Copy the workspace folder to the scratchpad.
2. Read the raw files: each `:MADE_AT: [[id:X]]` and its block. Load with the new build's loader, which keeps those lines as written.
3. For each of the 23: `spot = geo:<X's :GEO:>;u=<X's :RADIUS:>` (Casa's rows `geo:41.15566,-8.64745;u=150`, Trabalho's `geo:41.14541,-8.54223;u=150`). The `u` says what is known: somewhere within that location.
4. Portugal, Porto, Aleixo: `:GEO_GRAIN:` `country`, `city`, `neighbourhood`, and `:GEO_NAME:` their titles. Casa and Trabalho take neither.
5. With `--centres`: for those three, the lookup's own centre (the request `lookupCentre` makes, at zoom 3, 10 and 16), printed old and new with the distance moved. A centre is refused when it would change the location of any of the 23 spots.
6. `--dry-run` prints every line it would change. Expect 23 `:MADE_AT:` lines, 6 to 9 lines on three locations, in `library/2026-11.org` and `calendar/2026-11.org`.
7. Write. Open the new build. Check: a Casa row's page reads "Made in Casa"; the Map shows Casa 8 and Trabalho 15, plus the notes that name them; `grep -c '^:MADE_AT: geo:'` over the folder gives 23 and `grep -c '^:MADE_AT: \[\['` gives 0.
8. After stage 2 is built, the same path calls `locationFields` once, so your five show the three fields before Aleph makes its next location.

## States and motion

| Piece | State | What shows | Motion |
|---|---|---|---|
| "Made in" on a page and in a bullet's tooltip | a spot inside a location | "Made in Casa", the location a link | none: it lands with the row's first write |
| | a spot no location contains | nothing | none |
| | its location changed by a re-sort | the new name | none: the words change in place |
| Made here on a location's page | a re-sort running | its rows and count as far as the steps got, about five updates a second | rows arrive and leave as any list's rows do |
| Coordinates, Name | resting | bullet and value in the muted ink, as Block created draws | none |
| | hover, click | the default cursor; nothing happens | none |
| | no value (Casa's Name) | the row with an empty value | none |
| Reach | resting | bullet and "150 m" in the text's ink | none |
| | hover | the text cursor | none |
| | focused | the number alone ("150"), selected, the caret in it | none: the text changes in place |
| | Enter, or a click elsewhere | "300 m"; counts follow as they land | none |
| | Escape | the value as it was | none |
| | text that is no distance, or outside 10 m to 5,000 km | the value as it was, and a toast: "Reach is a distance from 10 m to 5,000 km." | the toast's own |
| A loose spot on the Map | one note | a hollow dot, 10 px, the accent's ring on the surface | grows and fades in at `quick`, as a pin does |
| | several | a ring with their count, a pin's size | the same |
| | under the pointer | its tooltip | instant, at the tooltip's delay |
| | clicked | `SpotHere` under it: the count's sentence and Name this location… | arrives on `aleph-pop` at `base`, leaves at `quick` |
| | naming | the field and Name it | the popover's content changes in place |
| | named, or named by the catch-up | the ring gone, a pin in its place | a cross-fade at `quick`, as a place added |
| | grouped with pins by a zoom | one group, its number their sum | the travel spring, as pins |
| The catch-up | running, waiting, done | nothing of its own; pins and "Made in" lines change as answers land | none |
| Reduced motion | every state | the same states | no growth, no glide, no cross-fade |

The iPhone's permission box is iOS's own. The phone gains no mark and no motion.

## 4. Verification

Say how long each run takes before starting it (`docs/testing.md`).

**Stage 1**
- `cd packages/shared && pnpm exec vitest run src/geo.test.ts && pnpm typecheck`: pass.
- `cd packages/org && pnpm exec vitest run`: pass, the new key cases among them.
- `cd packages/desktop && pnpm typecheck`: clean.
- `pnpm test:guarded electron/main/services/locations.test.ts electron/main/services/place-pins.test.ts electron/main/services/places.test.ts electron/main/services/row-facts.test.ts electron/main/services/search-kept.test.ts electron/main/services/list-filter.test.ts electron/main/change-sets.test.ts electron/main/org-sync/org-writer.test.ts electron/main/org-sync/kept-index.test.ts electron/main/org-sync/reload.test.ts electron/main/org-sync/load-version.test.ts electron/main/document/document.test.ts electron/main/document/devices.test.ts electron/main/db/index.test.ts src/lib/land-changes.test.ts`: pass. `load-version.test.ts` fails before the raise to 27 and passes after.
- A scratch build, then `e2e/where-made.spec.ts`, `e2e/map.spec.ts`, `e2e/search-criteria.spec.ts`, `--workers=1`: pass.
- `pnpm efficiency` on workspaces grown with `--spots`: a row made with the switch on stays inside 250 ms at every size; the largest location's trash and restore answer inside 250 ms, their steps stay under 50 ms each, and the whole re-sort of 400,000 notes ends inside about 2 s.

**Stage 2**: the shared tests (`system-variables.test.ts`, `reach.test.ts`); `pnpm test:guarded electron/main/services/places.test.ts electron/main/services/field-defaults.test.ts electron/main/org-sync/org-writer.test.ts`; `e2e/field-defaults.spec.ts` and `e2e/where-made.spec.ts`: pass, the ink checks within 0.75 px in both themes.

**Stage 3**: `pnpm test:guarded electron/main/services/places.test.ts electron/main/services/place-pins.test.ts src/lib/map/clusters.test.ts`; `e2e/map.spec.ts`: pass.

**Stage 4**: phone-capture-place's section 4, with `phone-captures.test.ts` expecting a spot and no lookup at filing; the phone's tests in the simulator, the count up by 7; the simulator check as written there.

**At the item's end**: ask before the full unit suite (`pnpm test:guarded --full`, about 25 to 40 s). The main session rebuilds your Aleph and installs on the iPhone.

## 5. Risks and stop conditions

Stop and report when:
- `ALTER TABLE blocks DROP COLUMN made_at` fails. Report what still names the column; never edit v37.
- `document.test.ts` or `devices.test.ts` fails on a record that still holds `madeAt`, or the applier doesn't write `spot`, `place_name` or `geo_grain` from a record. The plan assumes the applier writes every key of `OWN`.
- `kept-index.test.ts` finds a kept index and a rebuild apart in `spots` or `locations` after `settleLocationsWhole`. That means two code paths decide containment; find the second.
- A step's query plan shows a scan or a temporary sort, or a step takes past 50 ms at 100,000 notes.
- `statement-scans.test.ts` fails on the made-at clause's re-test.
- Any change would give `blocks` a column that a re-sort writes.
- A test outside the item fails. Check it against the last commit in a scratch worktree first (`docs/testing.md`).
- An existing `places.test.ts` or `where-made.spec.ts` case changes its result for a reason section 2 doesn't name.
- In stage 4, any stop condition of phone-capture-place's section 5.
- A catch-up tick's query plan shows a scan of `spots`, or a tick passes 16 ms at 100,000 notes.

Risks to hold in mind:
- **Order of the conversion.** A build from before stage 1 reads `:MADE_AT: geo:…` as no place and `:GEO_NAME:` as a property of yours. Every computer that opens the workspace takes the new build first. Today that is one computer.
- **History.** A version from before the conversion, restored, brings back `:MADE_AT: [[id:…]]` lines. They are kept as written and gather nothing.
- **Circles stand in for real areas.** Portugal is a 500 km circle around a point; it covers part of Spain and misses Madeira. The smallest containing circle wins, so a note in Madrid reads "Made in Spain" once Spain exists. Aleph never widens a circle by itself (decision 20); a Reach is yours to change.
- **A re-sort in flight.** For about 2 s at 400,000 notes, a tooltip or a count can show the answer from before. Each step's change set corrects it.
- **Duplicates across computers.** Two computers that each make "Aleixo" for the same spot leave two. The catch-up runs on the writing computer alone to keep that rare; the row gesture's own lookup has the risk it has today.
- **OpenStreetMap's policy.** One request every 1.1 s, a generic client name, and a cell that needs no second answer marked so it is asked once (decision 21).
- **Marks lost with the index.** A new computer, or app data wiped, asks again about each cell that still tests "ask", once: at 1.1 s a cell, 1,000 such cells are about 18 minutes of background requests. A rebuild on the same computer carries the marks.
- **A cell is coarser than a point.** At Address a mark covers about 110 m. A spot 80 m from a house the lookup named no street for is skipped with it. The next location made around it, by a row written there or by Name this location…, gathers it.
- **A finer How finely, chosen by a slip.** It sends every past spot to OpenStreetMap and makes a location for each street it names, and no Undo covers it (answer 5). The helper text says what a finer choice does; turning the switch off stops the pass, and the locations made stay until deleted.
- Never write to the workspace folder outside the script of 3.5, package into `release/`, quit your Aleph, install on the iPhone, or run a full suite unasked.

## 6. What it unlocks

- **"Within N km of a point"** (01a1a7a0-447e-79): every note's coordinates are in `spots` as numbers. The clause needs one index on `(lat, lon)` (a box of 101,000 notes read in 55 ms in the probe), a clause kind, and a re-test of one distance a block, since a note's spot never changes. Run whole with no index, it reads every spot: about half a second at a million, on the search thread.
- **The Location field type**: decision 24.
- **Dragging a pin**: a write to `:GEO:` is already an area change that re-sorts.
- **Reaches from the lookup's outline** of a neighbourhood or a city, in place of the fixed ones.
- **A filter of the Map by a search's results**: the spots are a table a query can join.

## Your answers, 2026-11-20

The plan's five questions, as you answered them in the decision round, each with the option left.

1. **How a note's spot is written in your files**: one line, `:MADE_AT: geo:41.1527,-8.6094;u=12`, a web standard for a spot with how exact the reading was. Org 9.8.7 reads it as text and finds notes by how that text starts; it compares no numbers. Left: `:LAT:` and `:LON:`, which Org compares as numbers, at two or three lines a note.
2. **When OpenStreetMap names a location you have for a spot outside its circle**: nothing of that location changes, and the note reads the next circle out ("Made in Porto"), coarser and true. Taken as by Claude and said to you with the other questions, since you made Reach yours to edit. Left: Aleph widening the location's Reach by itself.
3. **A click on a ring of notes with no location**: a small card, "3 notes made here have no location yet." and Name this location…, which makes a location of yours there that holds them. Left: the same card listing the notes, a day more for a list with no node behind it.
4. **Notes already inside a location you turn quiet**: they stay as they are, their spots in your files, as the switch works today. Left: removing their spots, which a slip of the switch couldn't take back after a quit.
5. **What changing How finely does to notes you wrote before**: old notes follow. A finer choice sends each past spot to OpenStreetMap, one every 1.1 s, and the notes take the finer locations it names. Left, and recommended: the change applying to notes made from then on.
