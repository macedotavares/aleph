# EA13 — Devices in sync

The efficiency refactor's eleventh stage
([`efficiency-refactor.md`](./efficiency-refactor.md), EA13). Begun
2026-10-25 from EA7's measure of the buckets
([`ea7-the-crdt-measured.md`](./ea7-the-crdt-measured.md), The buckets,
measured), and planned in full when its turn comes, after EA12's folder of
org files, which it projects to.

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

Found by EA7, each to be designed in:

1. **Its own record of what changed.** EA6's change sets name what the
   windows show: a word typed into a node that 585 rows hold as a value
   named all 585 holders. The document keeps such a value by the node's id,
   so its write path records only what it keeps, by triggers of its own.
2. **Every handle let go once used.** A container's handle holds its whole
   document in WASM until it goes, and WASM's memory never shrinks.
3. **The CRDT work after the gesture's answer.** The index answers the
   window first; a cold bucket's 1 to 4 ms then never holds a key back. A
   worker, if the budgets ask for one.
4. **Another device's day in 1 s.** Folded, it takes 1.06 s at 4,096
   buckets in one thread; split over workers, its 0.8 s of loads and imports
   is to be measured.
5. **Calendar blocks two devices make apart.** A day made on two devices
   before they meet is two days with one date, unless a year's, month's and
   day's ids come from their dates.

## Decide first, when it's planned

- **The bucket count**: 4,096 recommended, with its cost to a smaller
  workspace (showoff becomes 4,096 buckets of one or two blocks, 5.0 MB where
  one document is 3.2 MB, and a new device's first read takes 0.4 s).
- **The files**: how 4,096 buckets travel through the folder (a file each,
  or packs), beside EA12's layout and its iCloud measurements, and what each
  device keeps in app data.
- **Each device's log**: its file in the folder, how often it is folded,
  and when the folded state becomes the snapshot a new device starts from.
- **Labels**: a row's text carries its links' labels as the file writes
  them, so a node's rename rewrites every row that links it, each in its own
  bucket. Kept in the document, or derived when the files are written.
- **A new device**: every bucket read takes 10 to 16.5 s at a million, in
  WASM and on the Mac's native core, and 16.7 s on the iPhone 15 Pro at a
  peak of 12.5 MB; the phone's store is M6's.
