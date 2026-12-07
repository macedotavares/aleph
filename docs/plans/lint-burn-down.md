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
