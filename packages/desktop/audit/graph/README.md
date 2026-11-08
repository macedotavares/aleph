# EA14a — the Graph measured

The measure behind `docs/plans/ea14-the-graph-at-a-million.md`, which holds
its numbers (the raw rows stay local, in `../results/`, as the probe's do). A hidden Electron window on the desktop's
own Electron runs one test at a time.

1. `npm install` here (its own dependencies, out of the pnpm workspace).
2. `python3 -I export_showoff.py <index.db> showoff-graph.json`: a
   workspace's graph as `projectGraph` builds it, from a copy of its index.
3. `node gen.mjs showoff-graph.json <nodes> graph-<nodes>.bin`, for 100000,
   340000 and 1000000.
4. `./build.sh`, then `./run.sh <test> <nodes> [--key=value]` for one test,
   or `./gpu-run.sh` for every test that draws (about 25 minutes).

Tests: `draw-webgl`, `draw-lod`, `draw-canvas`, `draw-cosmos`,
`layout-cosmos`, `layout-d3`, `layout-fa2`, `open`, `places`, `picture`.
`summary.py results.jsonl` prints them. Electron's GPU status reads
"disabled" until its GPU process is up; `gpuinfo2.cjs` asks a page.
