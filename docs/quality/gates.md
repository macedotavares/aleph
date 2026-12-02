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
  files, 188 unused exports, 42 unused types, 5 unused dependencies, 5 unused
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
  here and read by the ratchet (CH1 step 5).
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
  fallen is lowered by the ratchet (CH1 step 5).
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

## What each gate reports today, and how long it takes

Measured 2026-12-02 on 10 cores and 16 GB (darwin arm64), one run at a time
under the measuring lock, on the tree of the commit that added the fourth gate.

| Gate | Command | Frozen today | Wall time |
| --- | --- | --- | --- |
| Lint | `pnpm lint` | 15,738 violations in 1,163 files | 43.7 s full and cold, 4.9 GB peak; 1.5 s with `--cache` and nothing changed; 0.2 to 3 s for one to five files |
| Dead code | `pnpm knip` | 2 unused files, 188 exports, 42 types, 5 dependencies, 5 devDependencies, 1 duplicate | 2.2 s |
| Architecture | `pnpm depcruise` | 251 known violations (162 cycle edges) | 2.1 s |
| Duplication | `pnpm jscpd` | 116 clones, 0.72% | 0.6 s |

The four together take about 49 s, 90% of it the full lint. A commit hook
that must finish in 30 s lints the changed files and runs the other three whole.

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
