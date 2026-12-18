# EA14a — the Graph measured

The measure behind `docs/plans/ea14-the-graph-at-a-million.md`, which holds
its numbers (the raw rows stay local, in `../results/`, as the probe's do). A hidden Electron window on the desktop's
own Electron runs one test at a time.

1. `npm install` here (its own dependencies, out of the pnpm workspace).
2. `python3 -I export_evalspace.py <index.db> evalspace-graph.json`: a
   workspace's graph as `projectGraph` builds it, from a copy of its index.
3. `node gen.mjs evalspace-graph.json <nodes> graph-<nodes>.bin`, for 100000,
   340000 and 1000000.
4. `./build.sh`, then `./run.sh <test> <nodes> [--key=value]` for one test,
   or `./gpu-run.sh` for every test that draws (about 25 minutes).

Tests: `draw-webgl`, `draw-lod`, `draw-canvas`, `draw-cosmos`,
`layout-cosmos`, `layout-d3`, `layout-fa2`, `open`, `places`, `picture`.

`app-draw` (EA14c, part 6) draws with the app's own `GraphLayer` and
overlay: `./run.sh app-draw 1000000 --layout=cosmos-1000000.bin`. It reports
each view's frame gaps as the app draws (`gaps`, the measure that counts),
its frames timed to the GPU's finish (`gl`, which the wait itself lengthens
by several ms), the frames until a kept picture is whole, and the level of
detail; and saves each view's picture as PNG and raw RGBA, for a diff.
`--views=all:1,in:8` picks the zooms, `--noFade=1` turns the fade off,
`--without=links,nodes,cover` leaves parts out, and `--page=<html>` loads
another build's page.
`summary.py results.jsonl` prints them. Electron's GPU status reads
"disabled" until its GPU process is up; `gpuinfo2.cjs` asks a page.

`app-layout` (EA14d) runs cosmos.gl's simulation (`GraphSimulation`) from the
seed while the app's own drawing paints each frame with the camera moving:
`./run.sh app-layout 1000000 --handoff=shared --links=plain --slice=20`.
`--handoff=async|shared` reads the places back or shares the drawing's
context, `--links=all|plain|none` gives it the tag edges or not,
`--slice=<bands>` cuts each step into jobs, `--jobs` a frame (0: whole
steps, `--every` frames), `--seconds=0` times a step alone, `--passes=1` and
`--jobtimes=1` each pass and each job (shared only; ANGLE defers some work
to the pass that reads it, so these two are rough), `--space` cosmos.gl's
space and `--cfg=key:value,…` its settings.

`--cosmos=desktop` runs the desktop's patched copy in place of this
folder's own; with `--passes=1` it then times each link pass at a few
ranges of links (EA14d, part 2), ten passes between two waits on a fence:
a single pass timed by a read comes out wrong once ANGLE defers work, and
WebGL signals a fence only between tasks, so it's polled from a timer.

`app-gpu-layout` (EA14d, part 1a) runs the app's own layout on the GPU
(`src/lib/graph-layout.ts`) with the app's drawing: `--check=<steps>`
compares its jobs with cosmos.gl's whole steps from the same start, the run
held at its last step's end, and `--against=cosmos` compares the patched
whole steps with this folder's cosmos.gl as published, on a context of its
own. `--seconds` times the frames of a first layout with the camera moving,
and `--jobs=1` names the jobs of the six frames before each slow one.
`--noread=1` leaves out the read-backs. It imports cosmos.gl and luma.gl
through `../desktop-cosmos.ts`, the desktop's copy, which the app's modules
import: audit/graph's own copy would be a second luma.gl on one context.

`app-levels` (EA14d, part 4) lays a graph out from the seed as the app's
first layout does, the tags hidden: `--mode=whole` as one run of every
shown node, `--mode=levels` in levels (`src/lib/graph-levels.ts`), then the
app's finish (`--finish=<ticks>`, 0 for none), timed on the page's thread.
It reports when the shape shows (the first level's end), when the runs end,
each run's load and cosmos.gl's steps inside it (`loadParts`), the long
tasks and slow frames, and the layout's measures before and after the
finish (`layout-measures.ts`, sampled past `--sample` nodes). `--where=1`
says where the nodes outside the first component stand, `--first`,
`--ratio`, `--levelAlpha` and `--levelDecay` set the levels. `longAt` lists
each long task of 100 ms or more, from the first frame, and its length.

`app-load` (EA14d, part 4b) times a run's load on the page's thread at a
size: cosmos.gl's own `applyData`, each of its parts and the GL calls inside
them (`--tags=1` with the tag edges, `--repeat` loads on one simulation), or
with `--prepared=1` the patch's `loadPrepared`, its data built here by the
app's `buildLoad` (timed apart: the app builds it on a thread), each piece
timed. `--check=<steps>` loads a simulation each way on one context from the
same places and random numbers, then runs that many whole steps of each, and
counts the coordinates apart; `--spoil=random|repulsion|pinned|sizes` leaves
one prepared texture wrong, to see the check catch it. build.sh bundles the
app's load thread as `out/graph-load-worker.js`, and the page starts that
file when the app's code asks for its module worker.

`app-levels` gained, for EA14d part 6: `--save=<name>` writes the places
before the finish to `layouts/`, which the finish's bench reads;
`--why=1` times each method of the drawing and the layout and lists the
calls of 20 ms or more; `--measures=0` leaves out the layout's measures,
whose maps would hold the memory's peak; `--readcheck=1` compares the
scene's places after each run with cosmos.gl's own read. `main.cjs` takes
`--profile=<file>` (a CPU profile between the page's `profile-start` and
`profile-stop`: the last level's run, `--profileMs` long, or the drawing's
making with `--profileAt=start`; `--interval` in µs) and `--trace=<file>`
(a trace of the page and the GPU's process over the same window).
