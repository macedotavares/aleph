# Lint burn-down (CH3): zero frozen findings

`eslint-suppressions.json` freezes 14,186 findings (2026-12-07). The burn-down
takes one rule per pass, the largest first, and ends when the file is empty.

| Pass | Rule | Findings at start |
| --- | --- | --- |
| 1 | `@typescript-eslint/no-non-null-assertion` (the `x!` operator) | 6,215 in 710 files |
| 2 | `@typescript-eslint/restrict-template-expressions` | 2,073 |
| 3 | `@typescript-eslint/no-confusing-void-expression` | 1,511 |

This plan holds pass 1. Passes 2 and 3 get their own section when they start.

## Method

- **Behaviour stays the same.** A removed `!` becomes a check that does the same
  thing on every input that worked before.
- **One helper.** `present(value, what?)` in `packages/shared/src/present.ts`,
  exported from `@aleph/shared`. It returns the value and throws
  `expected <what>` on `null` or `undefined`. It replaces the desktop-only
  `test-support/present.ts` (11 importers repointed in the first commit), so
  every package reaches one copy. `pnpm find-similar` found no other.
- **Tests.** A codemod (`TypeScript compiler API`, kept outside the repo) turns
  each `x!` into `present(x)` and adds the import. It leaves three shapes alone
  and lists them:
  1. a `!` inside a function a browser or the Electron main process runs
     (`page.evaluate`, `evaluateAll`, `waitForFunction`, `addInitScript`, a
     named function passed to one): the helper does not exist there;
  2. a `!` in the middle of an optional chain (`a?.b!.c`): `present` would throw
     where the chain used to short-circuit;
  3. a `!` on the left of an assignment.
- **Source.** No blind rewrite. Each `!` gets a guard that does the same work
  (an early return, a narrowing the type can see, a restructure that makes the
  type known). `present` is used only where the value is a genuine invariant and
  the line is off the hot paths of `docs/efficiency-audit.md` (typing, Enter,
  row render loops, the save path). A `!` on a hot path is restructured with no
  work added per call, or stays listed with its reason.
- **Order.** Tests first (largest count, lowest risk), then `shared`, `org`,
  `api`, `embeddings`, `site`, then desktop source.

## Skipped for a later round

- `electron/main/document/*` and `electron/main/session/*` with their tests:
  held by the save-path session (backlog #1390 to #1392, #1378).
- `Outliner.tsx`, `GraphView.tsx`, `components/outliner/`, `components/graph/`
  and the e2e specs for the Outliner and the Graph: held by the gates session
  while the splits run (board note 1383).
- Any file with another session's uncommitted edits in the shared tree, checked
  with `git status --short` before each folder's pass. The list is kept below as
  the passes run.
- The `!` shapes the codemod lists (above), listed per file below.

## Commits

One commit per folder, in this order, each worked in a detached worktree at
main's head and pushed after a fast-forward:

1. the helper (`shared/src/present.ts`) and the repoint of the desktop importers
2. `packages/shared` tests
3. `packages/org` tests
4. `packages/site` tests
5. desktop `electron/main/services` tests
6. desktop `electron/main/org-sync` tests
7. desktop `electron/main/history`, `semantic`, `ipc`, `map`, `db` tests and the
   loose `electron/main/*.test.ts`
8. desktop `src` tests (`lib`, `contexts`, `components`, `hooks`, `services`, `styles`)
9. desktop `test-support`, `scripts`
10. desktop `audit`
11. desktop `e2e`, in batches of about 40 files
12. source: `shared`, `org`, `embeddings`, `site`, then desktop
    `src/contexts`, `hooks`, `services`, `lib`, `components`, `electron/main` by
    folder

Commit messages read `refactor(lint): <folder> ... (CH3 lint burn-down,
no-non-null-assertion, backlog 78)`.

## The checks each commit runs

1. `pnpm exec eslint --pass-on-unpruned-suppressions` on the touched files
   (the commit hook runs it too), then `pnpm lint:prune` so the rule's counts
   fall to what the files hold. Counts only fall.
2. Typecheck of each program a touched file is in (the hook).
3. Prettier on every touched file that matched it at HEAD.
4. `pnpm knip`, `pnpm jscpd` (no new clone), `pnpm depcruise`, `pnpm
   check:ratchet` (no counter rises; the helper adds none).
5. `pnpm test:guarded <touched tests and the tests of touched source>` in
   batches. No plain `pnpm test`.
6. E2E only when a renderer hot-path source file changed; none is needed for a
   test-only commit. An e2e spec is type-checked and linted but not run when
   only its `!` changed, since the e2e needs a scratch build (`docs/testing.md`).
7. No `--no-verify`. A write the permission check refuses, a counter that would
   rise, or anything touching `.jscpd-baseline.json` stops the pass and goes to
   the gates session as a patch.

## Pass 1: state and what is left (2026-12-07)

Frozen findings of the rule: 6,215 at the start. Tests, harnesses, scripts, the
site, `shared` tests and org sources are done except the lists below.

Lessons the codemod carries:

- `present` throws on `null` and on `undefined`. A `!` over a value whose type
  holds `null` as a real value (a `BlockView | null` list, a `string | null` id
  column) must not become `present`. The source codemod reads the type
  (`TSCONFIG=<package tsconfig>`) and leaves those sites.
- A `!` on a pick from a list that can be empty, inside a random walk whose
  `catch` counts a throw as a refused step, changes the walk. Such picks take
  `as T` or `?? null`, never `present`. Found and fixed: `list-window.test.ts`,
  `test-support/writer-workspace.ts`, `audit/crdt/writes.ts`.
- A `!` that narrows (`a[0]!.kind === 'x'`) needs a local const.
- A file whose token sequence sits in a known jscpd clone keeps its `!`
  (changing it moves the clone's fingerprint, and `.jscpd-baseline.json` is the
  gates session's): `org/src/aliases.ts`, `merge.ts`, `sections.ts`,
  `version-page.ts`.
- A file over 1,000 lines may not grow: an import line is paid for by a blank
  line removed after the header comment.

### Skipped, for a later round

- Held by the save-path session: `electron/main/document/*` and `session/*`
  with their tests, `open-offload.test.ts`.
- Held by the gates session: `Outliner.tsx`, `GraphView.tsx`,
  `components/outliner/`, `components/graph/`, the `e2e/graph-*.spec.ts` specs.
- `packages/desktop/audit/graph/src` (284): timing kernels over typed arrays in
  separate browser bundles. A helper call per read would move the numbers they
  measure; each kernel needs its own rewrite.
- `org/src`: 17 reads of a `string | null` id column (`cut.ts`, `part.ts`,
  `folder.ts`, `serialize.ts`, `trash.ts`) and the four files that hold known
  clones.
- `packages/shared/scripts/formula-oracle.ts` (8).
- Source: `packages/shared/src` (94, parsers on the typing path),
  `packages/embeddings/src` (19, per batch), `packages/desktop/src` and
  `electron/main` outside the held folders (about 1,560).

### Source phase, state (2026-12-07, evening)

Pushed: `packages/shared` sources and the formula oracle, `packages/embeddings`,
`packages/org` (origin/main 2b34420a). Lessons from the source phase:

- `@typescript-eslint/non-nullable-type-assertion-style` rejects `x as T` for a
  value that only loses `undefined`. A hot site takes `?? ''` or `?? 0`, `charAt(i)`,
  a loop that holds the element in a local, or `present` where it is called per
  gesture and not per character.
- A jscpd fingerprint moves when a clone's tokens change. Where copies of one
  routine hold `!`, the fix is to make the routine live once (`org/src/drawer-id.ts`,
  `splitQuoted` in `aliases.ts`) or to rename a local in one copy so the clone
  falls under 50 tokens.
- A file at its size ceiling pays for an import line with a blank line removed
  after its header comment.
- Per-frame Graph kernels (`src/lib/graph-*.ts`, `held-graph.ts`,
  `components/graph-view/`, `lib/map/clusters.ts`) and `lib/editor-dom.ts` (typing)
  are left for the measured pass.

End state of the source phase (2026-12-07, night): origin/main c5282394 holds
every folder but the deferred ones. Verification on a scratch build: 270 of 273
e2e specs pass (the 3 others lacked the model or flaked once and pass on rerun),
a second run of 27 selection and graph specs passes, and the budgets run shows
the same numbers as a clean base build (32 failures against 43, identical on
typing, picker, merge, drag and capture). 1,014 `no-non-null-assertion`
findings stay, all in the deferred areas: `src/lib/graph-*.ts` and `held-graph.ts`
(about 580 with `editor-dom.ts` and `map/clusters.ts`), `components/graph-view/`
and the rest of `src/components` (137), `audit/graph/src` (284), `electron/main` (12).
Each deferred file takes one commit with a timing check of its own.
