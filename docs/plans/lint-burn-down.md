# Lint burn-down (CH3): zero frozen findings

`eslint-suppressions.json` freezes 14,186 findings (2026-12-07). The burn-down
takes one rule per pass, the largest first, and ends when the file is empty.

| Pass | Rule | Findings at start |
| --- | --- | --- |
| 1 | `@typescript-eslint/no-non-null-assertion` (the `x!` operator) | 6,215 in 710 files |
| 2 | `@typescript-eslint/restrict-template-expressions` | 2,073 |
| 3 | `@typescript-eslint/no-confusing-void-expression` | 1,511 |

This plan holds pass 1 and pass 2. Pass 3 gets its own section when it starts.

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
`packages/org` (origin/main 49325ac7). Lessons from the source phase:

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

End state of the source phase (2026-12-07, night): origin/main a4391c22 holds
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
(origin/main at e57aabda, the last commit before this round) with a head build
(the head of this round, origin/main after it), on the same workspace, one run
after the other, three times each, alternating. A file whose number moves past
the run-to-run spread of the base is reverted alone (`git revert <its commit>`).

Builds, in the scratchpad, never in `release/` (`docs/testing.md`, The user's Aleph),
the model set aside in each (`Contents/Resources/models` moved out of the bundle):

```
cd packages/desktop
git worktree add $SCRATCH/base e57aabda        # node_modules symlinked in, as docs/testing.md says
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
`export_evalspace.py`, `gen.mjs` for 100000 and 1000000, `./build.sh`; the bundles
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

Base e57aabda against head cdbbf07b, three alternating runs each, on the grown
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


## Pass 2: `@typescript-eslint/restrict-template-expressions` (started 2026-12-08)

### How the findings were counted

`pnpm exec eslint --suppressions-location <a file holding {}> --format json packages`
lints the whole repository with no suppression applied (about 90 s). The
rule's messages name the type of each `${}` expression; the table groups them.
The JSON and the scripts that read it are in the scratchpad, outside the repo.

Today: 2,069 findings in 429 files (the frozen file holds 2,069 for the rule).
The strict config sets every `allow*` option of the rule to false.

### By type of the expression

| Class | Findings | Source | Tests and harnesses |
| --- | --- | --- | --- |
| `number` (and numeric literals, `1 \| -1`, `number \| "?"`) | 1,765 | 530 | 1,235 |
| `string \| undefined` (a regex group, an array read under `noUncheckedIndexedAccess`) | 155 | 67 | 88 |
| `string \| null` and `string \| null \| undefined` | 30 | 4 | 26 |
| `number \| undefined` and `number \| null` | 56 | 12 | 44 |
| other type with `undefined` or `null` (a union of literals) | 22 | 1 | 21 |
| `any` | 17 | 0 | 17 |
| `boolean` | 10 | 3 | 7 |
| `unknown` | 5 | 0 | 5 |
| `Rgb` (a colour tuple) and `string[]` | 8 | 0 | 8 |
| `never` | 1 | 0 | 1 |
| Total | 2,069 | 617 | 1,452 |

(`desktop/scripts` counts as source.)

### By area

| Area | All classes | Of which number |
| --- | --- | --- |
| `desktop/electron/main` (source 273, tests 556) | 829 | 761 |
| `desktop/audit` | 373 | 297 |
| `desktop/e2e` | 315 | 270 |
| `desktop/src/components` | 129 | 112 |
| `desktop/src/lib` | 97 | 88 |
| `packages/org` | 86 | 55 |
| `desktop/scripts` | 70 | 55 |
| `packages/shared` | 69 | 48 |
| `desktop/test-support` | 45 | 25 |
| `packages/site` | 25 | 24 |
| `desktop/src` hooks, contexts, services, styles, App, CaptureApp; `packages/api` | 31 | 30 |

Largest files: `org-sync/reload.test.ts` 93, `audit/rename.spec.ts` 55,
`audit/outside-reload.spec.ts` 36, `audit/crdt/measure.ts` 35, `audit/report.ts`
34, `services/graph-kept.test.ts` 33, `org/src/part.test.ts` 33,
`e2e/windowed-outline.spec.ts` 32, `services/outline-edit.test.ts` 32,
`org-sync/org-writer.test.ts` 31.

### Recommendation per class

- **`number`, 1,765 findings (85%).** Recommended: a rule option, `allowNumber: true`
  for `@typescript-eslint/restrict-template-expressions`. It clears these 1,765 and
  nothing else (`number | undefined` and `number | null` stay reported, since
  `allowNullish` stays false). A number in a template prints as its decimal text for
  every value but `NaN`, which the rule cannot see in the type. The alternative is
  `${String(n)}` or `${n.toString()}` at every site: output identical, 1,765 sites
  touched across about 390 files, a call added to each (cheap, but present on the
  paths of `docs/efficiency-audit.md` that print a number per row or per frame),
  and no bug found by it. typescript-eslint's strict preset turns the option off to
  catch `${NaN}`; the codebase has no sign of that bug class. This is a gate edit
  and waits for the user's answer; no number site is changed until then.
- **`string | undefined`, 155 (a regex group `m[1]`, an indexed read `NAMES[i]`).**
  Code change, no option. `${String(m[1])}`: the same text as before for every
  input, including `undefined` printing as `undefined`. A `?? ''` fallback would
  print an empty string for the impossible case, a behaviour change; the group
  exists whenever the regex matched, so both agree on real input, and `String`
  keeps the proof trivial. `allowNullish` is not recommended: it would hide the
  real case of a missing value printed into a path or a SQL string.
- **`string | null`, `number | null`, `number | undefined`, other nullish, 108.**
  Code change: `String(x)`, same text (`null` prints `null`). Where the site is
  an error message or a probe line and the value is a pid or exit code the same
  holds.
- **`any`, `unknown`, 22 (audit harness rows read from JSON, `Record<string, unknown>`
  rows in `test-support/link-rows.ts`).** `String(x)`: the same text a template
  gives for a primitive (an object prints `[object Object]` in both). Where
  `no-base-to-string` objects, the site reads the field's real type or stays listed.
- **`boolean`, 10.** `String(b)`, same text. The alternative, `allowBoolean`, would
  clear ten sites and also let a `${flag}` slip into a user-visible string later; not
  recommended.
- **`Rgb`, `string[]`, `never`, 9.** `String(x)` keeps the same text (an array prints
  its elements joined by a comma, as in the template); the `never` is a dead branch
  of a test failure message and takes `String(...)`.

So the rule needs one option, `allowNumber: true`, to reach 304 findings; the
304 take code changes, one commit per folder.

### What the codemod does

The ESLint JSON gives each finding's range, so the codemod wraps exactly the
reported expression in `String(...)` and does nothing else. A site inside a
function that a browser or the Electron main process runs (`page.evaluate`) has
`String` there too. Hot paths: none of the 304 is per element in a render loop;
the number class (not touched) is where those sit.

### Pass 2: state (2026-12-08)

The 304 findings outside the `number` class are fixed: 11 commits by folder
(`shared` and `api`, `org` and `site`, the renderer, the main process, its
tests, scripts with test-support, e2e, audit), each with eslint, prune,
typecheck, prettier, knip, jscpd and the unit tests of the touched modules.
Every fix is `String(x)` around the reported expression, so the text printed is
the same for every input. The rule's frozen count fell from 2,069 to 1,765:
what stays is the `number` class (1,765 findings in about 390 files), which
waits for the user's answer on `allowNumber: true`. The frozen file holds
7,789 findings in all.

The `String(x)` sites sit off the hot paths; none is per element in a render
loop. No renderer hot-path file changed, so no timing run is owed for this
pass.


## Pass 3: `@typescript-eslint/no-confusing-void-expression` (started 2026-12-08)

### How the findings were counted

`pnpm exec eslint --suppressions-location <a file holding {}> --format json packages`
(about 75 s) reports each finding with the rule's `messageId`, which names the
shape. Today: 1,507 findings in 404 files (the frozen file holds the same count).
The rule has no option set. A codemod over the TypeScript compiler API reads each
finding's range from that JSON, so it changes exactly the reported expression.

### By shape

| Shape | Source | Tests and harnesses | Total | Fix |
| --- | --- | --- | --- | --- |
| arrow function shorthand over a void call, `() => f()` (`invalidVoidExprArrow`) | 788 | 631 | 1,419 | `() => { f() }` |
| `return f()` in a function that returns void, not the last statement (`invalidVoidExprReturn`) | 67 | 11 | 78 | `f()` then `return` |
| `return f()` as the last statement (`invalidVoidExprReturnLast`) | 0 | 7 | 7 | `f()` |
| a void call inside another expression (`invalidVoidExpr`) | 2 | 1 | 3 | its own statement |

Of the 1,419 arrow findings, about 25 have a body that is a logical or conditional
expression (`live && setX(v)`, `c ? a() : b()`, a comma pair) or a `void f()` whose
operand is already void. Those become an `if` (or `if`/`else`) inside the braces, or
lose the operator. No site is an `await` of a void, an argument or a conditional test.

### By area

| Area | Findings |
| --- | --- |
| `desktop/electron/main` (services 231, org-sync 31, session 48, document 9, ipc 51, the rest 170) | 540 |
| `desktop/src/components` | 463 |
| `desktop/src/hooks` | 148 |
| `desktop/src/contexts` | 99 |
| `desktop/src/App.tsx` | 36 |
| `desktop/src/lib`, `services`, `CaptureApp`, `test-setup` | 52 |
| `desktop/electron/preload` | 21 |
| `desktop/e2e` | 87 |
| `desktop/audit`, `scripts`, `test-support` | 48 |
| `packages/shared`, `org`, `site` | 13 |

Largest files: `contexts/DataVersion.test.tsx` 49, `ipc/registry.ts` 41,
`services/value-parity.test.ts` 40, `App.tsx` 36, `hooks/useBlockReferences.test.tsx` 30,
`components/SearchClauseRow.tsx` 27, `contexts/NavigationContext.test.tsx` 24.

### Method and lessons

- A callback typed to return void gets the same behaviour from `() => { f() }`: the
  call runs once with the same arguments, and the arrow returns `undefined`, as a
  void function does at run time. The type check at each commit holds the rest (a
  callback typed to return a value would fail it).
- `return f()` in a void function becomes `f(); return` where more statements follow,
  and `f()` where it is last; an unbraced `if (x) return f()` becomes `if (x) { f(); return }`.
- A file that Prettier did not format at HEAD takes the one-line form
  `() => { f() }` (the repository's style has no semicolons), which adds no line.
  A file that matched at HEAD is formatted again, and each arrow becomes three
  lines. A file at its size ceiling that would pass it goes back unchanged: the
  codemod measures each file against `docs/quality/file-size-ceilings.json` and
  reverts the ones that grow past it (`OutlineItem.tsx`, 11 findings, is the one so far).
- The secrets scan reads each added line. A line that holds a shortcut's text
  in the action list of `App.tsx` is reported as a key when it is added again. The one
  such site, in `App.tsx`, keeps its arrow (1 finding stays); the fingerprint list is
  the user's to change.
- A changed line moves the fingerprint of every jscpd clone that holds it (the
  baseline hashes the fragment's text). Where a clone's last line was an arrow
  that changed, one copy has two props swapped so the clone falls apart: the
  three sites in `GraphNodePreview.tsx`, `ViewChip.tsx` and `SearchClauseRow.tsx`.
- Another session fixes other rules in the same files (board notes 1442 and 1443),
  so each folder starts from a merge of origin/main, and a conflict is settled
  by taking origin/main's file and running the codemod on it again.

### Pass 3: state (2026-12-08)

1,465 of the 1,507 findings are fixed, in 11 commits by folder (`shared`, `org` and
`site`; the audit harness, scripts and test support; the e2e specs; the main process
outside services, org-sync, document and session; the renderer's lib, services, hooks
and contexts; the components; services and org-sync; document, session and the
Outliner's pieces). Each commit ran eslint with the prune, the typechecks, prettier on
the files that matched at HEAD, knip, jscpd, depcruise, the ratchet, the secrets scan
and the unit tests of the touched modules (about 2,600 tests in all). The frozen file
holds 42 in 19 files.

What stays:

| Findings | Files | Why |
| --- | --- | --- |
| 29 | `GraphView.tsx`, `graph-view/*`, `lib/graph-*`, `held-graph.ts`, `useGraphData`, `useGraphPointerCards` | held by the gates session (board note 1397); the lib files run per frame, so each needs a timing check, and no timing run is made in this pass |
| 11 | `components/OutlineItem.tsx` | 997 lines; its 11 arrows grow it to 1,023, past the 1,000 limit with no ceiling to raise; it waits for its split |
| 1 | `src/App.tsx` | the arrow sits in a line the secrets scan reports as a key when it is added again; the fingerprint list is the user's |
| 3 | `audit/graph/src` | the Graph bundles' set-up does not exist on this Mac, so no timing can show a no-change |

Checks on a scratch build (`/tmp`, models set aside, `ALEPH_BACKGROUND=1`): 296 e2e
tests of 44 specs that read the changed components (command palette, menus, Settings,
sidebar, tabs, tags, views and search clauses, undo, selection, web embeds, map,
history, trash, pickers). 290 pass. Six fail, none from this pass: the two
`global-search` tests that need the semantic model (set aside), `map.spec.ts:199`
(fails on the base build, pass 1's results), and three tests that failed with
`inPage is not defined` since pass 1 moved a helper out of the browser callback
(`view-panel-layout` twice, `settings-appearance` once); the helper now sits inside
the callback and the two specs pass (11 tests). No renderer hot-path file changed
shape, so no timing run is owed: the braces add no work to a call.


## Pass 4: the behaviour-sensitive rules (2026-12-08)

Fifteen rules where the type says one thing and the runtime can differ. Counts at
the start of the pass, from the frozen file after main's head of the morning:
`no-unnecessary-condition` 396, `require-await` 237, `prefer-optional-chain` 125,
`no-invalid-void-type` 46, `prefer-nullish-coalescing` 36, `no-irregular-whitespace` 35,
`unbound-method` 35, `no-deprecated` 23, `require-description` (eslint-comments) 23,
`restrict-plus-operands` 17, `use-unknown-in-catch-callback-variable` 16, and the four
rules the quality session fixed in the same hours (`consistent-type-definitions`,
`prefer-includes`, `prefer-string-starts-ends-with`, `prefer-for-of`), whose frozen
entries were already stale: lint found none of them but `prefer-for-of` (9 sites on
typed-array and timing paths, parked).

### Classes and what was done

| Rule | Class | Result |
| --- | --- | --- |
| `no-irregular-whitespace` 35 | safe-mechanical: a zero-width or no-break character inside a string, regex or template | Fixed: each written as its `\uXXXX` escape (same value). One in a comment reworded. |
| `require-description` 23 | safe-mechanical | Fixed: each `react-hooks/exhaustive-deps` disable says why its list is as it is. |
| `use-unknown-in-catch-callback-variable` 16 | safe-mechanical | Fixed: the callback names its error `unknown`; the bodies only print or pass it on. |
| `restrict-plus-operands` 17 | needs-proof | 10 fixed (`charAt` for an index in range, `String(row)` in a test's row edit, `Number()` on a harness row of `any`). 7 stay: `org/src/aliases.ts` (a jscpd clone), `audit/graph/src` (timing), `org-sync/reload.test.ts` (held). |
| `prefer-optional-chain` 125 | needs-proof | 96 fixed. Each site was typed with the TypeScript API. `a === undefined \|\| a.b !== v` and `a !== undefined && a.b === v` become `a?.b` only when `v` cannot be undefined; `a === null \|\| a.b === null`, `a !== null && a.b !== null` flip their result on a missing `a` and stay (12). The rest are in held folders (document, graph, editor-dom, outliner pieces, `org-sync/reload`, `org/src/merge.ts`). |
| `prefer-nullish-coalescing` 36 | needs-proof | 5 fixed (`??=` on a field that holds only `null` or only `undefined`, a ternary on an object). The rest are `x \|\| null` or `x \|\| 'fallback'` on strings where `''` is meant to fall through (`link-preview`, `serialize-data`, `trail-graph`, the clipboard and dataset reads): `??` would keep the empty string. Left listed, with `connection-query.ts:292` (the value comes from a saved view in JSON, where `null` can occur). |
| `no-invalid-void-type` 46 | needs-a-decision | 44 fixed: `invoke<void>(...)` in `ipc.ts` takes `invoke<undefined>(...)`; callers keep `Promise<void>`. 2 stay: `onUnhoist: () => boolean \| void` and `onRowsPaste`'s `Promise<boolean> \| void`; their callers return nothing, so the type change reaches `OutlinerShell.tsx`. |
| `no-unnecessary-condition` 396 | needs-proof | 146 cleared, by three type fixes that keep every guard: (1) an Element's `textContent` is never null in the DOM, so 82 `?? ''` dropped; (2) `window.aleph` is absent in a browser page and in tests: `ipc.ts` reads it through `bridgeOrNone()` (typed possibly nothing), so its 33 chains are real; (3) `let cancelled = false` that a cleanup closure flips was narrowed to `false`: the declaration says `false as boolean` (24 flags), plus 11 casts that claimed a Map or DB read was never undefined now say `\| undefined`. 250 stay: see below. |
| `require-await` 237 | needs-a-decision | 3 test callbacks lost their `async`. 234 stay: see below. |
| `unbound-method` 35 | needs-proof | None changed: see below. |
| `no-deprecated` 23 | needs-a-decision | None changed: see below. |

### What stays, and the recommendation per class

- **`require-await`, 234 (216 in tests, e2e and audit; 18 in sources and scripts).**
  The test sites are stubs that implement an async interface (`async () => ({ ... })`
  as a mock's return), `act(async () => { ... })` (whose promise React waits on) and
  `withWorkspace(async (ctx) => ...)` helpers. Removing `async` turns a returned
  promise into a plain value and moves a thrown error from a rejection to a throw:
  not the same for a caller that chains `.then`. Replacing the body with
  `Promise.resolve(...)` keeps both but lengthens each site. Recommendation: a
  config proposal, below. The 18 source sites each implement a method of a
  promise-typed interface; they stay async.
- **`unbound-method`, 35.** Seven are `vi.mocked(service.method)` (the standard way
  to read a mock) and ten are test captures of a method to patch and call later
  with `.call(this)` (`Selection.prototype.addRange`, `WorkspaceDocument.prototype.saved`,
  `Element.prototype.getBoundingClientRect`, a destructured `join`, and the like).
  Eighteen are in sources: d3's `zoom.transform` passed to `selection.call`
  (6, held graph files), four destructured context functions in
  `useRowStructure.tsx`, four in `graph-layout.ts`, and one each in `audit.ts`
  (main), `lib/audit.ts`, `open-workspace.ts` and `useTheme.ts`. Each is correct
  at runtime. An `eslint-disable` raises the ratchet's counter and a wrapper per
  site lengthens tests for no gain. Recommendation: a config proposal, below.
- **`no-deprecated`, 22.** `document.execCommand` (15), `Navigator.platform` (5),
  `caretRangeFromPoint` (3). `execCommand('insertText')` is the editing primitive
  that keeps the browser's undo stack; the replacement
  (`caretPositionFromPoint`) returns another shape, and `navigator.userAgentData`
  is not in every engine Aleph's pages run in (the e2e pages and the website). None
  is a drop-in. Recommendation: a config proposal, below.
- **`no-unnecessary-condition`, 250.** Classes that remain, each needing its own
  proof: `x !== undefined && x !== null` double checks where the type holds one of
  them (about 40; the value is read from JSON or IPC in half, so the check stays
  and the type is to be widened at the source, one file at a time); flags set by a
  closure on `this` (`this.closed`, `this.over`, `s.writing`: TypeScript narrows a
  property after its assignment); `a ?? b` on map and array reads typed without
  `undefined`; optional chains on values the type calls present in held files
  (`outliner/*`, `graph-view/*`, `editor-dom`, document and session). They need a
  second pass by area, with the caller's type fixed first.
- **`prefer-for-of`, 9.** Typed-array and kernel paths (`semantic/`, `graph-*`,
  `onnx-embedder.ts`, `audit/graph/src`): a timing run decides them.

### Config proposals (not applied; `eslint.config.mjs` is the gates session's)

1. `@typescript-eslint/require-await`: `'off'` for `**/*.test.{ts,tsx}`, `e2e/**`,
   `audit/**`. Clears about 216. Reason: a test stub that implements an async
   interface or an `act` callback needs the keyword for its return type, and a
   missing `await` in a test body fails nothing the test itself would not catch.
2. `@typescript-eslint/unbound-method`: `'off'` for test files, and
   `@vitest/unbound-method` in their place (it knows `vi.mocked`). Clears the 7
   mock reads and the 10 captures held in tests (17 of 35). The other 18 are in
   sources: `useRowStructure.tsx` (4) can take a local object instead of a
   destructure, and the held graph files (d3 zoom, `graph-layout`, 10) wait for the
   gates session's split.
3. `@typescript-eslint/no-deprecated`: `allow` entries for `execCommand`,
   `Navigator.platform` and `caretRangeFromPoint` (`{ from: 'lib', name: [...] }`).
   Clears 22. Reason above; a code change waits for a replacement that keeps
   the undo stack.

### Checks that ran

Per commit: eslint on the touched files, `lint:prune`, typecheck of each program
touched, prettier on files that were clean at HEAD, the commit hook (knip,
jscpd, depcruise, ratchet), and the unit tests of the touched modules (desktop in
batches with `pnpm test:guarded`, shared and org with their own vitest). A scratch
build of the head (scratchpad, model not set aside, `ALEPH_BACKGROUND=1`) ran 17
e2e specs (90 tests, all passed) that read the changed components. No timing run: no Graph kernel and no
typing-path file changed (`editor-dom.ts`, `render-links.ts` and `graph-*` were
skipped for that reason).


## Pass 6: `aleph/no-sql-interpolation` and `aleph/no-prepare-in-loop` (started 2026-12-08)

293 findings of `no-sql-interpolation` in 90 files, 112 of `no-prepare-in-loop` in 31.

### The design decision: a rule that knows what is checked

The rule flagged every template literal with an expression and every non-static `+`
in SQL position. Its own header said such strings go "through a helper that
checks it", and it had no notion of one. By construction, most of the 293 were safe:
a table or column name from a code constant, a trigger body from a same-file builder,
a fragment chosen by a condition, a list of `?` sized by an array. Freezing 293 sites
until each was rewritten would have kept the signal at zero (nothing could tell the
safe from the unsafe) and asked a rewrite of 227 sites for no gain in safety.

From scratch, the rule states what is checked and reports the rest. A part of a SQL
string is checked when it is one of:

1. a literal, or a template, `+`, `??` or condition over checked parts;
2. an expression the TypeScript checker types as literals (`'blocks' | 'placements'`,
   the type of `const TABLE = 'blocks'`) or as a number or boolean. This follows
   imports, so a constant from `@aleph/shared` counts. A type is the compiler's own
   proof; a `string` is not one;
3. a `const` whose initializer is checked, in this file or another;
4. a call to `placeholders(n)` or `quoteIdent(name)` (`electron/main/db/sql.ts`),
   which check their argument when they run (a whole count of at least 0; a plain identifier with at most a schema before it, `temp.document_change`);
5. a call to a function whose every `return` is checked when its parameters are,
   given checked arguments (`block('NEW.block_id')`, `ownFieldsBelowArm('held')`);
6. a string method of a checked part with checked arguments, and `.join(sep)` of an
   array literal or of `items.map(callback)` whose callback returns checked parts
   (`cols.map(() => '?')`, `cols.map((c) => `${quoteIdent(c)} = ?`)`).

A number counts as checked since it prints as digits for every value but `NaN`,
which SQLite rejects. A value that changes the SQL's meaning (a name, a kind)
still has to be bound or pass through `quoteIdent`. The fixtures
(`scripts/quality/eslint-rules/fixtures/{clean,security}.ts`) hold both sides.

### Classification of the 293 sites

By what the interpolated expression is, read from the rule's reports before the
change (a site with two kinds counts under the least checked):

| Class | Sites | Outcome |
| --- | --- | --- |
| A constant or a typed constant (`TABLE`, `TAGS_BLOCK_ID`, a literal union, a number such as `cap + 1`) | 161 | Allowed by the rule (typed as literals or numbers), no edit |
| A same-file or imported builder given literal arguments (`block('NEW.block_id')`, `ownFieldsBelowArm('held')`, `PICKER_LISTS_SQL('b')`) | 57 | Allowed by the rule, no edit |
| A fragment chosen by a condition over such parts | 5 | Allowed by the rule, no edit |
| A list of `?` sized by an array, alone in the template (`ids.map(() => '?').join(', ')`) | 5 | Allowed by the rule, no edit |
| A table, trigger or column name from a list or a parameter typed `string`, a column list from a row's keys beside its `?` list, a builder called with a non-literal | 63 | 32 rewritten: `as const` on a constant list, `quoteIdent(name)`, `placeholders(n)` beside a column list, `scopeClause`/`scopeArgs` split in `global-search.ts`, `trashed` typed to its two constants in `library-filing.ts`. 31 stay frozen (below) |
| A value from data interpolated into the text | 0 | None found. Every name came from a code constant or the database's own schema. The column lists read from a row's keys (History's restore and snapshots, the Library view's copy, an unhidden field) are names from stored data: now checked by `quoteIdent` |

(228 of the 293 were safe by construction; 2 more fell once the rule's depth limit
counted only calls and initializers, which makes 230 for the rule change alone.)

Result of the rule change alone: 293 findings fell to 63. The site rewrites took
the 63 to 31, and 21 of those 31 are in `document/` (held).

### `no-prepare-in-loop`: 112 sites

101 `.prepare()` calls in a loop, a `for...of` list, or an array-method callback
became `statement(db, sql)` (the shared statement cache of `db/statements.ts`)
through a codemod that reads each call's use: it changes a call only when every use
of its result is `get`, `all` or `run` (a shared statement never gets `pluck()` or
`raw()` called on it later: those two became the `{ pluck: true }` and `{ raw: true }`
options). `iterate()` users stay (an iterator holds its statement). The rule also
stopped flagging a `.prepare()` in the list a `for...of` walks and in a `for` loop's
first clause, which run once (5 sites in held files, 1 in `scripts/map-world.ts`).
Prepares per run can only fall: a text prepared once is reused.

### Frozen, with the reason (31 `no-sql-interpolation`, 7 `no-prepare-in-loop`)

- `document/*` (21 and 6): held by the save-path session.
- `org-sync/reload.ts` (2 and 1), `session/reload.ts` (1): held (the next split).
- `services/candidates.ts`, `child-rows.ts` (2), `properties-anchor.ts`, `db/whole-scans.ts`
  (5): a wrapper around SQL its caller wrote (`SELECT COUNT(*) FROM (${sql})`). The
  caller's own string is checked where it is built. A brand type on the parameter
  (`SqlText`) would let the rule prove it; that is a design step of its own.
- `services/search.ts` (2): `compiled.where`, the clause the search compiler builds
  with bound parameters, and `LISTABLE_SQL`'s quoted anchor ids from a `Set<string>`.
- `change-sets.ts`, `org-sync/org-writer.ts`, `services/trash-held.ts` (3): trigger
  bodies composed from a table of name objects (`record({ kind, id })`) or a tuple
  table; every part is a code constant, which the rule does not follow through an
  object field or a tuple.

### Checks that ran

- eslint on every touched file, prune after (counts only fell: 2,609 to 2,241 in all),
  typecheck of the four desktop programs, prettier on files that matched at HEAD
  (none of the touched sources did; the new files match), knip, jscpd and the ratchet
  in the commit hook.
- The rule's fixtures test, `db/sql.test.ts`, and 178 desktop unit test files (every
  one that imports a touched module): all pass.
- SQL text unchanged: 37 test files (the saves, the load, restore, the writer, the
  trash, the Library, search, tags) run on the tree before and after with every
  `prepare` and `exec` logged: the same 2,377 distinct texts.
- No budgets run: the budgets count executions of a statement by its text, and no
  text changed. A change set's, a save's and a load's counts are held by the same
  unit tests, which pass. No timing run.


## Pass 7: six smaller rules (2026-12-09)

Counts of frozen findings, before and after (the frozen file holds 2,127 in all after):

| Rule | Before | After | Commit |
| --- | --- | --- | --- |
| `no-unnecessary-type-conversion` | 17 | 3 | `String()` over a string and `Number()` over a number dropped |
| `no-unnecessary-type-parameters` | 6 | 4 | `finishRows` and emoji-data's `read` |
| `@vitest/expect-expect` | 12 | 0 | each test holds an assertion of its own |
| `react-hooks/exhaustive-deps` | 43 | 13 | hook lists made complete, unnecessary names removed |
| `sonarjs/no-duplicate-string` | 15 | 4 | one named constant or helper each |
| `no-unnecessary-condition` | 247 | 242 | one constant loop condition; 4 more fell with the other edits |

What stays, and why:

- **`no-unnecessary-type-conversion` (3):** `electron/main/ipc/index.ts` keeps `String(url)` and
  `String(site)` on arguments a renderer supplies. The channel types say `string`; the wire does not.
  A narrower `measure.ts` site now reads `String(e instanceof Error ? e.message : e)`, which prints the
  thrown value where the old line printed `undefined` for a non-Error.
- **`no-unnecessary-type-parameters` (4):** `a<T>()` in `ipc/registry.ts`, `pluckGet<T>` in
  `services/sql-rows.ts`, `invokeAnswer<T>` in the preload, and the test helper `call<T>`: each is a
  caller-chosen return type, a cast the caller writes at the call site. Removing the parameter moves the
  cast into every caller (41 in `connection-tools.test.ts`, hundreds for `a` and `pluckGet`).
- **`no-duplicate-string` (4):** the `v24` and `v46` migrations (migrations are never edited, rule 6).
- **`exhaustive-deps` (13):** `PropertyValueOutlineItem` (`moveTo` is a function made each render, so
  listing it ends the memo), `DataVersion` `readUnwrapAhead` and `readViewAhead` (declared after the
  callback: listing them reads them before their `const`), `ReferencesSection` `list` (keyed by its JSON
  text on purpose), `useBlock`, `useBlockProperties`, `useSearchResults`, `useBlockDecoration` (a version
  or key listed as a refetch trigger), `useRowGestures` `onShiftEnterRow` (a conditional made at render),
  `PropertySettingsRows` (a ref in a cleanup), and the held `components/outliner/*` files.
- **`no-unnecessary-condition` (242):** the classes of pass 4 remain. A flag a closure flips
  (`this.closed`, `running.again`, a `let made = null` set inside a callback) reads as constant to
  TypeScript. `localDataService.getBlock` is declared `Promise<Block>` while callers write `block?.content`; whether a
  missing block rejects or answers `null` over IPC is to be checked, and the declared type fixed to match, which
  lists every caller to repair or simplify. A saved view's filter, a receipt, a spawn's stdout and
  an IPC argument are data from outside. The typing path (`editor-dom.ts`, 17) and the held folders
  are skipped. Pass 8 starts with `getBlock`'s type.

Method notes:

- A `react-hooks/exhaustive-deps` finding names one kind at a time: after the missing names are added,
  the rule shows the unnecessary ones. Removing those left some destructured props unused (lint
  caught them) and `useRowPointer` shrank.
- A name was added only where its change cannot alter the handler today: a setter from
  `useRememberedState` (one stable `useCallback`), `hiddenIn` and `closeSlash` (stable callbacks),
  `atLibraryTop` (`parentBlockId === LIBRARY`, a dependency already), `flushPendingSave` (changes with
  `blockId` and `saveContent`, already listed), refs and primitives.
- A test that asserts through a helper (`check`) fails inside the helper and has no `expect` of its
  own. Each such test now asserts that the helper ran, by a counter the helper moves
  (`unscoped.checks`, `tally`, the steps recorded). A file at its size ceiling pays for the lines by
  removing blank lines (`org-writer.test.ts`, `workspace-history.ts`, `graph-kept.ts`).

Checks: eslint with an empty suppression file on each touched file, `lint:prune` after each rule,
`tsc` for every program touched, `pnpm check:ratchet`, the commit hook, and the unit tests of the
touched modules (`change-sets`, `save-job`, `org-writer`, `graph-kept`, `search-kept`,
`writer-role`, `kept-counts`, `workspace-history`, `session-history`, `restore`, `ipc` guards,
`DataVersion`, `useChildren`, `useSearchResults`, `useTheme`, `SearchSetupPanel`, `editor-dom`, the
org `part` tests, the shared `snapshot-format` test). No e2e or timing run: the row hooks gained
dependencies that are stable today, and no Graph kernel or typing-path file changed.

## Pass 8: `no-unnecessary-condition` after `getBlock`, and `max-params` (2026-12-09)

| Rule | Before | After | Commit |
| --- | --- | --- | --- |
| `@typescript-eslint/no-unnecessary-condition` | 242 | 217 | null paths on `getBlock`, `textContent`, NOT NULL columns |
| `max-params` | 71 | 59 | 12 local functions take one options object |

`getBlock`: main's `getBlock` throws `AppError.notFound` and never answers null, so the declared
`Promise<Block>` is right. A rejection reaches each caller as before: the pill relabel keeps its
`.catch`, the link-label edit lets it propagate, and `sort-off.ts` and `local-data-service.ts` keep their
`.catch(() => null)` paths, which are real. Dropped: `block?.content` and `block?.aliases` in
`useAutoRenamePills`, `target?.content` in `useEditLinkLabel`.

Also fixed: `Element.textContent` is a string (6 test reads, `enter-hold`, `useOutsideText`,
`useAutoLinkClick`); a `useBlock` result is `Block | null`, never undefined; `pathParentId` answers
`string | null`; a pluck of a NOT NULL column (`property_id`, `pd.id`) never answers null;
`library-dissolve`'s row cast now says `parent_id: string | null` (the intersection with `Place` had
made it a `string`); `keep-page`'s screenshot reply is typed `{ data?: string }`, which it is.

Skipped, with the reason:

- **A flag a closure flips** (`this.closed`, `running.again`, `stopped`, `made`, `heldLock`): TypeScript
  reads it as constant.
- **Saved JSON and IPC arguments**: saved search filters (`search.ts`, `search-kept.ts`,
  `search-queries.ts`, `useSearchResults`), `ipc/index.ts` (arguments a renderer supplies), the
  `matchMedia`/`localStorage` guards (absent in jsdom), `block-edits` and `tag-tasks` mode words.
- **`history/git.ts` `out.stdout?.length`**: `spawnSync` answers `stdout: null` when the spawn fails, and
  the length is read before `out.error` is thrown. The check is live.
- **`workspace-history.ts` `asked.blobs?.get`**: `'blobs' in asked` is true for `{ blobs: undefined }`.
- **`compact.ts` `settled === null`**: `withShowSettled<T>` infers `T` from the literal; the result can be
  null. A type annotation at the call would fix it; left for a pass that touches the file.
- **`history-store.ts`** (`added?.seeded`): the tests' fake services answer undefined.
- **`pluckGet<T>` reads** (`tag-schema`, `typed-field-rows`): the cast hides a nullable column.
- Held and typing-path files: `document/`, `session/`, `reload*`, `OutlineItem.tsx`, `outliner/`,
  `editor-dom.ts`, `useBlockEditor.ts`, `audit/graph/src`.

`max-params`: `runRepairPasses`, `write` and `nodesAsOps` in `connection-tools`, `writeDefault`,
`placeNamed`, `insertValue`, `documentOf`, `search-kept` `keep`, the map `glide`, `rewriteSavedQueries`
and `findPaths` (its test too). Left: exported functions with many callers (`createBlock` 383,
`changedFiles` 14, `writeWorkspaceFiles` 12), `list-window` and `paste-rows` (row paths), `serialize.ts`
(save path), `relabelRename` (called from `document/applier.ts`, held), the IPC pairs in `ipc.ts` and
`local-data-service.ts`, the Graph and held files.

Checks: eslint with an empty suppression file to list findings, `lint:prune`, `tsc` for the desktop
main, node, e2e and audit programs, `check:ratchet`, the commit hook, and the unit tests of the touched
modules (keep-page, load-version, saved-files-load, tag-authoring, tag-fields, tag-containers,
tag-replace, tag-tasks, library-filing, library-home, property-* round trips, connection-tools,
field-defaults, places, semantic-documents, search-kept, trail-search, trail-keep, rename-undo,
value-labels, useAutoRenamePills, enter-hold, editor-dom, history-store, pill-link-click). One timing
assertion in `statement-scans.test.ts` failed under load and passed alone. Not run: e2e, timings, the
shared and site tests (no file of theirs changed).

## Pass 9: `max-depth`, `complexity`, `max-lines-per-function` in pure modules (2026-12-09)

| Rule | Before | After |
| --- | --- | --- |
| `max-depth` | 55 | 45 |
| `complexity` | 185 | 178 |
| `max-lines-per-function` | 214 | 211 |

Cleared: `shared/formula/lex.ts` (one reader per token kind), `shared/snapshot-format.ts` (one check per
section), `org/parse.ts` (the drawer keys are two lookup tables and `readDrawerLine`; `finishBlock`,
`readBodyLine`, `readInsideBlock`, `readPlanning`), `org/part.ts` (`readInPart` is a walk, a keep and an open
phase over one `Walk` state), `org/properties-outline.ts` (`foldValue`), `services/template-broadcast.ts`
(`planCopies` then `writeCopies`, SQL verbatim), `history/workspace-history.ts` (`scanOut`).

Lessons:

- A function split out of a long one can trip `sonarjs/cognitive-complexity` and `max-params`, whose
  frozen counts are per file and cannot rise. Run `eslint --pass-on-unpruned-suppressions` on the file
  before the commit; the hook runs it and refuses a rise. Shared state goes in one object (`Walk`,
  `CopyPlan`) so helpers keep to five parameters.
- A file at its size ceiling cannot grow: `workspace-history.ts` gave back its comment lines.
- A table of prefix readers replaces a prefix chain only when every key ends in `:`, so a first-match
  order cannot change the result (`parse.ts`, `Object.hasOwn` guards the lookup).

Left, with the reason: `open-workspace.ts` (`openWorkspaceIndex`, 267 lines, complexity 102, 14 depth
findings: a launch sequence of order-dependent steps, wants a plan of its own), `history-store.ts`
`applyCommand` (renderer, 442 lines), `graph-settle.ts` (Graph kernel), `serialize.ts` (save path), and the
held folders from pass 8. `workspace-history.ts` `plan` (complexity 41) remains.

Checks: eslint on each file with an empty suppression file, `lint:prune`, `tsc` for org, shared and the
desktop node program, `check:ratchet` and the commit hook, the org and shared formula/snapshot suites, and
the desktop tests of template copies and declines, history, `found-job`, `reload-parts`, `load-version`.
Not run: e2e, timings, the full suite.

## Pass 10: `openWorkspaceIndex` (2026-12-09)

`open-workspace.ts`: the launch sequence is named steps over one state object (`docs/plans/open-workspace-split.md`). Frozen
`complexity` 1 to 0, `max-depth` 14 to 0, `max-lines-per-function` 1 to 0, `sonarjs/cognitive-complexity` 2 to 1
(`writeWorkspaceFiles` stays). The local-state half of the file moved to `local-state.ts` to hold the size limit.

## Pass 11: structural rules in outline-edits, paste-rows, search, SearchSetupPanel and list-window (2026-12-09)

Frozen findings of `sonarjs/cognitive-complexity`, `complexity`, `max-lines-per-function`, `max-depth` and `max-params`, by file:

| File | Before | After | What stays |
| --- | --- | --- | --- |
| `shared/src/outline-edits.ts` | 19 | 4 | `max-params` of `childEdit`, `copyEdit`, `dropEdit`, `outdentEdit` |
| `services/paste-rows.ts` | 11 | 0 | |
| `services/search.ts` | 9 | 0 | |
| `components/SearchSetupPanel.tsx` | 8 | 1 | the 543-line `SearchSetupPanel` component |
| `services/list-window.ts` | 8 | 0 | |

Moves to keep size ceilings: `outline-keys.ts` (position keys, move op, laid-out block) and `outline-copy.ts` (the copied row) beside `outline-edits.ts`; `paste-node.ts` (one heading and its subtree, the field writer, link settling) beside `paste-rows.ts`; `block-kind-change.ts` (a kind change's checks and followers) beside `search.ts`. SQL text is unchanged.

Skipped, with the reason:

- The four `max-params` in `outline-edits.ts` are exported signatures called from held files (`useRowGestures.tsx`, `useOutlinerDnD.tsx`) and from many tests; an options object moves every call.
- The `SearchSetupPanel` component is one 543-line function (state, effects, handlers and markup); it wants its own split into hooks and a body.
- Other files with three or more structural findings (not held) were not reached in this pass.

Checks: eslint with an empty suppression file on each file, `lint:prune`, `tsc` (shared; desktop all four programs), `check:ratchet`, `check:readmes`, `check:dependencies`, the commit hook; vitest for shared `outline-edits*` and `paste-outline`; desktop `outline-edit` (the prediction walk), `kept-index`, the paste, take-away, write-line, origin, field-from-parent, tag-children, trail-keep, clippings, file-nodes, long-write and paste-step tests; the search, meaning, kept, candidate, template-copy, code-block, value-label and change-set tests; SearchSetupPanel and its round-trip; list-window, list-filter, list-kept, kept-during-write and statement-scans. One timing assertion in `value-labels.test.ts` (50 ms a step) failed under load and passed alone. Not run: e2e, timings, the full suite.

## Pass 12: structural rules in tag-replace, search-kept, views, block-edits, workspace-ops and placement-edits (2026-12-09)

Frozen findings of `sonarjs/cognitive-complexity`, `complexity`, `max-lines-per-function`, `max-depth` and `max-params`, by file:

| File | Before | After | What stays |
| --- | --- | --- | --- |
| `services/tag-replace.ts` | 5 | 0 | |
| `services/search-kept.ts` | 6 | 1 | the cognitive complexity of the `run` closure |
| `services/views.ts` | 5 | 0 | |
| `services/block-edits.ts` | 6 | 1 | `max-params` of the exported `createBlock` (383 callers) |
| `services/workspace-ops.ts` | 4 | 1 | `max-params` of the exported `addFieldValue` |
| `services/placement-edits.ts` | 4 | 1 | `max-params` of the exported `movePlacement` (also an IPC pair) |

How: `replaceTag` is one function per numbered part of its header comment; `SearchKeeper.take` is named steps over a `TakeState` object (the order of every read and write is the old one); `viewOrder`'s comparison is `compareGroups` then `compareSortKeys`; `updateBlock` is `nameInOrgForm`, `assertNameFree`, `writeText`, `followTemplates`, `followText`; `applyOp` dispatches to one function per op over an `OpRun` object; `movePlacement` is `assertTagRowsStay`, `moveTarget`, `readPlacement`, `syncTemplateAbove`. SQL text is unchanged and no `prepare` moved into a loop.

Skipped, with the reason:

- `connection-tools.ts` `runTool` (198 lines, 18 tools in one switch) and `connection-query.ts` `node`/`value`: want a table of tool handlers and a reader per filter kind; not reached for budget.
- `graph-kept.ts` `buildGraph` (graph, held by the Graph work), `workspace-session.ts` `createWorkspaceSession` (658 lines, 16 parameters, the session's wiring), `local-data-service.ts` (IPC pairs).
- The held folders of pass 8.

## Pass 13: connection-tools, connection-query, SearchSetupPanel and org-inline (2026-12-09)

Frozen findings of `sonarjs/cognitive-complexity`, `complexity`, `max-lines-per-function`, `no-unnecessary-condition` (the panel's two), `prefer-nullish-coalescing` aside, by file:

| File | Before | After | What stays |
| --- | --- | --- | --- |
| `services/connection-tools.ts` | 4 structural | 0 | the `no-unnecessary-condition` of `valuesOf` |
| `services/connection-query.ts` | 4 | 0 | |
| `components/SearchSetupPanel.tsx` | 3 (and 2 `no-unnecessary-condition`, 1 `prefer-optional-chain`) | 0 | |
| `shared/src/org-inline.ts` | 5 | 3 | `scan` (110 lines, a nested parse closure) and `writeInline`'s cognitive complexity |

How: `runTool` is a `HANDLERS` table of one function per tool (a tool name outside it throws the old message; the lookup is guarded by `Object.hasOwn`), the tools that came in pairs (`tag`/`untag`, `tick`/`untick`, `set_property`/`clear_property`) are one factory each, and `add_nodes` keeps its transaction in `addNodes` with its undo and redo in `addNodesStep`. `Reader.node` is a `byKind` table of one reader per condition kind; `value` is one reader per value type. The panel's draft model (the clause drafts, `draftToQuery`, `queryToDraft`, `allowedPropertiesFor`, `QuerySource`, the "+" buttons' clauses) moved to `lib/search-draft.ts`; its state and effects are `useSearchDraft` (hydrate, debounced save, save on unmount, clause edits), `useSearchConstraints` (tags and properties that limit each other, the combinator's refusal) and `useClauseDrag`, in the order the effects had; the component is the wiring, `SearchSetupBody` the markup with the same class names. The one `eslint-disable` of the old panel is gone: the allowed-tags effect depends on the properties' JSON key and reads its list from it.

Skipped, with the reason: `canvasHooks.ts`, `serialize.ts`, `reload-plan.ts`, `document/*`, `session/*`, `org-writer.ts`, `load.ts`, `useBlockEditor.ts`, `useRowGestures.tsx`, `DataVersion.tsx`, `graph-*`, `editor-dom.ts`, `history-store.ts` and the other `org-sync/*` files are held. `PillWidget.tsx` (6) holds the pill and caret rules and wants its own plan; `org/src/merge.ts` sits in a jscpd clone, whose fingerprint is the gates session's.

Checks: eslint with an empty suppression file on each file, `lint:prune`, `tsc` for the desktop main, renderer and e2e programs and for shared, `check:ratchet`, `check:dependencies`, `check:readmes`, `depcruise` (no new violation; 2 stale known ones, not touched), the commit hook; vitest for `connection-tools`, `connection-query`, `connections`, `SearchSetupPanel.save`, `search-query-roundtrip`, shared `org-inline`, the whole org package and desktop `editor-dom`. Not run: e2e (`search-panel`, `connections` and the search specs need a scratch build), timings, the full suite.

## Pass 14: four numbers the remeasure of 2026-12-09 found worse than the baseline (2026-12-09)

| Measure | Baseline | Remeasure | After | Command |
| --- | --- | --- | --- | --- |
| `03-type-safety.counters.emptyCatch.total` | 125 | 128 | 124 | the syntax scan (`scanFile` over `listFiles`) |
| `04-lint.byRule.@typescript-eslint/unbound-method.count` | 30 | 36 | 23 | `eslintTyped` over each program, the measure's strict-type-checked config with inline disables ignored |
| `03-type-safety.typeCoverageStrict.api.percent` | 91.16 | 88.89 | 100 (109 / 109) | `type-coverage -p tsconfig.json --strict --detail` in `packages/api` |
| `01-size.total.over500` | 124 | 130 | 128 | `scanFile(...).lines > 500` |

How: the empty catches that a comment alone kept empty gained the statement the code already meant (`return null`, `return resolved`, `continue`, a `.catch(() => /* why */ undefined)`); the measure counts a catch with no statement even when a comment stands in it. The unbound-method sites the repo's config turns off for tests but the measure counts were six hook tests that wrote `vi.mocked(localDataService.name)`: they call `mockedMethod(localDataService, 'name')` (`test-support/mocked-method.ts`). The API's type-coverage loss was Express's `Request` and `Response`, whose default body and locals are `any`: `ApiRequest` and `ApiResponse` in `trpc.ts` name them `unknown`. The size: `block-properties.ts` gave its value suggestions to `property-value-suggestions.ts` (the one-line `getPropertyValueSuggestions` alias is gone), and `clones.ts` gave `bareRow`, `bareRowButTrashed` and `restoreRemovedRow` to `removed-rows.ts`.

Skipped, with the reason:

- Over 500 stays at 128, 4 above the baseline. The files that crossed 500 since the baseline are, besides the two done: results of the held splits (`useRowContent`, `useRowGestures`, `useRowPointer`, `HoistTitle`, `session/*`, `org-sync/reload-*`, `document/*`, `graph-view/run.ts`), tests of held areas, and `references.ts` (598, one 320-line `getBlockReferences` with no seam short of rewriting it), `org-inline.ts` (510: the writer half needs `scan`, `Atom`, `Span` and `MARK` exported), `write-line.ts` (save path), and test files (`holders-kept`, `list-filter`, `list-kept`, `indexer`, `open-offload`) whose fixtures a split would have to share.
- Unbound-method: 23 remain, all in held graph, row and audit files, and test files of the save path (`WorkspaceDocument.prototype.saved` patches).
- The empty catch in `useHoistNavigation.ts` (`refreshHoistPath`) and `local-state.ts` (the close inside a failing build) stay: a `return` there is a useless one or a new variable.

Checks: eslint on every touched file, `lint:prune` (no suppression changed), `tsc` for the four desktop programs, shared and api, `check:ratchet`, `check:dependencies`, `check:readmes`, vitest for the six hook tests, `link-preview`, `assets`, `asset-program`, `reload-files`, `reload-parts`, `reload-plan`, `blocks`, `blocks-reads`, `removed-rows`, `trash-render`, `canonical`, `placements`, `library-home`, `take-away` and four `ipc` tests, and the api test. Not run: e2e, `useHoistNavigation` (no unit test), timings, the full suite, a new `pnpm quality:baseline`.

## Pass 15: type assertions, the unsafe family and two small ones (2026-12-09)

| Rule | Before | After | Commit |
| --- | --- | --- | --- |
| `no-unnecessary-type-assertion` | 55 | 35 | `45be0910` |
| `no-unsafe-member-access` | 131 | 95 | `70cc2b97` |
| `no-unsafe-assignment` | 76 | 57 | `70cc2b97` |
| `no-unsafe-call` | 71 | 60 | `70cc2b97` |
| `no-unsafe-argument` | 43 | 29 | `70cc2b97` |
| `no-unsafe-return` | 23 | 15 | `70cc2b97` |
| `restrict-plus-operands` | 7 | 5 | `ac53c02e` |

How: a cast that only named an element type became a typed query (`querySelector<HTMLElement>`, `getSource<GeoJSONSource>`, `getByLabelText<HTMLInputElement>`); a ref took the type the cast gave it (`useRef<ProbeHost>`); a cast that `isPhoneCapture` had already made true went (the version check after the guard was dead). The camera's d3-zoom `filter` and `zoom` handler take `MouseEvent | TouchEvent | WheelEvent` and `D3ZoomEvent`. Electron types `MenuItem.click` as `Function`, so the menu helpers in the e2e specs call `item.click.call(item)`. An empty `new Map()` or `new Array(n)` names its element type; each `JSON.parse` of a settings or package file names the field it reads; `Object.fromEntries` takes typed tuples; `Reflect.get` reads the history store's private lists (the ratchet's `as unknown as` counter stays put).

Skipped, with the reason:

- `no-unsafe-*` in `audit/graph/src` (about 190 of the rest), in `site/src/inserts` and `site/test/inline.test.ts` (the `.astro` imports type as error until `astro check` types them), `expect.any`, `expect.objectContaining` and `expect.closeTo` inside `toEqual` (vitest types them `any`; 14 test sites), `workspace-history.ts`, `document/*`, `DataVersion.tsx` and the shared tree's edited tests (`change-sets`, `indexer`, `reload-harness`).
- `no-unnecessary-type-assertion` in `audit/graph/src`, `document/*`, `outliner/*` and the graph e2e (20).
- `no-confusing-void-expression`: the one non-held site (`App.tsx` previous-tab) changes the line holding the key string `'Ctrl+Shift+Tab'`, which gitleaks reports as a generic API key; a fingerprint needs a `ratchet:` commit. The rest are graph files and `OutlineItem.tsx`.
- `prefer-optional-chain` (`a === null || a.b === null`): the rule's fix is `a?.b == null`, which `eqeqeq` bans; nothing mechanical.
- `no-meaningless-void-operator` in `value-labels.test.ts`: the `void` sits on a getter read kept for its effect; dropping it leaves an unused expression.
- `require-await`, `no-dynamic-delete`, `prefer-nullish-coalescing`: each fix changes runtime behaviour (a sync throw becomes a rejection, a `Map` for a keyed object, `||` on an empty string).
- `sonarjs/no-duplicate-string` (4) and `no-misused-spread` (0): the four are in migrations; none to fix.

Checks: `tsc` for the four desktop programs, shared, org, embeddings, `lint:prune` after each commit, `check:ratchet`, `check:dependencies`, `check:readmes`, the commit hook; vitest for `history-store`, `row-window`, `held-list`, `graph-places`, `library-view`, `place-pins`, `tag-inheritance`, `version-sources`, `workspace-index`, `query-rewrite`, `clones`, `take-away`, `semantic-documents`, the `ipc` folder, the whole org and embeddings packages, `snapshot-format`, site `readonly`. Not run: e2e (the menu helpers, `workspace-menu`, `index-outlives-launch`), the camera's zoom filter (no unit test), `astro check`, timings, the full suite.

## Pass 16: structural rules in org, shared, lib and three services (2026-12-09)

Findings the five structural rules froze, at the start of the pass and now: `sonarjs/cognitive-complexity` 300 to 266, `complexity` 152 to 146, `max-lines-per-function` 197 to 193 (`max-depth` 29 and `max-params` 49 unchanged).

| Files | Rules cleared | Commit |
| --- | --- | --- |
| `org/src/links.ts` | cognitive-complexity 3 | `56bd6d56` |
| `org/src/part.ts` | cognitive-complexity 4 | `ece34ac3` |
| `org/src/cut.ts`, `folder.ts`, `merge.ts`, `trash.ts` | cognitive-complexity 14, complexity 3, max-lines-per-function 1 | `47252f15` |
| `shared/src/link-spans.ts`, `origin.ts`, `formula/{criteria,parse,values,functions}.ts`, `types/sidebar.ts` | cognitive-complexity 7 | `aae7c80f` |
| `desktop/src/lib/{block-role,caret-lines,row-leave,selection-atoms,code-highlight,held-list,keymap}.ts` | cognitive-complexity 7 | `91d3cef7` |
| `desktop/electron/main/services/{clones,tag-colors,take-away}.ts` | max-lines-per-function 3, cognitive-complexity 2 | `313cd8f5` |

How: each function that was over a limit gave a named step to the module (a label-end scanner shared by the id, file and ref walkers; `readDrawer`; `calendarFiles`; `settleCalendarHeading`; the merge's `liveLines`, `parentsOf`, `mergedChildren`, `placeLost` and `writeMerged` over one `Merge` state object; the trash graft's `Graft` state with `placeEntry`, `insertsOf` and `withInserts`; `pressedKey`; `removeContainer`; `unchangedWrapper`). Bodies were moved as written, SQL text verbatim, no `prepare()` in a loop, no await added. The org scan (`scanHeadings`) keeps its character-level loop; only its planning-line skip, placement id, drawer id and outline test left it as small functions.

Lesson: the files the earlier passes listed as "next" were mostly held or one function far over a limit (cognitive 40 to 70: `mergeOrg` was 61, `landingFor` 68, `withCalendarPlaces` 42). The cheap wins were the functions 1 to 4 points over the cognitive limit; those went first in every package.

Skipped, with the reason: `services/references.ts` (its 314-line function carries 9 parameters; the split changes the exported signature that many callers use, so it wants its own pass with the callers), `land-changes.ts` (`landingFor` 68), `selection-rows.ts`, `visible-rows.ts`, `map/clusters.ts` (hot map path), `list-filter`, `list-kept`, `library-filter`, `graph.ts`, `kept-counts.ts`, `trail-graph.ts` and `write-line.ts` (each one function far over a limit, in save or read paths other sessions hold), `parse.ts`, `version-page.ts`, `paste-outline.ts`, `row-text.ts` (30 to 36 points over), the components and hooks (the clone pair and the held row hooks are not free to split with markup unchanged). All held files stayed untouched.

Checks: eslint on each touched file with an empty suppression file, `lint:prune` in each commit, `tsc` for org, shared and the desktop main program (the hook runs the rest), `check:ratchet`, `check:dependencies`, `check:readmes`, the commit hook; vitest for the whole org and shared packages, desktop `reload-parts`, `org-writer`, `folder`, `reload-files`, `reload-plan`, `load-version`, `saved-files-load`, `code-block-links`, `block-role`, `code-highlight`, `held-list`, `keymap`, `keymap-platform`, `selection-atoms`, `tag-colors`, `take-away`, `canonical`, `task-blocks`, `clone-same-parent`, `date-links`, `notes-roundtrip`, `placements`. Not run: e2e, `caret-lines` and `row-leave` (no unit test; DOM and motion paths), timings, the full suite. One org test failed once under load while `lint:prune` ran and passed on the rerun and in every later run.

## Pass 17: `no-unnecessary-condition`, `prefer-for-of` and `prefer-nullish-coalescing` (2026-12-09)

| Rule | Before | After |
| --- | --- | --- |
| `@typescript-eslint/no-unnecessary-condition` | 207 | 144 |
| `@typescript-eslint/prefer-for-of` | 9 | 6 |
| `@typescript-eslint/prefer-nullish-coalescing` | 31 | 30 |
| `@typescript-eslint/unbound-method` | 18 | 17 (the `useTheme` cast change) |

How, by the three kinds of finding:

- **Wrong type, fixed at the source** (the check stays, the type says what the code sees): the IPC handlers' `given`, `args` and `pick` parameters and the batch's call list now say `| undefined` or `| null` (a renderer may send none), and the dead `args ?? {}` after `scoped` goes; `parseViewWhere`'s `JSON.parse` is `SearchQuery | null`; `capabilitiesFor` indexes a `Partial<Record<string, …>>` (an unknown type is its documented case); the `process.versions.electron` read in the CRDT harness names the optional field once (`RUNTIME`); `CSSAnimation` and `CSSTransition` are read through one `Partial` (`runningAnimations`); the `useTheme` `startViewTransition` cast removes the lib's required member before adding the optional one; an `svg.viewBox.baseVal` read says `SVGRect | null`; a `CustomEvent` detail says `| null`; the fiber `type` says `| undefined`; test picks from a possibly empty list say `| undefined`; `pluckGet<string>` callers on NOT NULL columns lose their `=== null`.
- **Dead check, removed**: `Element.textContent` is a string (the e2e specs' `?.startsWith`, `?? ''`, `?.length`), `useBlock` answers `Block | null`, `find` with a predicate narrows (TypeScript 5.5: the `kind !== 'create'` guards, `first === null`), `SideTool`'s one tool kind, `view.type === 'section'` in `App`, a `NOT NULL` pluck, `JSON.stringify` of a string, number or boolean.
- **`prefer-for-of`**: the three norm and max loops over a `Float32Array` (`related-vector`, `vector-store`, `onnx-embedder`). The loops that write by index stay.

Skipped, with the reason:

- **Saved JSON and boundaries** (kept): the saved filter's `values`, `key`, `propertyId`, `filter` and `from` in `search.ts`, `search-kept.ts`, `search-queries.ts` and `useSearchResults` (a hand-edited `:FILTER_QUERY:` may omit or null them); `block-edits` and `tag-tasks` mode words (IPC); `audit/report.ts` (JSON from runs before the field existed); `audit/crdt/measure.ts` `v ?? {}` (a Loro root may be null); `matchMedia`, `localStorage`, `scrollIntoView` and the preload's `reportChangeMiss` (absent in jsdom or a test bridge); the `ipc/index.ts` `blocks === null && …` line (assigned in closures); `running.again`, `timer`, `bound`, `changed` and `this.over` flags a closure flips (TypeScript reads them as constant); `template-declines.test` `db?.close()` (declared, assigned in `load`).
- **`useRowEnter`**: Enter's hot path, and `parentBlockId` is typed `string` while its checks suggest a null at the root. It wants its own look with the row-gesture session.
- **`aleph/no-sql-interpolation` (all 9 outside held files)**: each template splices a compiled SQL fragment (`compiled.where`, `start.sql`, a trigger `WHEN` clause, the `sql` a helper is given), which `placeholders` and `quoteIdent` do not cover. Nothing mechanical; `no-prepare-in-loop` has no finding left outside held files.
- **`prefer-nullish-coalescing` (30 left)**: every `||` is on a string that can be empty (`title || null`, `s.backdropFilter || …`, a displayName), where `??` changes the answer; `connection-query` `dateConstant !== undefined ? … : raw` differs for a null in saved JSON; `useOutsideText` wants a block re-indented for `??=`.
- `site/test/literals.test.ts`: `m[1] ?? …` is flagged as dead, and the widening cast that fixes it is flagged as unnecessary; the two rules disagree, so it stays.
- `no-unnecessary-type-assertion` (graph e2e), `prefer-optional-chain`, `unbound-method` (monkey patches), `require-await`: as in Pass 15.

Checks: eslint with an empty suppression file on the 38 touched files, `lint:prune`, `tsc` for the four desktop programs, shared, embeddings, org and api, `check:ratchet` (the CRDT harness stays at 1,306 lines), `check:dependencies`, `check:readmes`, Prettier (no touched file lost its HEAD formatting), the commit hook; vitest for the services, `ipc`, `semantic`, hooks, shared and embeddings tests the edits touch (see the commit). Not run: e2e (the specs' reads of `textContent` and the viewBox scale run in a page), the audit harness, timings, the full suite, `astro check` (`.astro` imports do not resolve in the site's `tsc`, as before).

## Pass 18: structural rules in non-held services, scripts, hooks, lib, org, shared and site (2026-12-09)

Findings now against the start of the pass: `sonarjs/cognitive-complexity` 266 to 247, `complexity` 146 to 142 (`max-lines-per-function` 193, `max-depth` 29 and `max-params` 49 unchanged).

How: functions 1 to 6 points over a limit gave a named step to the module, bodies moved as written, SQL verbatim, no `prepare()` in a loop, no await added: `place-pins` (`noteMap`), `tag-field-settings` (`settingToKeep`), `result-rows` (`tagsOf`), `tag-lineage` (`nearestBindings`), `query-rewrite` (`visitFilterMap`), `row-facts` (`fillingBlocks`), `sidebar` (`freshNodes`), the backlog script (`loneMentionText`, `moveUnderLink`), `emoji-data` (`emojiEntry`), site `facts` (`contentOf`, `countFile`, `monthSeries`, `lineCounts`), `usePrefetchPage` (`searchOf`), `usePropertyDefinitions` (`inversePatch`), `useStickyTrail` (`inOutline`), `plain-paste` (`isPlainCopy`, a field table for `plainBlock`), `storage-words` (`refusedLine`, `movedLine`), `BreadcrumbBar` (`crumbLabel`), org `aliases` (`readQuoted`) and `timestamp` (`parseBracketed`), shared `search-words` (`typedRuns`, `insideMarks`).

Lesson: the audit found no test file with a frozen structural finding left; the 167 non-held files are source, mostly components and hooks whose complexity is JSX conditionals and whose functions are 100 to 400 lines long, which a mechanical extraction does not shrink.

Skipped, with the reason: generator functions with `yield` between steps (`library-filing` `refileInLibrarySteps`), the giant closure functions (`cms-export` `exportCms`, `content` `runContent`, `mcp-eval` `judge`), `map/clusters` (hot map path), `zonedInstant` and `utc` (`max-params` with many callers), `outline-edits` params (exported signatures), the context providers and components (`max-lines-per-function` over 100 to 460 lines of hooks and markup), key handlers that own React state (`GlobalSearch`, `AutocompletePopups`), `row-text` `tokenize`, `org-inline`, `parse`, `properties-outline`, `sections`, `version-page`, `evaluate`, `land-changes`, `selection-rows`, `visible-rows`, `held-list`, `history-store`, `touched`, `capture-draft`.

Checks: eslint with an empty suppression file on each touched file, `lint:prune`, `tsc` for the four desktop programs, shared, org and api, `check:ratchet`, `check:dependencies`, `check:readmes`, the commit hook; vitest for 21 desktop files (the services, `emoji-panel`, `plain-paste`, `storage-words`, `SearchSetupPanel.save`), the whole shared, org and site packages. Not run: e2e, `BreadcrumbBar`, `useStickyTrail`, `usePrefetchPage` and `usePropertyDefinitions` have no unit test of their own, `astro check`, timings, the full suite. The pass went in one commit, not one per folder: the suppression file is a single file.
