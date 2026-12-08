# Code health: measure it, then hold it with gates that pass or fail

Planned 2026-11-30 on Sonnet 5.5, on main at ab316f58. Stage CH. Desktop,
org, api, shared, site and embeddings (every package). No migration. No
change to what a load builds, so `LOAD_VERSION` stays as it is. No screen, no
string a person reads, no motion. Examples are invented.

The user's ask, 2026-11-30: "our code base is getting big, and some files are
too large to fit your context window, so it's likely that there's been code
duplication and other AI-coding shortcomings. A cloud session looking at the
repo even told me there's no linting. I don't know how well commented the
code is; I have no idea where security stands." He wants four things: every
known AI-code pitfall named, a way to assess Aleph against them, a place in
the roadmap, and every guardrail that can be put in place so that a command
passes or fails with no one judging.

The evidence for the pitfall list, the tool table and the baseline method is
in [`code-health-research.md`](./code-health-research.md) (a research pass of
2026-11-30, with sources and a list of what it could not verify). This plan
holds the decisions and the build.

## What the backlog already held

Found after the first draft: two items filed on 2026-11-22 from the user's
chats cover the same ground, and the roadmap never named them. The test
suite's audit (01a2053f-d965) and the codebase's cleanup (01a2053f-d96d-7c,
duplicated helpers, fixes at a symptom, dead code, the Electron boundary,
convention drift, dependency sprawl). Both are Ask first, planned on Fable,
queued after EA15 and the four items placed after it, and the cleanup waits
for the test audit so its passes lean on a suite known to hold. The cleanup's
accepted changes also name a fourth ledger, `docs/code-health-audit.md`.

This plan keeps every decision of those items and adds what they lack: the
tools that find (so the audit is numbers a command reproduces), the security
audit, and the gates and navigation tools that stop the debt growing while the
cleanup waits. The cleanup item is CH3. The mutation testing folds into the
test audit (CH4 below). Nothing in them is reopened.

## What is there today (read 2026-11-30)

- ESLint 9 and Prettier are root devDependencies and `pnpm lint` is wired
  through Turborepo, but no ESLint config exists anywhere, so the command
  checks nothing.
- No git hooks. The one workflow, `.github/workflows/ports.yml`, runs by hand.
- `tsc` strict is on in every package. `noImplicitReturns` is on.
- About 1,570 TS and TSX files and 310,000 lines. The largest: `OutlineItem.tsx`
  4,547 lines, `services/blocks.ts` 4,082, `workspace-session.ts` 3,876,
  `GraphView.tsx` 3,386, `services/placements.ts` 3,036. A 4,500-line file is
  about 60,000 tokens, which is a third of a session's working space before
  any edit.
- Many unit tests already hold an architecture rule to a measurable fact
  (`statement-scans.test.ts`, `org-writer.test.ts`, `kept-index.test.ts`,
  `list-rows.test.ts` and others named in CLAUDE.md). They are the model for
  every gate here: a rule written as a command.
- CLAUDE.md's "No Orphaned Code" and rule 10 ("Decorate, don't duplicate")
  rely on a session remembering them. No tool checks either.
- Comment quality and security are unmeasured.

## The pitfalls, in the order they cost Aleph most

The research lists 19 groups. These are the ones that bite here, each with the
command that catches it.

| Pitfall | What it looks like in Aleph | Caught by |
|---|---|---|
| Context blindness, duplication | A helper written again beside `@aleph/shared`'s; a parallel path beside an existing gesture rule | jscpd, `sonarjs/no-identical-functions`, `pnpm find-similar` (CH2) |
| Dead and orphaned code | Exports nothing imports, services for a removed feature, an old component beside the new | knip |
| Oversized files and functions | The five files above | File-size ceiling, `max-lines-per-function`, complexity limits |
| Swallowed errors | `catch {}` in the save or load path: a silent loss of a user's org text | `no-empty`, `no-floating-promises`, a rule that a catch rethrows, logs or carries a reason |
| Security | SQL built from strings, an org link's path joined onto the folder, `shell.openExternal` on a note's link, org text rendered as HTML, an IPC channel name the bridge does not allow-list | Custom `no-restricted-syntax` rules, `no-unsanitized`, semgrep, the packaged-app check, gitleaks |
| Type escapes | `as any`, `as unknown as`, `!` on a SQLite row (better-sqlite3 returns `unknown`) | typescript-eslint strict-type-checked, `type-coverage`, counters |
| Weak tests | A test that passes with the feature deleted | `eslint-plugin-vitest`, coverage floors, Stryker on the critical paths |
| Architecture erosion | A component importing `electron/main/services`; a cycle between services | dependency-cruiser |
| Fake or bad packages | An invented name, a lookalike, an install script | `pnpm audit` and osv-scanner, lockfile-lint, a new-dependency note |
| Style and name drift | `getBlock` and `loadBlock` for one idea | Prettier, naming rules, a banned-synonym list from the glossary |

Three things no command can check, named here so nobody expects them:

1. Whether a new component breaks rule 10. The proxy is jscpd over
   `src/components` plus dependency-cruiser's rule on what a component imports.
2. Whether a comment says why. The proxy is a rule that every lint
   suppression and `@ts-expect-error` carries a written reason, and a count of
   TODOs that may only fall.
3. Whether a new name is a synonym of an old one. The proxy is a banned-names
   list kept in `docs/glossary` terms, grown as each case is found.

## The method: a ratchet

Every measure gets a committed number. A check fails when a number rises. A
script lowers a number when it falls, so the gain is kept. Old violations are
frozen where they are and new ones fail the first time. No one reads a diff to
decide. This is what makes a 310,000-line backlog of findings workable: the
backlog stops growing on the day the gates go in, and the burn-down (CH3)
spends effort in the order that pays most.

The files the ratchet keeps, all committed:

- `docs/quality/baseline.json`: the twelve measures below, per package and
  folder.
- `eslint-suppressions.json`: ESLint's own bulk suppressions (built in since
  ESLint 9.24): file, rule, count.
- `.dependency-cruiser-known-violations.json`.
- `.jscpd.json`: the duplication threshold, set to today's value.
- `docs/quality/file-size-ceilings.json`: every file over the global limit has
  a ceiling equal to its length today and may only shrink.
- Counters inside the baseline for `as any`, `as unknown as`, `@ts-ignore`,
  `eslint-disable`, `.skip`, `.only` and TODO.

**Anti-gaming.** Two things protect the gates from the session they bind:

1. A Claude Code `PreToolUse` hook denies edits to the lint, knip, depcruise,
   jscpd, budgets and CI configs and to the baseline files. A change to them
   goes through the user.
2. `pnpm check:ratchet` compares the baseline against the last commit and
   fails if any number rose, unless the commit's message starts with
   `ratchet:`, which makes a loosening visible in the history.

## The twelve measures (CH0's baseline)

Per package and per top-level folder:

1. Size: files over 500, 1,000 and 2,000 lines; the 20 largest; functions over
   100 lines.
2. Complexity: functions over cognitive complexity 15 and cyclomatic 20, the
   30 worst.
3. Type safety: type-coverage percent; the counters above.
4. Lint: strict-type-checked violations by rule and package.
5. Duplication: jscpd percent and clone count; clones across packages listed
   apart.
6. Dead code: knip counts by kind (files, exports, types, dependencies,
   unlisted dependencies).
7. Architecture: dependency-cruiser violations by rule; cycles.
8. Dependencies: direct count per package; known vulnerabilities; packages
   with install scripts; packages published in the last 30 days.
9. Security: semgrep findings by severity; gitleaks; the Electron checks
   (window settings, fuses, CSP, IPC handlers with no schema,
   `shell.openExternal` call sites, SQL strings built by interpolation).
10. Tests: coverage per package; `.skip` and `.only`; Stryker's mutation score
    on three or four critical-path modules.
11. Comments: TODO and FIXME counts; the comment-to-code ratio per folder,
    with outliers listed; suppressions with no reason.
12. Hotspots: each file's change count in git, times its complexity. A large,
    complex, often-changed file is where a split pays first.

## Decisions made in this plan

The user's word of 2026-11-30 asks for deterministic guardrails, which is the
approval that blocking needs.

1. **The gates block.** A failing check stops a commit (lefthook) and stops a
   Claude Code session from finishing (the `Stop` hook). The global rule that
   tests don't block merges names tests. A gate here is a lint, a size, a
   boundary. It runs on changed files and takes seconds, so it is a different
   thing. The test suites stay on demand. (Since 2026-12-03 the unit tests
   also run on every push to main, at the user's word; see 2.)
2. **Local first.** The repo is private and work lands on main, so the gates
   run on the Mac and in cloud sessions through the committed
   `.claude/settings.json`. GitHub Actions, Socket and CodeQL send code to
   outside services. They wait for the public release (the parked
   `website-p7` branch), where required checks protect other people's pull
   requests. This is a later addition to the same design and changes nothing
   built here. **Lifted for the unit tests alone, 2026-12-03** (the user's
   word): they run in GitHub Actions on every push to main and block nothing
   (`.github/workflows/unit.yml`, macedotavares/aleph-backlog#1248,
   `docs/testing.md`, On every push). The gates and the scanners stay as
   written here. **Held again 2026-12-08** (the user's answers on
   macedotavares/aleph-backlog#1434): the gates stay local until the public
   release, and the packaged-app spec, in place of a run in Actions, joins
   the routine at a stage's end (`docs/testing.md`, The routine). Updates are
   watched without Actions: GitHub's Dependabot alerts (a repository setting,
   no pull requests), and a check in `pnpm audit:deps` that fails when the
   installed Electron is outside its three supported majors or behind its
   line's latest release.
3. **ESLint 10, flat config.** ESLint 9 reached end of life on 2026-08-06.
   typescript-eslint's `strictTypeChecked` and `stylisticTypeChecked` are the
   core. CH1's first step is checking each plugin's peer range on ESLint 10
   (the research could not confirm it for sonarjs, unicorn, react-hooks or
   the vitest plugin). A plugin that does not support 10 waits for its
   release, and the gate gets its job from a custom rule.
4. **Prettier stays; Biome is not adopted.** Biome's type-aware rules cover a
   subset of typescript-eslint's `no-unsafe-*` family, and two linters mean
   two rule surfaces for a session to keep straight.
5. **Custom rules for Aleph's own risks**, as `no-restricted-syntax` selectors
   or small local rules, each with a fixture test: no template literal inside
   `.prepare()` or `.exec()`; no `shell.openExternal` outside one checked
   helper; no `eval` or `new Function`; no `innerHTML`; a `catch` must
   rethrow, log through the project's logger or carry a `why:` comment; no
   `.prepare()` inside a loop.
6. **The Electron check is a test.** A short Playwright spec against the
   packaged app asserts the window settings (`nodeIntegration` off,
   `contextIsolation` on, `sandbox` on), a CSP, `window.require` undefined,
   and the fuses. It runs with the rest of the e2e suite and uses the
   scratchpad build (`E2E_APP`). `electronegativity` runs once as a scan only,
   since its maintenance is in doubt (run 2026-12-08, no new finding:
   `docs/quality/security-findings.md`, The Electronegativity scan).
7. **A session reads less, finds more.** CH2's tools exist because the cause
   of most pitfalls is a session that could not see the code that already
   exists.

## Where it goes in the roadmap

A new stage in phase 1, **CH**, with its own section in `docs/roadmap.md`
beside EA. The user asked whether it is next. The answer, read against the
queue:

- **Ahead of it:** the held critical item (`blocks-gone-for-good.md`, data
  loss on a reopen), since a critical bug comes first and the user's rule is
  one piece of work at a time. The `CLAUDE.md` move to `engine.md`
  (01a22bdd-433c) is small and independent.
- **Beside EA15.** EA15's rule is that it never pauses and
  that work which does not change what its parts change runs beside it, in its
  own worktree. CH0 to CH2 add tools and read the code. They change no
  behaviour. They wait on one thing: while an EA15 worker measures it holds
  the measuring lock, and a type-aware lint of 310,000 lines is a heavy
  process that would disturb the timings, so it takes the same wait as a build
  or a test run.
- **CH3 (burn-down) is the cleanup item, where the user put it.** It waits
  for the test audit, and its passes over engine code wait for EA15's end
  (the user's decisions of 2026-11-22 and 2026-11-21). Two things do not
  wait: a security finding of data loss or code execution is filed critical
  as its own item, and the ratchet from CH1 freezes today's violations so the
  debt stops growing while CH3 waits.
- **CH4 is the test audit's mutation testing,** as the user scoped it on
  2026-11-22, so it is no part of its own.

## Parts

Each part's checks name what passes, and each lands as its own commit. CH0 to
CH2 are one stage and ship together: the commit that completes CH2 raises
Aleph's version, gets its tag and moves the stage's write-up to the archive
(`docs/roadmap.md`, Cross-roadmap conventions). CH3 is a standing burn-down
filed as backlog items. CH4 is a stage of its own.

### CH0: the security audit and the baseline (1 to 2 sessions)

Read-only on the product code. Tools are installed in the scratchpad, never in
the repo, so a live dev tab sees no reload.

1. **Security first**, since it has the highest value for the least work (a
   few dozen call sites): the Electron settings and fuses, every IPC handler
   and whether its payload is validated, the preload bridge's channel
   allow-list, every `shell.openExternal`, every path joined from a file's
   content, every SQL string built by interpolation, every place org or web
   text reaches the DOM as HTML, the `.env.example` and fixtures for secrets
   (a gitleaks pass over the whole history, which the website plan wants
   anyway). Findings go in `docs/quality/security-findings.md`, each with a
   severity and a fix item filed in the backlog. A finding of data loss or
   code execution is filed critical.
2. **The baseline script**, `scripts/quality/baseline.ts`, writes the twelve
   measures to `docs/quality/baseline.json` and a readable report to
   `docs/code-health-audit.md`, the fourth ledger the user accepted on 2026-11-22, including the time each tool takes (the
   type-aware lint is slow on this size; CH1's hook design reads this number).
3. **The sizing**: the number of files over 2,000 lines and their hotspot
   order. It turns CH3 from a guess into a list, and this plan's CH3 estimate
   is replaced by that count.

Checks: the baseline script runs twice on one commit and writes identical
files; the report names the worst offender in each measure; every finding has
a file and line.

### CH1: the gates (2 to 3 sessions)

In this order, each a commit:

1. ESLint 10 flat config at the root, one project-service tsconfig per
   package, typescript-eslint strict-type-checked, the core limits
   (`max-lines`, `max-lines-per-function`, `complexity`, `max-depth`,
   `max-params`, `no-console`, `no-empty`), `sonarjs`, `unicorn` (cherry-picked
   rules), `react-hooks`, `no-unsanitized`, `eslint-comments`, `vitest`, and
   the custom rules of decision 5. Run `eslint --suppress-all` once to write
   `eslint-suppressions.json`. A seeded violation of each rule has a fixture
   test that fails before the rule exists.
2. knip with the workspace map (Electron main, preload and renderer entries,
   Vitest, Playwright, Astro), each issue kind at `warn` and tightened to
   `error` as its count reaches zero, with its counts committed in the
   baseline.
3. dependency-cruiser with CLAUDE.md's rules 1, 2 and 3 and the package
   direction `shared <- org <- desktop and api`, plus cycles, and the
   known-violations file.
4. jscpd at today's percent as the threshold, `--min-tokens` tuned on the
   baseline run, tests and generated files ignored.
5. `pnpm check:ratchet`: the counters, the file-size ceilings, the
   baseline-against-last-commit comparison, the `ratchet:` marker rule.
6. lefthook: on a commit, the changed files through ESLint, Prettier, type
   check, knip and dependency-cruiser, jscpd on the changed files, gitleaks,
   the ratchet. A budget of 30 seconds, set from CH0's timings; a check that
   cannot meet it runs at `Stop` and in the full run only.
7. Claude Code hooks in the committed `.claude/settings.json`: `PostToolUse`
   on an edit to a TS file runs ESLint and Prettier on that file and returns
   what remains; `PreToolUse` protects the config and baseline files and
   refuses `--no-verify`; `Stop` runs the ratchet and the changed-file checks
   and keeps the session going until they pass, within a 60-second budget.
   The hook event names are checked against the current Claude Code docs
   before this step (the research wrote them from memory).
8. The Electron packaged-app spec (decision 6), `pnpm audit` and osv-scanner,
   lockfile-lint, and the rule that a new dependency gets a line in
   `docs/dependencies.md` with its reason, checked by a script.

Checks: each gate fails on a seeded violation and passes on main; a commit
that raises a number without `ratchet:` is refused; the `Stop` hook returns
control to the session on a failing check (shown by running it against a
seeded violation); the full gate run's time is written in the baseline.

### CH2: tools for the next session (1 session) (built 2026-12-08)

Built: `pnpm find-similar` 2026-12-02; the repo map, the README check and the
folder READMEs, the scoreboard and the reminder 2026-12-08
([`ch2-readmes-and-repo-map.md`](./ch2-readmes-and-repo-map.md)). Two choices
differ from the text below: the repo map is read with the TypeScript compiler
the repo already holds (no tree-sitter), and the README import rule is generated
into `docs/quality/readme-rules.json` for dependency-cruiser.

The cause of duplication is that a session cannot see what exists. These put
it in reach:

1. `pnpm repo-map`: a ranked map of exported symbols per package (tree-sitter
   tags ranked by how often they are referenced, in the manner of Aider's
   repo map), written to `docs/repo-map.md` and regenerated at commit by
   lefthook so it cannot go stale.
2. (Built 2026-12-02, `docs/quality/gates.md`, Finding what exists, on the
   TypeScript compiler already in the repo and no ts-morph, so no dependency
   is added.) `pnpm find-similar <name or signature>`: searches exported function names,
   their signatures and a hash of each normalised body, built on ts-morph.
   It finds a renamed copy that jscpd misses. CLAUDE.md gains one line for it
   (a new rule: run it before writing a helper), and a `UserPromptSubmit` or
   `PreToolUse` reminder points to it when a session creates a new file in
   `lib/`, `utils/` or `services/`.
3. A `README.md` of three lines in every directory under a package's `src`
   and `electron/main` (purpose, what it exports, what it must not import),
   checked for existence by a script and for its import rule by
   dependency-cruiser.
4. A SessionStart line printing the ratchet scoreboard, as the stale-branches
   hook does.

Checks: `find-similar` finds a seeded renamed duplicate that jscpd misses; the
repo map regenerates identically on an unchanged tree; the README check fails
on a folder with none.

### CH3: the burn-down (the codebase's cleanup item, 01a2053f-d96d-7c)

Ordered by the baseline's consequence classes, each pass reviewable and
revertable alone, at the user's approval (the item is Ask first), after the
test audit:

1. Correctness findings from the type-aware rules (`no-floating-promises`,
   `no-misused-promises`, swallowed catches in save and load).
2. Dead code, one package a session. knip's `--fix` runs in its own commit and
   the package's guarded tests run after it.
3. Duplicated helpers merged, the canonical ones written into
   `docs/engine.md` by area.
4. The large files, one a session, from the hotspot list, each with its
   characterisation tests first where the critical-path list says so. The
   ceiling in `file-size-ceilings.json` drops when the file does. CH0's
   baseline (`docs/code-health-audit.md`, The sizing) counts **7 files over
   2,000 lines**, 6 of them source and 1 a test, so the step is 6 sessions,
   in the hotspot order the ledger gives: `OutlineItem.tsx`,
   `workspace-session.ts`, `Outliner.tsx`, `services/blocks.ts`,
   `GraphView.tsx`, `services/placements.ts`. The test file
   (`org-sync/reload.test.ts`) is split with the source it tests. The 27 files
   between 1,000 and 2,000 lines are the next tier, once the first six are done.
5. A standing rule for feature work, in force from CH1: a commit that touches
   a file may not raise that file's suppression count, so the debt falls as
   the code is worked.

Security fixes are not in this list. Each is an item of its own from CH0.

**Where CH ends** (the user's answer of 2026-12-08, of three: these four
steps; these and the type escapes at zero; every gate at zero). CH3 is done
when steps 1 to 4 are:

- Step 1, correctness: done 2026-12-08 (the type-aware rules' correctness
  findings at zero).
- Step 2, dead code: done 2026-12-08 (knip at zero in every kind).
- Step 3, the duplicated helpers: the twelve clones left on 2026-12-08.
  Groups M and N merged six of them the same day. Of the six left, 7 and 28
  have their answers (the clause row's split, the design system), and four
  are in files other sessions hold: OutlineItem's 15 and 18, session 14 and
  document 34 (`docs/plans/merge-duplicates.md`, Where it stands).
- Step 4, the six files over 2,000 lines split, one a session.

What stays frozen then (on 2026-12-08: 2,203 lint findings, 21 more files over
their ceiling, 136 boundary violations, 288 `as unknown as`) gets no pass of
its own. It falls by step 5's rule as the code is worked, and the ratchet
keeps each number from rising. CH4 ends with the test audit. CH3 ships as a
stage at the commit that completes step 4: its mark in `docs/roadmap.md`, the
version, the tag and the archive move (`docs/roadmap.md`, Cross-roadmap
conventions).

### CH4: mutation testing (inside the test audit, 01a2053f-d965)

Scoped as the user accepted on 2026-11-22: `@aleph/org` and `@aleph/shared`'s
rules, and on the desktop a rule switched off on purpose and the test seen to
fail. The gates add coverage floors per package and the lint rules for weak
tests, which the audit can use.

## What can break, and what catches it

- **Noise.** A rule that fires a thousand times on code that is fine trains
  everyone to ignore the gate. Each rule is turned on with its count in view;
  a rule over 500 findings in one folder is tuned or frozen in the
  suppressions before it blocks.
- **Slowness.** The commit and `Stop` checks have time budgets (30 and 60
  seconds). CH0 measures, and a check over its budget moves to the full run.
- **Gaming.** The hooks and the `ratchet:` marker (above). A count per file
  lets a violation move inside its file without being caught; the gate accepts
  that.
- **Disturbing the measurement.** The EA15 lock rule above. CH tools run in
  the CH worktree and wait for the lock like a build.
- **The gates themselves rotting.** The baseline holds each tool's version;
  the ratchet script has its own unit tests; a gate that stops failing on its
  seeded violation fails the fixture test.

## Verification

The fixture tests are unit tests (`pnpm test:guarded <files>`). The Electron
spec is an e2e spec against a scratchpad build. The gates' timings are
written in the baseline. Efficiency: no gesture in the app changes, so no
entry joins `audit/gestures.spec.ts`; the efficiency ledger is untouched.

## To check when CH1 starts

From the research's list of what it could not verify: each plugin's peer range
on ESLint 10; that `--suppress-all` works unchanged in ESLint 10; the current
release of jscpd, type-coverage and lockfile-lint; whether knip has gained a
native baseline; the Claude Code hook event list; and the pricing of Socket
and CodeQL on a private repository, for the public release.

## Routing (for the backlog's lines)

- CH0 security audit: opus/medium (judgment on what counts as a risk).
- CH0 baseline script and CH1: sonnet/high (configs and scripts with checks
  that decide).
- CH2: sonnet/high.
- CH3 and CH4: the existing items' own routing lines (fable/high planners,
  opus/medium executors).

## Backlog

Filed 2026-11-30 in Tests & tooling: CH0, CH1 (Ask first) and CH2, each with
its routing line, and a row in Next up after the EA row. CH3 and CH4 are the
two existing items above, each with a note of this reconciliation.

CH1's last step is the pointer in `CLAUDE.md`, in the commit that ships it: a
line each for `docs/code-health-audit.md` and `docs/quality/baseline.json`
beside the other ledgers, and the one new rule, that a commit raising a
baseline number starts with `ratchet:`. CH2 adds the line for
`pnpm find-similar`. The CH1 item holds this as "DO NOT FORGET" and is not
ticked until `CLAUDE.md` names them.
