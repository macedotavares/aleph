# The graph on a canvas

From `TASKS.md`, Graph: "Render the graph on a canvas, for 60fps zoom at
real size", filed 2026-10-01 from the hover fix, with your answer of
2026-10-13. One stage, its own commit.

**Status: planned 2026-10-15, built the same day** (As built, below).

## Your answer

Canvas 2D by hand: d3-force and d3-zoom kept, nodes, edges and labels
drawn on one canvas, hover and click by hit-testing, no new dependency
(2026-10-13).

## What the code does today

`GraphView.tsx` builds one SVG element per node (a group holding a disc
and a two-line label), one line per edge, and a gradient in `<defs>` for
every edge whose ends differ in colour. The camera is d3-zoom's transform
on one group; the semantic zoom writes a node's size, the labels' font
size and the edges' widths into a stylesheet of the graph's own on every
zoom frame. The hover highlight raises the lit subgraph into groups at the
top of the tree, above two veils that fade; the veils follow the camera,
and a span rect keeps Chromium from giving every raised node a layer. On
`evalspace.org` (1,122 nodes, 1,720 edges) a zoom frame repaints about
2,800 elements, and the measured p95 is 18 ms: at best 55 fps, and
stutter where the frame runs long.

## The design

**One canvas, drawn from a scene.** The build effect keeps the
simulation, the drag, the zoom, the hover timing, the click rules, the
search, the focus and the tuning exactly as they are, and makes no DOM
for nodes and edges. It builds a scene instead: the simulation's nodes
and edges, each node's world radius, its label's lines and width (the
same measurement, at `LABEL_REF_PX`), the zoom from which the label has
room (`labelZooms`, unchanged), and the highlight, search, focus and
visibility state. One `<canvas>` fills the view, sized to the container
times the device pixel ratio, and a frame paints the scene through the
camera. Nothing else on the view changes: the controls card, the stats
badge, the tooltip and the Alt preview stay HTML.

**A frame paints in the SVG's order**, so the picture is the one on
screen today:

1. Edges, in world space (the camera as the context's transform, widths
   in world units as the stylesheet set them), one path per paint: every
   untinted edge in one stroke, every edge of one tint in one, dashed
   tag edges in theirs. A gradient edge is its own stroke with a canvas
   gradient along it, cached per edge until a tick moves an end or a
   colour changes.
2. The edge veil: the surface colour over the whole view at 0.7 times the
   dim's progress.
3. Nodes, in screen space: discs batched by fill into one path per
   colour, tag rings by stroke; then the labels, each at its screen size
   (11 to 14 px) and its fade opacity from `labelOpacity`.
4. The node veil, at 0.5 times the dim.
5. What the highlight raised: the lit edges, then the lit nodes and their
   labels, in their highlight colours, drawn above the veils.

A label draws after every disc, where the SVG interleaved them; a label
only shows once it clears every node on screen, so nothing changes on
screen. What is outside the view is not drawn: an edge whose box misses
the visible world rect, a node whose disc and label do.

**The colours are the tokens, resolved.** The stylesheet read
`--node-tint`, `--edge-stroke` and the ink steps through the cascade; a
canvas can't. `lib/graph-paints.ts` resolves each paint by writing its
CSS expression to a probe element's `color` inside `.graph-view` and
reading it back computed: the surface, the three inks, `--rule-strong`,
the accent, and for each tag colour its tint, its disc mix
(`color-mix(in oklab, tint var(--graph-disc-mix), var(--surface))`) and
its edge stop (26%). CSS keeps doing the mixing and the theme pairs, so
a colour change needs no code here. The paints resolve at build, at a
tag colour change, and at a theme change (the root's `data-theme`, or the
system scheme). The hover fade interpolates the resolved colours in sRGB,
as the CSS transitions did.

**The fades are a clock.** The dim fades in over `--motion-base` and out
over `--motion-slow` (read computed, so Reduce Motion carries through),
and what rose fades its colours with it; a frame runs while a fade runs,
and otherwise only when something changed: a tick, a camera move, a
hover, a switch. Idle, the graph costs nothing. The raise rules hold: an
element leaving the highlight for another node's goes under the veil at
once; leaving it for none, it fades back above the veil and goes under
once the veil is gone.

**Hover and click by hit-testing.** `pointermove` on the canvas finds
the node under the pointer (the topmost disc containing it, hidden nodes
skipped, a tag ring's interior counting as the SVG's transparent fill
did), and a change of node runs the old `pointerenter` and
`pointerleave` logic: the 120 ms settle, the 80 ms leave, the tooltip,
the Alt preview, the drag stand-down. The cursor is the pointer over a
node and the grab hand elsewhere. d3-drag runs on the canvas with a
`subject` that hit-tests the press and carries the node's screen point,
so the drag's coordinates stay in pixels and convert to world through the
camera; the 3 px threshold before a drag counts is in screen pixels now
(it was world units). d3-zoom's filter hit-tests too, so a left press on
a node drags and anywhere else pans, the middle button from anywhere.

**For the probes and the specs**, the view exposes its scene on the
container element as `__graph()`, the way the outliner exposes `__rows`
(VZ1): the camera, each node's world and screen position, screen radius,
its resolved fill and stroke, whether it is hidden, lit, a match or
focused, its label's lines, opacity and screen box; each edge's ends,
kind, visibility, highlight and stroke or gradient stops; the dim's
progress and the hovered node. The six specs that read the SVG read it
instead.

**What goes.** Every SVG rule in `graph.css`, the gradient defs and
`GRADIENT_VIA_VAR`, the zoom stylesheet, the veils' camera-following
rect, the span rects, the raised groups and their placeholders, the
pan-layer class, the per-element class toggles. `e2e/graph-hover-layers.spec.ts`
measured GPU layers to guard the per-element fades; a canvas is one
layer, so it becomes `e2e/graph-frames.spec.ts`, which holds the frame
budget on its 300-node fixture.

## Files

- `src/lib/graph-paints.ts`: the paints, resolved from the tokens.
- `src/lib/graph-frame.ts`: pure. From the scene, the camera and the
  viewport, what a frame draws: the culled edges grouped by paint, the
  discs by fill, the rings by stroke, the labels with their boxes and
  opacities, each element's alpha under search. Unit-tested.
- `src/lib/graph-hit.ts`: pure. The node at a screen point. Unit-tested.
- `src/lib/graph-canvas.ts`: the context calls that draw a frame.
- `src/components/GraphView.tsx`: the React shell and the build effect,
  without the SVG.
- `src/styles/graph.css`: the SVG rules out.

## Measurement

A hidden probe on a copy of `evalspace.org` with one saved layout, run on
the SVG build and then on the canvas: a zoom burst from fit to 16× and
back, zoom around 1× (everything on screen, ~130 labels), a pan at 1×,
hover hops at 3× and zoom around 16×, each as rAF intervals (p50, p95,
max, the share over 16.7 ms), plus the long tasks; and screenshots at
fit, 1×, 3×, 16×, a hover and a search, in both themes, for a look side
by side. The numbers go in the item's Status line.

## Tests

- `graph-frame.test.ts`: culling (an edge off screen is not drawn, a node
  whose label reaches in is), batching (edges of one paint in one group,
  a gradient edge alone), the search alphas, the label box.
- `graph-hit.test.ts`: the topmost disc wins, a hidden node is skipped,
  the radius is the screen one.
- The five graph specs and the graph half of `tag-colours.spec.ts`, read
  through `__graph()`.
- `e2e/graph-frames.spec.ts`: on 300 nodes, a zoom burst and hover hops
  keep the p95 frame under 17 ms and no frame over 100 ms.

## Choices made

Yours to change:

- The scene for probes is `__graph()` on `.graph-view`, as VZ1's `__rows`.
- Labels paint after every disc.
- The drag threshold is 3 screen pixels.
- A gradient edge keeps a real gradient (cached), where two solid halves
  would have been cheaper and visibly different.
- `graph-hover-layers.spec.ts` becomes `graph-frames.spec.ts`.

## As built (2026-10-15)

- `lib/graph-scene.ts` holds the scene: parallel arrays for the nodes
  (world position and radius, kind, hidden, the label's lines, width and
  room, the fill at rest and lit) and the edges (ends, dashed, hidden, a
  solid stroke or gradient stops, at rest and lit), and the state: the
  veils' progress, what rose with its colour fade, the hovered, focused
  and matched nodes, the switches and the tuning. `lib/graph-canvas.ts`
  paints it; `lib/graph-hit.ts` hit-tests it; `lib/graph-paints.ts`
  resolves the colours. The frame-list module the plan named did not
  earn its place: the painter is one pass, batched through small buckets,
  and its test drives it with a recording context instead.
- `GraphView.tsx` fills the scene from the simulation (positions copied
  before a frame that follows a tick) and asks for a frame on a tick, a
  camera move, a hover, a switch, a colour, a resize, a theme change and
  while a fade runs; idle, no frame runs. The build effect's drag, zoom,
  wheel, click, hover timing, focus, search and tuning code is the SVG's,
  with the DOM writes gone; the frame bookkeeping sits at its top, since
  the first tint pass asks for a frame.
- A canvas in the document carries its element's letter-spacing into
  its text, and Chromium applied the body's twice: labels measured 2%
  narrower than the detached canvas that measured them before, so "The
  Left Hand of Darkness" fit one line where it wrapped. `.graph-canvas`
  sets `letter-spacing: 0`, so measure and drawing agree with the old
  measurement, and the picture matches side by side.
- Measured on a copy of `evalspace.org` (1,413 nodes, 2,046 edges), one
  saved layout, hidden window, p95 frame interval, SVG then canvas: a
  zoom burst from fit to 16× and back 50.0 ms then 17.1 (frames over
  16.7 ms: 46% then 5%); zoom around 1× 33.8 then 16.8; a pan at 1× 100.3
  then 16.8; hover hops at 3× 17.1 then 16.8; zoom around 16× 83.7 then
  16.8; long tasks 114 then 0. The first run after a build showed two
  gaps (150 ms in the burst, 517 ms in the hops) that no later run
  reproduced.
- The specs read `__graph()` through `e2e/graph.ts`
  (`graphScene`, `waitForGraph`, `graphNode`, `worldPositions`,
  `graphCamera`, `zoomTo`). `graph-hover-layers.spec.ts` is
  `graph-frames.spec.ts`: on 300 nodes a zoom burst and eight hover hops
  keep the p95 under 18 ms and no frame over 100 ms.
