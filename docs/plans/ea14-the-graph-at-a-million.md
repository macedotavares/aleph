# EA14 — The Graph at a million

The efficiency refactor's twelfth stage
([`efficiency-refactor.md`](./efficiency-refactor.md), EA14, and its
question 8). Planned 2026-11-08, after EA13. It takes E3's other half from
the ledger ([`../efficiency-audit.md`](../efficiency-audit.md)): the
layout off the window's thread, and the whole graph at any size.

**Revised 2026-11-08, before any code.** The plan's first version opened the
Graph on a neighbourhood past a measured size. Your answer the same day:
the Graph works whole at every size and never blocks the window, and the
local graph is an option you choose
([`efficiency-refactor.md`](./efficiency-refactor.md), question 8). EA14a
measured each part at a million nodes; the design below is written from its
numbers and your answers, and its last questions are under Decide first.

## EA14a — The measure

Begun 2026-11-08 at your word ("do it"), as EA7 measured the shared
document before EA13 was designed. Each of the Graph's four parts at a
million nodes, on this Mac (an M4 with a 10-core GPU and 16 GB), in
Electron 44's own renderer.

### The data

Evalspace's graph as the app projects it (`projectGraph`), tiled: each tile a
copy of its blocks and their edges, the tags shared by every tile, and one
link in ten pointed at the same block in another tile, so the whole is one
graph with evalspace's local shape and tags with many carriers. Three sizes:

- **100,000 nodes**, the probe's largest workspace drawn whole;
- **340,000 nodes**, a million blocks if a third of them are in the graph,
  as in evalspace (2,326 nodes of 6,870 blocks);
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
1,002,120 and 1,999,840 (evalspace's 2,370 nodes and 4,640 edges tiled 43,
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

## Your answers

- **2026-11-08, the whole graph at every size** (the refactor's question
  8, revised): the Graph opens whole and works at any size, never blocking
  the window, with designed progress where a wait can't be avoided. The
  local graph is an option you pick to focus on a node.
- **2026-11-08, cosmos.gl runs the layout** on the GPU, and the drawing
  stays ours (asked after EA14a, with its numbers).
- **2026-11-10, the far view's links fade past a limit** (Decide first,
  0, as recommended): links fade by length only while the screen holds
  more links than a frame draws, ramping in so nothing pops, and come back
  as fewer are on screen; evalspace, below the limit, draws every link as
  today. Past 400,000 nodes on screen the rest draw across frames into a
  kept picture.
- **2026-11-11, "Always show labels" goes**, after part 6's numbers: at
  100,000 nodes it wrote every label on screen, 420 ms a frame in the
  fitted view and 85 ms eight times in, where evalspace's 2,500 take 10 ms.
- **2026-11-11, the layout cut into jobs, by a patch of cosmos.gl**
  (Decide first, 3, as recommended), after EA14d's measure: 60 frames a
  second at every size while the layout runs, cosmos.gl pinned and its
  inner passes called in our order, a frames test failing on an update
  that moves them.
- **2026-11-11, the layout tuned to measures**, after part 1c's pictures
  (you asked which look is clearer and more correct for whoever uses the
  Graph): cosmos.gl's forces tuned until its layout matches or beats
  today's on each measure (discs not covered, linked neighbours near on
  screen, tag groups apart, link lengths even), and the measures kept as
  the layout's test. On evalspace, at Zoom to fit, today's first layout
  covered 2% of its nodes and cosmos.gl's untuned one 78%, about four times
  smaller across; today's far-out nodes are those with about one link, as
  cosmos.gl's are.
- **2026-11-11, link lengths a little less even, accepted** (asked after
  part 1d's tuning, as recommended): in a first layout with the tags hidden
  the tuned layout's link lengths spread 0.55 (0.49, 0.58 and 0.58 over
  three seeds) against today's 0.51, every other measure better; the
  layout's test holds that spread at 0.60 at most.
- **2026-11-12, a whole layout kept as a whole** (asked after part 5's
  measure, as recommended): a run of the whole graph's places are kept by
  slot in the index and by group in the 64 files, each replaced, and never
  reach the shared document; a drag and the neighbours its settle moves
  stay per node, through the document, as today. Two computers in use at
  the same moment, both laying out: the later layout wins whole.
- **2026-11-13, the local graph is the neighbourhood alone** (Decide first,
  1, as recommended): only the nodes within the depth you pick, laid out
  fresh around the focused node, every label readable at any depth; their
  places are the focus's own, apart from the map's.
- **2026-11-13, a busy node stops the walk** (Decide first, 2, as
  recommended): a node with more than 50 links is drawn with its count
  ("+708" for Phase 1) and the walk goes no further through it; what lies
  behind it is a focus on it, one click away. A backlog item's focus at
  depth 2 shows 6 nodes, Sapiens' 31.

## What EA14 starts from

Today's Graph (spec §12): the main process projects the whole workspace at
each read (`services/graph.ts`, `getGraphData`), sorts it, and sends it as
JSON; the window compares it whole with the last read (`useGraphData`),
lays it out with d3-force on its own thread (`GraphView.tsx`), places every
label by comparing nodes in pairs (`lib/graph-labels.ts`, `labelZooms`),
draws it on a 2D canvas (`lib/graph-canvas.ts`), and finds the node under
the pointer by testing every node (`lib/graph-hit.ts`). EA14a measured each
of these at a million nodes. Membership per block (E16, `getGraphMembership`)
already reads one block's edges by id.

## The design

### 1. The kept graph (EA14b)

- **The graph kept in the index**, as EA8 keeps a search node's results:
  each write's change set names the blocks it touched, and the session
  applies the graph's rule to each again, one rule shared with membership
  (`keptEdges(db, id)`: a block's kept edges, read from its own links,
  fields, tags and placements). Where a block's answer moved, the kept
  graph changes: a node in or out, its first tag, an edge in or out.
- **Its shape is EA14a's blobs.** Each node has a slot; its kind, tag and
  place live in blobs of 65,536 slots, the edges by slot in blobs of
  131,072, and a table maps an id to its slot. A slot a node leaves is
  given to the next node in.
- **The open** reads the blobs (15 ms at a million) and sends them in
  chunks; the window draws each chunk as it lands, all of them within
  26 ms.
- **A write** reaches the window as the graph's part of its change set
  (nodes in, out, changed; edges in, out), and the window applies it
  without reading the graph again. `getGraphData`'s whole read, its sort,
  its JSON and `useGraphData`'s comparison go.
- **Labels** are read by slot for the nodes whose labels show, a few
  hundred at a time, and kept in a small cache.
- **Find a node** runs the one search (S5) over the graph's nodes in the
  main process; the window lights the slots it returns.
- **Places** stay in `graph_node_positions`, the blob keeping a copy of
  each for the open. `.aleph/graph-positions.json`, 53 MB at a million and
  written whole, becomes 64 files, a group of the shared document's
  buckets each (0.8 MB at a million), written only where places changed,
  their text made off the main process (Claude's call). EA14b measures
  what the first layout's million places cost the shared document and its
  log.
- **Test**: `graph-kept.test.ts` holds the kept graph equal to the whole
  projection after each write of a walk, as `search-kept.test.ts` holds
  search, and the window's copy equal to it after each change set.

### 2. The drawing (EA14c)

- **Ours, on WebGL2** (`lib/graph-gl.ts`), in place of the canvas painter.
  The scene, the camera, the semantic zoom, the colours and the hover
  rules stay.
- **Today's look**: a tagged block a disc in its tag's colour, a tag a
  ring, an untagged block a smaller faint disc; an edge a gradient between
  its ends' colours; hover lifts the node, its neighbours and their edges
  above the veils.
- **Level of detail**, from EA14a's numbers. A node a few pixels across or
  less is drawn as one GPU point: a million in 11 to 14 ms, within a 16.7 ms
  frame. An edge long on screen fades out past 150 px, as cosmos.gl fades
  them (a Tuning slider while you judge it). With more than about 400,000
  nodes on screen, the links draw across frames into a layer kept between
  them, and catch up within about four frames of the camera stopping,
  while the nodes stay live (Claude's call).
- **Labels** are chosen each frame among the nodes on screen, the best
  connected first, none overlapping, a few hundred at most, on a canvas
  above. Today's rule, applied to what the screen holds; the pass over
  every pair goes (Claude's call). Since 2026-11-09 that pass reads the
  room from the label floor up, and runs on a thread of its own while the
  layout moves (your report: the dots moved in jumps; the ledger's E3):
  EA14c starts from there.
- **Hover** reads a grid of the places, rebuilt in a worker as the layout
  moves them: 4 µs a lookup at a million.
- **Test**: `graph-frames.spec.ts` against the scene, the pixel check of
  the alignment rule for rings and labels, and screenshots of evalspace
  before and after, side by side.

### 3. The layout (EA14d)

- **cosmos.gl** (3.5.1, pinned, MIT) runs the forces on the GPU, in the
  window, its own drawing off. Its places reach our drawing by a read that
  doesn't stall the window (`getPointPositionsAsync`), or, if that costs
  more than 4 ms a frame at a million, from its texture on a shared GPU
  context. Measured first.
- **Saved places hold.** A placed node is pinned (`setPinnedPoints`); a new
  node starts beside its placed links and settles there. A drag pins the
  node under the pointer and lets what's around it move, as today; on
  release, what moved is saved.
- **The first layout** of a workspace with nothing placed runs in levels:
  a summary of the graph (its best-connected nodes and what joins them)
  laid out first, each level after placed around it and settled. The shape
  shows in seconds, and a million settles in minutes. The Graph is usable
  throughout: pan, zoom, hover and search, with the badge showing the
  progress.
- **Its quirks, tuned**: the square space (8,192 across), sized to the
  graph; the nodes with no link drawn in by gravity, where the measure left
  them in a ring at the space's edge; the forces set to today's feel at
  evalspace's size, the Tuning sliders mapped onto cosmos.gl's settings.
- **Test**: the probe at 100k finds no long task while the layout runs; a
  check of the layout's shape (linked nodes nearer each other than the
  rest, on average) fails if an update of cosmos.gl changes it.

### 4. The local graph (EA14e)

An option in the card: the graph around the selected node, to a depth you
pick. Two questions come to you before it's built (Decide first).

## What you see

| State | What moves | Rule, token |
|---|---|---|
| The Graph opening | the view fades in over the backdrop, as today; the chunks land within 30 ms at a million, so it reads as one arrival | 2, `slow` |
| The first layout | the nodes travel as the layout runs; the badge shows "Laying out" with its progress past 300 ms | 2 (an arriving result) |
| A label coming in, going | fades in, fades out | 4, `base` and `quick` |
| The far view's links catching up | the kept layer cross-fades to the new one | 4, `quick` |
| Hover, a click, search | as today | 6 |
| Reduced motion | the camera jumps; fades stay at `quick` | 7 |

## The build

Four parts, each its own commits, in order: EA14b the kept graph, EA14c the
drawing, EA14d the layout, EA14e the local graph. Each ends with the probe
at 100k, and the stage with a run at a million (a graph grown to a million
nodes, as EA14a's).

## EA14b, as built (2026-11-09)

Built overnight at your word to work on your own (commits 5b0446c4,
73aa80ca, 4dd65fd7 and the one after it). The graph is kept in the index and
the Graph opens from it; the window keeps its copy by the change sets.

- **The kept graph is its edges** (`services/graph-kept.ts`, migration
  v24): a node is kept while an edge ends at it, which is the whole rule's
  node set (a tagged block has an edge to its tag). Nodes and edges hold
  slots in `graph_nodes` and `graph_edges`, a slot let go given to the next
  one in, with chunks of 16,384 records in `graph_chunks` for the open.
- **The open** reads the chunks (`open_graph`) as of a change set, and the
  ids and labels by slot (`graph_names`). Each change set carries its
  writes' part (`ChangeSet.graph`), each slot as it now stands, which
  `src/lib/held-graph.ts` applies however many it missed of a slot.
  `get_graph_data`, its sort and its JSON, and the window's comparison of
  every node at each settle, are gone.
- **Membership** ("Show in graph") is a lookup in the kept graph.
- **Tests**: `graph-kept.test.ts` holds the kept graph to a whole
  projection, its chunks to its rows, and a window's copy to both, after
  each of the writer's cases and each step of a walk with Date values,
  retyped fields, reference placements, pills, places and blocks deleted
  for good (passed on 25 seeds of 500 to 800 steps); the kept-index
  snapshot holds it across opens, reloads and devices; the window's check
  (EA6) holds the copy to a fresh open in every e2e spec.

**Measured** on evalspace grown to 105,115 blocks (34,640 nodes, 86,493
edges), in a script on the index:

| | Before | Since |
|---|---|---|
| The Graph's read | 1.0 s to sort, 35 MB of JSON, 0.28 s for the window's comparison at every settle | 1–2 ms for the chunks |
| A load's build of the graph | | 0.45 s, of a 15–32 s load |
| A settle after a typed word, a link, a tag | | 0.1–1 ms |
| A typed word in the node 12,906 values name | | 0.4 ms (932 ms in the first build, below) |
| "Show in graph"'s membership, one block | 0.01–0.03 ms | 0.005–0.016 ms |

Until EA14c the window reads every node's id and label at the open, which
today's label pass needs: 288 ms and 3.3 MB at 100k, beside the chunks'
1.3 ms and 2 MB. The canvas, its label pass and the layout are today's:
the Graph at 100k still lays itself out on the window's thread. The
probe's Graph gesture is dominated by those, so the probe at 100k runs
with EA14c.

**Claude's calls, for you to overturn:**

- **A log the index's own triggers write, where the design said the
  change sets.** A change set lives in memory: a write made at an open
  (the settles, a reload by heading, a rebuild behind the window) or one a
  crash cut off before its change set would leave the kept graph wrong in
  an index that outlives the launch. Persistent triggers log into
  `graph_pending` in the write's own transaction, as kept counts do (EA8),
  and `settleGraph` applies the log before every read and every change set.
- **Each part's work is what its write can change.** A block's links in
  are read again only when whether it can end a link may have changed, or
  its date as a day did; a value's text is logged only for a Date field;
  a text whose links, lone mention and date read alike is logged for its
  label (`db/graph-text.ts`). The first build took 932 ms to settle a
  typed word in the busiest node, and 13 ms any typed word (the calendar
  read whole); both are under a millisecond since.
- **A Date value reaches every day of its date.** The whole read linked
  it to one day of two that share a date (a copy an edit outside Aleph
  made), whichever the read met last; a rule by block needs one answer.
  Two tags made in the same millisecond colour a node by the first by
  name, for the same reason.
- **Find a node, and labels read for the nodes on screen, go with EA14c**:
  while the window holds every label for today's label pass, its search
  over them stands.
- **The places' 64 files go with EA14d.** Splitting
  `.aleph/graph-positions.json` by groups of the document's buckets needs
  a group kept on `graph_node_positions` (a migration the document's
  reader of that table meets), each group read, written and named as its
  own copy, and evalspace's file converted once. Today's whole file costs
  44 ms of the main process at 100k, a second after places change; it
  costs 600 ms at a million, which first happens when EA14d's layout
  places a million nodes, so it is built there, measured with the
  document's log.
- **The load version stays 8**, its digest recorded again: v24 fills
  what it adds at an index's first settle, so an index loaded by the last
  build ends equal to one this build loads, and no workspace rebuilds.
- **v24 changed in place** after its first commit (days kept by date, the
  label-only log, the log's inserts): no index had run it.

**Found on the way:**

- A trigger's own conflict clause gives way to the outer statement's: a
  node's place saved twice before a settle, a drag's save and the
  layout's at its end, made the second upsert abort on the log's row, and
  the drag's undo spec failed. The log's inserts meet no row they would
  duplicate since, held by a test that failed before; the walk now fails
  on an error from the log, which it took as a refused step.
- A rename of a node many values name rewrites every value's label, 1.4 s
  at 100k for the node 12,906 values name, at each save of its text: the
  ledger's E22.

## EA14c, the build (2026-11-09)

Begun at your "what's next?" of 2026-11-09. Six commits, in order, each
checked before the next starts. The layout stays d3-force's until EA14d.
Reading labels by slot needs the Graph's search out of the window first,
since it ranks every label there, so that part moved after it (Claude,
2026-11-09).

1. **The GPU draws the bulk** (`lib/graph-gl.ts`): the edges, the edge
   veil and the nodes, read from the scene. A canvas above it keeps
   today's 2D code for what is few: the labels, the node veil and what
   rose above it. Today's look exactly: a path stroked whole on the 2D
   canvas never blends with itself, so solid edges that share a paint and
   an alpha under 1 (a tag edge at 0.8, every edge a search fades) gather
   their coverage at the most each pixel gets and are laid down once.
   Discs, rings and dashes are drawn by their distance in the shader, so
   their edges are as smooth as the canvas's at every zoom. Checked by
   screenshots of evalspace before and after, side by side, in both themes,
   with you, and the pixel check of the rings.
2. **Labels from the screen.** Today's rule is local: a label's zoom
   reads only the sites within its reach. So it is worked out for the
   nodes on screen and half a screen around them, through a grid, kept
   until the layout moves them or the camera leaves the region, and is the
   same as today's whole pass, which `graph-labels.test.ts` holds over
   random layouts. A label is measured when a placement first needs it.
   At most 400 labels draw at once, the most connected first.
3. **Hover by a grid** of the places, rebuilt in a worker as the layout
   moves them; `graph-hit.test.ts` holds it to the test of every node.
4. **Find a node in the main process**, through S5's rule over the kept
   graph's nodes; the window lights the slots it returns.
5. **The window keyed by slot**: the open reads the chunks alone, and the
   ids and labels of the nodes on screen, around them and under the
   pointer are read by slot (`graph_names`) as they're needed. Moved into
   EA14d (Claude, 2026-11-09): it reworks how the view holds d3-force's
   nodes, which cosmos.gl replaces there, so it is done once, with the
   layout. At evalspace's size the open's read of every id and label costs
   a few milliseconds; at 100k, 288 ms.
6. **The level of detail**: a node a few pixels across or less drawn as
   one GPU point, a link long on screen faded, and past 400,000 nodes on
   screen the links drawn across frames into a kept layer. The long
   links' fade shows at your size, so it waits for your judgement on
   screenshots before it lands. Then the probe at 100k, and a run at a
   million.

States and motion are today's, except the far view's links catching up,
which cross-fade at `quick`. A label still fades in with the zoom.

**Part 1, built 2026-11-09** (`lib/graph-gl.ts`). Evalspace photographed
before and after in both themes, at the fitted view, half way in, a hover,
close up, a search and Show tags on: the same picture. Close up, no pixel
differs by more than 4 levels of 255; elsewhere the differences are where
the layout settled a node elsewhere between the two runs, which it does
from one open to the next. `graph-ink.spec.ts` reads from the pixels that a
tag's ring stands centred on its node and its label under it, within
0.75px, in both themes, and the Graph's 40 specs pass.

**Part 2, built 2026-11-09.** `labelZooms` takes the nodes it places
(`targets`) and reads each one's neighbours from a grid of cells as wide as
`labelReach`; the Graph places the screen and half a screen around it, and
again when the camera leaves that, at once up to 4,000 sites and on the
label thread past that, and from half the floor's zoom, so labels are ready
as the zoom reaches them. `graph-labels.test.ts` holds each zoom to its
most against every other site alone, a region's to the whole pass, and no
site past the reach to clash at any zoom from the floor in. On evalspace the
same labels show along a walk of 56 zooms, within the run-to-run spread of
the layout, at most 92 at once; panning at 1.2× the window paints for
146 ms of CPU in 9 s where it painted for 741 ms before part 1, and the
placements don't show in the profile. The frames it still drops while
panning come from d3-force finishing its run on the window's thread,
before and after alike: EA14d's.

"Always show labels" wrote every label on screen, about 2,500 in
evalspace's fitted view. Part 6 measured it at 100,000 nodes, and it went at
your word (Your answers).

**Part 3, built 2026-11-09** (`lib/graph-grid.ts`). Hover, a press and a
drag's subject read a grid of the places, built on a thread of its own
(`graph-grid-worker.ts`) in cells twice the largest radius. The layout
moves on after a build: the copy of the places each tick makes also finds
how far any node stands from where the grid filed it, a lookup widens by
that, and past half a cell the grid is built again. `graph-hit.test.ts`
holds the lookup to the test of every node over 40 random scenes with
nodes moved since the build, hidden and raised ones among them. The 40
specs pass; a first run, with the Mac's load at 16, failed two of them
(not kept), and two runs after it passed every one.

**Part 4, built 2026-11-09** (`services/graph-find.ts`, `find_graph_nodes`).
"Find a node" asks the main process, which finds a block node through the
one index, by its text and its other names, and a node the Graph names
otherwise by that name: a day ("Friday, 25 September"), a Date value as
its cell shows it, an empty row ("(empty)"), a tag by its name; with
nothing found, a typo's neighbours and a word held inside a longer one.
The window lights the nodes the switches show, keeping the last answer's
until the next lands. `graph-find.test.ts` holds each kind, and every node
the window's rank over every label found.

Claude's call, for you to overturn: the find reads what the pickers read,
so it now also finds a row by its words past where its label is cut (80
characters), by its other names, and a code block by any line of its code;
the window's rank read the label alone.

**The long links' fade, tried 2026-11-09** on a build kept apart, at
cosmos.gl's rule (a link fades from 75 px on screen and is gone at 150):
in evalspace's fitted view the faint web of long links thins; half way in
(1.7×) nearly every link is gone, since most run past 150 px there. A fade
by length alone takes the Graph's connections away whenever it's zoomed
in. Asked of you before part 6 (Decide first, below).

**Part 6, built 2026-11-11** (`lib/graph-lod.ts`, `lib/graph-gl.ts`). The
far view keeps its frames at every size.

- **Links fade past a budget.** Each frame reads a fixed sample of 16,384
  edges and nodes: what the links on screen would cover, by their length
  on screen, and how many nodes are on screen. Past the budget the longest
  fade first (`linkFade`): the length the budget reaches is read inside a
  histogram bucket, so it moves smoothly with the camera, and the fade
  ramps in from that length, by a hair at first. Evalspace sits far under
  the budget and draws every link.
- **The budget fits the machine.** At a window's first frames the GPU
  draws a picture of known size off screen, five times, timed by its own
  timer; the cheapest stands, and the budget is what 6 ms of it covers,
  about 35 million pixels on this Mac. A GPU with no timer takes 24
  million.
- **Past 400,000 nodes on screen** (back under 360,000) the links draw into
  a kept picture, a slice a frame, with four frames' budget. While the
  camera moves the picture follows it as an image; a frame after it stops
  the next is drawn and cross-fades in over `quick`. The nodes stay live.
- **Small nodes are points.** A disc 6 px across or less is one GPU point,
  the same disc; the larger ones are squares, drawn from the shortest of a
  few lists by radius, each in index order, and the rings from a list of
  the tags. A node's radius, fill, tag and flags moved into textures read
  by its index, so a pass draws only the nodes a list names.
- **The zoom's floor follows the graph**: 0.2×, or lower while the whole
  graph needs it to fit.
- **"Always show labels" is gone**, at your word.

**Measured** in `audit/graph` (`app-draw`): the app's own `GraphLayer` and
overlay, on evalspace's graph tiled and laid out by cosmos.gl, the camera
moving for 120 frames, the gaps between the window's frames as the app
draws them (16.7 ms is 60 a second). Median, and the slowest 5% after it:

| | Before | Part 6 |
|---|---|---|
| Evalspace, 2,388 nodes, fitted | 16.7, 17.5 ms | 16.7, 18.3 ms |
| 100,000 nodes, fitted | 16.7, 33.4 ms | 16.7, 18.5 ms |
| 100,000, eight times in | 33.3, 34.3 ms | 16.7, 18.4 ms |
| A million, fitted | 266, 283 ms | 16.7, 18.5 ms |
| A million, eight times in | 298, 319 ms | 16.7, 18.5 ms |

Where links start to fade, on screen, fitted, twice in and eight times in:
about 520, 360 and 1,070 px at 100,000 (the measured budget moves these a
little from one launch to the next); 120, 96 and 325 px at 340,000; 180,
204 and 331 px at a million, kept. At a million the kept picture is whole
within four frames of the camera stopping, then cross-fades in.

Pictures: evalspace with part 6 differs from the code before it in 39 to 414
pixels of 5.2 million by more than 4 levels of 255, at most 99, in four
views: where a tag edge crosses a link, and where a small node overlaps a
larger one (both calls below). With the fade off, the first build's
pictures at 100,000, 340,000 and a million matched the code before it
pixel for pixel, the kept picture included. The Graph's 17 specs pass.

**Claude's calls, for you to overturn:**

- **The budget from a measured drawing.** The first build timed each
  frame's links and moved the budget toward 6 ms. Most of that time is the
  edges' corners and the dashed groups' passes, which fading doesn't
  shrink, so it faded nearly every link at 100,000 and saved little.
- **The dashed tag edges draw first, under the links**, so their coverage
  gathers four groups to a pass. They took the order they first appeared
  in, among the links. At a million, eight times in, the slowest 5% of
  frames went from 31 to 18 ms. It shows only with "Show tags" on, where a
  tag edge crosses a link.
- **Points first, then squares**: a small node that overlaps a larger one
  draws under it. Points save 4 to 6 ms a frame at a million.
- **A raised edge stays in the kept picture**, and the canvas above draws
  it again over the veil, so a hover doesn't draw the picture again.

With part 6, EA14c is built: parts 1 to 4 and 6, part 5 having moved into
EA14d. The probe at 100,000 in the app waits for EA14d too, since the
layout on the window's thread is d3-force's until then; the drawing's own
run at a million is the one above. EA14d next: the layout on the GPU.

## EA14d, the measure (2026-11-11)

Begun at your "next" of 2026-11-11. The design's first risk, measured
before any code: how cosmos.gl's places reach our drawing. The test is
`app-layout` in `audit/graph`: cosmos.gl's simulation alone
(`GraphSimulation`, its forces with no drawing of its own) runs a first
layout from the seed, while the app's own drawing paints every frame with
the camera moving. Each step's places go to the drawing one of two ways:
read back to the window (`getPointPositionsAsync`), or with cosmos.gl on
the drawing's own WebGL context, a GPU pass copying its places into the
drawing's texture, the window's copy read back four times a second for
labels and hover.

**The hand-off costs nothing.** Either way, the places land in the window
in 0.3 ms at 100,000 and 1.5 to 2.5 ms at a million. On the shared context
the drawing paints the same picture: luma.gl, which cosmos.gl draws
through, puts back what its passes change.

**A step is longer than a frame**, from 100,000 nodes up. By the clock, 20
steps and a read that waits for them (a frame is 16.7 ms):

| | 100k | 340k | 1M |
|---|---|---|---|
| A step, the links alone | 23 ms | 71 ms | 201 ms |
| A step with the tag edges too | 35 ms | 200 ms | 1,300 ms |
| No links at all | 12 ms | | 107 ms |
| Frames while a step runs each frame, median and slowest 5% | 17, 100 ms | 66, 268 ms | 166, 666 ms |

A step every third frame keeps the frames between at 16.7 ms, and each
frame that carries a step takes 50 ms at 100,000: the GPU runs one queue,
so a frame waits behind the step ahead of it. Where a step's time goes, at
a million: the repulsion's last pass, one pass over every node, 115 ms;
with the tag edges, the link pass, where one GPU thread walks a tag's
112,728 links, 1,100 ms. Every other pass takes under 10 ms. EA14a timed
cosmos.gl's ticks with its own drawing and the links alone (29, 106 and
320 ms), and gave it no tag edges.

**Cut into jobs, the frames hold.** A prototype in the measure runs a
step as a queue of jobs, cosmos.gl's passes called in its own order, the
repulsion's last pass drawn in bands of the nodes (a scissor), one job a
frame:

| | 100k | 340k | 1M |
|---|---|---|---|
| Frames, median and slowest 5% | 16.7, 17.4 ms | 16.7, 17.4 ms | 16.7, 17.7 ms |
| Steps a second | 7.4; 22 at three jobs a frame | 4.2 | 1.9 |

**Not found yet:** at a million one frame in about 26 still takes 50 to
100 ms, links or none (suspects: the places' read-back, 8 MB four times a
second, and the far view's kept picture drawn again each time the places
move), and the window's thread has a long task of 4 s at the start. The
measure's window peaks at 1.9 to 2.1 GB at a million, past the 1.5 GB
budget; it holds the graph several times over (the links as a JS array,
the colours as strings per node), so the app's own is measured in the
build.

The step's cost is cosmos.gl's, and the measure leaves a choice of how
the layout shares the GPU with the drawing (Decide first, 3). Answered the
same day: cut into jobs, by a patch of cosmos.gl (Your answers).

## EA14d, the build (2026-11-11)

Parts in order, each its own commits, each checked before the next.

1. **The layout on cosmos.gl, in jobs** (`lib/graph-layout.ts`). Its
   simulation on the drawing's own context; a step a queue of its passes,
   the repulsion's last drawn in bands, run each frame within a GPU budget
   the frames leave, measured as the links' budget is (part 6 of EA14c),
   with a fence so the GPU's queue never holds more than a frame of them.
   Its places reach the drawing by a GPU pass; the window's copy, which
   labels, hover and the level of detail read, by a read-back a few times
   a second and at a run's end. It runs what moves the whole graph: a
   workspace's first layout and Reset layout, a flipped switch, a force
   slider, many new nodes at once. Saved places pinned, a hidden node out
   of the simulation, what moved saved at the end; the Graph rests while
   hidden. The forces and the Tuning sliders set to today's feel at
   evalspace's size, judged with you on screenshots and a recording.
2. **A busy node's links in ranges**: the link pass walks a node's links a
   range at a time, across passes, so Show tags at a million keeps the
   frames (a tag's 112,728 links, 1.1 s in one pass).
3. **The window keyed by slot** (EA14c's part 5): the open reads the
   chunks alone; ids and labels read by slot as they're needed. Built
   2026-11-11 (below).
4. **The first layout in levels**, with the badge's progress (4a, built
   2026-11-12, below); and a run's load off the window's thread (4b, built
   2026-11-12, below), the 864 ms cosmos.gl's data takes at a million,
   which every run of the whole graph pays.
5. **The places in 64 files**, written where they changed, measured with
   the document's log at a million.
6. **The probe at 100,000, the run at a million**, the layout's shape test,
   the slow frame at a million and the measure's memory found; E3 closed in
   the ledger, the spec's §12.5. Built 2026-11-13 (Part 6, below).

**Claude's calls, for you to overturn:**

- **A drag's release and a few new nodes settle their neighbourhood with
  today's d3-force**, on a thread of its own: the nodes around it, the rest
  fixed. A drag at every size feels as it does today, and moves nothing
  the drag didn't loosen. cosmos.gl runs only what moves the whole graph.
- **cosmos.gl on the drawing's context**: its places never leave the GPU
  for the drawing.

Part 1 goes in four commits: 1a the layout module, 1b the neighbourhood's
settle, 1c the Graph on both, 1d today's feel.

**Part 1a, built 2026-11-11** (`lib/graph-layout.ts`, `GpuLayout`; the
patch `patches/@cosmos.gl__graph@3.5.1.patch`). cosmos.gl is loaded the
first time a layout runs. A step's jobs: gravity, each level of the
repulsion's grid, each pass of its near field (the patch gives both a
range, and the near field the step's seed, drawn once as cosmos.gl draws
it), the repulsion's last pass in bands, each link pass, the collision, the
alpha. The drawing takes the places after each job that moves them, by a
GPU pass into its own texture (`GraphLayer.placesFromLayout`).
`graph-layout.test.ts` holds the jobs' order to cosmos.gl's step, and fails
on an update of it or an install without the patch.

- **The jobs compute what cosmos.gl's whole steps compute**: from the same
  start, 30 steps at 100,000 and 6 at 340,000 and a million, every node
  stands where cosmos.gl's own steps put it, to the bit
  (`audit/graph`, `app-gpu-layout --check`).
- **The frames**, a first layout from the seed with the camera moving:

| | 100k | 340k | 1M |
|---|---|---|---|
| Frames, median and slowest 5% | 16.7, 17.4 ms | 16.7, 17.5 ms | 16.7, 17.6 ms |
| Steps a second | 21.7 | 4.6 | 1.1 |

- **The frames set the pace.** The GPU's timer reads several ms for a pass
  that costs next to nothing (ANGLE over Metal), so it set too many bands
  and the layout crawled. The jobs' costs against each other come from the
  measure, and the frame's budget grows while frames come on time and
  shrinks when one is late (`nextBudget`). The frames' interval is the gap
  a quarter of the recent frames come within: their shortest is a frame
  catching up after a late one.
- **Two frames of jobs queued.** With one, at a million every other frame
  waited for the last one's jobs, which the GPU ends during the next frame.

**Part 1b, built 2026-11-11** (`lib/graph-settle.ts`, on a thread of its
own by `graph-settle.worker.ts`). A neighbourhood's settle: today's
d3-force, a tick a frame, on the nodes a gesture frees, with the nodes
within the repulsion's reach of them and their neighbours held where they
stand. d3's link force shares a link's pull between its ends by their
links; a held node at the edge has links the settle leaves out, so the
settle's link force reads the whole graph's. `graph-settle.test.ts`: with
the repulsion read exactly, it lands where today's settle of the whole
graph lands, 0.000 apart, holding 315 and 354 of 400 nodes. With d3's
approximation (a far group pushes as one, `theta` 0.9) the two land up to
about 30 units apart at 600 nodes, a link being 70: today's own settle
lands 16 to 17 units from the exact one.

**Part 1c, built 2026-11-11** (`GraphView.tsx`). The Graph's layout is the
two engines: cosmos.gl's runs (`wholeRun`) for a first layout, many new
nodes at an open, a flipped switch and a force slider; a neighbourhood's
settle (`localRun`) for a drag's release and up to 2,000 new nodes beside
placed ones (`LOCAL_MOST`). The scene holds the places; the nodes' own x
and y follow it. A run of the whole graph's holds for a drag and while the
Graph hides, its places read into the scene at once, and goes on after;
a drop mid-run is set down in it. The first open seeds a node with no
placed neighbour on a disc sized to the graph (a window's size gave a
million nodes no room). The Graph's 17 specs pass.

- **A frame takes several steps where they're cheap, four at most**, so a
  run at evalspace's size glides over about a second, as d3-force's 70 or so
  ticks did: a first layout 300 steps, a reflow 200, a slider 150 (part 1d
  sets them with you). With one step a frame the first layout took 17 s
  at the specs' size.
- **A hold reads the places at once**, waiting for the GPU's queue (two
  frames of jobs at most): the window's copy trails a run by up to a
  quarter of a second, and leaving the Graph or taking hold of a node
  needs it current.

**Part 1d, tuned 2026-11-11** (`GraphView.tsx`, `cosmosForces` and
`FINISH`; `audit/graph`, `app-tune`, its measures in `layout-measures.ts`).
Today's d3-force and cosmos.gl each lay evalspace's graph out as the app does
(a first layout with the tags hidden, then a reflow with them shown),
measured in the world with the nodes' own radii.

- **cosmos.gl's repulsion at 32 times today's slider over 7.3**, so
  evalspace spreads as wide as today's layout, and each link's rest length
  the same (cosmos.gl varies it by up to a fifth).
- **Then a finish: today's forces from full warmth, on a thread of its
  own** (`localRun` over every shown node, ticks as fast as they run). Its
  repulsion is approximate at close range and its collision sees a few
  nodes a cell, so cosmos.gl alone left 42% of evalspace's nodes covered by
  another. Past 50,000 nodes the finish is the collision alone, a hundred
  ticks (today's forces cost about a second a tick at 100,000): part 6
  measures it.
- **Measured over three seeds**, means, today's against the tuned:

| | Today | Tuned |
|---|---|---|
| Nodes covered by another, first layout / tags on | 1.9% / 8.9% | 1.5% / 6.5% |
| Linked neighbours among the nearest nodes, first / tags on | 8.6% / 2.1% | 19.2% / 3.0% |
| Tag groups apart, tags on (−1 mixed, 1 apart) | −0.04 | 0.16 |
| Link lengths' spread, first / tags on | 0.51 / 0.44 | 0.55 / 0.44 |

- **Tried and left:** a stronger link spring and gravity (lengths less
  even, neighbours farther), a longer run, a space with more room (the
  ring of unlinked nodes is the forces' balance, not its edge), the
  collision alone or with today's links as the finish (lengths less even,
  or discs covered), and the repulsion's reach bounded through its grid
  (the patch can start the force pass at a finer level; at evalspace's size
  that means leaving cosmos.gl's exact repulsion, and neighbours near fell
  from 20% to 3%).
- **Found on the way:** a run started right after another reused the
  ended simulation for a frame before its data loaded, and ended after one
  step (fixed, c564c828).
- **The layout's test** (`e2e/graph-layout-shape.spec.ts`, its measures in
  `e2e/layout-measures.ts`): 480 blocks in 8 tags whose links stay mostly
  within their tag, and 60 untagged ones, laid out from nothing and with the
  tags shown, held to the layout before EA14d on the same workspace
  (covered at most 1%, neighbours near and groups apart at least its
  numbers) and link lengths' spread at 0.60 at most. Before: neighbours
  0.033 and 0.062, groups −0.06 and 0.162, links 0.414 and 0.532; tuned:
  0.047 and 0.075, −0.011 and 0.409, 0.432 and 0.56.

**Part 2, built 2026-11-11** (the patch's link pass, `runPass`;
`stepJobs` and `linksPerPassFor` in `lib/graph-layout.ts`). Begun at your
"next" of the same day.

- **The cause: every node turned.** cosmos.gl's link pass loops to the
  busiest node's count of links on every node, a node's own links read
  within that loop: with "Show tags" on at a million, each of the million
  nodes turned 112,728 times, a tag's links, for a pass of 1,140 ms. (The
  measure read it as one GPU thread walking the tag's links.) The patch
  ends each node's loop at its own links: the pass takes 75 ms, the tag's
  own walk, about 0.65 µs a link.
- **A busy node's links in ranges.** A pass walks a range of each node's
  links, as many as the frame's budget holds after the pass itself: about
  6,000 at the budget's start, 18,000 at its most, 1,024 at least. A range
  after the first starts from the velocities the one before it left, read
  from a second texture, so each node's sum runs in cosmos.gl's order. At a
  million the tag's links take 7 to 19 ranges, each its own job.
- **Exact.** From the same start, the patched whole steps land every node
  where cosmos.gl as published does, to the bit, at 100,000, 340,000 and a
  million with the tag edges (10, 8 and 6 steps); and the jobs, ranges and
  all, where the whole steps do (`audit/graph`, `app-gpu-layout --check
  --against=cosmos`).
- **Found on the way:** the check of the jobs against whole steps had read
  them 43 units apart since part 1c, at HEAD's code too: a frame takes up to
  four steps since then, and the check stopped a frame late, partway into
  the next step. It now holds the run at its last step's end, and reads 0.
- **What a pass costs**, at a million with the tag edges, timed by a fence
  ten passes at a time (each with the 1 ms that moves the places):

| The outgoing link pass | Its first range | A range after it |
|---|---|---|
| Whole, as one pass | 75.6 ms | |
| 16,384 links a range | 17.7 ms | 12.9 ms |
| 4,096 | 8.6 ms | 5.1 ms |
| 1,024 | 7.1 ms | 2.6 ms |

  A first range costs about 5.5 ms before its walk, every node walking its
  own first links; a range after it about 1.5 ms, the rest copying their
  velocities across. The jobs' estimates read these (`guessMs`, `linkIn`,
  `linkOut` and `linkRange`; `LINK_MS`).
- **The frames**, a first layout from the seed with the camera moving for
  20 s, median and slowest 5%, and steps a second (before: HEAD's code with
  the tag edges, part 1a's measure without):

| | Before | Part 2 |
|---|---|---|
| A million, the tag edges | 16.7, 51 ms, a frame of about 1 s each step; 0.6 | 16.7, 18.4 ms; 1.4 |
| A million, the links alone | 16.7, 17.6 ms; 1.1 | 16.7, 18.5 ms; 1.7 |
| 340,000, the tag edges | | 16.7, 33.6 ms; 1.7 |
| 340,000, the links alone | 16.7, 17.5 ms; 4.6 | 16.7, 18.2 ms; 6.3 |
| 100,000, the tag edges | | 16.7, 18.3 ms; 13.1 |
| 100,000, the links alone | 16.7, 17.4 ms; 21.7 | 16.7, 18.4 ms; 29.2 |

  The links alone run faster too: their pass also turned to the busiest
  node's count, a page's 755 links at a million.
- **Found, for part 6:** at 340,000 with the tag edges, about one frame in
  twenty takes 35 to 100 ms. Each follows the repulsion's jobs (its grid's
  levels, the near field's passes, the bands). None follows a link range,
  and without the tag edges the same jobs keep their frames. The suspect: the
  tags draw their nodes into dense clusters early in a run, and those
  passes add each node into its cell of the grid, which the GPU does one
  after another where many share a cell, so the jobs outrun their
  estimates. `app-gpu-layout --jobs=1` names the jobs before each slow
  frame.
- `graph-layout.test.ts` holds the ranges: their order, the first swapping
  the places and the last moving them, each one's walk, and the patch's
  loop. The Graph's 18 specs pass.

**Left for later parts:** at a million, the start holds the window's thread
for 2.3 s, cosmos.gl sorting a million nodes' links as the run's data
loads (part 4, the first layout); 4 frames in about 450 still take 50 to 67
ms at a million, and one in twenty at 340,000 with the tag edges (part 6).

**Part 3, built 2026-11-11** (`lib/held-graph.ts`'s `GraphShape`,
`lib/graph-names.ts`, `labelNeeds` in `lib/graph-labels.ts`,
`saveGraphPlaces` and `graphSlots` in `services/graph-kept.ts`). Begun at
your "next" of the same day.

- **The open reads the chunks alone.** The window's copy makes a shape by
  slot: each node's kind, tag, degree and saved place, each edge's ends, each
  node's neighbours, in typed arrays. The view builds its scene from it, a
  node its index; no node object, id or label is made at the open. A label
  changed by a write no longer builds the scene again: its name is read
  again, and the labels are placed again.
- **Ids and labels by slot, as they're needed** (`GraphNames`): the node
  under the pointer (its tooltip, while the hover waits), the one clicked or
  previewed with Alt, "Show in graph"'s node and the labels around it, and
  the labels a placement can show. What a tick asks goes as one read, in
  calls of 5,000; a change set that names a label, or gives a slot to
  another node, forgets it, and a read already out for it reads again. The
  store keeps the last 50,000 read or used, and never lets go of a read it
  just made.
- **Labels read for what can show** (`labelNeeds`). A label not read yet
  stands at its widest, 150 px on two lines, so no label shows where an
  unread one could stand. A placement names the labels to read: every label
  that can have room by twice the camera's zoom, judged at its narrowest,
  and every unread label before it whose widest could reach it there. Read,
  every label that can show lands where a placement with every label read
  puts it (`graph-labels.test.ts`, over random layouts; the test fails with
  the neighbours left out). A region of 4,000 sites or fewer reads all of
  its own. A zoom in past three quarters of what the reads covered asks
  again.
- **Places saved by slot** (`save_graph_places`). The window names the
  change set its copy held; the main process saves each place under the id
  its slot holds now, and refuses a slot whose node changed after that
  change set, or not yet sent, or a copy older than the graph built again or
  than the windows' last read of everything (each change set's drain
  records the slots it carried, in memory; `everythingSeq`). By id, a stale
  place went to a node no longer drawn; by slot, it would have gone to the
  node that took the slot. `graph-kept.test.ts` holds it.
- **"Show in graph" by slot** (`graph_slots`), and "Find a node"'s answer
  read by its slots. A node with no place starts by its slot's hash: a first
  layout from nothing lands otherwise than it did, as random as before.
- **The probe's snapshot** reads every node's id and label for itself:
  `__graph()` answers a promise, and `__graphNow()` answers at once with
  what the last read found. The placement never sees those reads.

**Measured** on evalspace grown to 100,335 blocks (33,043 nodes, 82,623
edges), opened on its kept index, from the click on the Graph to its first
frame with nodes, two launches each, against a build of the commit before
(`p3probe` in the session's scratchpad):

| | Before | Part 3 |
|---|---|---|
| The first frame with nodes | 954, 375 ms | 169, 139, 125 ms |
| Names read at the open | 33,043, 197 to 208 ms of the main process | none |
| The window's heap after the open | 45 MB | 21 MB |

The long tasks over the open swing between launches in both builds, since
the first layout starts inside them (its seeds are the copies' new nodes).

- **Zoomed in at the middle** the labels read as they're needed: none below
  the floor; 34 labels at 1×, 150 at 2.4× and 152 at 4×, with 14,961 names
  read in all, 45% of the nodes. **Found, for you to weigh:** at this
  density nearly every node near the screen has room for a label of no
  width, so the rule asks for nearly every one, and a placement reads about
  a hundred names a label it shows. It stays bounded by what fits on
  screen: a graph denser on screen leaves the narrowest label no room. A
  rule in rounds would read far fewer: the most important labels first, then
  only those that still have room beside them, each round a round trip
  (two to five frames more before the last labels land).
- **Found on the way:** a drag's undo step reads every saved place
  (`get_graph_positions`), 33,043 at 100,000 blocks and a million at a
  million, at each drag and each Reset layout. Filed in the backlog
  (Performance). Settled 2026-11-12 at Miguel's word: node places are no
  undo step, and Reset layout asks first, so neither reads them.
- The Graph's specs pass, 34 with the tag colours' and the Date values',
  which read the scene; under two workers the frames spec once missed its
  hover budget by 0.1 ms (18.5 against 18.4, at rest 17.4), and passes three
  of three alone.

**Part 4a, built 2026-11-12** (`lib/graph-levels.ts`, its order on a thread
of its own by `graph-levels.worker.ts`; `GraphView.tsx`'s `firstInLevels`).
Begun at your "next" of the same day.

- **The order: best-connected first, each node found from one taken.** A
  walk takes, among the nodes next to those taken, the one with the most
  links, so the first level is the best-connected nodes and the nodes that
  join them, joined as the graph is; a component the walk can't reach
  starts from its own best-connected node once the walk runs dry, the
  largest first. 12 ms at 100,000 nodes, 120 to 400 ms at a million, on a
  thread of its own.
- **Levels of 2,000, then about eight times as many each**: 2,000, 16,000
  and every node at 100,000; 2,000, 16,000, 128,000 and every node at a
  million. A last level less than twice the one before it folds into it.
- **Where a level's nodes start**: each at the middle of its neighbours
  already placed, within half a link's length by its slot's hash, in the
  order's turn, so a node found from one placed this level starts beside
  it. A component of its own starts on a ring just outside where the shape
  will reach once the level spreads (its reach before, by the square root
  of its growth). A node whose level hasn't come isn't drawn, hovered,
  labelled or laid out, nor are its edges.
- **Each level a run of every node so far**: the first a first layout's
  300 steps from full warmth, each after it 90 steps from half warmth, then
  the finish. Past 20,000 shown nodes with none placed (`LEVELS_FROM`);
  below it a first layout is one run, as evalspace's is, where part 1d tuned
  the forces.
- **A switch during the levels** places what they hadn't reached and runs
  the whole graph; a flipped switch's reflow takes over from it. A node set
  down by hand during a level is held there by the levels after.
- **The badge**: " · Laying out 42%" beside the count while a first layout
  goes on past 300 ms, and a reflow or a slider's run expected to take 3 s
  or more; the percent is the layout's phases timed in advance (`runMs`,
  `finishMs`). Its states and motion are D114 in the design system.

**Found on the way: the repulsion wasn't scaled.** A graph too wide for
cosmos.gl's space (past about 13,000 nodes, 8,192 units across on this
Mac) is shrunk into it, and the links' rest length, the sizes and the
padding shrink with it; the repulsion, which falls off as one over the
distance, needs the scale's square, and had none. At 100,000 nodes it
pushed 7.7 times too hard: the graph swelled to the space's walls, which
the pictures showed as a square rim of piled nodes, and linked nodes stood
apart (neighbours near 0.003). Scaled (`layoutConfig`), the whole run's
neighbours near is 0.074. Evalspace's runs fit at scale 1 (2,000 to 3,600
units wide), so part 1d's tuning stands. `graph-layout.test.ts` holds each
force to the same share of the world at every scale, and cosmos.gl's
repulsion to one over the distance.

**Measured** with the app's forces, the tags hidden, the seed on the disc,
against one run of every node (`audit/graph`, `app-levels`; measures over a
sample of 400 nodes past 20,000):

| | 100,000, one run | 100,000, levels | A million, one run | A million, levels |
|---|---|---|---|---|
| The shape shows | 10.4 s | 1.45 s | 264 s | 3.0 s |
| The runs end | 10.4 s | 7.0 s | 264 s | 80 to 97 s |
| Then the finish, on its thread | 29.6 s | 27.9 s | about 5 min, estimated | about 5 min, estimated |
| Linked neighbours among the nearest | 0.074 | 0.100 | 0.041 | 0.090 to 0.112 |
| Tag groups apart (−1 mixed, 1 apart) | −0.262 | −0.205 | −0.225 | −0.221 |
| Link lengths' spread, before the finish | 1.189 | 1.229 | 1.341 | 1.409 |
| Discs covered, after the finish | 0.015% | 0.117% | | |

The one run at a million shared the GPU with the e2e specs for part of its
264 s (its 300 steps at 1.3 to 1.7 a second alone, about 200 s); a run of
the levels beside them took 5.0 s to the shape and 105 s to the runs' end,
its layout the same. A million's measures read 200 to 400 nodes' nearest.

**Found, for 4b and part 6:**

- **A run's load holds the window's thread**: cosmos.gl's `applyData`, 74
  ms at 100,000 nodes, 131 at 128,000 and 864 at a million: grouping the
  links 111 ms, the places' upload 91, the repulsion's `create` 210 (two of
  its seeded random numbers for each node's slot), each link direction's
  `create` about 195 (one a link, and the textures). Every run of the whole
  graph pays it, a flipped switch's too: 2.3 s at a million with the tag
  edges. Its random numbers come from cosmos.gl's own seeded generator, so
  a thread of our own can't build the same data without its state: 4b
  patches the data path, measured first.
- **The finish takes 28 to 30 s at 100,000 nodes**, the collision alone,
  100 ticks at 3 µs a node each, on its thread: the Graph stays usable, its
  discs parting. At a million, about five minutes. Part 6.
- **At a million the frames slow behind the repulsion's grid passes** with
  the collision on, as part 2 found with the tag edges (median 16.7 ms,
  slowest 5% 31.5 ms): part 6.
- **Places are saved to the unit**: a relaunch puts a node up to 0.71
  units from where it stood (half a unit each way), as before.

`graph-levels.test.ts` holds the order (every shown node once, the
best-connected first, each node's parent a neighbour taken before it, each
level joined) and the placement. `e2e/graph-levels.spec.ts`: 21,000 blocks
first draw exactly the 2,000 of the first level, the badge names the
progress, the layout ends with every block drawn, a link far shorter than
two nodes at random, and a relaunch draws every node where it stood. The
Graph's 19 specs pass.

**Claude's calls, for you to overturn:** the threshold, 20,000 nodes; a
node not drawn until its level comes (the other way drew every node from
the start, stacked under its parent until its level spread it, its colour
over its parent's); the levels' sizes and runs; and the badge's naming of
a first layout alone, and of another layout only past 3 s.

**Part 4b, built 2026-11-12** (`lib/graph-load.ts`, on a thread of its own
by `graph-load.worker.ts`; the patch's `GraphSimulation.loadPrepared`).
Begun at your "do it" of the same day.

- **Measured first** (`audit/graph`, `app-load`). At a million nodes
  cosmos.gl's `applyData` held the window's thread 710 to 760 ms with the
  links alone, 840 to 860 ms with the tag edges. Its uploads to the GPU
  took 82 to 133 ms of it. The rest was the CPU's: two random numbers for
  each of the repulsion's million texels (140 to 200 ms: its generator
  memoizes a distribution by a string at each draw), each link
  direction's four textures one link at a time (160 to 230 ms each), the
  links grouped by each end (105 to 141 ms), and arrays only cosmos.gl's
  drawing reads (colours, shapes, image sizes, about 50 ms), which the
  layout never draws.
- **The data built on a thread of its own** (`buildLoad`): the places'
  texels, the pinned, the repulsion's random values, the links grouped and
  counted, each direction's textures, the collision's sizes. The
  simulation's store draws its random numbers from a generator of ours
  (`LayoutRandom`, sfc32), whose state is four integers: the thread draws
  from where the window's stands, in cosmos.gl's order, and hands the state
  back. 87 to 108 ms at a million.
- **The patch loads it with no loop** (`loadPrepared`). The forces take
  their textures built; a simulation loaded so makes none of the drawing's
  buffers or programs, and its velocities are cleared on the GPU. The work
  comes back in pieces, each upload a band of a texture's rows, 4 MB at
  most, and the layout runs them as jobs within the frame's budget (0.2 ms
  a MB), then the run's steps.
- **A run waits for its data**, the drawing going on. A node set down by
  hand meanwhile, and a slider's warmth, reach the run as it starts. The
  Graph builds the run in typed arrays (`wholeRun`): 20 to 33 ms at a
  million nodes. Arrays of numbers took 96 to 139 ms (timed apart, in
  Node).
- **Exact.** `graph-load.test.ts` runs cosmos.gl's own forces on a
  stand-in device and holds each array `buildLoad` makes to the one
  cosmos.gl builds from the same random numbers, and the state after
  (and fails with a link's bias reversed). `app-load --check` loads a
  simulation each way on one context, from the same places and numbers,
  the links' rest lengths varied and some nodes pinned: after 20 steps at
  100,000 nodes and 4 at a million with the tag edges, every node stands
  where the other's does, to the bit. One texture left wrong on purpose
  (`--spoil`) puts 185,000 coordinates apart at 100,000.

**Measured** at a million (`app-load --prepared=1`), the window's thread:

| | cosmos.gl's load | Part 4b |
|---|---|---|
| The links alone | 710 to 760 ms, one task | 77 to 135 ms, 103 jobs, 5.7 ms at most |
| With the tag edges | 840 to 860 ms, one task | 94 to 109 ms, 133 jobs, 7.4 ms at most |
| On the thread | | 87 to 108 ms |

A simulation's first load also compiles its programs, a job of 15 to 16
ms. The first layout in levels at a million (`app-levels`) lays out as
part 4a's did: the shape at 3.1 s, the runs' end at 98 to 102 s,
neighbours near 0.088. The loads' time on the window's thread, a level
each, went from 42, 34, 137 and 631 ms to 1, 1, 2 and 12.

**Found, for part 6:** past the load, at a million the window's thread
still has long tasks: the first frame with the million drawn (370 ms in
the harness), the last level's start (130 ms), and seven of 100 to 170 ms
over the 90 s of the last level's run.

## Part 5, the measure (2026-11-12)

A script on a throwaway index (the load corpus) with what a session puts
on a saved place: the graph's log, the shared document and its triggers,
and the copies' writer with its file. It saves N places as one whole
layout, then moves one node as a drag does, then saves all N again as a
second layout. The graph's settle is left out: it drops the places of ids
no node holds, which the script's are.

| | 100,000 | 200,000 | 1,000,000 |
|---|---|---|---|
| The save into the index, first layout | 0.7 s | 4.9 s | 41 s |
| The same, the next layout | 0.7 s | 1.6 s | 13 s |
| The document reading the places in, first and next | 3.4 s, 6.9 s | | 883 s, 687 s |
| The same, with `writeSettings` reading its own key | 1.7 s, 4.2 s | 7.6 s, 14.4 s | 358 s, 330 s |
| Added to the document's log, each layout | 5.3 MB | 10.1 MB | 48.7 MB |
| `graph-positions.json`, written whole | 0.11 s | 0.24 s | 2.1 s |
| The same after a drag of one node | 0.12 s | 0.26 s | 1.7 s |

- **The file is the least of it.** The save and the document cost tens of
  times more, and both grow faster than the places: at a million the
  document's step alone took 6 to 15 minutes of the main process.
- **A freeze already shipped.** A second after the writes pause the session
  writes the document's log (`saved()`), and that step reads in every place
  still waiting in one task: at 100,000 nodes, seconds after each whole
  layout, every window's call waiting behind it.
- **The document walked a bucket per place.** `writeSettings` read every
  key of the table's map in the owner's bucket to find the owner's rows:
  some 240 a bucket at a million, for each place. A table keyed by its
  owner alone now reads that key (fixed in 5a; tag colours and the settings
  gain too). The rest is the reader's per-row work and the collector, half
  the time at 200,000.
- **Loro itself** takes 3.4 µs and 51 bytes a place, and a packed group 24
  bytes a place: a layout of a million in the document is 24 to 49 MB at
  best, kept in its history until a trimmed base exists (EA13's Risks), and
  read by every other device, the phone too once M6 holds the document.
- **SQLite's page cache** is its default, 2 MB, on every connection: the
  first layout's save at 500,000 took 15.4 s, 8.2 s with 64 MB. Each place
  written by its id costs 7 to 16 µs with the triggers, 1.5 to 18 s a million
  without them; written by slot, 0.5 to 0.8 s a million, in pieces of 16 to
  21 ms.

Asked with these numbers; your answer (above): a whole layout kept as a
whole.

## Part 5, the build

**A layout's places by slot.** A run of the whole graph's places are kept
in `graph_layout` (migration v25): a node slot's place, in whole units.
A node's place is its own, `graph_node_positions`, where it has one (a
drag, a neighbourhood's settle: what the document keeps, as today), else
its layout's. `graph_nodes` gains each node's group, its document bucket's
group of 64 (`grp`, indexed), set where the kept graph gives a node a slot.

- **The save** (`saveGraphPlaces`, the window marking a run's places
  `whole`): each slot's place written by slot; the node chunks patched from
  the places sent, no node read; the own places of the nodes it placed
  dropped, since the run placed them after. The change set carries those
  chunks as they're stored (`GraphDelta.chunks`), as an open sends them,
  and a window copies them in.
- **A layout place lasts** through the graph built again (`buildGraph`
  carries them by id), a rebuild of the index (by id, as the own places
  are), and a node leaving the graph: its layout place becomes its own,
  kept for when it comes back, as every place is today. Reset layout clears
  both.
- **The 64 files**, `.aleph/graph-places/00.json` to `63.json`, a group
  each: `{ "<node id>": [x, y] }`, sorted, a node's own place over its
  layout's. A group's file is written only when its text changed, a second
  after the change; the text is made on a thread with a read of the index of
  its own, as the snapshot's is, and the main process checks each against
  its file and writes it, recorded by name as today's copies are, and named
  by the computer that writes the files (EA13c).
- **A group's file read**: at an open, and during a session at the
  document's poll (64 file stats), a group file that changed since it was
  recorded, named by the computer that writes the files or edited by hand
  on it, becomes the group's layout: each id's place on its slot, an id
  with no slot here left out; own places stand over it.
- **`graph-positions.json` goes**: nothing reads it. Evalspace's is removed
  once, by hand, at your word.

**Claude's calls, for you to overturn:**

- **A node's own place wins until a whole run places it again.** With two
  computers, a drag the other hadn't heard of when it laid out stands over
  its layout, on both.
- **The index keeps a layout by slot**, where the brief said 64 packed
  rows: a node's place is read whenever its record is written (a tag
  added, a node in), a lookup by slot, where a packed group is decoded
  first. Written by slot, a million places take 0.5 to 0.8 s in pieces of
  16 to 21 ms; by id, 1.5 to 18 s.
- **The files stay text**, today's form cut in 64: 58 MB at a million, 0.9
  MB a group. Binary would be 24 MB.
- **A node in a group file with no slot here**, its block not yet arrived
  by the log, takes no place from it: the drawing places it beside its
  neighbours. (Revised in the build, below: a block or tag the index holds
  that the graph doesn't draw takes it as its own.)

**Steps**, each its own commits: 5a, this measure and plan, and
`writeSettings` reading its owner's key; 5b, the layout by slot (v25, the
kept graph's rule, the save, the change set's chunks, the window); 5c, the
64 files (on a thread, the open, the session's checks; the old file
retired); 5d, the measure again at 100,000 and a million, the spec and the
ledger.

**Tests**: `graph-kept.test.ts`'s walk gains whole layouts, Reset layout
and nodes leaving with a layout place, its projection reading a node's own
place over its layout's; `kept-index.test.ts` holds a layout through an
open, a rebuild and the graph built again; `workspace-files.test.ts`,
`open-workspace.test.ts` and `writer-role.test.ts` hold the groups
written where they changed and read as a layout; `graph-drag.spec.ts`
reads the group files.

**5a, 5b and 5c built 2026-11-12** (e95460da, 1eb9920e and the commit after
it).

- **5b, the layout by slot** (`graph_layout`, migration v26; the load
  version stays 8, its digest recorded again, v26 building every kept graph
  again at its first settle). The window marks a run's save `whole`
  (`GraphView`'s `wholeMovement`: a run of the whole graph, its finish, and a
  drag made during it); the main process writes each place by slot and
  patches the node chunks from the places sent (`saveLayout`), and the
  change set carries those chunks whole (`GraphDelta.chunks`), which the
  window copies in. The graph built again, the open's rebuild and the
  rebuild behind the window carry the layout by id (`keepLayout`).
- **Found by the Graph's e2e specs**: the session sent a change set for
  places only while the graph's log held entries, which a run's places don't
  write, so a window kept none of them; `graphOwed` counts what waits to go
  out (`graph-kept.test.ts`, which failed before). The window's check now
  reports where its two reads first differ: it showed the first 1,500
  characters, which this difference lay past.
- **5c, the 64 files** (`graph-places.ts`, the thread `places-worker.ts`).
  The copies' writer drives them; the open takes the groups that changed
  (`takePlaces`) and the session writes every group its index holds once it
  starts, the texts made on the thread and each file checked and written a
  task apiece (a group about 3 ms at a million: 200 ms for all 64 in one
  task). At the close and a switch they're written at once, while this
  computer still writes the files. Each group's file is named in
  `device.json` in one write for all of them (`wroteCopies`).
  `graph-positions.json` is read and written no more.

**Calls that changed on the way, for you to overturn:**

- **A file's place for a node the graph doesn't draw is its own place**, where
  it has none, for a block or tag the index holds: a fresh index on a new
  computer, or with the index lost, found none of them otherwise. An id the
  index doesn't hold takes none.
- **The open writes no group**: the session does, at its first flush.
- **A group changed here while another computer writes the files is ahead**
  for the session: a file the writer names leaves it until this computer
  writes. Not kept across a launch: a computer that quits before it writes
  its layout takes the writer's files at its next open.

## Part 5, measured again (2026-11-12)

The script of the measure above, the places saved as the window saves them
(20,000 a call, marked whole), on nodes by slot (`measure-after.mts` in the
session's scratchpad):

| | 100,000 | 1,000,000 |
|---|---|---|
| The save, on the main process | 0.09 to 0.10 s, pieces of 19 to 25 ms | 1.0 to 1.1 s, pieces of 30 ms |
| The change set's chunks | 0.5 ms, 1.8 MB | 15 to 24 ms, 16 MB |
| The 64 files' text, on the thread | 0.09 to 0.10 s, 1.5 ms a group | 1.7 s, 26 to 29 ms a group |
| The files checked and written, main process | | 0.2 s, a group a task |
| The document | 0.1 ms, nothing in the log | 0.2 to 1.1 ms, nothing in the log |
| A drag: save, document, its group's file | 0.6, 2.4, 2.4 ms | 3, 8, 30 ms |
| The files in all | 5.7 MB | 57 MB |

Before, at 100,000: 0.7 s in one task, 1.7 to 6.9 s for the document, 5.3
MB of log, 0.12 s of file for any change; at a million, 13 to 41 s, 6 to 15
minutes and 49 MB, and 2 s of file for a drag. The ledger's E24, closed;
E25 and E26 found.

## Part 6, the probe and the run (2026-11-13)

Begun at your "next" of 2026-11-12. Measured first, then fixed what the
numbers named, then measured again.

**The probe at 100,000** (the packaged app, evalspace grown to 100,998 blocks:
29,787 nodes and 173,556 edges; the scratch probe `p6probe/` in the
session's scratchpad, from the click on the Graph): a first layout from
nothing, in levels.

| | A new build's first open | Opened again, warm |
|---|---|---|
| The Graph's scene ready | 64 ms | 58 to 63 ms |
| The window held as it opens | 542, 95, 60, 108, 540 ms | 111 and 78 ms; 141 and 51 |
| While it lays out | none | none: no frame past 18 ms |
| The layout's end, the finish in it | 17.7 s | 15.1 to 15.6 s |
| Leaving it | none | none |
| Opened again on its places | | no layout; 81 to 129 ms |
| The window, its GPU | 309 MB, 85 MB | |

After the fixes below, the same probe on their build: the scene ready in
33 to 37 ms, the window held once as it opens (86 ms; 76 ms opened again
on its places), none while it lays out (no frame past 19 ms), the layout's
end at 17.1 s, leaving it nothing; the window 362 MB, its GPU 113 MB.

- **A new build's first open compiles its shaders cold**: two tasks of
  about half a second, once, the same at every size (the warm runs, a
  minute later, had none).
- **The two tasks as it opens, warm**, are the drawing made (the WebGL
  context, its programs, the first draw's colours and edge order: 141 ms
  in a profile) and the layout's start (cosmos.gl's programs). Both are the
  same few dozen ms at every size but the colours, below.

**The run at a million**, the measure's harness (`audit/graph`,
`app-levels`) with the app's drawing, layout, levels and finish, before
the fixes:

| | 340,000 nodes | A million |
|---|---|---|
| The window held at the first draw | 437 ms | 370 to 570 ms |
| Frames, slowest 5% | 17.7 ms | 33 ms, one in twenty a double frame |
| Long tasks while the runs go | none | 6 to 15, of 100 to 245 ms |
| The finish, 100 ticks | about 2 minutes, estimated | about 5 minutes, estimated |
| Memory peak, the window and the GPU | 1.0 GB | 1.6 to 1.8 GB, past the budget of 1.5 |

**Found, and fixed:**

- **The finish's collision found its pairs by a quadtree made again at each
  of 200 passes** (d3's `forceCollide`, two iterations a tick): 3.9 µs a
  node a tick, 39 s at 100,000 nodes in a bench. It now files the places in
  a grid of cells twice the largest radius (`collideFinish` in
  `lib/graph-settle.ts`), d3's force and order otherwise, and lets a node
  that touched none and barely moves sleep, tested only by an awake node
  near it: 2.1 s at 100,000 nodes, 7.4 s at 340,000, 28 s at a million,
  the discs covered after it 0.18 to 0.55% (from 46 to 49%), as d3's.
  `graph-settle.test.ts` holds it to d3 exactly where no push has another
  before or after it (1e-9, and fails with a push broken), and to d3's
  parting of a dense pile.
- **The colours were strings on every node and edge**, each turned into
  numbers by a lookup by its text at the first draw: 5 million lookups at a
  million nodes, 230 ms of the first draw's 370, and the edges grouped by a
  string key, 56 ms more. The scene now holds a palette of its paints and
  each node's and edge's as an index into it (`GraphScene.palette`,
  `paintId`); `applyTints` resolves each tag's tint once. The first draw at
  a million takes 43 to 55 ms, and the window's memory peak fell from 1.4
  to 1.6 GB to 0.8 to 0.9 GB: eight arrays of a million and two million
  strings became 16-bit numbers. The frames at a million came with it, the
  slowest 5% at 17.6 to 18.6 ms where they were 33: fewer collections of a
  heap that size.

**After the fixes**, the harness:

| | 340,000 nodes | A million |
|---|---|---|
| The shape shows | 1.5 s | 2.5 s |
| The runs end | 29.6 s | 85.7 s |
| The finish | 7.3 s | 27.9 s |
| Frames, median and slowest 5% | 16.7, 18.3 ms | 16.7, 18.6 ms |
| Long tasks while the runs go | none | 4, of 112 to 161 ms |
| Memory peak, the window and the GPU | 0.58 GB | 1.13 GB |

**Found, and left open (the ledger's E27):** at a million nodes, the run's
read-back of its places (four times a second, for labels, hover and the
level of detail) holds the window 100 to 160 ms a few times a run. A trace
shows the copy waiting for the GPU's process to work through everything
sent before it (`CommandBufferHelper::Finish`), while that process waits in
the compositor's backpressure for the GPU, which the layout and the far
view's links keep full. Read in 2 MB bands of the drawing's own copy of the
places, each behind its own fence, by three of the ways Chrome's
non-blocking readback asks, each band waited as long, and Chrome reported
the shadow copy that would have spared it discarded with nothing written
between. Three attempts, then left, the code as it was: at 340,000 nodes,
the efficiency target's million blocks, no read waits.

**Also measured:**

- **The layout's shape test** (`e2e/graph-layout-shape.spec.ts`, part 1d)
  passes on the new build, with the Graph's other specs.
- **The harness** gained `--save` (a layout before the finish, for the
  finish's bench), `--why` (each method of the drawing and the layout
  timed), `--measures=0`, `--readcheck` (the scene's places against
  cosmos.gl's own read after each run), and in `main.cjs` `--profile` and
  `--trace` (a CPU profile and a trace of the GPU's process between the
  page's `profile-start` and `profile-stop`).

## EA14e, the build (planned and built 2026-11-13)

The local graph, from your two answers of 2026-11-13: the neighbourhood
alone, laid out fresh around the focused node, and a node with more than 50
links stopping the walk. Claude's calls below, for you to overturn, are
marked as such.

### What you see in it

- **The card** gains a row under Search: "Local graph", a switch. On, a
  line under it names the focus ("Around Command Center"), and a row
  "Depth" offers 1, 2 and 3 as a segmented control, 2 to start (Claude's
  call: depth 1 is what hovering a node already lights; the plan's two
  cases were measured at 2). Reset layout hides while the local graph
  shows: its places are the focus's own and kept for the session alone, so
  there is nothing on disk to reset.
- **Turning it on** focuses on the selected node: the one you clicked, or
  the one "Show in graph" brought you to. With none selected, the line
  reads "Click a node to focus on it", and the map stays until you do.
- **Inside the local graph a click on a node moves the focus there**, and
  a double click opens it, as on the map (Claude's call: that is what makes
  a busy node's neighbours "one click away"; hovering still lights a
  node's links). "Show in graph" from a row moves the focus to that row.
- **A busy node** (more than 50 links the switches show, the focus apart)
  is drawn with the count of its links the local graph leaves out, as a
  line under its label in the faint ink: "+707" for Phase 1 seen from a
  backlog item that holds it (Claude's call: the count of what lies behind
  it, which is its links less the one you came by).
- **Leaving** (the switch off) brings the map back as you left it, with the
  last focus selected, its links lit. A focus off the map's screen is
  centred, as "Show in graph" centres a node.
- **The badge** counts the local graph's nodes and edges; the switches,
  Search, hover, the Alt preview, a drag and Zoom to fit work in it as on
  the map. A drag moves the node in the local graph alone.
- **The card's state lasts the session**, the local graph's focus and depth
  with it, as the switches and the camera do.

### The walk

`lib/graph-local.ts`, `localShape`: from the window's shape, outward from
the focus one step at a time up to the depth. A step goes through the
neighbours the switches show; a node with more than 50 of them is drawn and
the walk goes no further through it, the focus apart. The local shape holds
those nodes, every edge between them, each node's slot (so its label and id
are read by slot as on the map), and its size from the map (its links in the
whole graph), so a hub stays a hub. Its cost is the links it walks: a busy
node's are counted, never followed.

A write reaches it as it reaches the map: the shape changes once the writes
pause, and the walk runs again. A focus whose node goes leaves the local
graph for the map.

### The layout

- **Fresh around the focus**: the focus holds still where it stood, and
  every other node starts where it stands now (on the map at the switch, in
  the local graph at a new focus) and settles: today's d3-force on its own
  thread, a tick a frame, about a second of travel. A node new to the
  picture starts beside its placed links.
- **Room for every label** (your answer: every label readable at any depth):
  as built, the settle keeps each node with its label apart from the others
  as one box, the label as it stands on screen at zoom 1, a fifth larger
  (`LabelBoxes`, `lib/graph-settle.ts`), and once it has cooled parts what
  still overlaps, eight passes a tick; the repulsion is 0.3 of the map's, so
  the neighbourhood packs. Every label then has room from zoom 0.83 and is
  fully in from zoom 1. The camera frames the neighbourhood as it settles,
  clear of the card. A neighbourhood past 400 nodes (a focus on Phase 1
  shows its 709) keeps the map's rule: its labels come in as you zoom.
  Planned as a circle a label wide around each node, which left labels
  under one another: a label hangs below its node (the measure, below).
- **What stays put**: a change of depth, a flipped switch, or a write keeps
  each node that stays where it is, and settles what's new beside it; a
  depth or a switch re-settles the whole neighbourhood gently, as a switch
  reflows the map.
- **Past 2,000 nodes** (a focus on a node with thousands of links, at a
  million) the local graph takes the map's layout, cosmos.gl's, with the
  map's label rule: every view at every size.
- **The map back**: it returns on the places its scene held, which its
  layout saved since its shape was made (a shape keeps the places it was
  made with, and a part that moves only places makes none). Built from the
  shape alone, a map whose first layout had run laid itself out again;
  `e2e/graph-local.spec.ts` found it.
- **Places**: kept in the window for the focus, by slot, never saved. The
  map's places, the files and the shared document never see them.

### States and motion

| State | What moves | Rule, token |
|---|---|---|
| Entering, or a new focus | what leaves the picture fades out; then the neighbourhood travels to its layout around the focus, the camera framing it as it goes | 4 `quick`; 2 (an arriving result) |
| A depth, a switch, a write | what leaves fades out, what comes travels in beside its links | 4 `quick`; 2 |
| The focus | its ring and its label in the accent, as "Show in graph" marks a node, for as long as it's the focus | none |
| Leaving | the local graph's picture fades into the map | D45's cross-fade, `slow` |
| The card's rows | the depth row and the focus line come and go with the switch, at once | 6 |
| Reduced motion | no travel: the nodes land in place, the camera jumps; the fades stay, at `quick` | 7 |

What leaves fades as a picture: the frame before the change, laid over the
new scene and faded out, the nodes that stay drawn in both places at once
until the travel starts.

### Tests

- `graph-local.test.ts` holds `localShape` to a walk written plainly over
  the edge list, on random graphs with random switches, depths and busy
  nodes, and each count to the links left out.
- `e2e/graph-local.spec.ts`: on, the neighbourhood alone at depth 1, 2 and
  3; a busy node's count, and a click on it moving the focus; every label
  in once the layout rests; the map's places untouched by a drag in it; off,
  the map as it was.
- **The measure**: Command Center, the backlog item "Edges named by their
  field" and Sapiens on evalspace (nodes, the frames while it settles, every
  label's opacity), and the walk's time at a million from the busiest node.
- `graph-settle.test.ts` holds a star of 30 books around their held day to
  no two boxes overlapping once it rests, laid out wider than tall, where
  the same settle without the boxes leaves labels on one another.

### The measure (2026-11-13)

A copy of evalspace in the packaged app, hidden, at 1440 by 900 (the scratch
probe `localprobe/` in the session's scratchpad), depth 2, a click on each
node from the map:

| Focus | The Graph's switches as it opens | Tags and options shown |
|---|---|---|
| Command Center | 2 nodes, its weekly sync | 28: #projecto and its projects, #reunião +101 |
| "Edges named by their field" | 2: Phase 1 +707 | 5: Phase 1 +709, activo +79, Desktop +181, #feature +117 |
| Sapiens | 2: Yuval Noah Harari | 38: #livro and the books, the day they share, #pessoa +80 |

- **Every label fully in** once each rests, the camera at zoom 1.17 to 2.
  Before the boxes, with a circle a label wide: 8 of Command Center's 28 and
  14 of Sapiens' 38 not fully in, at zoom 0.97 and 0.91. With axis pushes,
  the boxes stood as a column (Sapiens at zoom 0.82, 32 not in); pushed
  along the line between their middles, as wide as the screen allows.
- **Frames**: none past 18.7 ms from the click to rest, every case.
- **The walk at a million** (a graph of a million nodes and 1.5 million
  edges, its busiest node with 29,071 links): 2.2 ms around an ordinary
  node at any depth, most of it one pass over the edges; around the busiest,
  6 ms at depth 1 (29,071 nodes), 15 ms at depth 2 (99,299) and 31 ms at
  depth 3 (256,476).
- **The plan's counts** (6 nodes and 31) were with the tags shown. The
  Graph opens with Show tags and Show options off, and the walk takes only
  what they show, so a focus there is smaller.

## Risks

- **The first layout at a million.** Its time in levels is unknown until
  built; the progress state holds whatever it is.
- **Places from cosmos.gl to our drawing**: 8 MB a step at a million.
  Measured first; the shared context is the way round. Measured
  2026-11-11: the hand-off costs nothing, and the step is what costs (EA14d,
  the measure).
- **A million places in the shared document**: the first layout writes
  each node's place once. Measured in EA14b; written in batches.
- **Today's look in WebGL**: gradients, rings, veils. Checked by
  screenshots side by side, and the pixel rule.
- **Memory at a million**: the window 600 MB and the GPU process 450 MB in
  EA14a, within the 1.5 GB budget.

## Decide first

Answered: the whole graph at every size, and cosmos.gl's layout with our
drawing (above). Claude's calls, for you to overturn: the far view's links
across frames, labels chosen from the screen, the places files by groups of
buckets, and the first layout in levels.

For EA14c's part 6, asked 2026-11-09, answered 2026-11-10 (Your answers):

### 0. The far view's links at a million

A frame draws the whole graph's links in 9.5 ms at 100k and 212 ms at a
million (EA14a); a frame is 16 ms. Something has to give at a million in
the far view. Fading links by their length alone takes nearly every link
away on evalspace half way in (above). Two ways keep evalspace as it is:

- **Fade only past a budget**: links fade by length only while the screen
  holds more links than a frame draws, the fade ramping in so nothing
  pops; zoomed in, as fewer links are on screen, they come back. Past
  400,000 nodes on screen the rest draw across frames.
- **Never fade**: every link always drawn; past a frame's budget they draw
  across frames into a kept layer, which catches up once the camera stops:
  at a million, a fifth of a second in a laid-out graph, over a second in a
  tangled one, while the nodes stay live.

For EA14d, asked 2026-11-11, after its measure (above):

### 3. The layout and the drawing on one GPU

From 100,000 nodes up, one layout step takes longer than a frame, and a
frame waits behind it. At evalspace's size a step takes about a
millisecond, and the three ways look alike.

- **Cut the step into jobs, by a patch of cosmos.gl**: its passes called
  in our order, its longest drawn in bands, a busy node's links walked in
  ranges. 60 frames a second at every size while the layout runs; the
  layout goes at the speed the frames leave room for, about 2 steps a
  second at a million. The patch reaches cosmos.gl's inner parts, pinned
  at 3.5.1; an update that renames them fails the frames test.
- **Cut it into jobs, in our own code**: cosmos.gl's force passes (MIT)
  copied into ours, beside the drawing, on its WebGL2 with no luma.gl.
  The same for you; a day or two more work, and cosmos.gl's later fixes
  reach us only by hand.
- **Pause the layout while you act**: cosmos.gl as shipped, whole steps
  while you're still, none while you pan, zoom, hover or drag. The nodes
  move in jumps, one a step (5 a second at a million), and a gesture's
  first frame waits for the step under way: 23 ms at 100,000, 200 ms at a
  million, 1.3 s with Show tags on.

For EA14e, asked before it's built:

### 1. What the local graph shows

The neighbourhood alone, laid out around its node; or the whole map with
everything else faded, the camera framing the neighbourhood where its
nodes already sit.

### 2. A node with hundreds of links

From the first version of this plan, still open for the local graph. A
case: around the backlog item "Edges named by their field", two steps out.
Phase 1 is a value 680 items hold, so a walk through it draws most of the
backlog: 736 nodes, where stopping at nodes with more than 50 links draws 6.

| | That backlog item | Sapiens |
|---|---|---|
| A busy node stops the walk, drawn with "+680" | 6 nodes | 31 |
| The walk goes everywhere, capped at 2,000 | 736, most of the backlog | 31 |
| A field's value walked one way, from block to value | 6 | 5 |

## What it changes elsewhere

- **The spec**, §12, in each part's commit: the drawing on the GPU (12.1),
  the level of detail (12.4), the layout and the first layout's progress
  (12.5), labels (12.6), the local graph (12.7).
- **CLAUDE.md**'s write path gains the kept graph, as it names search's.
- **The design system**: the Graph's states and motion.
- **The ledger**: E3 closed with the stage's numbers.
- **The backlog**: the local graph (b9d663e2) ticked with EA14e.
- **Dependencies**: `@cosmos.gl/graph` 3.5.1 and its luma.gl ~9.3 join the
  desktop's.
