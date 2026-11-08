# EA14 — The Graph at a million

The efficiency refactor's twelfth stage
([`efficiency-refactor.md`](./efficiency-refactor.md), EA14, and its
question 8). Planned 2026-11-08, after EA13. It takes E3's other half from
the ledger ([`../efficiency-audit.md`](../efficiency-audit.md)): the
layout off the window's thread, and the Graph opening on a neighbourhood.
Its questions are at the end, under Decide first. The design below takes
each recommendation and names the question whose answer would change it.

**Revised 2026-11-08, before any code.** Your answer the same day, to the
plan below: the Graph opens whole at every size and never blocks the
window; the local graph is an option you choose for its own sake, never the
default past a size ([`efficiency-refactor.md`](./efficiency-refactor.md),
question 8). The design below, a neighbourhood by default, is replaced; this
plan is written again from that answer. Its question 2 (a node with
hundreds of links) still holds for the local graph.

## EA14a — The measure

Begun 2026-11-08 at your word ("do it"), as EA7 measured the shared
document before EA13 was designed. Each of the Graph's four parts at a
million nodes, on this Mac (an M4 with a 10-core GPU and 16 GB), in
Electron 44's own renderer.

### The data

Showoff's graph as the app projects it (`projectGraph`), tiled: each tile a
copy of its blocks and their edges, the tags shared by every tile, and one
link in ten pointed at the same block in another tile, so the whole is one
graph with showoff's local shape and tags with many carriers. Three sizes:

- **100,000 nodes**, the probe's largest workspace drawn whole;
- **340,000 nodes**, a million blocks if a third of them are in the graph,
  as in showoff (2,326 nodes of 6,870 blocks);
- **1,000,000 nodes**, every block in the graph, the bound.

### What is measured

1. **Drawing**: a frame with everything on screen, then zoomed in, while
   the camera moves; the time of each frame's work to the GPU's finish,
   median and 95th percentile over 120 frames. Today's canvas as the
   baseline, a WebGL renderer written for the measure, and the libraries
   cosmos.gl and sigma.js.
2. **The layout**: the time of a step, and of a whole settling, for today's
   d3-force in a worker, ForceAtlas2 in a worker (graphology), and
   cosmos.gl's layout on the GPU; each result drawn to a picture, to judge
   by eye.
3. **The open from kept places**: the graph read from tables in the index
   into arrays of numbers in the main process, and sent to the window.
4. **The saved places**: today's `graph-positions.json` at each size, its
   bytes and its write.
5. **Memory**: the window's and the GPU's, at each size.

### What counts as a hit (Claude's call)

- **Drawing**: 10 ms or less at the 95th percentile with everything on
  screen at a million nodes, leaving the rest of a 16 ms frame for hover,
  labels and the compositor.
- **The layout while it runs**: no long task on the window's thread (50 ms),
  and 4 ms or less of it a frame.
- **The first layout**: no budget; measured, and given a designed progress
  whatever it takes.
- **The open from kept places**: the first dots within a quarter second,
  everything drawn within a second, at a million nodes.
- **Memory**: the window within 1.5 GB at a million nodes, GPU included.

### The code

In the scratchpad while it measures: a small Electron app on the
desktop's own Electron, its pages bundled by esbuild, the libraries
installed beside it. What the design keeps moves into the repo with EA14b.

### Measured, the CPU's half (2026-11-08)

The graphs: 100,020 nodes and 199,520 edges; 341,820 and 682,080;
1,002,120 and 1,999,840 (showoff's 2,370 nodes and 4,640 edges tiled 43,
147 and 431 times). Two thirds of the edges are links, drawn as the Graph
opens; the rest join a block to its tag.

**The open from kept places** meets its budget at every size, kept as
blocks of numbers. The kept graph in two shapes, a row a node and a row an
edge, or blobs of 65,536 nodes (kind, tag and place) and of 131,072 edges:

| | 100k | 340k | 1M |
|---|---|---|---|
| Rows read into arrays | 0.15 s | 0.49 s | 1.6 s |
| Blobs read | 1.5 ms | 4 ms | 15 ms |
| In the window: the first blob, all of them | 3 ms, 4 ms | 4 to 7 ms, 7 to 11 ms | 17 ms, 24 to 26 ms |
| The window's long tasks | none | none | none |

**Today's code** at each size, the steps that read the whole graph:

| | 100k | 340k | 1M |
|---|---|---|---|
| The read's sort of node ids by code point (main process) | 1.0 s | 3.6 s | 11.4 s |
| The read sent as JSON | 35 MB | 119 MB | 351 MB |
| `useGraphData`'s check that a read draws the same (the window, at every settle while it shows) | 0.28 s | 1.1 s | 5.3 s |
| Label placement, `labelZooms` (the window) | 53 s | | |
| Hover: every node tested at each pointer move | a scan | a scan | a scan |

Label placement grows with about the square of the nodes: 0.5 s at
10,000, 4.2 s at 30,000 and 53 s at 100,000, measured on parts of the
100k layout. At a million it would run for hours. A quadtree for hover
builds in 50 ms, 0.2 s and 0.8 s, and finds the node under the pointer in
4 µs at every size.

**The layout on the CPU**, in a worker, with today's forces (75 steps to
settle) and with ForceAtlas2 (graphology's, Barnes–Hut):

| | 100k | 340k | 1M |
|---|---|---|---|
| Today's layout, a step | 1.2 s | 5.7 s | 25 s |
| Today's layout, settled | 95 s | about 7 minutes | about 32 minutes |
| ForceAtlas2, a step | 0.75 s | 4.8 s (40 s at worst) | 135 s |
| The window's long tasks | none | none | one of 175 ms, the arrays handed to the worker |
| The window's memory | | | 1.5 GB |

Today's layout from scratch at 100k settles as a tangle: 75 steps don't
undo the seed. ForceAtlas2 shows each tile's hubs as spokes, the nodes with
no link in a ring. Neither reaches a million.

**cosmos.gl's layout on the GPU**, a first run: 30 ms a step at 100k, and
in 20 seconds the tags' colours gather into regions. The GPU's half
measures it at every size.

**The saved places**, `.aleph/graph-positions.json` as written today:

| | 100k | 340k | 1M |
|---|---|---|---|
| The file | 5.3 MB | 18 MB | 53 MB |
| Written: JSON made, on the main process | 44 ms | 190 ms | 600 ms |
| Read and parsed | 89 ms | 232 ms | 448 ms |
| One of the document's 4,096 buckets | 1.3 KB | 4.3 KB | 12.6 KB |
| Binary, 24 bytes a node | 2.4 MB | 8.2 MB | 24 MB |

**Found on the way: Electron's GPU status reads "disabled" until its GPU
process is up.** `app.getGPUFeatureStatus()` asked as the app starts says
WebGL is off, in the session's sandbox and outside it; a page asked a
moment later draws on `ANGLE Metal Renderer: Apple M4`. A check of the GPU
asks a page for its WebGL renderer (`gpuinfo2.cjs`).

### Measured, the GPU's half (2026-11-08)

On the M4's GPU through ANGLE's Metal renderer, in a hidden window of
1,440 × 900 points at twice the pixels.

**Drawing**, a frame with the whole graph on screen, each laid out by
cosmos.gl (below; at a million after five minutes, still settling). The
median, and the 95th percentile in brackets, in ms. The WebGL renderer
written for the measure waits for the GPU at each frame, which adds a floor
of 4 to 5 ms; cosmos.gl draws on its own loop and is timed by the gaps
between the window's frames, where 16.7 ms is 60 frames a second.

| | 100k | 340k | 1M |
|---|---|---|---|
| WebGL by hand, the nodes alone | 13 (15) | 14 (15) | 55 (71) |
| WebGL by hand, the nodes and every link | 13 (15) | 51 (58) | 212 (230) |
| cosmos.gl, the nodes and its links | 16.7 (18) | 17 (50) | 149 (217) |
| Today's canvas, as cheap as it gets | 2,100 | stopped: three frames passed 20 minutes | not run |
| Zoomed in eight times: WebGL's links, cosmos.gl's | 27, 16.7 | 70, 33 | 140, 84 |

A tangled layout costs ten to twenty times as much: its edges cross the
window, and the GPU fills every pixel they pass. WebGL's links take 140 ms
on the seed at 100k and 1.4 s at a million. cosmos.gl fades an edge that is
long on screen, which keeps it at 60 frames up to 340k.

**The layout on the GPU**, cosmos.gl's:

| | 100k | 340k | 1M |
|---|---|---|---|
| A step | 29 ms | 106 ms | 320 ms |
| The first frame | 0.36 s | 1.1 s | 1.9 s |
| In five minutes | settled at its 5,000th step, in 149 s | 2,803 steps, still moving | 931 steps, still moving |

Against today's layout on the CPU, a step is 40 to 80 times faster. At
100k the tags' colours gather into regions within 20 seconds, and the nodes
with no link ring the space's edge. At a million the graph presses against
cosmos.gl's square space (8,192 units across) and is still settling after
five minutes.

**The window during a layout**: today's layout at 100k drawn as each step
lands costs the window 26 ms a step (47 at the 95th), with four long tasks
of up to 84 ms.

**Memory at a million**: cosmos.gl's window 596 MB and its GPU process
449 MB; the WebGL renderer's 215 MB and 165 MB. Both within the budget.

**The far view's level of detail**, measured after: the nodes as the GPU's
points with no multisampling, and the links drawn with no instancing, each
reading its ends from a texture, faded out past 150 px on screen as
cosmos.gl fades them.

| | 100k | 340k | 1M |
|---|---|---|---|
| The nodes | 5 (6) | 10 (12) | 11 to 14 (16 to 17) |
| The nodes and the links, the whole graph on screen | 9.5 (11) | 14 (17) | 47 to 52 (55 to 61) |
| The same, zoomed in eight times | 9 (12) | 14 (16) | 12 (16) |

Leaving out the links shorter than 1.5 or 3 px changes nothing: at a
million, in this layout, the far view's cost is its links of 3 to 150 px,
blended over each other in the dense middle.

### What it says

1. **The open from kept places is solved**: the kept graph in blobs, read
   in 15 ms and in the window within 26 ms at a million nodes.
2. **The layout needs the GPU.** cosmos.gl's steps are 40 to 80 times
   faster than today's. A million still takes many minutes to settle in
   its space; a layout in levels (a summary of the graph laid out first,
   each level refining the one above) cuts the steps it needs.
3. **Drawing holds 60 frames a second with a level of detail**, the
   nodes as points and the links long on screen faded: up to 340k nodes
   with the whole graph on screen, and a million once zoomed in. The far
   view of a million with every link takes three frames (50 ms); drawn
   across frames into a layer kept between them, its links catch up
   within about four frames of the camera stopping while the nodes stay
   live. cosmos.gl's own drawing takes 149 ms at a million.
4. **Labels and hover need new methods**: the label pass grows with the
   square of the nodes, and hover tests every node.
5. **Today's whole-graph steps go with the kept graph**: the read's sort,
   its JSON, the check that a read draws the same, and the places file
   written whole.

## What EA14 starts from

- **Your answer of 2026-10-22** (question 8): at a million blocks the Graph
  opens on a neighbourhood, the node you came from to a depth you pick, two
  to start, and the whole graph stays on offer up to a size this stage
  measures. The local graph came out of Parked with it (the backlog's
  b9d663e2); its filters by tag and date stay parked.
- **The read.** `getGraphData` (`services/graph.ts`, `projectGraph`) reads
  every block's text, every tag, every field value that is a block, every
  reference placement, every date value and every saved position, at each
  open and again each time the writes settle while the Graph shows.
- **The layout.** `GraphView.tsx` runs d3-force on the window's thread. At
  100,000 blocks the Graph's own long tasks came to 74 s, and it was still
  settling when the probe gave up at a minute (E3, measured 2026-10-22).
  EA3 shipped the plain half: the layout rests while the Graph is hidden
  (`e2e/graph-rest.spec.ts`).
- **Membership per block** (E16, 2026-10-24): `getGraphMembership` applies
  the graph's rule to the blocks it's asked about, each read from its own
  tags and links (`endsAKeptLink`). `graph-data.test.ts` holds it equal to
  the nodes the whole read draws.
- **The canvas** (`docs/plans/graph-canvas.md`): nodes, edges and labels
  drawn on one canvas, hover and click by hit-testing, zoom at 60 fps on
  showoff's graph.
- **Two Graph items meet it.** "Edges named by their field" (b7fb73e0, its
  plan `edges-by-field.md` with four questions) and "The Graph shows what a
  field's values connect, without a spoke to every value that links
  nothing else" (f853a3f2, Ask first). EA14 builds neither. Question 2
  decides how the walk treats a value many blocks hold, which the second
  builds on.

## The case

Showoff on 2026-11-08: 6,870 blocks, and a whole graph of about 2,300
nodes. Two pages to centre on:

| Centred on | Its links | Depth 1 | Depth 2 | Depth 3 |
|---|---|---|---|---|
| Sapiens | 3 field values: Yuval Noah Harari (autor), 3 (nota), lido (leitura) | 5 nodes | 31 | 85 |
| The backlog item "Edges named by their field" | 4 field values: Phase 1 (iniciativa), activo (estado), Desktop (App), its Plan | 6 | 736 | 1,072 |

Sapiens's depth 2 is its three values, its tag, Harari's tag (#pessoa)
and the 25 other books marked lido. The backlog item's depth 2 is most of the backlog: Phase 1 is a value
680 items hold, Desktop 155, activo 91. At a million blocks a value like
Phase 1 is held by tens of thousands of items, and a walk through it reads
and lays out every one.

## The design

### 1. The focus (question 1)

The Graph shows a focus, a block or a tag, and its neighbourhood.

- **"Show in graph"** on a row centres the Graph on that row's node, as
  today.
- **The sidebar's Graph** centres it on the page you're on, when that page
  has a node (your case of 2026-10-22). From a page with none (Home, the
  Library, the Tags page, a row with no tag and no link) it shows what you
  last looked at in the Graph. The first time, with nothing looked at, it
  opens on an empty canvas with "Find a node…" ready.
- **Moving the focus inside the Graph** (Claude's call): a click selects a
  node, as today, and the card offers "Centre here" for it; Enter does the
  same. A double-click still opens the node's page.
- **"Find a node…"** finds any block in the workspace by the one search
  rule (S5, `search-words.ts`), and picking a result centres the Graph on
  it. Matches among the nodes drawn light up as you type, as today.
- **Back and Forward** step through the foci: each focus is a view in the
  tab's history, as "Show in graph" already makes one (`NavigationContext`,
  `focusBlockId`).

### 2. The walk (question 2)

From the focus, breadth first, to the depth you pick: 1, 2 or 3, two to
start, on a stepper in the card. An edge is one the Graph draws today
(spec §12.3): a link in a row's text, a field value that is a block, a
reference placement, a date value's day, and a block's tag.

- **A tag never extends the walk** (Claude's call). A tag shows beside
  every block drawn that carries it, when Show tags is on. The walk goes
  from a tag to its blocks only when the tag is the focus. A tag is a kind,
  and its page lists its blocks.
- **A node with many links stops the walk.** It's drawn, with a count of
  the links it leaves out ("+680" beside Phase 1), and the walk goes no
  further through it. The focus is always walked. The limit starts at 50
  links, on a slider in the card's Tuning section while you judge it.
- **A cap holds every neighbourhood**: at most 2,000 nodes to start, the
  number this stage measures (below). Past the cap the walk stops, the most
  connected nodes kept first, and the badge says so ("2,000 of 41,312
  nodes"). It holds when the focus is itself a hub: centred on Phase 1 at a
  million blocks, the Graph draws its 2,000 best-connected holders.

### 3. The read

`getNeighbourhood(ctx, focus, depth)` in `services/graph.ts` reads each
node's edges from the indexes, one node at a time, as `endsAKeptLink` reads
them for membership. The two share one rule: `keptEdges(db, id)` returns a
block's kept edges, membership asks it for the first, and the walk for all
of them. A node's count of links is one indexed count. Labels and saved
places are read for the nodes drawn.

What the read costs follows the neighbourhood: Sapiens at depth 2 reads the
same rows at 6,000 blocks and at a million. While the Graph shows, it reads
again once the writes settle, as today (`useGraphData`), and keeps what it
has when nothing drawn changed. A neighbourhood's read is cheap enough that
change sets need no narrowing here (Claude's call).

### 4. The layout in a worker

d3-force moves to a worker of the window's own. The worker holds the
simulation and sends the positions each frame as one transferred array of
numbers (16 KB a frame at 2,000 nodes). The camera, hover, click, labels,
zoom and painting stay in the window. A drag sends the pointer to the
worker, which runs the simulation around the dragged node as today: one
frame of lag, under the 16 ms a frame takes. The rest while hidden (EA3)
pauses the worker.

### 5. Where a node sits (question 3)

Every node keeps one saved place, in the index and its copy in `.aleph/`
(V2), as today. A neighbourhood starts from those places and settles around
its focus: a placed node is held to its place by a soft pull, which lets
the neighbourhood draw together. What it settles to is saved only for a
node that had no place yet, and for a node you drag. Reset layout clears
every place, as today.

### 6. The whole graph

A switch in the card, Whole graph, draws everything as today's Graph does,
read by `getGraphData` and laid out in the same worker. It's on offer while
the workspace holds fewer blocks than a limit this stage measures: the
largest size whose whole graph shows its first frame within a second and
settles within five, read and layout together. Past the limit the switch is
off and disabled, with the reason under it ("Too large to draw whole").
Showoff's 6,870 blocks are well under any limit the probe's numbers point
to. With the switch on, a focus is the selected node, framed by the camera,
as "Show in graph" shows it today.

### 7. The card

The card gains, at its top: the focus's name ("Centred on Sapiens"), the
Depth stepper, Whole graph, and "Centre here" while a node other than the
focus is selected. Search, the switches, Zoom to fit and Reset layout stay.
The badge reads "31 nodes · 44 edges".

## What you see

Each state, with the motion rule and token it takes
(`docs/design-system.md`, Motion):

| State | What moves | Rule, token |
|---|---|---|
| The Graph opening | the view fades in over the backdrop, as today | 2, `slow` |
| A new focus (Centre here, Find, Show in graph, Back) | nodes in both neighbourhoods travel to their new places as the layout runs; the camera glides to the focus | 3 and 5, view spring |
| | nodes that leave fade out | 4, `quick` |
| | nodes that arrive fade in, starting beside the node they link to | 4, `base` |
| Depth up or down, Whole graph on or off | as a new focus, the camera staying | 3, 4, 5 |
| A hub's count ("+680") | shows with its node; a new number changes at once | 2 |
| Centre here | appears and goes with the selection, at once | 6 |
| The empty canvas, first open | "Find a node…" focused, the canvas empty, no motion | 2 |
| A read past 300 ms | the scene you had stays until the new one is in | D45 |
| Reduced motion | the camera jumps; arrivals and exits fade at `quick` | 7 |

## The build

1. **The rule shared** (`services/graph.ts`): `keptEdges`, membership on
   it, `getNeighbourhood` with the cap and the hub limit; a type in
   `@aleph/shared` for its answer (the nodes, the edges, each hub's left-out
   count, the totals). `graph-data.test.ts` first.
2. **The worker**: the simulation and the drag moved out of `GraphView.tsx`,
   the scene fed from the worker's arrays.
3. **The focus**: the sidebar's rule, Centre here, Find over the workspace,
   Back and Forward, the card's new controls, the hub counts on the canvas.
4. **Places**: the soft pull, saving only new and dragged nodes.
5. **The measure**: the cap and the whole graph's limit from the probe at
   6k, 25k, 50k and 100k; the ledger's E3 closed.

## Tests

- `graph-data.test.ts`: on random workspaces, every neighbourhood equals a
  breadth-first walk over the whole projection under the same rules (tags,
  hubs, cap), and membership still equals the nodes the whole graph draws.
- The probe (`pnpm efficiency`): the Graph's gesture at each size reads a
  number of rows that follows the neighbourhood and stays flat from 6k to
  100k for the same focus, and the window has no long task while it lays
  out.
- e2e: the Graph opened from a page centres on it; from Home it shows the
  last focus; depth up and down; Centre here; Back; Whole graph on and off;
  the rest while hidden (`graph-rest.spec.ts`).

## Risks

- **The drag across the worker.** A frame of lag under the pointer; the
  probe's frames and a recorded drag check it.
- **The soft pull's strength.** Too weak and a node wanders from its place;
  too strong and a neighbourhood stays spread out. A Tuning slider while
  you judge it, as the forces have.
- **The hub limit's number.** 50 keeps Phase 1 out of the backlog item's
  neighbourhood and lets lido's 26 books into Sapiens's. A slider while you
  judge it.

## Decide first

### 1. What the Graph opens on from a page with no node

Decided: from a page that has a node, the Graph centres on it (your case of
2026-10-22, Sapiens). Open: Home, the Library, the Tags page, a plain row,
and the very first open. Today the sidebar's Graph shows the whole graph,
about 2,300 nodes in showoff.

A case: you're on Home and click Graph.

- **What you last looked at** (recommended): the last focus, or the whole
  graph if you last had it on. The first time, an empty canvas with "Find a
  node…" ready. The same click means the same thing at every size. Small
  to build.
- **The whole graph while it fits, then the last focus.** From Home,
  showoff looks as it does today. The same click shows two different things
  depending on a size you can't see, and one day it changes without
  warning. Small to build, one more state to test.

### 2. A node with hundreds of links

Today the whole graph draws every node, so a value many items hold sits in
the middle with its spokes. In a neighbourhood it decides the size.

A case: centred on the backlog item "Edges named by their field", depth 2.

| | That item's neighbourhood | Sapiens's |
|---|---|---|
| A node with many links stops the walk | 6 nodes; Phase 1 drawn with "+680" | 31 |
| The walk goes everywhere, a cap cuts it | 736 nodes, most of the backlog | 31 |
| A value is walked one way | 6 nodes | 5 |

- **A node with many links stops the walk** (recommended). It's drawn with
  a count of what it leaves out, and you centre on it to see its holders.
  A neighbourhood stays about its focus. The limit (50 links) is a number
  to tune, and the read counts each node's links, one indexed count.
- **The walk goes everywhere, a cap cuts it** at 2,000 nodes. One simple
  rule and the least to build. A backlog item's depth 2 is the backlog, and
  past the cap what's left out is arbitrary.
- **A field's value is walked one way**: from a block to its value, never
  back to the value's other holders. No number to tune. It loses real
  connections: from Sapiens, the other books by its author and the 25
  other books you've read no longer show; you centre on the writer to see
  their books.

The cap holds in every option, for a focus that is itself a hub.

### 3. Where a node sits

Today every node has one saved place, pinned where it settled; a drag moves
it for good, and Reset layout clears them all. At a million blocks the
whole graph is never laid out at once, so places are made a neighbourhood
at a time.

A case: you centre on Sapiens, then on Yuval Noah Harari. Both nodes are in
both neighbourhoods.

- **One map, held loosely** (recommended). Each node keeps one place; a
  neighbourhood starts from the places and draws together around its focus,
  saving only new nodes and the ones you drag. Sapiens shows up in about
  the same spot each time, and every neighbourhood stays compact. A node
  can sit a little off its saved place. Medium to build: a soft pull in the
  worker, and its strength to tune.
- **One map, pinned**: a placed node never moves unless you drag it;
  today's rule. Exact places. Neighbourhoods laid out on different visits
  overlap, or spread far apart when a later one joins them, with long lines
  across the screen until you drag them or Reset. The least to build.
- **Each neighbourhood fresh**: laid out around its focus every time,
  places kept for the whole graph alone. Always compact, and nothing stored
  grows. The same node lands somewhere new each time, and a drag lasts as
  long as the view. Small to build.

## What it changes elsewhere

- **The spec**, §12 in the implementation's commit: 12.1 (the Graph opens
  on a focus), 12.2 (a local graph built), 12.5 (places in a
  neighbourhood), 12.7 (the card's new controls; depth no longer "not
  built").
- **The backlog**: the local graph (b9d663e2) ticked with the stage; the
  spokes item (f853a3f2) gets question 2's answer under it.
- **The ledger**: E3 closed with the stage's numbers.
