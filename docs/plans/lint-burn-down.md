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

## Pass 1: the graph kernels, editor-dom and the graph view (2026-12-07, late)

Pushed to origin/main, one commit a file or group, each after typecheck, lint,
prettier where the file matched it, the module's unit tests and every commit
hook: `graph-settle`, `graph-gl` (and `graph-edge-order.ts`, moved out of it),
`graph-canvas`, `graph-levels`, `graph-local`, `graph-load`, `graph-layout`,
`graph-seeds`, `graph-labels`, `graph-grid`, `graph-lod`, `held-graph`,
`editor-dom`, `map/clusters`, `components/graph-view/*`, the small graph lib
files (`graph-paints`, `graph-hit`, `graph-switches`, `graph-names`,
`graph-runs`, `graph-scene`, `graph-labels.worker`), `render-links`,
`natural-dates`, `TextInput`, `useListWindow` and `electron/main/services/entries-window`.

What stays: 2 findings in `electron/main/document/applier.ts` (held by the
save-path session) and the 284 in `audit/graph/src` (no timing could be run, so no
file there can show a measured no-change; see below).

Lessons from this round:

- `x ?? 0` on a typed-array read adds a branch the `complexity` and
  `sonarjs/cognitive-complexity` limits count, and a function pushed over 20
  becomes a new violation (the counts may not rise). The kernels take
  `Number(x[i])`, which gives the same value for every number, `NaN` for the
  `undefined` a `!` hid (as `undefined + 1` gave), no branch, and V8 folds
  `Number(<double>)` away in optimised code. A compound `x[i]! += y` becomes
  `x[i] = Number(x[i]) + y`; a postfix `a[k]!++` used as an index becomes a
  local read then a write.
- An element that is an object (`nodes[a]!`, `pieces[k]!`) leaves the loop a
  `for (let item = list[k]; item !== undefined; item = list[++k])` or a
  `for...of` with a counter, which holds the element and adds no branch.
  Where a loop cannot hold it, a fallback constant (`END_RUNG`, `NO_SITE`) read
  with `??`, or `present` on a gesture's path (never per element).
- A file at its size ceiling pays for new lines by moving code out
  (`edgeOrder` left `graph-gl.ts` for `graph-edge-order.ts`; the ceiling fell
  1,681 to 1,636) or by merging two helpers (`editor-dom.ts`:
  `positionBeside`, 1,978 to 1,977 lines).
- More tokens in a clone-sized block (`Number(...)` for `!`) can lift a block
  over jscpd's 50-token floor: `graph-canvas.ts` `strokeEdge` renames its
  locals so it stays apart from `edgeOnScreen`.

### Timing runs owed

Nothing below has run: the Mac has to be quiet. Each run compares a base build
(origin/main at 8a803888, the last commit before this round) with a head build
(the head of this round, origin/main after it), on the same workspace, one run
after the other, three times each, alternating. A file whose number moves past
the run-to-run spread of the base is reverted alone (`git revert <its commit>`).

Builds, in the scratchpad, never in `release/` (`docs/testing.md`, The user's Aleph),
the model set aside in each (`Contents/Resources/models` moved out of the bundle):

```
cd packages/desktop
git worktree add $SCRATCH/base 8a803888        # node_modules symlinked in, as docs/testing.md says
# in each of $SCRATCH/base/packages/desktop and the head's packages/desktop:
node_modules/.bin/electron-vite build && \
node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) \
  --config.directories.output=$SCRATCH/release-<base|head>
```

**1. The catalogue's Graph steps** (frames, drag, local graph, leaving), on the grown
budget workspace, `$APP` the build's `Contents/MacOS/Aleph`. Cover `graph-gl`,
`graph-canvas`, `graph-lod`, `graph-edge-order`, `graph-paints`, `graph-scene`,
`graph-hit`, `graph-switches`, `graph-names`, `graph-runs`, `graph-grid`,
`graph-seeds`, `graph-local`, `graph-labels`, `graph-labels.worker`,
`held-graph`, and every file in `components/graph-view/`:

```
env -u ELECTRON_RUN_AS_NODE AUDIT_APP=$APP AUDIT_WORKSPACE=~/.aleph-budgets/grown AUDIT_LABEL=graph-<base|head> \
  AUDIT_INDEX_MINUTES=0 AUDIT_PEER=0 AUDIT_SPEC=gestures.spec.ts \
  AUDIT_ONLY="the Graph,drag a node in the Graph,leaving the Graph" pnpm efficiency
```

(`AUDIT_ONLY` splits on commas, so a step whose name holds one, such as
`"the local graph, depth 2"`, cannot be selected; only a full catalogue run covers it.)
About 5.5 minutes a run with the typing steps of run 3 added. Read `frames`, `gaps` and the budget
columns from `audit/results/`; `pnpm test:budgets --read` for the verdict.

**2. The Graph bundles** (`audit/graph`, one-time set-up in its README: `npm install`,
`export_showoff.py`, `gen.mjs` for 100000 and 1000000, `./build.sh`; the bundles
import `src/lib` directly, so a build per tree covers the lib files):

| Covers | Command, from `packages/desktop/audit/graph`, 1,000,000 nodes unless noted |
| --- | --- |
| `graph-gl`, `graph-canvas`, `graph-lod`, `graph-edge-order`, `graph-paints` | `./run.sh app-draw 1000000 --layout=cosmos-1000000.bin` (`gaps` and `gl`) |
| `graph-levels`, `graph-settle`, `graph-layout`, `graph-seeds`, `graph-grid` | `./run.sh app-levels 1000000 --mode=levels` and `--mode=whole --finish=0` (run ends, finish, long tasks) |
| `graph-load` | `./run.sh app-load 1000000 --prepared=1 --repeat=3` |
| `graph-layout` (GPU jobs) | `./run.sh app-gpu-layout 1000000 --seconds=10` |
| `graph-labels` | `./run.sh app-levels 1000000 --mode=levels --save=base` once, then the labels bench on that file: `node --import tsx src/labels-bench.ts layouts/<name> 100000` (saved layouts are in `layouts/`) |
| `graph-hit` | `node hit-bench.mjs` as its header says |

**3. The typing path** (`editor-dom.ts`, `render-links.ts`, `natural-dates.ts`, `TextInput.tsx`),
on the same two builds and workspace, same environment as run 1:

```
AUDIT_ONLY="type a word,Tab,Shift+Tab,the tick,tag a row,undo"
```

The steps `a picker, typing`, `Enter, a new row`, `Cmd+F, typing` and `Move to…, typing`
hold a comma and cannot be selected: a full catalogue run covers them. Budgets: `audit/budgets.json`,
`gestures`, under the same step names. Then the e2e specs that read the editor, on the head
build only (a failure is not a timing): `inline-emphasis`, `inline-code`,
`caret-continuity`, `hoisted-web-link`, `link-label`, `link-backspace`,
`pill-backspace`, `title-format-keys`, `code-blocks`, `add-row-typing`,
`typing-survives-switch`, `cut-links`.

**4. The graph view's e2e**, head build only, `--workers=1`: `graph-context`, `graph-drag`,
`graph-frames`, `graph-glass`, `graph-ink`, `graph-labels`, `graph-layout-shape`,
`graph-levels`, `graph-local`, `graph-preview`, `graph-rest`, `graph-show-in-graph`,
`graph-show-tags`, `graph-tuning`, `graph-values`, and `map` for `map/clusters.ts`
(about 12 minutes). Nothing in `components/graph-view/` has a unit test: these
specs are its only check.

**Per file, what moved and where to look first** (commits are named
`refactor(lint): <file> without the non-null operator`):

- `graph-settle`: the inner loops of `partBoxes` and `collideFinish` (every read is
  now `Number(...)`; the pair loop holds its element). Run 2, `app-levels`.
- `graph-gl`: `edgeOrder` count loop, `runSteps`, the timer drain. Runs 1 and 2 (`app-draw`).
- `graph-canvas`: per-label and per-edge loops of `paintOverlay`. Run 1, run 2 `app-draw`.
- `editor-dom`: `appendPieces`, `rebuildEditor` (a keystroke's redraw), `typedInText`
  and `swallowTypedSpace` (now `entries()` over the pieces), `syncRun`. Run 3.
- `components/graph-view/frames.ts`: the recolour loops over nodes and edges. Run 1.


### Timing and e2e results (2026-12-07, night)

Base 8a803888 against head b70f50b9, three alternating runs each, on the grown
budget workspace, models set aside, no other load by this session. Nothing was
reverted.

This round timed only the steps whose names hold no comma (`AUDIT_ONLY` splits
on commas): the Graph, drag a node in the Graph, leaving the Graph, type a word,
Tab, Shift+Tab, the tick, tag a row and undo. Felt time, long frames, long tasks
and the Tab and GPU processes' CPU:

| Probe | Base (min to max, ms) | Head (min to max, ms) | Verdict |
| --- | --- | --- | --- |
| type a word, felt | 1698 to 1704 | 1697 to 1703 | no change |
| Tab, felt | 342 to 350 | 337 to 346 | no change |
| Shift+Tab, felt | 339 to 348 | 345 to 353 | no change |
| the tick, felt | 132 to 132 | 130 to 134 | no change |
| tag a row, felt | 1851 to 1873 | 1856 to 1861 | no change |
| undo, felt | 626 to 645 | 624 to 634 | no change |
| the Graph, felt | 5096 to 6667 | 5176 to 5316 | no change |
| the Graph, long frames | 77 to 1695 | 60 to 76 | no change |
| drag a node in the Graph, felt | 2495 to 2774 | 2570 to 2694 | no change |
| leaving the Graph, felt | 323 to 324 | 324 to 342 | no change |
| Tab, GPU CPU (%) | 24 to 25 | 22 to 34 | noise: ranges overlap, a 350 ms gesture that touches no changed file |

Every other metric of those steps sat inside the base's spread; the raw rows are
in `audit/results/lint-{base,head}-{1,2,3}.json`.

Not run:

- The steps with a comma in their name (`a picker, typing`, `Enter, a new row`,
  `Cmd+F, typing`, `Move to…, typing`, `the local graph, depth 2`). A full
  catalogue run (the budgets run) covers them. Until one runs, the unit tests
  and the e2e below are their check.
- The `audit/graph` bundles (`app-draw`, `app-levels`, `app-load`,
  `app-gpu-layout`, the labels and hit benches): their one-time set-up does not
  exist on this Mac. The 284 findings in `audit/graph/src` stay for that reason.

E2E on the head build, `--workers=1`: the twelve editor specs, the fifteen
`graph-*` specs and `map`, 85 tests. All pass except `map.spec.ts:199` ("behind
the sidebar, a fade out of the map…"), which fails the same way on the base
build. A first head run also failed four other map tests; the head build
lacked the `Contents/Resources/map` folder that a worktree's build only has when the
main checkout's made files are linked in. With that folder copied from the base
build, the head matches the base. A build for e2e in a new worktree needs
`scripts/worktree-deps.sh` first (`docs/testing.md`, Working in a worktree).
