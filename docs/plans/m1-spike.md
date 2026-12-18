# M1 — The spike

Phase 2's second stage (`docs/roadmap.md`, M1), planned 2026-10-21, the
day after M2 built the desktop half. It answers what the phone half rests
on, with the author's iPhone and iCloud account: whether the snapshot
reaches the phone through iCloud Drive and how fast, whether the
snapshot's temporary file uploads too, and whether a capture written on
the phone reaches the Mac and files. The phone code it writes is the
start of the app, and M3 builds on it.

**Your answers, 2026-10-21**:

1. The author is in the Developer Program with a personal Apple ID. Xcode
   signs with that team.
2. The phone reaches the workspace through the Files picker: the author
   picks the folder once and the app keeps a bookmark to it. The app needs
   no iCloud entitlement, and the folder can sit anywhere in iCloud Drive.
   The app's own iCloud container is the fallback, if the spike finds
   that iOS never tells the app the snapshot changed.
3. The spike syncs a copy of evalspace, so its test captures never reach
   the real file. The real folder moves into iCloud Drive, V2's last step,
   once M1 shows the setup works.
4. The code stays: M1 creates `packages/mobile`.

**Found, 2026-10-21**: Xcode 27.1 is the Mac's developer folder
(`xcode-select`), with the iOS 27.0 and 27.1 simulators. Xcode 27 has no
Simulator app; its simulators show in DeviceHub. There is no signing
identity, no account in Xcode, and no iPhone paired. The snapshot's
temporary file is `.aleph/snapshot.json.<pid>.tmp`, renamed over the
snapshot about 10 ms after it is opened (`workspace-files.ts:269-272`).

## The author's steps

Only these need the author's hands, all before the phone half runs:

1. Xcode › Settings › Accounts: add the personal Apple ID.
2. The iPhone on the cable: Trust This Computer, then Settings › Privacy &
   Security › Developer Mode on, which restarts the phone.
3. At the app's first launch, pick `Aleph spike` in Files.

Claude runs the rest: the copy, the builds, the installs, the second
Aleph, the logs.

## The spike workspace

- **The copy**: `iCloud Drive/Aleph spike/`, a copy of `~/Documents/evalspace`
  (the org file, `.aleph/`, `assets/`), taken after a save settles. Every
  file there is written by a rename, so each one copies whole.
- **The desktop half is a second Aleph**: the packaged build with its own
  `--user-data-dir` and `ALEPH_BACKGROUND=1`, as the e2e harness launches
  it (`e2e/workspace.ts`), open on the copy. The author's own Aleph stays
  on evalspace. Its snapshot writes and its capture filing are M2's,
  unchanged.
- **A snapshot on demand**: a script appends a row to the copy's org file,
  the second Aleph reloads it (LR1) and writes a snapshot.
- Both go when M1 ends: the copy, and the second Aleph's data folder.

## packages/mobile

- `packages/mobile/Aleph.xcodeproj`: one app target, `Aleph`, in SwiftUI,
  Swift 6 with the main actor as the default isolation, no packages. Its
  sources are a folder-synchronized group, so a new file needs no edit to
  the project. The folder has no `package.json`: pnpm and Turborepo pass
  it by, and `pnpm build` never runs Xcode. Build products and
  `xcuserdata` are ignored.
- **Bundle id** `com.aleph.mobile`, beside the desktop's `com.aleph.desktop`.
  If another team already holds it, registration fails, and the author
  picks another before anything is registered.
- **Deployment target** iOS 26.0, checked against the author's iPhone when
  it pairs.
- **Signing**: automatic, with the author's personal team
  (`DEVELOPMENT_TEAM` in the project; a team id is no secret).
- **The files**:
  - `WorkspaceFolder.swift`: the picked folder. `.fileImporter` for a
    folder; the bookmark kept in the app's `UserDefaults`, resolved at
    launch and made again when stale; the folder's access opened
    (`startAccessingSecurityScopedResource`) for the app's life. The
    bookmark is the phone's own state, and nothing of it reaches the
    workspace.
  - `Snapshot.swift`: `Codable` structs for `GraphSnapshot`
    (`packages/shared/src/types/snapshot.ts`), by hand.
  - `SnapshotReader.swift`: reads `.aleph/snapshot.json` through
    `NSFileCoordinator`, which downloads an item iCloud holds remotely,
    and records the download, read and decode times and the size.
  - `ChangeWatch.swift`: the three ways iOS can say the snapshot changed,
    all on at once in the spike, each logging when it fires. An
    `NSFilePresenter` on `.aleph/`; an `NSMetadataQuery` in
    `NSMetadataQueryAccessibleUbiquitousExternalDocumentsScope`, the scope
    for documents outside the app's container; and a read whenever the app
    comes to the front.
  - `CaptureWriter.swift`: writes `captures/<id>.json` as a `PhoneCapture`
    (`packages/shared/src/types/capture.ts`): version 1, the phone's day
    in the Gregorian calendar, a draft whose id is a lowercase UUID (M2's
    limits), `createdAt` in milliseconds. One coordinated, atomic write,
    which makes `captures/` when it is missing.
  - `SpikeView.swift`: the debug screen, below.
- Each measurement is also one line on stdout, which
  `xcrun devicectl device process launch --console` streams to the Mac, so
  Claude reads the numbers off the Mac.

## The debug screen

Its states:

- **No folder**: a line saying what to pick, and Choose Folder. The
  picker is the system's sheet.
- **Reading**: the snapshot's download state
  (`ubiquitousItemDownloadingStatus`) and a spinner.
- **Read**: the folder's name; the snapshot's `writtenAt` and its age, its
  size, the download, read and decode times, the counts of nodes and days;
  the log of change notices, newest first, each with its mechanism and
  its lag behind `writtenAt`.
- **Captures**: Write a Test Capture. Each capture is listed as pending
  until a snapshot holds its id, then as filed, with its round trip.
- **Failed**: the folder gone, no snapshot, or a decode error, said in one
  line, with Choose Folder.

Motion: the system's own, the sheet for the picker and the logs' rows
inserted at the top. M3 names the app's motion.

## What it measures

Recorded under Measured, below, from the author's iPhone on Wi-Fi, and on
cellular for the latency:

1. **Whether `.aleph/` reaches the phone.** Files hides a folder whose
   name starts with a dot. The question is whether iCloud Drive syncs it
   to iOS at all, and whether the app can read into it by path. If it
   can't, the desktop moves the snapshot out of `.aleph/`, in M1.
2. **The snapshot's latency**: from the Mac's write (`writtenAt`) to the
   first notice on the phone and to the bytes on the phone, over ten
   writes; and which of the three notices fires, with the app in front
   and on its return from the background.
3. **The phone's cost**: the download, read and decode of 2.78 MB, and
   the app's memory once it is decoded.
4. **Whether the temporary file uploads**: `brctl monitor
   com.apple.CloudDocs` on the Mac over ten writes, and whether a `.tmp`
   ever shows in `.aleph/` on the phone. If it uploads, the desktop writes
   every `.aleph/` file's temporary file in its app data and renames it
   into the folder (`workspace-files.ts`, `workspace-settings.ts`), in
   M1. The two sit on the same volume, so the rename stays atomic; a
   workspace on another volume keeps today's way.
5. **A capture's round trip**: from the phone's write to the Mac's filing
   (History's "Captured on the phone" version and its time) to the next
   snapshot on the phone holding its id, over five captures, one of them
   written in airplane mode and sent when the phone reconnects.
6. **An evicted snapshot**: after `evictUbiquitousItem` on the phone, the
   time to read it again.

## Measured, 2026-10-21

Your answer of the same day: the four checks the app rests on ran first,
and 2, 5 and 6's longer runs (ten writes, cellular, airplane mode,
eviction) wait for Diagnostics, beside M3. From an iPhone 15 Pro on iOS
27.0, on Wi-Fi, with the spike's copy in `iCloud Drive/Aleph spike/`.

1. **`.aleph/` reaches the phone**, and the app reads into it by path.
   The snapshot stays where it is.
2. **The file presenter is the notice.** An `NSFilePresenter` on `.aleph/`
   hears each change to `snapshot.json` (and to each other file there).
   The metadata query in the external documents' scope gathers 0 items for
   a folder picked in Files, and goes. The app's own iCloud container isn't
   needed. The return to the front reads again, as a fallback.
3. **The phone's cost**: the first read of the 2.8 MB snapshot downloaded
   in 1.4 s, read in 3 ms and decoded in 78 ms; a later one, already
   brought down by the presenter's notice, downloaded in 15 ms and decoded
   in 62 ms. One file serves at this size.
4. **The temporary file never uploads.** `brctl monitor` on the Mac shows
   `snapshot.json` alone uploading (2.8 MB in about 5 s), and no `.tmp`
   reaches the phone: the rename lands about 10 ms after the temporary file
   opens, before iCloud looks. `workspace-files.ts` stays as it is.
5. **A capture's round trip: 25.0 s**, from the phone's write to the
   snapshot holding it on the phone: the Mac filed it, wrote the snapshot
   about 10 s after its save, and the phone read it 7.6 s after that. A
   capture written on the Mac into the copy's `captures/` filed, with its
   snapshot, in 14 s.

## What it hands to M3

- **The notice**: the file presenter, with a read on return to the front.
- **One file**: the snapshot stays whole for now; 78 ms to decode 2.8 MB
  leaves room before P2's 35 MB asks for shards.
- **No container**: the picked folder serves.
- **The structs stay by hand**, held to the desktop by two fixtures in
  `packages/shared/fixtures/`: `snapshot.json`, written by the desktop's
  `snapshot.test.ts` with `ALEPH_WRITE_FIXTURES=1`, which the phone's tests
  decode; and `phone-capture.json`, which the phone's encoder writes byte
  for byte and `isPhoneCapture` reads.

## As built

- **Signing** is the author's personal team (`4TF2JKYGG9`), which Xcode
  lists as a Personal Team: its profiles last 7 days, and the developer
  is trusted on the phone once. The Developer Program's team, which
  TestFlight needs, takes its place when Xcode lists it.
- **The phone needs Auto-Lock off** while Xcode mounts its developer disk
  image: a lock during the mount leaves "needs to be unlocked" until the
  cable is plugged in again.
- **Claude drives the phone from the Mac**: `xcrun devicectl device
  process launch … -- -AlephRoute <id>` opens a page (debug builds), and
  `devicectl device capture screenshot` takes it.

## Tests

- `packages/mobile/AlephTests`, in Swift Testing: a snapshot fixture,
  written by the desktop's snapshot builder from a test workspace,
  decodes; a capture encodes to the committed `capture.json` fixture.
- A test in `packages/shared` reads the same `capture.json` through
  `isPhoneCapture`, the contract's other half.
- No e2e: the round trip runs on the author's phone and account, and is
  recorded under Measured.

## Limits

- The numbers come from one iPhone, one account and one network.
- iCloud on the simulator is unreliable, so the simulator serves for
  building, with a folder On My iPhone, and every measurement is the
  phone's.
