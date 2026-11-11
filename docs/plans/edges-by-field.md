# Edges named by their field

TASKS.md, Graph: a value's edge carries its field's name (on hover, and as
a label once zoomed in), points from the block to the value, and can be
filtered by field. Today every link draws as the same plain, undirected
line (spec §12.3). F4's graph half, filed 2026-10-05.

Your answer, 2026-10-18: out of Parked, joins phase 1 with inverse
relations, planned first by the autopilot, after the part-of field. The
local graph and the other graph filters stay parked; this plan settles
where the filter by field lives without them.

Planned 2026-10-19 by the autopilot; questions at the end.

## What the graph does today

`getGraphData` (`electron/main/services/graph.ts`) gathers every pair of
blocks that a field value, a Date value (to its days), an inline link or a
reference placement joins, into one set of unordered pairs
(`rawEdgeSet`, keyed by `pairKey`), so A's `company` Lardo and a link to
Lardo in A's text draw one line. Each kept pair becomes a `GraphEdge`
`{ source, target, kind: 'link' }`; a tag's edge is `kind: 'supertag'`,
dashed. The canvas (`lib/graph-canvas.ts`, `graph-paints.ts`) draws a
link as a straight line, its colour a gradient between its ends' colours.

## The shape

**In the data.** A field's pair keeps what joined it: `GraphEdge` gains
`fields: Array<{ id: string; name: string; from: string }>`, each field
value joining the pair with its holder (`from`), and `linked: boolean` for
a text link or a reference placement joining it too. A pair joined by a
text link alone has `fields: []` and draws as today. A Date value's edge
to its day is a field edge like any other (`due`, from the task to the
day). The edges stay one per pair, so the layout's forces don't change.

**On the canvas.**
- **Direction**: a field edge ends in a small arrowhead at the value's rim,
  pointing at the value, in the edge's colour at that end; a pair whose
  two blocks point at each other draws a head at each end. A link with no
  field keeps no head.
- **Its name, on hover**: hovering a node lifts its edges (§12.6 today);
  each lifted field edge shows its field's name at its midpoint, along the
  line, the caption size in `--ink-muted` on a `--surface` halo, as a
  node's label is drawn. Hovering the edge itself (within 4px of it) shows
  its names in the tooltip, "company · client", with the holder first:
  "Ana → Lardo".
- **Its name, zoomed in**: from the zoom at which node labels show (the
  `fadeZoom` tuning), every field edge on screen shows its name at its
  midpoint, as hovered. ("Always show labels", which showed them at every
  zoom with the nodes', went on 2026-11-11.)
- Two fields on one pair read "company, client".

**The filter.** The controls card, where Show tags and Show untagged live,
gains a **Fields** row: "All fields" by default, a press opens the
searchable picker (D92's "more than four choices, a picker") listing every
field that draws an edge, with a count, each ticked; unticking hides its
edges, and a node left with no edge hides as an untagged one does when
Show untagged is off, else stays. The choice lives with the card's other
switches, for the session (`GraphView`'s module state), as they do. Text
links aren't a field: they stay drawn whatever the filter, under their
own switch "Show links" beside it (question 3).

**Part-of fields** draw as any field edge (your answer of 2026-10-16), the
arrow from the part to the whole, named by the field ("country").

## Motion

The arrowheads and names fade in with the edge's own lift on hover
(motion rule 2's `quick`), and the zoomed-in names with the node labels'
fade by zoom. A field unticked fades its edges out over `base`, and the
layout reflows only if nodes leave, as Show untagged reflows today.

## Tests

- `graph-data.test.ts`: a field edge carries its field and holder; a text
  link alone carries none; a pair joined by both carries the field and
  `linked`; two fields on one pair; a Date value's edge names its field.
- `graph-canvas.test.ts`: the arrowhead's point sits on the value's rim;
  the name's anchor is the midpoint.
- `e2e/graph.spec.ts`: a field edge's name in the tooltip on hover; the
  Fields picker hides one field's edges and the scene drops them
  (`__graph()`).

## Questions before code

1. **One edge per pair, or one per field.** One per pair, carrying every
   field (recommended: the forces and the picture stay as they are, and two
   fields read "company, client"), or a separate curved edge per field.
2. **The name zoomed in.** Every field edge on screen once node labels
   show (recommended), or on hover only, at every zoom.
3. **Text links under the filter.** Their own "Show links" switch beside
   the Fields picker (recommended), or always drawn.
4. **Inverse names on the edge.** The field's name alone, from the
   holder's side ("company", recommended), or the inverse name too when
   one is set, "company / People".
