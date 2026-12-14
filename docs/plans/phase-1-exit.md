# Phase 1's exit

Agreed 2026-12-13 at the user's word (backlog #1595). The answers: these five
tests; a million blocks stays out of the exit (test 3 at 100,000); the exit
runs beside N1 to N3, which keeps the roadmap's order; a milestone, "Phase 1
exit" (number 8). Each item's body was read before it moved, and the moves
below are made. #34 stays in test 2 with a check for the Mac (its comment of
2026-12-13).

**Amended 2026-12-14, at the author's word:** the exit no longer runs beside N1 to
N3. Server work waits until every bug fix and improvement to current
functionality is done (`docs/roadmap.md`, The plan).

## Why

Phase 1's exit is "the author's call, from daily use, after the queue"
(`docs/roadmap.md`, Phase 1). The queue is done: FX5 shipped on 2026-12-11.
Phase 1 still holds 120 open items, and the items found in daily use join it
as fast as others close. With no list, the phase has no end, and nothing
says when the roadmap may move on to N1.

This draft proposes five tests that end the phase, the open items each one
holds today, and where the other items go. The items were sorted by their
titles and labels. Each one's body is checked before it moves.

## The five tests

1. **Nothing you made is lost, changed or misplaced.** No open bug that
   loses, corrupts or misplaces a block, a value, a link or a place, on one
   computer or two.
2. **The gestures you use every day work.** No open bug in typing, moving
   rows, links, the calendar, search or opening a workspace.
3. **The budgets pass at 100,000 blocks.** The efficiency catalogue is green
   at the gate's sizes. A million blocks stays the target, measured from
   time to time; it doesn't hold the exit.
4. **The full suites pass on main.** One full unit run and one full e2e run,
   with no flaky spec left as it is.
5. **Two weeks of your daily use add nothing to tests 1 and 2.**

A new item joins the exit only if it fails test 1 or 2. Anything else is
filed as it is today and waits for after the exit.

## The items, by test

**Test 1, what you made (12):**
#70, #69, #91, #92, #104, #1512, #55, #65, #50, #96, #1323, and #1585 (a
question: after "Keep it where it is", a search on the field no longer
finds the holders).

**Test 2, the daily gestures (16):**
- Bugs: #1502, #1517, #75, #46, #1523, #86, #1501, #1357, #1497, and #34
  (check first whether EA15's opening state closed it).
- Already answered and queued in Next up: #1562, #1557, #1577, #1580,
  #1586, #1587.

**Test 3, the budgets at 100,000 blocks (5):**
#1491, #175, #167, #1505, #1292.

**Test 4, the suites (7):**
#1325 (the app has no clock a test can set), #1326, #1454, #36, #41, #47, #61.

That's 40 items, a third of the 120.

## Where the others go

| Items | Today | Proposed |
|---|---|---|
| At a million blocks: #1315 to #1321, #172, #1234, #1504, #1551, #158, #159, #163, #164, #166, #1322 | Phase 1 | Phase 1, after the exit: the scale work, done between stages |
| Features not built yet: #129, #139, #130, #131, #147, #148, #28, #45, #51, #62, #94, #106, #1516, #140, #145, #136, #1576, #1511, #1493, #60 | Phase 1 | Phase 1, after the exit; each joins when you pick it, as today |
| The phone: #1588, #127 | Phase 1 | Phase 2, with M6 |
| Device to device: #40 | Phase 1 | Phase 2: it is M8 |
| Before others use it: #56 (the copy rewrite), #44 (the motion audit), #53 (OpenFreeMap's terms), #85 and #1287 (Windows) | Phase 1 | Phase 3, with R1 |
| Tooling and upkeep: #1453, #1250, #1387, #1451, #1494, #1590, #174, #173, #1231, #1232, #1495, #58, #162, #1274 | Phase 1 | Standing work, alongside any stage |
| Smaller improvements and bugs that pass tests 1 and 2: #1589, #1233, #1226, #134, #132, #117, #116, #115, #101, #87, #81, #68, #54, #43, #42 | Phase 1 | Phase 1, after the exit |
| Parked: #1294, #1286, #1251, #135, #48, #35 | Phase 1, parked | as they are |

## How it shows

A milestone, "Phase 1 exit", holds the 40 items. Its progress bar is the
finish line. The other Phase 1 items keep their milestone. Next up takes its
rows from the exit milestone first.

`docs/roadmap.md`, Phase 1, Exit, would read: "When the Phase 1 exit
milestone is closed and two weeks of daily use have added nothing that loses
what you made or breaks a daily gesture."

## For you to decide

1. The five tests, or others.
2. Whether a million blocks leaves the exit (test 3), or stays in it. The
   exit would then add the 17 items at a million blocks.
3. Where the exit stands against N1: ahead of it, or beside it (the server's
   work in the cloud while the Mac works the exit).
4. A milestone for the exit, or a label.

Once you answer, one pass sets the milestone, moves the items and writes the
roadmap's exit line, each item's body read before it moves.
