# M4 — Capture, the phone half

Phase 2's fifth stage (`docs/roadmap.md`, M4), planned 2026-10-21 on M3's
app (`plans/m3-read.md`). The capture sheet, and each day's captures the
Mac hasn't filed, shown under it. The desktop half is M2's filer
(`plans/m2-snapshot-and-captures.md`), unchanged.

## The sheet

- **Where**: a Capture button at the foot of every screen. A capture lands
  under the day it was made, whatever the screen (roadmap, phase 2's
  Decided: the inbox is today's day node).
- **What it holds**, the desktop's quick capture's (W2, question 3): one
  row of text; its tags, typed as `#words` anywhere in it, taken out of
  the text in Org's form (`canonicalTagName`), as typing `#tag` on the
  desktop makes a tag; a note, one line; a task's box, the bullet's place
  in the sheet, tapped to make it a task.
- **Add** writes `captures/<id>.json` (`CaptureWriter`) and closes the
  sheet. Return in the text adds it too: a capture is one row. A blank
  capture can't be added. A write that fails says why under the fields and
  keeps the sheet open.
- **Mentions** wait for M5: a picker of nodes needs search. A capture can
  hold a link typed in Org's form, which the desktop reads as typed.

## Pending

- A capture is pending from its write until a snapshot holds its id: the
  files in `captures/` the phone holds, and the ones this session wrote
  (which iCloud may not have listed yet), less the ids the snapshot holds.
- Pending captures show at the end of their day's page, and on Today
  when the Mac hasn't made the day: faded, with a clock for a bullet. A
  tap does nothing. When the snapshot that holds one arrives, the filed row takes
  its place in the day's rows.
- Diagnostics counts them, and lists each filed capture's round trip.
  M1's Write a Test Capture goes.

## States

- **The sheet**: empty (Add off), typed (Add on, the tags shown as chips
  under the text as they are typed), failed (the reason in the footer).
- **A pending row**: faded, the clock; gone when filed.

## Motion

- The sheet: the system's, at half height, draggable to full.
- A pending row appears with a fade, and is replaced in place when filed,
  with the snapshot (M3: a new snapshot changes the screen without
  animation).

## Tests

- `AlephTests`: `#words` to tags, in Org's form, the text left whole
  otherwise; a capture with only a tag, only a note, only a box is not
  blank; pending is the folder's and the session's less the snapshot's.
- The round trip on the phone, recorded in `plans/m1-spike.md`.

## Limits

- No mentions picked from the graph (M5).
- A capture's day is the phone's date when it was made. A capture made
  just before midnight in another time zone lands under that day.
