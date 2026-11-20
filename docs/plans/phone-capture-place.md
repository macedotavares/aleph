# A phone capture records where it was made

**Folded into [`locations-by-position.md`](./locations-by-position.md) on 2026-11-20, as its stage 4**, at your answers of that day: a capture's spot is stored as the phone sent it, with no lookup at filing. This plan's decisions 8 to 12 and its third question fall away; its decisions 1 to 7 and 13 to 22, and its steps 1, 4, 7, 8 and 9, stand as that plan's decision 31 and stage 4 say. Your answers to its first two questions: the iPhone asks for its location at the first Capture, and the phone follows the Mac's switch.

The backlog's item (01a1e6c0-b590, #feature, App: Desktop and Phone): "A
capture made on the phone records where it was made, as a row made on the
Mac does, when Places is on." Planned 2026-11-20 by a planner on Opus at
high effort, from the code alone (the Mac was running the full e2e suite).
**Three questions for you before code** (at the end); the plan is written
for the recommended answer to each.

Found while planning, filed apart: the Mac's own quick-capture window lands
rows through the `file_capture` channel, which `MAKES_ROWS` in
`electron/main/places.ts` leaves out, so rows made in that window record no
place today.

## 1. Goal and non-goals

**Goal.** A capture made on the iPhone while the Mac's Settings › Places is
on gets `:MADE_AT: [[id:<place>]]` once the Mac files it: the place a row
typed on the Mac at that spot would get (`placeAround` first, then the
lookup, the chosen precision, named and quiet places, the places' tag and
field found by role, rule 12), with the same file lines, page line and
bullet tooltip. The phone reads its location with Core Location only while
the app is open and the snapshot says Places is on, and asks iOS for
permission only from the capture sheet.

**Non-goals.** The Mac's quick-capture window recording a place (filed
apart). A Places screen or switch on the phone. A "Made in" line on the
phone's node page. Trying again later to name a capture whose lookup failed
(question 3). Any change to LOAD_VERSION, the migrations or the org format.

## 2. Decisions

1. **The capture file stays at version 1; a new optional top-level key
   `location` holds the reading.** `docs/formats/snapshot-and-captures.md`
   (Versions): a field a reader may ignore doesn't raise the version, and
   `isPhoneCapture` refuses any other version, so raising it would leave
   every new capture unfiled on a Mac still on the older build.
2. **`isPhoneCapture` stays as it is.** An older desktop files a new capture
   with no place; a new one files an old capture with no place.
3. **The shape:** `location: { lat, lon, accuracy, at }`: degrees (WGS 84)
   to 6 decimals, accuracy in whole metres, `at` in ms since the epoch when
   Core Location took the reading. Top level beside `day`.
4. **A reading counts only within 10 minutes of the capture.** One shared
   constant, `READING_MAX_AGE_MS = 10 * 60_000` in
   `packages/shared/src/types/capture.ts`, replacing `places.ts`'
   `STALE_MS`. The phone drops an older reading; the desktop checks again
   (`|draft.createdAt - location.at| <= READING_MAX_AGE_MS`), and a
   malformed or stale location files the capture with no place.
5. **The snapshot gains `places?: true`**, written while the computer that
   writes the files has Places on; the same computer files the captures
   (`role.writing`), so flag and filing agree.
6. **The snapshot is written again when the switch changes**
   (`Places.set` → a callback → `session.placesSwitched()` →
   `snapshots.saved()`).
7. **The snapshot's extra keys go through one helper, `withExtras`, on every
   write path, `flush` included** (today `flush` drops `siteIcons`).
8. **The desktop decides at filing time with its own switch and precision.**
   The phone sends raw coordinates; the Mac stores only the place's `:GEO:`.
9. **The place is found before filing and made inside the filing's write.**
   `placeFor` splits into `placePlan` (async lookups, no writes) and
   `placeMade` (sync, in the transaction); `fileCapture` calls `placeMade`
   inside its own, so the row, its `:MADE_AT:` and new places are one
   History version ("Captured on the phone: N blocks").
10. **A pass files in batches, cut after each capture whose plan makes new
    places**, so later captures from a new spot find it with no second
    lookup. A new chain costs about 4.4 s of lookups.
11. **Each OpenStreetMap request gives up after 10 s**
    (`AbortSignal.timeout(10_000)` on both `net.fetch` calls); Mac rows gain
    the same limit.
12. **A failed lookup files the capture with no place, logged**, as a Mac
    row does today.
13. **The phone asks iOS the first time the capture sheet opens while the
    snapshot says Places is on; never at launch** (question 1).
14. **The phone follows the Mac's switch**; iOS's Settings › Aleph ›
    Location is the phone's own off (question 2).
15. **How the phone reads:** `kCLLocationAccuracyNearestTenMeters`;
    updating while the sheet is open; one `requestLocation()` at
    foreground if already allowed and Places is on; readings with negative
    accuracy or invalid coordinates dropped; with Precise Location off
    (`.reducedAccuracy`) no location is sent.
16. **Add never waits for a reading** (rows feel instant); a capture added
    before the first reading carries none.
17. **No mark on a pending capture, no new motion.** The permission box is
    iOS's own.
18. **The purpose string:** "Aleph records where each capture is made. Your
    Mac turns this on and off in Settings › Places."
19. **Diagnostics gains "Where captures are made"**: "The Mac" (Records it
    / Doesn't record it), "This iPhone" (Allowed / Not asked yet / Not
    allowed / Approximate only), "Last reading" ("{n} min ago, within {m}
    metres" / "None").
20. **DEBUG launch arguments** for the simulator check: `-AlephRoute
    diagnostics`, `-AlephCapture YES`, `-AlephCaptureAdd <text>`.
21. **The activity log records nothing new** (the filing is no IPC call).
22. **Rule 11:** filing the phone's captures and naming their places is the
    user's own upkeep; turning Places on is the yes to OpenStreetMap.

## 3. Steps

Paths from the repo root; a worktree when another agent builds
(docs/testing.md).

1. **The shared contract.** `capture.ts`: `READING_MAX_AGE_MS`,
   `CaptureLocation`, `location?` on `PhoneCapture`, `isCaptureLocation`
   (finite numbers, lat in [-90, 90], lon in [-180, 180], accuracy ≥ 0),
   `captureLocation(c)` (well formed and fresh, else null); `isPhoneCapture`
   untouched. `snapshot.ts`: `places?: true`. `snapshot-format.ts`:
   `snapshotProblems` and `captureProblems` check the new keys. New fixture
   `packages/shared/fixtures/phone-capture-location.json` (a version-1
   capture of 2026-10-20 with `location: { accuracy: 20, at: 1760950140000,
   lat: 38.7486, lon: -9.1452 }`, `createdAt` 1760950200000, keys sorted, a
   trailing newline). `capture.test.ts`: the fixture passes
   `isPhoneCapture`; `captureLocation` cases (no key, out of range, exactly
   10 min kept, 10 min + 1 ms dropped). Check: the shared test and
   typecheck.
2. **Places.** `services/places.ts`: `PlacePlan`, `placePlan` (no writes),
   `placeMade` (`{ have }` checked against the trash, `{ make }` the
   current transaction body), `placeFor` = `placeMade(await placePlan())`.
   `places.ts`: `READING_MAX_AGE_MS`, the 10 s timeouts, `CapturePlaces {
   on(); plan(ctx, location) }`, `Places` with a `switched` callback.
   `places.test.ts`: `placePlan` makes nothing (one lookup); `placeMade`
   gives the Alvalade, Lisboa, Portugal chain; a trashed `{ have }` gives
   null; after renaming the places' tag and field, a filed capture's place
   carries the renamed tag (rule 12).
3. **The filer.** `quick-capture.ts`: `isCaptureFiled` exported (was
   `isTaken`); `CaptureLanding.place?`; `fileCapture` computes `madeAt` with
   `placeMade` before `createBlock` and stamps after `origin = 'phone'`.
   `quick-capture.test.ts`: a plan files with `made_at` and the chain; a
   taken id makes no place; no plan leaves `made_at` null.
4. **The snapshot carries `places`.** `snapshot-builds.ts`
   (`SnapshotExtras { siteIcons; places }` through every write path and the
   thread's message), `snapshot.ts` (`withExtras`, the session's
   `places()`, the writer's `extras()` at both builds and in `flush`),
   `snapshot-worker.ts`. `snapshot.test.ts`: written with `places: true`
   when on, absent when off, `flush` keeps both keys; the thread path the
   same.
5. **The intake.** `phone-captures.ts`: `PlanCapturePlace`; `pass()` plans
   each fresh located capture in order (logged and null on a throw), files
   in batches cut after a plan that makes places; `fileAll` passes the
   plan.
6. **Wiring.** `workspace-session.ts`: a 15th parameter `capturePlaces?`,
   `planCapturePlace` (null when stopped, stale, not writing, or filed),
   the writer's `places`, `placesSwitched()`. `index.ts`: `new
   Places(preferences, () => session?.placesSwitched())`, passed in.
   `phone-captures.test.ts` cases: a fresh location stamps the row and makes
   Alvalade; no location, a stale one, or Places off: no stamp, no lookup;
   two captures 30 m apart: one lookup, one place; a rejecting plan files
   with no place; a filed capture seen again asks nothing. The session's
   snapshot follows `placesSwitched()` within 10 s.
7. **E2E.** `today()` and `deliver()` move to `e2e/workspace.ts`.
   `where-made.spec.ts`: Places on, the snapshot says so, a located
   capture's row gets `:MADE_AT:` and its page reads "Made in Alvalade";
   Places off, the next capture has none.
8. **The phone.** `CaptureWriter.swift` (`readingMaxAge`, `CaptureLocation`
   with `of(lat:lon:accuracy:taken:now:)` rounding as the file carries it,
   `location` on `PhoneCapture`), `Snapshot.swift` (`places: Bool?`), a new
   `LocationReader.swift` (`@Observable`, `CLLocationManagerDelegate`;
   `sheetOpened`, `sheetClosed`, `foreground`, `location(placesOn:at:)`;
   nonisolated delegate methods hopping to the main actor),
   `CaptureSheet.swift`, `RootView.swift` (the reader in the environment,
   foreground, the DEBUG arguments), `DiagnosticsView.swift`, the purpose
   string in `project.pbxproj` (Debug and Release), `ContractTests.swift`
   (the located fixture, no key when nil, both fixtures decode, the
   snapshot's `places`), `CaptureTests.swift` (10 min kept, 601 s dropped,
   invalid dropped, rounding).
9. **Docs in the same commit:** `snapshot-and-captures.md` (the two keys,
   the 10-minute rule, both versions stay 1), `where-made.md` (the phone's
   captures, as built), `spec.md` ("Where it was made"), `copy-audit.md`
   (the iOS prompt's string).
10. Commit; never push; the main session ticks, packages and installs.

## 4. Verification

- `cd packages/shared && pnpm exec vitest run src/types/capture.test.ts && pnpm typecheck`.
- `cd packages/desktop && pnpm typecheck`; `pnpm test:guarded
  electron/main/phone-captures.test.ts electron/main/services/places.test.ts
  electron/main/services/quick-capture.test.ts
  electron/main/org-sync/snapshot.test.ts
  electron/main/org-sync/snapshot-format.test.ts
  electron/main/history/session-history.test.ts
  electron/main/live-reload.test.ts`.
- The phone's tests in the simulator (docs/testing.md, The phone): N up by 7.
- E2E on a scratch build: `where-made.spec.ts` and `phone-capture.spec.ts`.
- The simulator check: a copy of the snapshot with `places: true`
  (`jq '. + {places: true}'`), `xcrun simctl privacy <udid> reset location
  com.aleph.mobile`, `xcrun simctl location <udid> set 38.7486,-9.1452`;
  `-AlephCapture YES` shows iOS's box with the purpose string; granted,
  `-AlephCaptureAdd "Simulator capture"` writes a capture whose `location`
  is 38.7486, -9.1452; Diagnostics reads "Records it", "Allowed", a recent
  reading; without `places`, no box and no `location` key.

## 5. Risks and stop conditions

Stop if `isPhoneCapture` would have to change; if the Swift fixture test
fails only on how numbers are written (report the encoder's output); if
Electron's `net.fetch` refuses `signal`; if splitting `placeFor` changes
any existing `places.test.ts` or `where-made.spec.ts` result; if a test
outside the item fails; if the simulator app can't write into its folder.
Never write to the workspace folder, package into `release/`, quit the
user's Aleph, install on the iPhone, or run the full suites.

Limits to record in `where-made.md`: a capture added before the phone's
first reading carries no place; approximate location sends none; a lookup
that fails or takes over 10 s leaves the capture with no place (a new place
costs about 4.4 s); the coordinates sit in iCloud Drive inside the capture
file until the Mac files it.

## 6. Questions for you

**1. When the iPhone first asks to read where it is.** iOS shows its
one-time box, "Allow Aleph to use your location?", once; only the moment
differs. You turn on Settings › Places on the MacBook Air on Monday, and on
Tuesday open Aleph on the tram.

| | A. At the first Capture (recommended) | B. At launch |
|---|---|---|
| What you see | Nothing until you tap Capture; then iOS asks, you allow, and type | iOS asks the moment the app opens |
| The first capture | Usually carries its place (the phone finds itself in 1 to 3 s, quicker than a line is typed); added within a second or two of allowing, it has none | Surely carries its place |
| Cost | A few lines; same either way | Same; a box dismissed at launch is undone only in the iPhone's Settings |

Recommended: A, since the question comes while its reason is on screen.

**2. Whether the phone has its own switch.**

| | A. Follow the Mac (recommended) | B. A switch on the phone |
|---|---|---|
| What you see | The phone records while the Mac that files has Places on; to stop the phone alone, Aleph's Location set to Never in the iPhone's Settings | A settings screen on the phone, which doesn't exist yet |
| Cost | None | A new screen to design, word, store and test |

A named place set to record nothing (Casa) already covers both devices.
Recommended: A.

**3. When the Mac can't name a capture's place at filing** (OpenStreetMap
down or slower than 10 s, at a spot you've never been).

| | A. File with no place (recommended now) | B. Keep the location and try later |
|---|---|---|
| What you see | The capture at once, or after at most 10 s, with no place | The capture with no place, named when the lookup answers |
| Cost | Nothing new; what a Mac row does today | A waiting list beside the index, retried every 5 s; a new path that can lose a place if the list is lost; it would serve Mac rows too |

Captures reach the Mac through iCloud, which needs the internet, so only an
OpenStreetMap outage at that moment loses a place. Recommended: A now, and
B as its own item for Mac rows and captures together if places go missing.
