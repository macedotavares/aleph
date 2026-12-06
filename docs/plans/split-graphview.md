# Splitting `GraphView.tsx` (CH3 step 4, backlog #78)

**Shipped 2026-12-06**, step 4 from `f25d7ede` to the commit that adds this
line (seam 20, `graph-view/layout-local.ts`). The second pass named below
(The numbers the split moves), lifting each installer's inner functions to
the module's top level to bring `max-lines-per-function` down, is not done.
It is the next step: it cuts the split's rise of that count, 206 to 215 in
all files, measured.

The fifth of CH3's large files, in the hotspot order of
[`../code-health-audit.md`](../code-health-audit.md) (The sizing):
[`GraphView.tsx`](../packages/desktop/src/components/GraphView.tsx), 3,308
lines, 76 commits, hotspot 64,448. Planned 2026-12-04 in a cloud session,
read-only, for the Mac to run: a split raises gate numbers, which needs the
user's word (a `ratchet:` commit) and a session started with
`ALEPH_GATES_OVERRIDE`. The pattern is the OutlineItem split, `3593bb25`, with
one difference this file forces, below (The build effect).

Nothing a person sees changes: no state, no motion, no string, no gesture.
The Graph's four rows in `audit/budgets.json` (the Graph, a node's drag, the
local graph at depth 2, leaving the Graph) are counted in the main process,
which the split doesn't touch; the Mac runs the budgets once after the last
step to see them unchanged.

## What the file holds

| Lines | What | Size |
|---|---|---|
| 88–420 | Pure helpers and settings: `slotHash`, `isMuted`, `tagName`, `hiddenBy`, `hidingSwitches`, `SWITCH_ORDER`, `isLocal`, `nodeRadius`, `seedPosition`; the runs' constants and `cosmosForces`, `runMs`, `finishMs`, `settleForces`; `saveInTurns`; the switches and the tuning, their defaults, their `localStorage` reads and `TUNING_SLIDERS`; `persistedGraphState` | 330 |
| 421–3308 | `GraphView`, one function | 2,888, complexity 38 |
| 472–527 | its tooltip's position and the Alt preview's timers | 55 |
| 528–562, 656–714 | the switches, the search's text, the tuning, their mirrors to `persistedGraphState` and `localStorage`, Reset layout's question and the badge | 110 |
| 564–655, 716–745 | the local graph: its switch, focus, depth, `focusOn`, `turnLocal`, `pickDepth`, the focus's name, the shape, the focus gone | 125 |
| 747–814 | `seeded`: where each node starts | 68, cognitive 19 |
| 816–876 | Find a node: `found`, `searchMatches`, `searchHidden`, the hidden match's name | 60 |
| 883–3003 | **the build effect**, one arrow function | 2,121, complexity 49, cognitive 50 |
| 3005–3059 | the tints, "Show in graph" and the search applied to the scene | 55 |
| 3061–3308 | the empty and loading states, the stats line, the card, the three canvases, Reset layout's dialog, the preview, the tooltip | 250 |

### The build effect

The effect builds a scene, its layout and its gestures, and returns their
cleanup. Its sections, by their comments:

| Lines | Section | Size |
|---|---|---|
| 883–1030 | the scene from the shape: radii, ranks, edge flags, the hover grid and its drift, `applyVisibility` | 148 |
| 1031–1147 | frames, paints, tints, the WebGL context lost and restored | 117 |
| 1148–1213 | labels measured, names forgotten | 66 |
| 1214–1352 | the drag, the camera's state, saving places | 139 |
| 1353–1408 | click and double click | 56 |
| 1409–1632 | hover: tweens, fades, the tooltip, the Alt preview, the pointer | 224 |
| 1633–1854 | where each label shows | 222 |
| 1855–1935 | the canvas's size, `paint`, the observers | 81 |
| 1936–2252 | bounds, fit, the zoom's floor, d3-zoom, the wheel, presses on the background, the first fit, Zoom to fit, Show in graph, the local graph's return and framing | 317 |
| 2253–2283 | the search's highlight | 31 |
| 2284–2831 | the layout: the whole graph's runs on the GPU, the badge's progress, levels, the finish, a neighbourhood's settle, a local graph's open, tuning, a switch's reflow, the rest when hidden | 548 |
| 2832–2958 | the scene as drawn for probes and specs (`__graph`, `__graphNow`), the picture that fades out | 127 |
| 2959–3002 | the cleanup | 44 |

**Its sections share their state.** 203 names are declared at the effect's
top level; 115 of them are used in another section than their own (counted on
`3593bb25` by name, comments left out), about 25 of those only by the cleanup.
The calls run both ways: a frame runs the layout's step and the labels'
placement, the layout asks for frames and moves the camera, the context's
restore ends the layout's run. So the sections can't move out as hooks, which
is how `3593bb25` split a component's scope: the effect runs outside React.

**The shape: one run record, one installer a concern.** `graph-view/run.ts`
defines `GraphRun`: the scene's constants from the setup (the shape, the scene,
`n`, `m`, the canvases and context, `localView`, `why`, `maxR`, the edge
flags), the state more than one concern writes (`camera`, `zoomScale`,
`paints`, `ease`, `selected`, `hovered`, `moving`, `framing`, `waitingFor`,
`near`, `alive`), the refs the component hands in, and a slot for each function
another concern calls (`requestFrame`, `placeLabels`, `endMoving`,
`centerOn`, `applyHover`, and the rest). Each concern's file exports
`installX(run): () => void`: it moves its section in verbatim, writes the
functions others call onto `run`, reads theirs from it, and returns its own
cleanup. A name used only inside its section stays a local of its installer.
`tsc` lists every crossing as an unknown name once a section moves, so each
move is checked by the compiler before any spec runs.

The installers run in the sections' order, as the effect's statements run
today. Checked on `3593bb25`: no statement the effect runs while it builds
calls a function of a later section. The three names it reaches forward (the
names' forget reads the labels' `lastPlaced` and `placedBox`, the drag's
behaviour calls `applyHover` and `holdLayout`, the switches' applier calls
`abandonLevels`) are inside callbacks that run after the build, so a slot on
`run` filled by a later installer is there when they're called.

## The seams

| # | New file | Moves | Lines, about |
|---|---|---|---|
| 1 | `lib/graph-switches.ts` | `Visibility`, `hiddenBy`, `hidingSwitches`, `SWITCH_ORDER`, `isMuted`, `tagName`, `GraphSwitches`, `DEFAULT_SWITCHES`, `loadSwitches` | 80 |
| 2 | `lib/graph-tuning.ts` | `GraphTuning`, `DEFAULT_TUNING`, `loadTuning`, `TUNING_SLIDERS`, `cosmosForces`, `settleForces` | 70 |
| 3 | `lib/graph-seeds.ts` | `slotHash`, `seedPosition`, and the body of `seeded` as `seedPlaces(graph, lastScene, mapScene, linkDistance)` | 90 |
| 4 | `lib/graph-runs.ts` | The runs' constants (`LOCAL_MOST`, `FIRST_RUN`, `REFLOW_RUN`, `TUNE_RUN`, `FINISH`, `LEVELS_FROM`, `LEVEL_RUN`, `LAYING_OUT_AFTER_MS`, `NAMED_FROM_MS`, `LABEL_ROOM`, `ROOM_MOST`, `LOCAL_CHARGE`), `runMs`, `finishMs`, `nodeRadius`, `isLocal` | 80 |
| 5 | `hooks/useGraphSettings.ts` | The four switches, the panel, the tuning, `persistedGraphState` and its mirrors, `switchFlipped`, the two apply effects, Reset layout's question and its `clearGraphPositions` (528–562, 656–691, 707–711); the badge's state stays in the component, which the layout sets | 115 |
| 6 | `hooks/useLocalGraph.ts` | The local graph (564–655, 716–745) | 130 |
| 7 | `hooks/useGraphFind.ts` | Find a node (816–876): the one `findGraphNodes` call | 70 |
| 8 | `hooks/useShowInGraph.ts` | "Show in graph" (3012–3054): the one `graphSlots` call | 50 |
| 9 | `hooks/useGraphPointerCards.ts` | The tooltip's position and the Alt preview's timers and Escape (472–527) | 60 |
| 10 | `components/graph-view/GraphControls.tsx` | The card (3103–3245) | 160 |
| 11 | `components/graph-view/GraphTooltip.tsx` | The tooltip (3073–3081, 3278–3305) | 45 |
| 12 | `components/graph-view/run.ts` | `GraphRun`, and the setup (883–1030) as `createRun(...)` | 190 |
| 13 | `components/graph-view/frames.ts` | Frames, paints, tints, context loss (1031–1147); the canvas's size, `paint`, the observers (1855–1935) | 210 |
| 14 | `components/graph-view/labels.ts` | Measuring (1148–1213), placement (1633–1854) | 300 |
| 15 | `components/graph-view/drag.ts` | The drag and saving places (1214–1352) | 150 |
| 16 | `components/graph-view/hover.ts` | Click and double click, hover, tooltip, preview, the pointer (1353–1632) | 290 |
| 17 | `components/graph-view/camera.ts` | Bounds, fit, zoom, wheel, presses (1936–2154) | 230 |
| 18 | `components/graph-view/focus.ts` | Show in graph, the local graph's return and framing, the search's highlight (2155–2283) | 140 |
| 19 | `components/graph-view/layout-whole.ts` | The GPU's runs, the badge's progress, levels, the finish (2284–2597) | 330 |
| 20 | `components/graph-view/layout-local.ts` | A neighbourhood's settle, a local graph's open, tuning, reflow, rest (2598–2831) | 240 |
| 21 | `components/graph-view/snapshot.ts` | The probes' snapshot and the picture (2832–2958) | 135 |

`GraphView.tsx` keeps the component: the hooks in order, the effect (create
the run, install each concern in the section order above, set the component's
refs, return the cleanups in reverse), and the JSX. About 350 lines.

**The data calls stay out of `components/`.** The file's one known
dependency-cruiser violation is its import of `services/local-data-service`,
for six calls: `saveGraphPlaces` (through `saveInTurns`), `clearGraphPositions`,
`findGraphNodes`, `graphSlots`, `getBlockTags` (the tooltip's tags) and
`graphNames` (the snapshot). The first four go with the hooks under
`src/hooks/` (5 to 8, Reset layout's with the settings); `saveInTurns`,
`getBlockTags` and `graphNames` reach the run as functions on `GraphRun`,
handed in by the component from a hook. No file under `components/graph-view/`
imports a service, and the violation goes.

**No module imports `GraphView.tsx`.** It sits in no import cycle today. The
probes read the scene's type from `lib/graph-snapshot.ts` already (EA7, test
audit), and the `__graph` and `__graphNow` hooks stay on the same element, the
`.graph-view` container, which `e2e/graph.ts` and `audit/gestures.spec.ts` read.

## Order, one commit each

1. The specs and unit tests the gaps below name, on `main` as it is.
2. The pure modules (1 to 4), each with its unit test: they were unreachable
   inside the component.
3. The hooks and the two components (5 to 11).
4. `GraphRun` and the setup (12), then the build effect's concerns one commit
   each, leaves first, so each move finds its crossings already on `run`:
   snapshot (21), frames (13), labels (14), hover (16), drag (15), camera (17),
   focus (18), the two layouts (19, 20).

Between commits the specs below run; the last commit runs them all.

## What holds each seam

No unit test imports `GraphView.tsx` (`docs/quality/test-inventory.json`); the
`lib/graph-*.test.ts` files hold the pieces it calls (the canvas, the GPU's
layer, the grid, the hit, the labels, the layout, the levels, the local graph,
the names, the saves, the settle), and the specs hold the view. jsdom runs no
WebGL, so the specs run on a scratch build: on Linux under software WebGL
([`../testing.md`](../testing.md), In the cloud), and on the Mac for what
Linux draws otherwise (pixels, timings).

| Seam | Specs (tests) |
|---|---|
| Settings and switches (1, 2, 5) | `graph-show-tags` (5; the switches kept across a relaunch), `graph-values` (2; Show options) |
| Seeds and the runs (3, 4, 19) | `graph-layout-shape` (1), `graph-levels` (2; the badge), `graph-show-in-graph` (3; Reset layout) |
| Local graph (6, 18, 20) | `graph-local` (4) |
| Find a node (7, 18) | `graph-values` (the hidden match's line), `graph-show-tags`, `field-clear`, `text-fields` |
| Show in graph (8, 18) | `graph-show-in-graph` (3), `date-value-link` |
| Tooltip, hover, click (9, 11, 16) | `graph-drag` (9), `tag-colours` (the tooltip's tint), `date-value-link`, `view-fade` (a node's double click) |
| Card (10) | every spec above that presses a switch, Zoom to fit or Reset layout |
| Frames and labels (13, 14) | `graph-frames` (1), `graph-labels` (1), `graph-ink` (1), `graph-glass` (1) |
| Drag and camera (15, 17) | `graph-drag` (9), `graph-frames`, `graph-labels`, `continuous-calendar` (the wheel) |
| Rest when hidden (20) | `graph-rest` (2) |
| Snapshot (21) | every graph spec, through `e2e/graph.ts`; the budgets' four Graph rows |

## Gaps to fill first

Step 1 adds these, each passing on `main` before anything moves:

- **The Alt preview.** No spec holds Alt over a node. One case: Alt over a
  block's node shows its first level (`GraphNodePreview`); the pointer moved
  into the preview keeps it; Escape closes it; its open goes to the node.
- **The tuning sliders.** No spec moves one. One case: a drawing slider (Link
  thickness) changes the snapshot's widths with no layout run; a force slider
  (Repel force) starts a run that ends; both values come back after a
  relaunch.
- **The WebGL context lost and restored.** Nothing runs `onContextLost` or
  `onContextRestored`, which end a whole run where the window last read it.
  One case through `WEBGL_lose_context` in `page.evaluate`: lost during a
  layout, restored, the scene draws again and the badge goes. Check first that
  Linux's software WebGL offers the extension; if not, the case runs on the
  Mac.
- **The pure pieces' unit tests**, written with step 2's moves: `seedPlaces`
  (a placed node keeps its place; a new one lands within 20 of its placed
  neighbours' centre; one with none lands on the seed's disc; the map's return
  takes the saved places of the shape it left), `hiddenBy` and
  `hidingSwitches` (each switch, in the card's order), `loadSwitches` and
  `loadTuning` (unreadable storage and a partial object give the defaults),
  `runMs` and `finishMs` at the sizes the comments name.

The picture's fade between scenes (`.graph-picture`) and the cursor over a
node (`is-over-node`) are drawn states no spec reads; each moves verbatim.

## The numbers the split moves

Measured on `3593bb25` with ESLint over the file and an empty suppressions
file; the figures after are estimates, and each commit gives the measured
ones (`pnpm lint`, `pnpm depcruise`, `pnpm jscpd` before and after).

| Gate | Today | After, about | Why |
|---|---|---|---|
| `max-lines-per-function` | 2 | about 13 | the component and the effect stay over 100, and each installer over 100 lines is one long function: 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, and the card (10) |
| `complexity` | 4 | 3 to 5 | `GraphView`'s 38 and the effect's 49 spread across the hooks and installers; `paint` (27) and `applyVisibility` (21) keep theirs |
| `sonarjs/cognitive-complexity` | 7 | 6 to 8 | the effect's 50 spreads; `seedPlaces` keeps `seeded`'s 19 |
| `react-hooks/exhaustive-deps` | 0 | 0, after listing | a ref or a setter passed into a hook is listed, as `3593bb25` did |
| `max-lines` | 1 | 0 | no file over 1,000 lines |
| Other rules (`no-non-null-assertion` 165, the `no-unsafe-*` 33 from d3's types, `unbound-method` 6, and the rest) | as frozen | the same totals | they move with their lines |
| dependency-cruiser known violations | 1 | 0 | the six data calls leave `components/` (above) |
| jscpd clones | 0 | 0 | nothing is copied |
| `file-size-ceilings.json` | `GraphView.tsx`: 3,308 | the entry goes | |

**The one large rise is `max-lines-per-function`, about +11**, the price of
moving the effect's sections verbatim, each into one installer. Each installer
is shorter than the function it came out of, and its own functions keep their
names and bodies. A second pass, one installer a commit, can lift its inner
functions to the module's top level, each taking `run` (`paint(run, now)`),
and bring the count back down; it rewrites every line that reads shared state,
which is why it doesn't ride with the split. The user decides whether the
split takes the rise, or waits for the second pass to land with it.

## Checks before the commit that ends it

`tsc` for the renderer and for the e2e and audit programs (`e2e/graph.ts`
reads the snapshot's type), `pnpm lint` (then `pnpm lint:prune` and the new
files' suppressions), `pnpm depcruise`, `pnpm jscpd`, `pnpm knip`, `pnpm
check:ratchet`; `pnpm test:guarded src/lib/graph-*` and the new modules' tests;
the specs in the table above on a scratch build, then the whole e2e suite; on
the Mac, the graph specs that draw in pixels and the budgets run; the user's
Aleph rebuilt and relaunched.

## Routing

The cleanup's executor tier (`code-health.md`, Routing: opus/medium
executors), one sub-agent a step, the briefing session holding the board's
`working` note and the gates override. Step 4's installers are the risky part:
a stale copy of shared state (a `const { camera } = run` read after another
concern moved the camera) compiles and runs wrong, so only the setup's
constants are destructured, and every name `GraphRun` lists as shared is read
through `run.` each time.
