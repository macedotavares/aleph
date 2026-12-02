# The gates

The commands that pass or fail on Aleph's own rules, built in stage CH1
(`docs/plans/code-health.md`). Each gate freezes what was already there on
the day it went in and fails on anything new. This file says what each gate
runs, where its configuration is, and how to keep it. The numbers are
CH0's baseline (`docs/code-health-audit.md`) read against what each gate
reports on its first run.

## Lint

```
pnpm lint            # eslint packages
pnpm lint:prune      # lowers eslint-suppressions.json after violations were fixed
```

- Configuration: `eslint.config.mjs` at the root. ESLint 10, flat config,
  typescript-eslint's `strictTypeChecked` and `stylisticTypeChecked` through
  the project service, then the core limits, a cherry-picked list of
  sonarjs and unicorn rules, `react-hooks`, `no-unsanitized`,
  `eslint-comments`, the vitest rules for tests, and Aleph's own rules.
- The project service reads the nearest `tsconfig.json` of each file. The
  desktop package has a program for each folder: `src` (the renderer),
  `electron` (the main process, which `tsconfig.node.json` also names),
  `e2e`, `audit`, `scripts` and `test-support`, each a small `tsconfig.json`
  beside the code that extends the package's. Those for `e2e` and `audit`
  had no program before: nothing type-checked them. A `tsc` over them
  reports 110 and 33 errors (2026-12-02), which the gate does not read.
  `packages/shared/scripts` has a program as well.
- Rules for Aleph's own risks: `scripts/quality/eslint-rules` (no SQL built
  from a template or a concatenation, no `shell.openExternal` outside
  `openUrl` in `electron/main/workspace.ts`, no `dangerouslySetInnerHTML`, no
  `.prepare()` in a loop, a `catch` that rethrows, logs with `console.error`
  or `console.warn`, or carries a `why:` comment). Each is a rule of its own,
  so the suppressions count it apart.
- **Frozen.** `eslint-suppressions.json` holds every violation the gate found
  on its first run, by file and rule with a count. ESLint reports a file's
  violations of a rule once their count passes the frozen one. Fixing
  violations leaves the file's entry too high: `pnpm lint:prune` lowers it,
  and the lowered file is committed.
- **The memory the run needs.** The type-aware run reads 1,600 files in one
  process and peaks near 5 GB. `pnpm lint` raises Node's heap to 8 GB; a
  plain `eslint` run stops at the default ceiling.
- **Held by a test.** `scripts/quality/eslint-rules/aleph-rules.test.ts`
  lints seeded violations (`fixtures/`, one `// seed: <rule>` line above the
  line each rule must report) with the real config. It fails when a rule
  stops reporting, is switched off or is no longer an error. Run it with
  `pnpm test:guarded ../../scripts/quality/eslint-rules/aleph-rules.test.ts`
  in `packages/desktop`. The fixtures hold violations on purpose: leave them
  as they are, and keep a formatter off them, since a seed names the line
  below it.
- Tests and the harnesses that run the app (`e2e`, `audit`, `test-support`,
  `*.test.ts`) are exempt from the function length and complexity limits,
  from `no-console` and from the rules for SQL, `catch` and `openExternal`.
  Scripts under `scripts/` may log.

## Dead code

```
pnpm knip
```

- Configuration: `knip.json` at the root, a workspace map for the root's
  own scripts (`scripts/quality`), the desktop package (the end-to-end
  specs, the audit harness, scripts and test helpers are entries; the
  `electron-vite`, `vitest` and `playwright` plugins read the main process,
  the preload, the renderer and the tests from their own configs), the
  shared package (`soffice` is the formula oracle's binary), and the site
  (`astro` reads its pages; `.astro` files are followed). The lint
  fixtures are ignored: they hold unused exports on purpose.
- `graphology-layout-forceatlas2` is ignored in the desktop workspace: the
  Graph audit's harness (`audit/graph`) has its own `package.json` and its
  own install, and a worker of it imports the package.
- **Each kind of issue has a severity in `rules`.** A kind whose count is zero is
  `error`: a new finding fails the run. A kind whose count is not zero is
  `warn` and is printed, and CH3 clears it. When a kind reaches zero it is
  switched to `error` in the same commit. Counts today (2026-12-02): 2 unused
  files, 188 unused exports, 42 unused types, 5 unused dependencies, 3 unused
  devDependencies, 1 duplicate export. Every other kind is at zero and an
  error.
- **Counts in the baseline.** `docs/quality/baseline.json` holds the count of
  each kind (measure 6, `pnpm quality:baseline`). `scripts/quality/knip-gate.test.ts`
  holds three facts: the severities agree with the counts, a run of knip on the
  repo passes and finds no more of any kind than the baseline holds, and knip
  with these severities fails on a seeded error kind (a dependency nothing
  lists) and passes on a seeded warn kind (an export nothing uses). Run it with
  `pnpm test:guarded ../../scripts/quality/knip-gate.test.ts` in
  `packages/desktop`. Knip has no baseline file of its own (6.50.0): its
  `--max-issues` counts all kinds together, so a count for each kind is kept
  here, and the ratchet fails when a regenerated baseline holds a higher one (The ratchet, below).
- A dependency knip calls unused may be loaded by a name it cannot see (a
  worker's `import()`, a binary a script runs). Check before removing one.

## Architecture

```
pnpm depcruise       # depcruise packages --ignore-known
```

- Configuration: `.dependency-cruiser.cjs` at the root. Rules, each an
  error: **rule 1 and 2, the desktop package.** The renderer (`src`) and the
  main process (`electron`) import each other never (the preload bridge is the
  one door), the preload imports no main-process file and no renderer file,
  a component imports no data service (`src/services`) and no `lib/ipc.ts`, a
  hook imports no component, the renderer data service imports no component
  and no hook, and the main process's services import nothing from the IPC
  registry. **Rule 2, the server:** a tRPC router never imports the database
  folder, a service never imports a router. **Rule 3 and the package
  direction `shared <- org <- desktop and api`:** shared imports no package, org
  imports shared alone, embeddings imports no app package, the server and the
  client never import each other, the site imports no app. Shipped code never
  imports a test or a test helper, and an import cycle is a violation.
- Only shipped files answer to the layering: tests, the harnesses (`e2e`,
  `audit`, `test-support`) and the helpers they share may reach across it.
- **Frozen.** `.dependency-cruiser-known-violations.json` lists the 251
  breaches the gate found on its first run (162 cycle edges, 71 components
  importing the data service, 12 components importing the IPC bridge, 6 hooks
  importing a component). `--ignore-known` hides them and fails on any other.
  Delete an entry when its import goes: `pnpm depcruise --no-ignore-known`
  shows what is still listed. The baseline runs without `--ignore-known`,
  so its counts include them.
- **Held by a test.** `scripts/quality/depcruise-gate.test.ts` cruises a small
  project written for the test, with one breach of every rule and one cycle,
  and holds that the repo's config reports each on the file it was seeded
  in, reports nothing on the imports the layering allows, and fails the run. It also holds that the
  repo passes with the known violations ignored, and that the known list
  holds no more of a rule than the baseline counts. Run it with
  `pnpm test:guarded ../../scripts/quality/depcruise-gate.test.ts` in
  `packages/desktop`.

## Duplication

```
pnpm jscpd           # jscpd --baseline .jscpd-baseline.json --fail-on-new-clones
```

- Configuration: `.jscpd.json` at the root. TypeScript and TSX under
  `packages`, 50 tokens and 5 lines at least. Tests, the harnesses
  (`e2e`, `audit`, `test-support`, `test`), fixtures, declaration files and
  the generated icon file (`fluent-icons.ts`) are ignored. jscpd resolves the
  config's `path` from the config's own folder.
- **Two limits, both from today's tree.** The threshold is today's
  duplication, 0.72% of source lines (1,236 of 172,133, 116 clones): the run
  fails above it. `.jscpd-baseline.json` lists the 116 fingerprints of today's
  clones: the run also fails on a clone with a fingerprint it does not hold,
  so a new clone fails while the percentage still sits under the threshold
  (the threshold alone leaves room as clean code is added). `jscpd --baseline
  .jscpd-baseline.json --update-baseline` drops the entries of clones that
  have gone; commit it with the change that removed them. A threshold that has
  fallen is lowered by hand, in a commit of its own; the ratchet fails when it rises (below).
- **Tuning.** `--min-tokens` was compared on the baseline run (2026-12-02):
  40 tokens finds 190 clones (1.09%), 50 finds 116 (0.72%), 70 finds 41 (0.33%),
  100 finds 13 (0.15%). Of the 116 at 50, 65 are 5 to 9 lines: the size of a
  helper written again, which the gate is for. At 70 those are gone; at 40
  the extra 77 are mostly slices of functions already counted. So 50, which
  is also what CH0 measured.
- The run takes 0.2 s.
- **Held by a test.** `scripts/quality/jscpd-gate.test.ts`: the repo passes, a
  file copied whole fails the threshold and the baseline, the same copy among
  tests, generated files and fixtures raises nothing, and the fingerprint
  count matches the baseline's count of source clones. Run it with
  `pnpm test:guarded ../../scripts/quality/jscpd-gate.test.ts` in
  `packages/desktop`.

## The ratchet

```
pnpm check:ratchet                      # the working tree against HEAD
pnpm check:ratchet --staged             # the staged files against HEAD
pnpm check:ratchet --message-file <f>   # as --staged, and the commit-message rule on the text in <f>
pnpm check:ratchet --skip-rises         # the counters and the file sizes alone
pnpm check:ratchet --tighten            # lowers the ceilings to what the tree holds (never raises one)
pnpm check:ratchet --scoreboard         # prints the numbers and writes nothing
```

The command is `scripts/quality/ratchet.ts`, the rules are functions of data in
`scripts/quality/ratchet-lib.ts`, and `scripts/quality/ratchet.test.ts` holds
each one, and runs the command in a throwaway repository where each rule is
seen to fail on a seeded violation. It reads the working tree with the
TypeScript API (about 2 s for 1,600 files). Four checks, each failing the run
(exit 1; exit 2 when the command could not run):

1. **Counters.** `as any`, `as unknown as`, `<any>`, `@ts-ignore`,
   `@ts-nocheck`, `eslint-disable`, an `eslint-disable` or `@ts-` directive with
   no reason written, skipped and focused tests, TODO and FIXME are counted in
   every file under `packages/` (new files that git has not seen yet included)
   by package and kind (source, test, tooling), and compared with the ceilings in
   `docs/quality/ratchet.json`. A package and kind the file does not list has a
   ceiling of zero. `@ts-expect-error` is not counted: it is the form the lint
   rules ask for.
2. **File sizes.** Each file over the limit of 1,000 lines has a ceiling in
   `docs/quality/file-size-ceilings.json`, its length on the day it went in
   (35 files, 2026-12-02). A file may not pass its ceiling, and a file with no
   ceiling may not pass the limit. This closes the gap the lint gate leaves:
   ESLint freezes a file's `max-lines` at a count of one, so a frozen file can
   still grow there. Lines are counted as `max-lines` counts them.
3. **Against the last commit.** The numbers each gate keeps in a committed file
   are compared with HEAD's copy of the same file: none may rise.
   `docs/quality/baseline.json` (twenty debts: files and functions over their
   sizes, complexity, type coverage, the counters, lint violations by rule,
   clones, dead-code findings by kind, architecture violations by rule, cycles,
   install scripts, semgrep findings by severity, skips, focused tests, TODO and
   FIXME), the ratchet's own two files, `eslint-suppressions.json`, the
   duplication threshold and the clone list, the architecture's known
   violations, knip's severities and `.gitleaksignore`. A file HEAD does not
   hold has nothing to rise from. The suppressions follow the rule of the plan's
   CH3: a rule's total may not rise anywhere, and a file that stood in the last
   commit may not gain violations of a rule it did not have. A file new to the
   commit may hold violations, as long as no rule's total rose, so a split of
   a large file keeps its count.
4. **The marker.** A commit that raises a number starts with `ratchet:` (or
   `ratchet(area):`). With `--message-file` (the commit-msg hook) a rise passes
   when the message starts so and the command lists each one; without the marker
   the commit is refused. Without a message (a run at `Stop`, by hand) any rise
   against HEAD fails, since only a commit can carry the marker.

**Keeping a gain.** A number that fell leaves its ceiling too high, and the next
commit could spend the difference. `pnpm check:ratchet --tighten` lowers every
ceiling to what the tree holds, drops a file that went under the limit, and
never raises one. Run it after work that removed a counted thing and commit the
two files. ESLint's suppressions have `pnpm lint:prune` for the same, and the
baseline is rewritten by `pnpm quality:baseline` (it needs the tools outside the
repo, about 90 s).

**What it leaves out.** A violation can move inside its file with no count
changing (the plan accepts this). The counters read the working tree, so a
partly staged file is counted whole. A file with a ceiling that is renamed or split
needs its ceiling moved to the new name, which the check reads as a raise: that
commit starts with `ratchet:`.

## The commit hook

```
pnpm hooks:install     # lefthook install: writes the git hooks (pnpm install does it too)
pnpm format:fix <files>   # prettier --write on the files named
```

`lefthook.yml` at the root. `pnpm install` runs lefthook's postinstall, which
writes `pre-commit` and `commit-msg` into `.git/hooks`. A git worktree shares
that folder, so the hooks stand for every checkout of the repo that holds a
`lefthook.yml` and the packages' `node_modules`.

**On a commit** (`pre-commit`), these jobs run side by side, each only when the
staged files include one it reads:

| Job | What it runs | Files |
| --- | --- | --- |
| `eslint` | `scripts/quality/hooks/lint-files.mjs`: ESLint with `--pass-on-unpruned-suppressions` on the staged TypeScript files | `packages/**/*.{ts,tsx}` |
| `prettier` | `scripts/quality/hooks/format-check.mjs`: see Formatting below | `*.{ts,tsx,mjs}` |
| `typecheck` | `scripts/quality/hooks/typecheck-changed.mjs`: `tsc --noEmit` for each program a staged file is in (desktop's renderer and main process, org, shared, api, embeddings); a change in shared or org also checks desktop and api | `packages/**/*.{ts,tsx}` |
| `knip` | `pnpm exec knip`, the whole repo | TypeScript, any `package.json`, `knip.json` |
| `depcruise` | `pnpm exec depcruise packages --ignore-known`, the whole repo | TypeScript and the two architecture files |
| `jscpd` | `pnpm exec jscpd --baseline .jscpd-baseline.json --fail-on-new-clones`, the whole repo (0.6 s; a clone's other half sits in a file the commit did not touch, so a changed-files run would miss it) | TypeScript and the two duplication files |
| `gitleaks` | `scripts/quality/hooks/gitleaks.mjs --staged`: a secrets scan of the staged changes | every commit |
| `ratchet` | `pnpm check:ratchet --staged --skip-rises`: the counters and the file sizes | every commit |

**On the message** (`commit-msg`): `pnpm check:ratchet --message-file {1}`. A
number that rose since HEAD passes only when the message starts with
`ratchet:`. The message is not known at `pre-commit`, which is why the rises are
judged here.

**The budget is 30 seconds, and the hook uses 4 to 17.** Measured 2026-12-02 on
the tree of the commit that added it, under the measuring lock, the jobs of a
commit of 1, 5, 20, 50, 100 and 200 staged TypeScript files: 4.4, 6.8, 11.0,
12.6, 15.1 and 16.8 s wall time. The longest job is ESLint on the changed files
(2.4 s for one file, 10.2 s for a hundred in a run of its own), then the type
check (4 to 7 s). What does not fit is the whole lint (43.7 s cold), which
runs at Stop and in `pnpm lint`, and the tests, which no hook runs.

**Formatting.** The code was not written with Prettier: with `.prettierrc.json`
(no semicolons, single quotes, 160 columns, trailing commas, parenthesised arrow
parameters, the best of the settings tried) 514 of 1,599 TypeScript files
already match it, and no setting reaches half. So `format-check.mjs` rewrites
nothing and judges each file by its own history: a file that does not match
Prettier's output now, and did not at HEAD, is left as it is; a file that
matched at HEAD, or that HEAD does not hold, must match. A new file is
formatted from the start, and a formatted file stays so. The failure names the
fix, `pnpm exec prettier --write <file>`, which a session runs on a file it
wrote and never on one it did not. `.prettierignore` leaves out the lint
fixtures (a seed names the line below it), the generated icon file and the
lockfile.

**Secrets.** gitleaks is a Go binary that no npm package ships: `brew install
gitleaks`, or a directory named by `QUALITY_TOOLS` with `bin/gitleaks` in it.
A machine without it prints a warning and the job passes, so a missing tool
never stops a commit it cannot check. `.gitleaksignore` holds the seven
findings of a scan of the whole history (2026-12-02), each a keyboard shortcut
or a checksum the `generic-api-key` rule took for a key
(`docs/quality/security-findings.md`). The ratchet fails on a line added to it
without a `ratchet:` commit.

**Skipping.** `git commit --no-verify` and `LEFTHOOK=0` skip every job. A person
may use either, in their own terminal; a Claude Code session may not (stage
CH1 step 7 refuses them there).

**Held by a test.** `scripts/quality/hooks.test.ts` runs the scripts in
throwaway repositories (the format rule's four cases, a seeded token refused and
a machine without gitleaks passing, nothing to check for files no job covers)
and names each job of `lefthook.yml`. `ratchet.test.ts` holds the
message rule. Run both with `pnpm test:guarded
../../scripts/quality/hooks.test.ts ../../scripts/quality/ratchet.test.ts` in
`packages/desktop`. A seeded violation of each job was also staged in a working
tree and the hook run on it (the commit message of this step lists them).

## What each gate reports today, and how long it takes

Measured 2026-12-02 on 10 cores and 16 GB (darwin arm64), one run at a time
under the measuring lock, on the tree of the commit that added the fourth gate.

| Gate | Command | Frozen today | Wall time |
| --- | --- | --- | --- |
| Lint | `pnpm lint` | 15,738 violations in 1,163 files | 43.7 s full and cold, 4.9 GB peak; 1.5 s with `--cache` and nothing changed; 0.2 to 3 s for one to five files |
| Dead code | `pnpm knip` | 2 unused files, 188 exports, 42 types, 5 dependencies, 5 devDependencies, 1 duplicate | 2.2 s |
| Architecture | `pnpm depcruise` | 251 known violations (162 cycle edges) | 2.1 s |
| Duplication | `pnpm jscpd` | 116 clones, 0.72% | 0.6 s |
| Ratchet | `pnpm check:ratchet` | 11 counters, 35 file ceilings | 1.9 s (three runs, under the measuring lock) |
| Commit hook | `lefthook run pre-commit` | the jobs above | 4.4 s for one file, 15.1 s for a hundred, 16.8 s for two hundred |

The four together take about 49 s, 90% of it the full lint. The commit hook
lints the changed files and runs knip, dependency-cruiser and jscpd whole, in parallel with the type check, the format check, the secrets scan and the ratchet.

**A lint run over some files can differ from a run over all of them.** The
type-aware rules read types across files, and TypeScript's order of checking
changes some of them. `no-misused-promises` in
`packages/desktop/src/components/OutlineItem.tsx` reports 20 violations in the
full run (the count frozen), 16 when the file is linted alone, 21 when the
`components` and `hooks` folders are linted together. A partial run can miss a
violation, and can fail on a file whose frozen count it passes by one. So the
full run is the authority: a hook that lints changed files for speed passes
`--pass-on-unpruned-suppressions` (a smaller count than the frozen one is no
failure) and leaves the verdict to the full run at `Stop` and in the ratchet.
