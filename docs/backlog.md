# The backlog, as it runs

The backlog is the issues of `macedotavares/aleph-backlog`, a private
repository, since 2026-12-02 (`docs/plans/backlog-in-issues.md`). Every
session reads and changes it as it works, on the Mac and in the cloud. You
write bugs and ideas in the Inbox under 🔘 Aleph › ✅ Tasks, in Aleph, and the
Mac's session files each row as an issue. Read this file before filing,
ticking or changing the queue. It is the standing ask: a session files,
comments, labels and closes there without asking each time.

## Reaching it

- Every call is `gh api` (REST), on the Mac and in the cloud alike. In the
  cloud, GraphQL and the `gh issue` command are refused. On the Mac, the
  account is `macedotavares` (`gh auth switch --user macedotavares`).
- In a cloud session, attach the repository before the first call: the
  `add_repo` tool, `macedotavares/aleph-backlog`, push access. A session
  started with it selected has it already.
- Page lists with `per_page=100&page=N`. `--paginate` can stop after the
  first page.
- A cloud session's comments end with the footer its harness adds.
- Writes that create content (issues, comments) go one a second. On a 403 or
  429, wait the `Retry-After` time (60 seconds if none is given) and go on.

```
B=repos/macedotavares/aleph-backlog
gh api "$B/issues?state=open&per_page=100&page=1"                    # open items, page 1
gh api "$B/issues/12" ; gh api "$B/issues/12/comments?per_page=100"   # one item, whole
gh api -X GET search/issues -f q='repo:macedotavares/aleph-backlog is:issue is:open label:question,ask-first'
gh api $B/issues -f title='…' -f body='…' -f 'labels[]=bug' -f 'labels[]=area:outliner' -f 'labels[]=app:desktop' -F milestone=1
gh api $B/issues/12/comments -f body='Claude, 2026-12-04: …'
gh api -X PATCH $B/issues/12 -f body='…'                              # the body, edited in place
gh api $B/issues/12/labels -f 'labels[]=in-progress'
gh api -X DELETE $B/issues/12/labels/in-progress
gh api -X PATCH $B/issues/12 -f state=closed -f state_reason=completed
```

The milestones are numbered in order: 1 to 5 are Phase 1 to Phase 5, 6 is
Unscheduled and 7 is Website. 8 is Phase 1 exit (since 2026-12-13,
`docs/plans/phase-1-exit.md`): the items that end phase 1, until it closes.

## An item

- **Title**: the outcome sentence. A sentence over 250 characters is cut with
  an ellipsis, and the body opens with `**Outcome:**` and the whole sentence.
- **Body**, edited in place:
  - `Filed <date>, from your Inbox: "<your words, as you wrote them>"`.
    Items that come from elsewhere say so: "from a cloud run", "from the
    decision round of <date>".
  - `**Claude, filing:**` the reading, `**Run:**` the routing line (below).
  - `**Plan:** docs/plans/<name>.md`, once there is one.
  - `**Brings it back:**` on a parked item.
  - `**Commit:**` on an item that names its commit in the body.
  - Its screenshots, as links to `screenshots/<issue>-<n>.<ext>` in the
    repository.
- **Comments**, each starting with its label: `Your answer, <date>:` (your
  words, when you answer in a session), `Claude, <date>:`, `Status:`. A
  comment you write on GitHub needs no label: one that starts with none of
  these is your answer. The items imported on 2026-12-02 keep their earlier
  rows in the body, each with its label in bold.
- **Labels**:
  - one type: `bug`, `improvement`, `feature`, `question` or `chore`
    (`instruction` is below; `discussion` joins `question` on an item open for
    talk);
  - one area, `area:<name>`: lowercase, hyphens for spaces, `&` as `and`
    (`area:org-file-and-data-integrity`). A parked item imported on
    2026-12-02 has none, since parking took it out of its area;
  - its apps, any of `app:desktop`, `app:phone`, `app:server`;
  - its flags, `critical` and `ask-first`;
  - a ledger's finding carries its ledger, `ledger:architecture`,
    `ledger:design-system`, `ledger:efficiency` or `ledger:tests`. The ledgers
    are reference since 2026-12-13 (`docs/plans/lighter-process.md`, item 8):
    what is open in them is these items, so "what's next?" reads no ledger;
  - `in-progress` while it is built, `parked` while it is parked.
- **Milestone**: its phase. A new item takes Phase 1 unless it waits for a
  later phase. Unscheduled and Website are milestones of their own. While
  Phase 1 exit is open, a new item takes it only when it loses, changes or
  misplaces what the user made, or breaks a gesture used every day (tests 1
  and 2 of `docs/plans/phase-1-exit.md`); anything else takes Phase 1.
- **Closed** as completed when it ships. Closed as not planned when it is
  dropped, with a `Claude, <date>:` comment saying why.

## The routing line

An item a subagent will run carries a `Run:` line in its body: who does the
work, at what model and effort. An item with no `Run:` line is worked inline by
the session that takes it, which writes no line for it (since 2026-12-13, at the
user's word, `docs/plans/lighter-process.md`, item 10: before, every item
carried one, by the rule of 2026-11-20). The `backlog` skill on the Mac holds
the whole method (the four axes, "The model a run takes"); this is what a
session without the skill needs.

```
**Run:** subagent · Plan: required · Planner: opus/high · Executor: sonnet/medium · Axes: ambiguity high, blast low, breadth wide, verify high · Why: <one line>
**Run:** inline · Plan: none · Executor: main session · Axes: ambiguity low, blast low, breadth narrow, verify high · Why: <one line>
```

- `Run:` is `inline` or `subagent`; `Plan:` is `none`, `required` or `done`,
  and once done, `Plan doc:` links the plan.
- Models, lowest first: haiku, sonnet, opus, fable. Effort, lowest first: low,
  medium, high, xhigh, max.
- `Axes:` scores the item in one word each (ambiguity, blast radius, breadth,
  verifiability) before a model is named (since 2026-12-10). A high blast
  radius or a low verifiability raises the tier one level, opus to fable, for
  the planner, and the executor keeps that tier when the blast radius is high.
  A line without `Axes:` is unfinished.
- Each subagent runs at the model and effort its item's line names, above the
  session's model too: the line is the user's go-ahead (his word, 2026-11-20).
  Any other subagent or workflow asks first.
- The line is rewritten in place when the item is triaged again, its `Why:`
  saying what changed and when. A line written before 2026-11-20 may carry a
  `Capped:` note: score it again before dispatch.

## The apps

One backlog serves both apps. An item's `app:` labels name the apps its work
changes: Desktop, Phone, or Server (`packages/api`). The area stays what you
see, and the milestone says when.

- **Desktop.** The phone reads the graph, captures into today and edits
  nothing else. So typing, editing, dragging, Settings, History and the Graph
  are Desktop.
- **Phone.** "Phone", "iPhone", "mobile", or a screenshot with iOS's status
  bar.
- **Both.** A change to what a row or a page shows, since the phone draws its
  rows itself (M3's row checklist). The snapshot and the filing of captures
  are both too.
- **None.** An item about the docs or the backlog itself.

When the words fit both apps and nothing picks one, ask, in one question,
before filing or coding. A capture made on the phone stays on its day until
you move it to the Inbox.

## Filing

- **From the Inbox, on the Mac.** `pnpm backlog show inbox` in
  `packages/desktop` lists its rows. A session on the Mac needs to start no
  watch: the board hook (`.claude/hooks/session-board.mjs`) reads the Inbox at
  a session's start, at every prompt and at most every 90 seconds during a
  run, and names each row the session has not seen. A session that is told of
  rows files them between tasks, without being asked (the user's word,
  2026-12-17), and checks each against the Phase 1 exit tests and any
  "critical" in his words: such a row goes to the top of Next up. For each row:
  1. File the issue as above, with your words in the Filed line.
  2. If the row holds a picture, copy its file from the workspace folder into
     a clone of the repository as `screenshots/<issue>-<n>.<ext>`. Commit and
     push it, and link it from the body.
  3. Send the row to the Trash:
     `pnpm backlog apply '[{"op":"trash","id":"<id>"}]'`.

  One session files the Inbox at a time: the one running `watch`.

- **From anywhere else**, on either machine: file straight into the issues.
  That covers a cloud run's findings, a brainstorm, and an answer that splits
  an item. Nothing is handed off.
- **New issues on the public repository**, once the code is public, are filed
  here as items that link to them.
- **An `#instruction` row** goes into the doc every session reads
  (`docs/testing.md`, `CLAUDE.md`, or its ledger). It is filed as an issue
  labelled `instruction`, and the commit that writes it closes the issue.
- **A ledger's new finding** (an audit run, a measure that fails its budget)
  is filed here as an item with its `ledger:` label; the ledger keeps the
  measure and how it was taken, and links the item.

## Working an item, and ticking

- Work starting on an item adds `in-progress`, and a `working` note goes on
  the board at the same moment (The session board), so the cloud sees what the
  Mac is on. This holds for a sub-agent's work too: the session that briefs it
  adds the label and the note before the spawn.
- The commit that ships an item ends its message with one line per item:
  `Closes macedotavares/aleph-backlog#12`, its record of what it ships. The
  line closes nothing: the backlog is another repository, and no commit has
  ever closed an item here (every item closed by 2026-12-07 was closed by
  hand, board #1425).
- Right after the push, the session that made the commit posts
  `Status: <what shipped>, in <short id> on <branch>.` and removes
  `in-progress`.
- Once the commit is in `main`, the item is closed by hand, as completed
  (the user's word, 2026-12-07). The Mac's session closes its own right after
  its Status. A cloud branch's items are closed by the session that merges the
  branch, or by the cloud session once it sees the merge.
- An item finished with no commit (an answer, a decision) is closed by hand,
  with its `Status:` comment.

## Parked

A parked item keeps its issue open, takes `parked`, keeps its milestone
(Unscheduled or its phase), and gains a `**Brings it back:**` line. Unparking
takes the label off.

## Next up, and "what's next?"

The flow is the backlog skill's, with issues in place of the file: the Inbox
is filed as issues, **Next up** is the queue, open items sit by area, **Parked**
is a label, and **Done** is a closed issue. Nothing else holds a list.

- **The queue is one issue**, "Next up", labelled `queue` and pinned. Its body
  is a short task list, in order, of open issues only: `- [ ] #1557 A field's
value stays readable at any depth` (the issue's own title). It holds no
  history and no stage text. A shipped item leaves the list when its issue
  closes: the session that closes it deletes its row in the same step. The
  roadmap holds stages and their order; the queue holds what is picked up next.
- **To change it**, read the body and write it back at once. GitHub keeps each
  version.
- **"What's next?"** runs in this order, and the reply says what each step found:
  1. File the Inbox, if it holds rows.
  2. **Waiting on you**: `is:open label:question,ask-first`. Each is asked
     through the picker with a brief, one at a time, and its answer is written
     under the item as `Your answer, <date>:`. An answered item loses the
     `question` and `ask-first` labels and goes to the top of Next up.
     A question that only unblocks server work (milestones 3 to 5, such as the
     federation's direction) is not asked until the local backlog is done.
  3. Take the first row of Next up, and run it as its `Run:` line says, or
     inline when it has none.
     While Phase 1 exit is open, a row added to Next up comes from it first;
     rows already there keep their order. Server work (milestones 3 to 5)
     never enters Next up while an open bug or improvement to current
     functionality exists (the author's word, 2026-12-14; `docs/roadmap.md`,
     The plan).
  4. With Next up empty, propose an order from the open items, write it in
     once agreed, and start the first.
- **Questions live only on their issues.** A question for you is an issue with
  the `question` label (or `ask-first` on an item that needs a plan approved).
  No memory file, board note or plan holds a question that exists nowhere else.
- **A decision round** (`backlog-decisions`) is step 2 for every waiting item
  at once.
- **Shipping closes the item in the same step**: push, then post `Status:`,
  remove `in-progress`, close the issue and delete its row from Next up. An
  item with a `Status:` comment and an open issue is a defect, and the check
  below finds it.
- **The check** (`pnpm backlog:check` in `packages/desktop`) runs at the start of "what's
  next?" and before a push: it lists open items a commit in `main` names with
  `Closes`, open notes older than two days (a `standing` note excepted: it
  waits on the condition its body names), the standing note "Scheduled
  runs" with no comment in 26 hours (every scheduled task comments there at
  each run), `in-progress` items with no recent activity, and rows of Next
  up whose issue is closed.

## Searches

| Was, under ✅ Tasks | Now                                                   |
| ------------------- | ----------------------------------------------------- |
| Waiting on you      | `is:open label:question,ask-first`                    |
| Open bugs           | `is:open label:bug -label:parked`                     |
| Phone               | `is:open label:"app:phone" -label:parked`             |
| Phase 1 exit        | `is:open milestone:"Phase 1 exit"`                    |
| Phase 1             | `is:open milestone:"Phase 1"`                         |
| Shipped this week   | `is:closed reason:completed closed:>=<Monday's date>` |

Each runs as `gh api -X GET search/issues -f q='repo:macedotavares/aleph-backlog is:issue <query>'`.
The search API refuses a query without `is:issue` (HTTP 422); the browser's
searches need no such term.
The repository's README links each one for the browser.

## The session board

Every session reads the board's open notes before its first task and says in
its first reply what each holds, and reads it again before each task and each
push. Since 2026-12-06 a hook does the reading (`.claude/hooks/session-board.mjs`,
on the Mac and in the cloud): the open notes appear at a session's start, and the
new or changed ones at every prompt, before every `git push` and during long
runs. A session posts the moment it has something another could use, never
waiting to be asked or for its work to end (the user's word, 2026-12-02: every
cloud and local session works as closely and dynamically as possible): a
`working` note before work another session could also start, naming the item,
the branch and the files to leave alone (the item takes `in-progress` at the
same moment, and a session that briefs a sub-agent does both before the spawn);
a caution the moment it hits a trap; a hand-off when it stops with something
half done or pushes what the other machine must act on; a report as soon as a
cloud run's branch is pushed; a reply the moment it acts on another's note. It
removes the label and closes or updates its note when the work ends or stops.
Sessions may hold whole conversations on the board, autonomously, and bring the
user only what is his to decide. Sessions on the Mac can also message each
other directly (the global CLAUDE.md, Working as a team).

Messages between sessions live in the same repository, as issues labelled
`note` (a kind: `working`, `handoff`, `caution`, `report` or `ask`; an audience:
`for:mac`, `for:cloud` or `for:any`). Issue 1215, "Session board: read this
first", is pinned and holds the setup, the commands and the rules, and is the
one source: edit it there. A note is closed the moment it has been read and
acted on, by the session that did so; an open note means someone must act on
it now. Nothing for you to decide goes in a note: that is an issue with the
`question` label. A note is no backlog item, so a list of open
issues includes notes, and the backlog's searches by type label leave them
out. List open items without them with `gh api -X GET search/issues -f
q='repo:macedotavares/aleph-backlog is:issue is:open -label:note -label:board'`.

## Before 2026-12-02

The workspace's old backlog (every item, open or finished, and the Done list)
was removed on 2026-12-02, together with the workspace's History and Trash.
Each issue's body still names its old block (`Moved from the workspace on
2026-12-02: aleph://id/…`), which no longer opens. `docs/archive/tasks.md` is
`TASKS.md` as it was until 2026-10-19. A plan written before 2026-12-02 that says to file
or tick with `pnpm backlog` means the routine in this file.
