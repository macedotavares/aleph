# A save that lands at once asks again before it writes (backlog #90)

## The bug

A save that lands at once reads the folder, renders, hashes, stages and
renames its files in one synchronous stretch, with no second look at the
folder. This is a save under the thread pool's 1 MiB, or one its caller must
have landed on return: a quit, a switch, History opening, a rename's
catch-up step. Its caller read the folder (`saveOrMerge`'s reload, the
quit's `outside()`) before the render. The stretch grows with the render: a
quit's whole render at 100,000 blocks is about 1.3 s. Another app can't
write inside one synchronous stretch of Aleph's, but it can save the file
between the caller's read and the rename. A sync service or an editor saving
at that moment does. The rename then writes Aleph's render over that save,
and the edit is lost (LR1).

A save that flies through the pool already asks at its landing
(`metOutside`), and a large save's landing asks (`saveAway`). Only this path
did not.

## The fix

The landing asks the same of a save that lands at once, once it has held the
process `askAgainMs`: whether a file it would write changed outside Aleph
since it was last written (`outsideAmong`, a look at each of those files'
size and time, read only where one moved). With one changed, it goes as a
flight's does: nothing of it lands, what it staged is removed, its edits
are the next save's, whole, and the save is armed again, so the reload in
place reads the file in by heading and merges it with what Aleph holds
before that save writes both.

Two callers must have the save landed when they return, and now take the
merge themselves:

- **A quit, or a switch** (`flush`). A quit can't wait for a reload. When the
  save it lands writes nothing because a file changed, the close takes the
  same merge it takes when it finds a file changed before the save: Aleph's
  render and the file merged by heading, the merge written, the record
  forgotten, and the next open rebuilds from the files (`mergeAtClose`,
  moved out of `flush` unchanged).
- **History opening** (`settleVersion`). The save it lands armed itself again,
  so it runs that save once more, through the reload. The version it commits
  holds both edits. A file saved outside a second time in the same moment
  leaves the version without it, and the armed save follows.

## Decisions (the plan's calls, yours to overturn)

- **Ask only after 100 ms** (`SAVE_ASK_AGAIN_MS`, `ALEPH_SAVE_ASK_AGAIN_MS`).
  The ask looks at each file the save writes, and the efficiency audit counts
  each look as a file in every gesture's budget. Every typing gesture's save
  lands at once in a few milliseconds, so an ask on all of them would raise
  every gesture's count of files by one. Under 100 ms the stretch is a
  render's few milliseconds, the same order as the ask itself. Past it, the
  long renders this item names ask: a quit's, History opening's, a large
  month's. 0 has every save ask, which the tests use.
- **The quit takes the close's merge, not a reload.** The merge is what a quit
  already does with a pending edit and a file changed. It writes both, and
  the next open rebuilds from them. A reload in place at a quit would hold
  the close for a reload and a second save.
- **The close's merge itself is left as it is.** It renders the whole folder
  and merges, then writes, with no second ask. A file saved outside in that
  stretch is written over. Asking again there means merging again, in a loop
  the close can't bound. The merge's stretch is as long as the quit's render
  was, so it is the next hole if one is found.

## Cost

Nothing for a save under 100 ms. A save past it looks once at each file it
writes, a `stat` each, after a render of 100 ms or more: a small fraction
of it. The gestures in `audit/budgets.json` save in a few milliseconds at the
sizes they measure, so no count there should move; no timing or count was
taken here, and the Mac's run of `pnpm test:budgets` after the merge
confirms it.

## States and motion

None: nothing on the screen changes.

## Tests

`electron/main/save-at-once.test.ts`, with every save asking
(`ALEPH_SAVE_ASK_AGAIN_MS=0`) and another app's save staged while Aleph's
save stages its files, the last thing it does before it writes them:

1. The debounced save: nothing of it is written, the reload takes the edit
   in, and the save after it writes both.
2. A quit: the close's merge writes both, and the next launch loads both.
3. History opening: the reload goes first, and the version listed holds
   both.
4. With the bound long, a quick save asks nothing and writes as before.

The first three fail before the fix. The third also fails with the landing's
ask alone, without `settleVersion`'s second run.
