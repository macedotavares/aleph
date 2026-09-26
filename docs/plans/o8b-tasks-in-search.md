# O8b — Tasks in search nodes

A follow-on to O8, as O2b followed O2: the user asked, the day O8 shipped,
to make tasks findable through search nodes (2026-09-26).

**Status: shipped 2026-09-26.** The three questions were answered the same
day, each with the recommended option. What the build changed is under
"Built" at the end.

## What it is

A search node can ask for tasks: every task, the open ones, or the done
ones, alone or with the criteria it already has. "Open tasks under
Project X" is the Node criterion (descendant of X) and the new Task
criterion together; "open tasks tagged #errand" is Tag and Task. Results
are rows like any others, so each shows its checkbox and can be ticked
from the list.

## Design

### The query

One new filter kind, beside `tag`, `property`, `relation`, `text` and
`time`:

```ts
| { kind: 'task'; state: 'any' | 'todo' | 'done' }
```

Written in the node's `:QUERY:` like the others, readable in the file:
`{"kind":"task","state":"todo"}`. The existing Not toggle covers the rest:

- Not + any: plain rows.
- Not + open: plain or done rows.
- Not + done: plain or open rows.

Shared type first, in `packages/shared/src/types/search.ts`.

The main process compiles it in `services/search.ts`: `b.task_state IS NOT
NULL`, `= 'todo'`, `= 'done'`. No new index: the column is on `blocks`,
which every search already reads.

### The clause row

A fifth "+ Task" button beside "+ Tag", "+ Property", "+ Node", "+ Text"
and "+ Date". Its row reads "Task is [any · open · done]", on the select
the Date row uses, with the Not toggle every row has. `ClauseDraft` gains
the kind; `clauseToFilter` / `filterToClause` convert it. No new visual
primitive.

### Results that change under you

Ticking a result in an "open tasks" list makes it stop matching. Today a
search refreshes when its own config changes or the whole graph is
bumped, so a ticked row stays in the list, struck through, until the view
reloads (Q2).

### Done on a date (Q3)

Finding what was done this week needs to know when a task was ticked,
which nothing records yet. Org has a line for it, written right under the
heading of a finished task:

```
*** DONE Call the plumber
CLOSED: [2026-09-26 Sat 14:05]
```

Decided (Q3): a `closed_at` column set when a task is ticked and cleared
when it is unticked, read and written as that line (Emacs writes the same
one), and a third field, "Done", on the Date criterion beside "Created"
and "Edited". The parser reads a `CLOSED:` line only directly under the
heading, where Org puts planning lines; anywhere else it stays note text.
A task ticked before this ships has no date, and "Done within 7 days"
leaves it out.

## Questions (decided 2026-09-26, user)

- **Q1. The criterion. Decided: its own Task row.** A "+ Task" button and row,
  "Task is any / open / done", with the Not toggle. The alternative is to
  wait and fold it into the "shape" criteria filed under Search (has no
  tags, has children, placed in more than one spot), as one "Block is …"
  row.
- **Q2. A ticked result. Decided: it stays until the view reloads.** It stays in the list, struck
  through, until the view reloads, so a tick by mistake is undone where it
  happened. The alternative drops it from the list at once.
  **Replaced 2026-09-26** by live search results
  ([`live-search-results.md`](live-search-results.md)): it stays until the
  next click or focus outside the search node.
- **Q3. When it was done. Decided: recorded, with Org's `CLOSED:` line.** Record it, with Org's `CLOSED:`
  line, and add "Done" to the Date criterion, so "done in the last 7 days"
  is a search. The alternative leaves dates out for now: the file stays as
  it is, and only the state is searchable.

## Out of scope

Sorting results by state or date; a factory "Open tasks" search node
(SPEC §6.7's defaults, still unbuilt); the tag-driven half (Part 1 Stage 9),
which will set the same state, so this criterion finds those tasks too.

## Tests

- **Unit:** the clause compiles for each state, with Not; a query holding it
  round-trips through the org file; drafts convert both ways.
- **E2E:** a search node with "Task is open" lists the open tasks and none
  of the done or plain rows; with a Node clause it narrows to one subtree;
  a ticked result stays until the view reloads (per Q2). With Q3: ticking
  writes a `CLOSED:` line, unticking removes it, and "Done within 7 days"
  finds it.

## Docs

SPEC §5.6 and §6.7 (search nodes); `TASKS.md` and the roadmap gain O8b.

## Built (2026-09-26)

- **Not is one of the row's choices**, as on the Tag row: "is open", "is
  done", "is a task", "is not done", "is not a task". Clause rows have no
  shared Not switch, which this plan had assumed. A query holding another
  pairing ("not open") shows as itself.
- **The clause is null-safe** (`task_state IS 'done'`), so "is not done"
  includes plain rows. The Done field is guarded the same way: a block with
  no done time fails the comparison and passes under Not.
- **`CLOSED:` is written and read in local time**, as Emacs writes it;
  `:CREATED:` stays UTC. A day name in another language, or no time, still
  reads. A `CLOSED:` line with more on it (`SCHEDULED:`) stays note text.
- **A note line starting with "CLOSED: "** is written with Org's comma
  escape, so it can never be read back as a done time.
- **A done time on a task that isn't done** (Emacs unticked it and kept the
  line) is dropped on load. Ticking again stamps a new one; re-ticking an
  already ticked task keeps the old one.
- **A ticked result stays** because a tick refreshes the rows under the
  task's own parents; the search's list refreshes when the view comes back.
