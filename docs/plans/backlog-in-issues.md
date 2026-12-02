# The backlog in GitHub issues

Planned 2026-12-02 in a cloud session, against main at 21dff39, for the Mac's
session to carry out on 2026-12-03. It replaces the backlog's home of
2026-10-19 ([`backlog-in-aleph.md`](./backlog-in-aleph.md)). The items move
to the issues of a private repository, and every session, on the Mac and in
the cloud, reads and changes them as it works. Aleph's Inbox stays the place
you write, and the Mac's session files from it.

This is not a roadmap stage: it raises no version and makes no tag. Nothing
in Aleph changes. One commit in this repository carries the docs and the
script's trim, after the import and its checks.

## Read and measured

- **Where the backlog is.** Under 🔘 Aleph › ✅ Tasks in the workspace, in
  iCloud Drive, read and written by `pnpm backlog` (`scripts/backlog.ts`).
  Only the Mac reaches it. `docs/testing.md`, In the cloud, lists it on the
  Mac's side.
- **What the cloud does instead: hand-offs.** A cloud session writes what
  the backlog should gain, and the Mac's session types it in. FX1's entry in
  `docs/cloud-runs.md` (2026-12-01) has a "The backlog" bullet. The
  brainstorm of 2026-11-26 was a 181-line file, `docs/backlog-handoff-2026-11-26.md`,
  merged (e01dfa7), filed, then deleted (e154f6e).
- **No hand-off waits.** `origin` holds `main` only, so no cloud branch
  carries backlog changes for the Mac.
- **The size.** On 2026-11-21 the workspace's backlog held 929 items
  (`docs/plans/website.md`, Read and measured): 352 of 365 bugs fixed, 319 of
  338 improvements shipped, 93 of 131 features shipped, and 463 `Your answer`
  rows. So around 80 to 120 items are open or parked. The Mac counts them in
  step 1.
- **GitHub from the cloud.** `gh api` (REST) works there. GraphQL and the
  `gh issue` and `gh pr` commands are refused. So issues, labels,
  milestones, comments and search are all within reach, while the Projects
  board and pinning are not. A second repository reaches a cloud session
  once the Claude GitHub App is installed on it, by the `add_repo` tool or by
  selecting it when the session starts.
- **Skills don't reach the cloud.** The `backlog` and `backlog-decisions`
  skills live in `~/.claude/skills/` on the Mac. A cloud container has
  neither, so the routine has to live in the repository.
- **The website's Part 8** (your answer A, 2026-11-21) renames this
  repository to `aleph-archive`, kept private, and pushes the rewritten
  history to a new `macedotavares/aleph`. A renamed repository keeps its
  issues, and a mirror push carries none. Issues opened in this repository
  now would end in the archive.
- **The site's facts** (`packages/site/scripts/facts.ts`, `backlogFacts`)
  count items, the ones done and the `Your answer` rows from the workspace's
  headings.
- **The script's lists.** `scripts/backlog.ts` names six lists (`tasks`,
  `inbox`, `next-up`, `open`, `parked`, `done`).
  `services/workspace-ops.ts` resolves `open/<area>` through the `open`
  alias, with no test. The script is also the website's CMS writer (Part 4)
  and the MCP guide's, so it stays.

## 1. Goal and non-goals

**Goal.** One backlog that every session reads and changes as it works,
with no hand-off. You go on writing in Aleph's Inbox.

**Non-goals.**
- No change to Aleph the app.
- Done stays in the workspace (question 3).
- No board: Projects needs GraphQL, which the cloud can't call.
- The site's facts are a filed item (step 6), not part of this switch.

## 2. Decisions

**Already made, in the chat of 2026-12-02.** The items become GitHub issues.
Aleph's Inbox stays where you write, and the Mac's session files from it.

**Made by this plan.** Each can be changed in Open questions before step 2.

1. **A repository of its own**: `macedotavares/aleph-backlog`, private,
   holding the issues. It stays private after the code goes public
   (question 1).
2. **The routine lives in `docs/backlog.md`**, rewritten as section 3 below.
   Every session reads it before filing, ticking or changing the queue. It
   is also the standing ask, so a session files, comments, labels and closes
   there without asking each time.
3. **One way to call GitHub**: `gh api`, the same on both machines.
4. **Your words go in as you wrote them.** The repository stays private, as
   the workspace was. In the code repository, a commit names an item only by
   its reference (`macedotavares/aleph-backlog#12`), never by words from
   your notes.
5. **The workspace keeps its Inbox and Done.** Open, Parked, Next Up and the
   search nodes under ✅ Tasks go to the Trash once the import is checked
   (question 2).
6. **Screenshots go into the repository**, under `screenshots/`, linked from
   their issue (question 4).

What each part of an item becomes:

| In the workspace | In the issues |
|---|---|
| The outcome sentence | The title |
| Its note, the Filed line with your words | The body's first paragraph |
| `Claude, filing:`, `Run:`, the routing line | Paragraphs in the body, edited in place |
| `Your answer, <date>:`, `Claude, <date>:`, `Status:` | Comments, each starting with its label (the imported ones stay in the body) |
| The type tag: `#bug`, `#improvement`, `#feature`, `#question`, `#chore` | A label of the same name |
| Its area under Open | A label `area:<name>`: lowercase, hyphens for spaces, `&` as `and` |
| `App`: Desktop, Phone, Server | Labels `app:desktop`, `app:phone`, `app:server` |
| `Flags`: Critical, Ask first | Labels `critical`, `ask-first` |
| `iniciativa`: Phase 1 to 5, Unscheduled | The milestone of the same name |
| `estado` `activo` | Open |
| `estado` `em curso` | Open, label `in-progress` |
| `estado` `pausado`, under Parked | Open, label `parked` |
| `estado` `terminado`, ticked | Closed as completed |
| `Plan`, `Brings it back` | A bold line in the body |
| `Commit` | The commit that closes it, linked by GitHub, and the `Status:` comment |
| `criada`, `concluída` | The Filed line's date, and when it closed |
| Next Up | One issue, "Next Up", labelled `queue` and pinned |
| Waiting on you, Open bugs, Phone, Phase 1, Shipped this week | Saved searches (section 3, Searches) |

## 3. The routine after the switch

This section becomes `docs/backlog.md`, whole, in step 8.

---

> # The backlog, as it runs
>
> The backlog is the issues of `macedotavares/aleph-backlog`, a private
> repository, since 2026-12-03 (`docs/plans/backlog-in-issues.md`). Every
> session reads and changes it as it works, on the Mac and in the cloud.
> You write bugs and ideas in the Inbox under 🔘 Aleph › ✅ Tasks, in Aleph,
> and the Mac's session files each row as an issue. Read this file before
> filing, ticking or changing the queue. It is the standing ask: a session
> files, comments, labels and closes there without asking each time.
>
> ## Reaching it
>
> - Every call is `gh api` (REST), on the Mac and in the cloud alike. In the
>   cloud, GraphQL and the `gh issue` command are refused.
> - In a cloud session, attach the repository before the first call: the
>   `add_repo` tool, `macedotavares/aleph-backlog`, push access. A session
>   started with it selected has it already.
> - Page lists with `per_page=100&page=N`. `--paginate` can stop after the
>   first page.
> - A cloud session's comments end with the footer its harness adds.
>
> ```
> B=repos/macedotavares/aleph-backlog
> gh api "$B/issues?state=open&per_page=100&page=1"                    # open items, page 1
> gh api "$B/issues/12" ; gh api "$B/issues/12/comments?per_page=100"   # one item, whole
> gh api -X GET search/issues -f q='repo:macedotavares/aleph-backlog is:open label:question,ask-first'
> gh api $B/issues -f title='…' -f body='…' -f 'labels[]=bug' -f 'labels[]=area:outliner' -f 'labels[]=app:desktop' -F milestone=1
> gh api $B/issues/12/comments -f body='Claude, 2026-12-04: …'
> gh api -X PATCH $B/issues/12 -f body='…'                              # the body, edited in place
> gh api $B/issues/12/labels -f 'labels[]=in-progress'
> gh api -X DELETE $B/issues/12/labels/in-progress
> gh api -X PATCH $B/issues/12 -f state=closed -f state_reason=completed
> ```
>
> The milestones are numbered in order: 1 to 5 are Phase 1 to Phase 5, and
> 6 is Unscheduled.
>
> ## An item
>
> - **Title**: the outcome sentence.
> - **Body**, edited in place:
>   - `Filed <date>, from your Inbox: "<your words, as you wrote them>"`.
>     Items that come from elsewhere say so: "from a cloud run", "from the
>     decision round of <date>".
>   - `**Claude, filing:**` the reading, `**Run:**` the routing line.
>   - `**Plan:** docs/plans/<name>.md`, once there is one.
>   - `**Brings it back:**` on a parked item.
>   - Its screenshots, as links to `screenshots/<issue>-<n>.<ext>` in the
>     repository.
> - **Comments**, each starting with its label: `Your answer, <date>:` (your
>   words, when you answer in a session), `Claude, <date>:`, `Status:`. A
>   comment you write on GitHub needs no label: one that starts with none of
>   these is your answer.
> - **Labels**:
>   - one type: `bug`, `improvement`, `feature`, `question` or `chore`
>     (`instruction` is below);
>   - one area, `area:<name>`;
>   - its apps, any of `app:desktop`, `app:phone`, `app:server`;
>   - its flags, `critical` and `ask-first`;
>   - `in-progress` while it is built, `parked` while it is parked.
> - **Milestone**: its phase. A new item takes Phase 1 unless it waits for a
>   later phase.
> - **Closed** as completed when it ships. Closed as not planned when it is
>   dropped, with a `Claude, <date>:` comment saying why.
>
> ## The apps
>
> One backlog serves both apps. An item's `app:` labels name the apps its
> work changes: Desktop, Phone, or Server (`packages/api`). The area stays
> what you see, and the milestone says when.
>
> - **Desktop.** The phone reads the graph, captures into today and edits
>   nothing else. So typing, editing, dragging, Settings, History and the
>   Graph are Desktop.
> - **Phone.** "Phone", "iPhone", "mobile", or a screenshot with iOS's
>   status bar.
> - **Both.** A change to what a row or a page shows, since the phone draws
>   its rows itself (M3's row checklist). The snapshot and the filing of
>   captures are both too.
> - **None.** An item about the docs or the backlog itself.
>
> When the words fit both apps and nothing picks one, ask, in one question,
> before filing or coding. A capture made on the phone stays on its day
> until you move it to the Inbox.
>
> ## Filing
>
> - **From the Inbox, on the Mac.** `pnpm backlog show inbox` in
>   `packages/desktop` lists its rows. During a session, `pnpm backlog
>   watch` under the Monitor tool prints each row as it lands. For each row:
>   1. File the issue as above, with your words in the Filed line.
>   2. If the row holds a picture, copy its file from the workspace folder
>      into a clone of the repository as `screenshots/<issue>-<n>.<ext>`.
>      Commit and push it, and link it from the body.
>   3. Send the row to the Trash:
>      `pnpm backlog apply '[{"op":"trash","id":"<id>"}]'`.
>
>   One session files the Inbox at a time: the one running `watch`.
> - **From anywhere else**, on either machine: file straight into the
>   issues. That covers a cloud run's findings, a brainstorm, and an answer
>   that splits an item. Nothing is handed off.
> - **New issues on the public repository**, once the code is public, are
>   filed here as items that link to them.
> - **An `#instruction` row** goes into the doc every session reads
>   (`docs/testing.md`, `CLAUDE.md`, or its ledger). It is filed as an issue
>   labelled `instruction`, and the commit that writes it closes the issue.
>
> ## Working an item, and ticking
>
> - Work starting on an item adds `in-progress`.
> - The commit that ships an item ends its message with one line per item:
>   `Closes macedotavares/aleph-backlog#12`. When that commit reaches `main`,
>   GitHub closes the item and links the commit. The Mac merges with merge
>   commits, which keep a branch's commits as they are, so a cloud branch's
>   commit closes its items when the Mac merges it.
> - Right after the push, the session that made the commit posts
>   `Status: <what shipped>, in <short id> on <branch>.` and removes
>   `in-progress`.
> - An item finished with no commit (an answer, a decision) is closed by
>   hand, with its `Status:` comment.
>
> ## Parked
>
> A parked item keeps its issue open, takes `parked`, keeps its milestone
> (Unscheduled or its phase), and gains a `**Brings it back:**` line.
> Unparking takes the label off.
>
> ## Next Up, and decision rounds
>
> - **The queue is one issue**, "Next Up", labelled `queue` and pinned. Its
>   body is a task list in order. Each row is a stage of `docs/roadmap.md`
>   naming the items it takes, as `- [ ] 27. FX2, formula rows: #31, #44`.
>   A shipped stage's row is ticked, its text keeping the date:
>   `- [x] 25. Cmd+F names first, shipped 2026-10-20.` The checkbox carries
>   the state, and no emoji checkmark stands in for one (your word,
>   2026-10-20).
> - **To change it**, read the body and write it back at once. GitHub keeps
>   each version of the body.
> - **"What's next?"** is the first unticked row, checked with the three
>   ledgers (`CLAUDE.md`).
> - **A decision round** (the `backlog-decisions` skill on the Mac, or these
>   searches anywhere) asks about every item waiting on you. It starts from
>   Waiting on you and reads wider. It closes with a row of its own at the
>   top of Next Up, naming the items its answers unblocked. Those items go
>   before the current stage, and the row is ticked once they ship.
>
> ## Searches
>
> | Was, under ✅ Tasks | Now |
> |---|---|
> | Waiting on you | `is:open label:question,ask-first` |
> | Open bugs | `is:open label:bug -label:parked` |
> | Phone | `is:open label:"app:phone" -label:parked` |
> | Phase 1 | `is:open milestone:"Phase 1"` |
> | Shipped this week | `is:closed reason:completed closed:>=<Monday's date>` |
>
> Each runs as `gh api -X GET search/issues -f q='repo:macedotavares/aleph-backlog <query>'`.
> The repository's README links each one for the browser.
>
> ## Before 2026-12-03
>
> Items finished before the switch stay in the workspace, under ✅ Tasks ›
> Done (`aleph://id/5ac5c530-957b-4655-b05a-fae7f93f658f`), newest first.
> The items that were open or parked then moved to the issues. Each issue's
> body names its block (`Moved from the workspace on 2026-12-03:
> aleph://id/…`), which Aleph's Trash and History keep.
> `docs/archive/tasks.md` is `TASKS.md` as it was until 2026-10-19.

---

## 4. Ordered steps, on the Mac

Steps 1 to 7 change GitHub and the workspace. Step 8 is the one commit.
Nothing here pushes to `main` without your word.

### Step 0: before starting

- Merge this branch (`claude/ecstatic-maxwell-lrpqyj`) into `main`.
- Answer the open questions, or take the recommendations.
- Check that no other session is running. Aleph can stay open: a live
  reload (LR1) takes what the script writes.

### Step 1: what moves

- `pnpm backlog show open --depth 9`, `show parked --depth 9`, `show next-up
  --depth 3` and `show inbox`, each saved to the scratchpad.
- Count the items by type, area, app, flag, `estado` and `iniciativa`.
  These counts are the import's check.

### Step 2: the repository

```
gh repo create macedotavares/aleph-backlog --private --add-readme --disable-wiki \
  --description "Aleph's backlog: each open issue is an item"
```

- The README says what the repository is, points at `docs/backlog.md` in
  `macedotavares/aleph`, and links the five searches.
- Clone it into the scratchpad for the screenshots.
- On GitHub, give the Claude GitHub App access to the new repository, if it
  is installed for selected repositories only (Settings › Applications ›
  Installed GitHub Apps › Claude › Configure › Repository access).

### Step 3: labels and milestones

- **Labels.**
  - Delete GitHub's defaults except `bug` and `question`.
  - Create the five types, `instruction`, one `area:` label per area under
    Open, the three `app:` labels, `critical`, `ask-first`, `in-progress`,
    `parked` and `queue`.
  - Give each type a colour near its tag's swatch, and the others greys.
- **Milestones**, in this order, so their numbers are 1 to 6: Phase 1,
  Phase 2, Phase 3, Phase 4, Phase 5, Unscheduled.

### Step 4: the import

A one-off script, `packages/desktop/scripts/backlog-to-issues.ts`. It is
never committed, and it is deleted after step 7. It reads the workspace
through `readFiles` and `withIndex`, which `scripts/backlog.ts` exports.

1. **Reading.** Each item under an area under Open, and each under Parked.
   For each: its text, its note, its type tags, its area (for a parked item,
   the area its rows name, if any), every field, and its rows with their
   children, to any depth.
2. **Writing the issue.**
   - The title is the text.
   - The body is the note, then each row in order as a paragraph that starts
     with its label in bold, with a row's children as a list under it.
     `Plan`, `Brings it back`, `Commit` and any other field each get a bold
     line. The last line is `Moved from the workspace on 2026-12-03:
     aleph://id/<uuid>, made <criada>.`
   - Labels and milestone follow the table in section 2.
3. **Org to Markdown.**
   - A link to a moved item becomes `#n` (in the second pass). A link to
     any other block becomes its label.
   - `[[https://…][label]]` becomes `[label](https://…)`.
   - `*bold*` and `/italic/` become `**bold**` and `*italic*`.
   - `~code~` and `=verbatim=` become backticks.
4. **The dry run** (no flag) writes `issues.json` and `issues.md` to the
   scratchpad, oldest item first, so the issue numbers follow age. It also
   reports:
   - the counts of step 1;
   - any body over 60,000 characters (GitHub's limit is 65,536; the rest
     would go in a first comment);
   - the rows that hold a picture;
   - each mention of another item.

   Stop if any count differs from step 1.
5. **`--run`** creates the issues in that order, one a second, and records
   `aleph id → issue number` in `map.json` after each one. A rerun skips
   what the map holds. On a 403 or 429 from GitHub's limits, it waits for
   the `Retry-After` time (60 s if none is given) and goes on.
6. **`--links`**, the second pass, rewrites each body that mentions a moved
   item, with `#n` in place of the mention.
7. **Pictures.** Copy them into the clone as `screenshots/<n>-<k>.<ext>`,
   then commit and push the clone once. The bodies link
   `https://github.com/macedotavares/aleph-backlog/blob/main/screenshots/<n>-<k>.<ext>`.

### Step 5: Next Up

- Create the "Next Up" issue, labelled `queue`. Its body is the task list
  of section 3, made from the workspace's Next Up rows in order. Ticked rows
  stay ticked, and each item's mention becomes its `#n`.
- Pin it: `gh issue pin <n> -R macedotavares/aleph-backlog`. That works on
  the Mac, not in the cloud.

### Step 6: the first items filed the new way

Filing these follows section 3:

- **This switch**, a `chore` in Phase 1 with no app label: "The backlog
  lives in GitHub issues, reachable from every session." Step 8's commit
  closes it.
- **The site's facts**, a `chore` in the website's area and phase:
  - `backlogFacts` adds the issues to the workspace's items: items filed,
    bugs fixed, improvements and features shipped, and answers;
  - each item counts once, since an imported issue names its workspace id;
  - answers count the `Your answer` lines in bodies, and comments that
    start with `Your answer` or with no label;
  - `content.ts` reads the issues and their comments with `gh api`, paged;
  - `test/facts.test.ts` gains a case from a fixture of the API's JSON.
- **Whatever is in the Inbox.**

### Step 7: the workspace

All of these go in one `pnpm backlog apply` batch, run first with
`--dry-run`:

- `trash` the rows under Open (the areas and their items), Parked, Next Up,
  and the search nodes under ✅ Tasks (Waiting on you, Open bugs, Phone,
  Phase 1, Shipped this week, and any other).
- `add` a first row under ✅ Tasks: "Since 2026-12-03 the open items are
  GitHub issues: https://github.com/macedotavares/aleph-backlog/issues.
  Write here in the Inbox, as before."

Then `pnpm backlog show` should list the Inbox, Done and that row. The
`#backlog` tag, its fields, the type tags and the `iniciativa` nodes stay:
Done's items use them.

### Step 8: the commit

1. `docs/backlog.md` becomes section 3.
2. `CLAUDE.md`'s backlog paragraph and its rules become:

   > **The backlog is the issues of `macedotavares/aleph-backlog`**, a
   > private repository (since 2026-12-03, `docs/plans/backlog-in-issues.md`),
   > read and changed by every session, on the Mac and in the cloud, with
   > `gh api`. You write bugs and ideas in the Inbox under 🔘 Aleph › ✅ Tasks
   > (`aleph://id/9a99e57e-be58-443d-833d-34a8e7797c65`), in Aleph, and the
   > Mac's session files each row as an issue; `pnpm backlog` in
   > `packages/desktop` reads the Inbox (don't edit the file by hand). How an
   > item is written (its labels, milestone, body and comments, the queue,
   > a decision round's row, ticking) is `docs/backlog.md`: read it before
   > filing, ticking or changing the queue. Its rules:
   >
   > - The commit that ships an item says `Closes macedotavares/aleph-backlog#<n>`,
   >   and the session posts its `Status:` comment right after the push.
   > - A state is a checkbox, a label or the issue's state; no emoji
   >   checkmark stands in for one (the user's word, 2026-10-20).
   > - When an item's words fit both apps and nothing picks one, ask, in one
   >   question, before filing or coding.
   > - An `#instruction` row in the Inbox goes into the doc every session
   >   reads (`docs/testing.md`, this file, or its ledger), in a commit that
   >   closes its issue.
   > - A plan written before 2026-12-03 that says to file or tick with
   >   `pnpm backlog` means this routine.

   The line on writing from outside keeps `scripts/backlog.ts` as the
   workspace's writer: the Inbox, the CMS, and the MCP guide's ops.
3. `TASKS.md` points at the issues, the Next Up issue, the Inbox, Done, and
   `docs/backlog.md`.
4. `docs/testing.md`, In the cloud: the Mac's cell reads "The Inbox:
   `pnpm backlog` reads the workspace in iCloud". A line under the table
   says the backlog itself is reached from both.
5. `docs/cloud-runs.md`'s opening gains: since 2026-12-03 a run changes the
   backlog itself and names what it changed, leaving nothing of the backlog
   for the Mac. Past entries stay as they are.
6. `docs/roadmap.md`: the lines that say where the backlog lives (the
   opening paragraph, Next up's note, Cross-roadmap conventions' Items
   bullet). Dated mentions of `TASKS.md` stay, as history.
7. `docs/spec.md`: the `TASKS.md` row of the files table.
8. `docs/plans/website.md`:
   - Part 7 step 8: public issues are filed as items (`docs/backlog.md`),
     not read into the Inbox.
   - Part 8 step 7: the second script moves the `Commit` values in the
     workspace's Done, and the short ids in the bodies and comments of
     `aleph-backlog` (`gh api -X PATCH` on issues and on
     `issues/comments/<id>`).
   - The facts table: the backlog's rows say "the workspace, then
     aleph-backlog", naming the item from step 6.
9. `docs/plans/backlog-in-aleph.md`: a line under its title, "Superseded on
   2026-12-03 by `backlog-in-issues.md`: the Inbox stays in Aleph, and the
   items moved to GitHub issues."
10. `scripts/backlog.ts`:
    - `LISTS` keeps `tasks`, `inbox` and `done`.
    - The header says the script reads and changes the workspace from
      outside: the Inbox, the CMS, and whatever a session you direct
      writes. Its list of refs follows.
11. `services/workspace-ops.ts`: the `open/<area>` alias and its line in the
    header comment go, since nothing names Open any more.
12. Run `pnpm test:guarded electron/main/services/workspace-ops.test.ts` and
    `pnpm typecheck` in `packages/desktop`, then `pnpm backlog show inbox`.
13. The commit message ends with
    `Closes macedotavares/aleph-backlog#<this switch's number>`. Push to
    `main` with your word.

### Step 9: the checks that need the push

- **The close.** The switch's issue closes by itself, and its timeline
  links the commit. That checks the cross-repository close that ticking
  relies on.
- **The cloud.** You open a cloud session on this repository. It attaches
  `aleph-backlog` with `add_repo`, lists the open issues, reads Next Up, and
  says what it found. It writes nothing.

### Step 10: the skills on the Mac

`~/.claude/skills/backlog/` and `backlog-decisions` defer to
`docs/backlog.md` wherever Aleph is concerned. Their parts for other
projects stay as they are. Commit them in `~/.claude` with the reason.

## 5. Verification

| What | Expected |
|---|---|
| Open issues, the queue left out | the items under Open and Parked in step 1, plus the Inbox's new ones |
| Issues per type label, `area:` label, `app:` label and flag | the tags and fields counted in step 1 |
| Issues per milestone | items per `iniciativa` |
| `in-progress`, `parked` | items `em curso`, items `pausado` |
| 10 items sampled at random | body and labels match `pnpm backlog show <id> --depth 9` |
| Bodies | no `aleph://id/` naming a moved item, apart from the "Moved from" line; every `#n` opens the right item |
| Next Up | its rows, in order, match the workspace's, ticks and dates included |
| The workspace after step 7 | ✅ Tasks holds the pointer row, the Inbox and Done |
| `workspace-ops.test.ts`, `pnpm typecheck` | pass |
| Step 9 | the switch's issue closed by the commit; the cloud session reads the issues |

## 6. Risks and stop conditions

Stop and report when:

- **A count in the dry run or after `--run` differs from step 1.** Nothing
  goes to the Trash until every count matches.
- **GitHub's limits answer 403 or 429** and waiting doesn't clear them.
  The map keeps the place, so the import resumes later.
- **The switch's issue doesn't close in step 9.** GitHub may not take the
  cross-repository close from a commit. Then `docs/backlog.md` says the
  session that pushes `main` closes its items with `gh api`, and a
  follow-up commit says so.
- **The cloud session can't attach `aleph-backlog`.** The app isn't on the
  repository, so give it access (step 2). Until then, `docs/testing.md`
  keeps the backlog on the Mac's side.

Carried and named:

- **GitHub holds the backlog**, as it holds the code. It stays private
  whatever the code repository becomes.
- **Images don't show inline.** An issue can't take an attachment through
  the API, so a screenshot is a link to the repository's file rather than an
  image in the issue.
- **The dogfooding narrows.** The backlog no longer tests Aleph's tasks,
  fields and search nodes. The Inbox, the phone's captures, live reload and
  `pnpm backlog` stay in daily use.
- **Filing waits for a session.** A row in the Inbox becomes an issue only
  when a Mac session runs. A scheduled run of Claude on the Mac could file
  it sooner. That is later, if you want it.

## 7. Open questions

Each one has a recommendation, which stands where you give no answer.
Step 2 waits for question 1, step 4 for questions 3 and 4, and step 7 for
question 2.

### 1. Which repository holds the issues

| | A. `aleph-backlog`, private, of its own | B. `macedotavares/aleph`, with the code |
|---|---|---|
| Ticking | `Closes macedotavares/aleph-backlog#12` | `Closes #12` |
| A cloud session | attaches it first, with `add_repo` | has it already |
| The website's Part 8 | nothing moves | the issues stay with the renamed `aleph-archive` and would need moving one by one |
| When the code goes public | the backlog stays private | the backlog goes public with it, your words and screenshots included |

**Recommendation: A.** Part 8 would strand the issues in the archive, and
the backlog holds your words.

### 2. The workspace's copy of the open items

- **A. To the Trash once the import is checked.** One copy of each item.
  The Trash and History keep the workspace's copy, and each issue names its
  block.
- **B. Kept, frozen.** They move under a row "Moved to GitHub, 2026-12-03"
  and are set to `pausado`, so task lists stop showing them as open. A stale
  copy stays searchable in Aleph. Step 7 then moves them rather than
  trashing them, and `LISTS` and the `open/<area>` alias stay (step 8).

**Recommendation: A.**

### 3. Done

- **A. Stays in the workspace.** Nothing open depends on it.
- **B. Imported as closed issues.** Everything is searchable in one place.
  It's more than 800 items, though, an hour or two of writes at GitHub's
  pace.

**Recommendation: A.**

### 4. Screenshots

- **A. Committed into `aleph-backlog`'s `screenshots/`.** A cloud session
  can open them, which it can't do in the workspace.
- **B. Left in the workspace.** The issue names the row's block and
  describes the picture in words, so a cloud session sees only the words.

**Recommendation: A.**
