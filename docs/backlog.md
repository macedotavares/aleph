# The backlog, as it runs

How the backlog in the workspace is written and kept, read before filing,
ticking or changing the queue. The rules are in `CLAUDE.md`; the design and
its history in `docs/plans/backlog-in-aleph.md`. Moved word for word from
`CLAUDE.md` on 2026-11-21, at the user's word.

## Where it lives, and the tool

**The backlog lives in the workspace**, under 🔘 Aleph › ✅ Tasks in
`showoff.org` (`aleph://id/9a99e57e-be58-443d-833d-34a8e7797c65`), since
2026-10-19 (`docs/plans/backlog-in-aleph.md`). The workspace folder sits in
iCloud Drive since 2026-10-21, `~/Library/Mobile
Documents/com~apple~CloudDocs/showoff/`. The user writes bugs and ideas in its
Inbox, in Aleph, and it is the only place items live. Read and change it with
`pnpm backlog` in `packages/desktop` (`scripts/backlog.ts`): `show` prints
rows with their ids, tags, fields and notes; `apply` makes a batch of changes
through Aleph's own services and writes the file once, checked; `watch`, run
under the Monitor tool through a session, prints each row that lands in the
Inbox, to be filed then. A running Aleph reloads what the tool writes (LR1).
Don't edit the file by hand.

## Items, their rows and fields

The `backlog` skill (`~/.claude/skills/backlog/`) is the routine, with the
workspace where it says `TASKS.md`: filing the Inbox, "what's next?", answers
written under their items, `[ASK FIRST]` items planned with the user, ticking,
archiving. In the workspace, an item is a row under its area in Open whose
text is the outcome sentence, tagged with its type (`#bug`, `#improvement`,
`#feature`, `#question`, `#chore`, each extending `#backlog`, which extends
`#tarefa`). Its note is the Filed line with the user's words; its children are
the labelled rows (`Claude, filing:`, `Run:`, the skill's routing line,
rewritten in place since 2026-11-19, `Your answer, <date>:`, `Claude,
<date>:`, `Status:`). `#backlog`'s fields: `Flags` (Critical, Ask first),
`Plan`, `Brings it back`, `Commit`, `App`. Through `#tarefa` it has
`iniciativa`, the item's phase: one of the six `#iniciativa` nodes under 🔘
Aleph (Phase 1 to Phase 5, and Unscheduled), each part of 🔘 Aleph by its
`projecto`; `estado`, its state (`activo` open, `em curso` while it's built,
`pausado` parked, `terminado` ticked); and `criada` and `concluída`, set by
Block created and Task done. A new item takes Phase 1 and `activo` unless it
waits for a later phase. Work starting on an item sets `em curso`.

## Parked

Parked is a row under ✅ Tasks holding the parked items (since 2026-11-16; a
search node before): parking an item sets `pausado`, gives it Unscheduled or
its phase, and moves it from its area into Parked; unparking moves it back.

## The apps

One backlog serves both apps (since 2026-10-22,
`docs/plans/backlog-in-aleph.md`, The apps): `App` names the apps an item's
work changes, Desktop, Phone or Server (`packages/api`), one or more. The area
stays what the user sees, and the phase says when. Filing sets `App` from the
user's words. The phone reads the graph and captures into today, and edits
nothing else, so typing, editing, dragging, Settings, History and the Graph
are Desktop. "Phone", "iPhone", "mobile", or a screenshot with iOS's status
bar is Phone. A change to what a row or a page shows is Desktop and Phone,
since the phone draws its rows itself (M3's row checklist); so are the
snapshot and the filing of captures. An item about the docs or the backlog
itself takes none. When the words fit both apps and nothing picks one, ask, in
one question, before filing or coding. A capture made on the phone stays on
its day until the user moves it to the Inbox. The Phone search under ✅ Tasks
lists the open items that carry Phone.

## Ticking, and Done

A shipped item is ticked right after the implementation's commit, with its
`Status:` row and the commit in `Commit`; each filing moves the items ticked
before it to Done (`aleph://id/5ac5c530-957b-4655-b05a-fae7f93f658f`), under a
new dated row at its top. Where the skill archives to `docs/archive/done.md`,
Done is the archive: it holds every finished item, the ones from that file
included (moved in on 2026-10-19), newest first.

## The queue and decision rounds

Aleph's own part: Next Up's queue is the current phase's stages from
`docs/roadmap.md`, each naming the items it takes, and "what's next?" checks
the two ledgers below alongside it. A decision round (the `backlog-decisions`
skill) asks about every item waiting on the user, starting from the Waiting on
you search (`#question`, or Ask first) and reading wider, and closes with a
checkbox row of its own at the queue's top naming the items its answers
unblocked: they go before the current stage, and the row is ticked once they
ship. Each queue row is a checkbox, ticked when its stage ships, its text
keeping the date ("25. Cmd+F names first, shipped 2026-10-20."): the
workspace's checkboxes and fields carry a state, and no emoji checkmark stands
in for one (the user's word, 2026-10-20).

## TASKS.md

`TASKS.md` at the root is a pointer; the file as it was is
`docs/archive/tasks.md`, and `docs/archive/done.md` points at Done.
