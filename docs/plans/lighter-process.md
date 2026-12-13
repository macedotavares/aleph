# A lighter process

Agreed 2026-12-13 at the user's word, "I agree with everything" (backlog
#1596): items 1 to 4 and 6 to 12 as written, both budgets. Item 5 is still
the user's call, asked on #1605. Where each stands, 2026-12-13:

- **1, 2**: done. The `standing` label, `backlog:check`'s rules 2 and 2b,
  note #1599, the morning check's prompt. Attaching both repositories to the
  morning check is the user's step.
- **3, 4**: done. `.claude/hooks/wip-reminder.mjs`; `findRoot`'s fallback;
  the environment's setup script writes the settings, proven when a fresh
  cloud session shows the board at its start.
- **6, 10, 11, 12**: done, but item 11's count isn't yet in the
  session-scoreboard hook nor a `start` job in `lefthook.yml`: both are
  protected files, for the gates session (`docs/quality/gates.md`, The start
  budget), filed as #1606. `pnpm check:start` prints the count meanwhile, and
  `scripts/quality/start-budget.test.ts` holds both budgets.
- **7**: done at 671 lines, not 600: what is left of phase 1, and phase 2's
  shipped stages, stay until they ship or move.
- **8**: done. Labels `ledger:architecture`, `ledger:design-system`,
  `ledger:efficiency`, `ledger:tests`; the open findings are items (#172,
  #1234, #1315 to #1322, #1415, #1491, #1600 to #1603, the test audit's
  nine); code health has none, its counts fall as the code is worked. The
  test audit is in `docs/archive/`, a pointer left at its old path.
- **9**: done. November's runs are `docs/archive/cloud-runs/2026-11.md`.

## Why

The process around the code is rigorous, and it now fails at its seams. In
one cloud session on 2026-12-13:

- **A live note was closed.** The cleanup of 2026-12-12 closed #1457 (GitHub
  starts no job) while the stop still held. `pnpm backlog:check` flags every
  note older than two days, "close it, or act on it".
- **The morning check ran nothing.** Its run that morning had no access to
  either repository, so it read no run, ran no tests and posted nothing on
  the board. It has never commented on #1457, where its results go, since it
  was set up on 2026-12-08.
- **A fix was lost.** #70's fix, its tests and its doc sat uncommitted when
  the session building it hit its usage limit on 2026-12-11.
- **CI stopped.** Running the unit tests on every push used about 2,380
  minutes in four days, past the 2,000 a month a private repository gets.
- **An item can't be built.** #1250 needs branch protection, which GitHub
  gives a private repository only with Pro.
- **The hooks didn't run.** This session started in `/home/user`, above both
  repositories, so `.claude/settings.json` wasn't read: no board at the
  start, no gate before an edit, no stop gate.

Each was a written rule that nothing checked. Meanwhile what a session reads
keeps growing: `CLAUDE.md` is 561 lines (31 KB), the roadmap 1,846, the five
ledgers 10,700, `docs/cloud-runs.md` 1,540, and 223 plans.

## Part 1: make the rules that failed into checks

1. **Notes that wait on a condition.** A `standing` label for a note that
   names its end ("stays open until Actions starts jobs again").
   `backlog-check.ts`'s rule 2 skips them, and a cleanup closes one only with
   a comment saying the condition is met. Board #1215 names the label.
   *Size: an hour.*
2. **Scheduled tasks report or are flagged.** Every scheduled task ends by
   posting one comment, success or failure, on a standing note "Scheduled
   runs". `backlog:check` flags that note when its last comment is older
   than 26 hours. First, the user attaches both repositories to the morning
   check. *Size: an hour, plus the user's step.*
3. **Work in progress reaches GitHub.** A `PostToolUse` hook, in the cloud
   only: when a `claude/` branch has had uncommitted changes for 20 minutes,
   it says "commit and push your work in progress now". The Stop hook
   doesn't cover this: it runs at a turn's end, and the session that lost
   #70's fix was cut off in the middle of one. *Size: an hour.*
4. **The hooks run in every cloud session.** The environment's setup script
   writes `/home/user/.claude/settings.json`, pointing at the hooks in
   `/home/user/aleph/.claude/hooks/`. `findRoot` (`.claude/hooks/io.mjs`)
   walks up from where the session started and finds no `.git` there; it
   falls back to `./aleph` when the session starts above it. *Size: an hour, and the
   user's approval of the environment change.*
5. **CI that fits the plan.** Either the code goes public with the website
   (#71): public repositories get Actions minutes and branch protection
   free, which also unblocks #1250. Or GitHub Pro, about $4 a month. Either
   way, #1453 moves the run to nightly. *The user's call.*

## Part 2: fewer and shorter documents

6. **`CLAUDE.md` at 200 lines or fewer.** It keeps what every session needs:
   what Aleph is, the repository's layout, the twelve rules, and one table,
   "before you change X, read Y", in place of the current pointers to the
   ledgers, the repo map, `find-similar`, the READMEs, the copy guide and
   Codebase-Memory (about 150 lines of prose today). The org serialization
   rules (69 lines) move to `docs/engine.md`, with a line each left here.
   The backlog's and the board's paragraphs (about 60 lines) move to
   `docs/backlog.md` and #1215, with five lines left here. A test in
   `scripts/quality/` fails at 200 lines, as the file-size ceilings do.
7. **The roadmap holds what is ahead.** "Where things stand" becomes one
   line a phase. The rationale lines of shipped stages ("✅ shipped; its
   rationale is archived") go. The Decisions log moves to
   `docs/archive/decisions.md`, appended to. A target of 600 lines.
8. **One list of what's open.** "What's next?" reads the backlog, the
   roadmap and four ledgers today. Each ledger's open findings become
   backlog items, labelled by ledger, and the ledgers become reference: what
   was measured, and how. The test audit, closed on 2026-12-09, moves to
   `docs/archive/`.
9. **Cloud runs by month.** `docs/cloud-runs.md` keeps the current month's
   rows. Earlier months go to `docs/archive/cloud-runs/<month>.md`.
10. **A routing line only where a subagent runs.** An item with no `Run:`
    line is worked inline by the session that takes it. The line and its
    axes stay for subagent work, where they choose the model.

## Part 3: keep it from growing back

11. **A budget for what a session reads at its start.** `CLAUDE.md` plus
    the hooks' output, 12,000 tokens at most, checked by the
    session-scoreboard hook, which prints the count.
12. **A rule joins `CLAUDE.md` with its check,** or with a line saying why
    none can be written. The same goes for the board's page.

## The order

Part 1 first, items 1 to 4: four hours and the user's two steps (the
scheduled task's repositories, the environment's setup script). Then item 5,
the user's call. Part 2 is one session for items 6 and 7, one for item 8,
and an hour for items 9 and 10. Part 3 goes in with item 6.

## For you to decide

1. Items 1 to 4 as written.
2. Item 5: public code with the website, or Pro.
3. Items 6 to 10, each on its own. Item 8 changes how "what's next?" runs,
   and item 10 changes the routing rule you set on 2026-11-20.
4. The two budgets: 200 lines for `CLAUDE.md`, 12,000 tokens at a start.
