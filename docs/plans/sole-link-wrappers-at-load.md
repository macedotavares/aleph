# Sole-link wrappers convert at load (✅ shipped 2026-10-06)

Shipped with [`clones-pills-links.md`](./clones-pills-links.md):
`org-sync/clone-repairs.ts`, the guards shared with the blur through
`cloneTarget`. Two gates beyond the ones below: the row goes only when
nothing links to it (a link elsewhere would bring it back empty at the next
load), and only under a plain parent or Home. It goes outright, with no
trash entry, since it holds nothing but the link.

Planned 2026-10-04, from Xavier's trailing-space report (TASKS.md,
2026-10-02) and its diagnosis. Part 1, normalisation, shipped the same
day: whitespace around a sole link never persists as content — the
parser already trimmed headings, and `updateBlock` now trims the
sole-link case — with `parse.test.ts` and
`sole-link-normalize.test.ts` pinning both. This plan is part 2.

## The gap

A block whose whole content is one `[[id:…]]` link and whose heading
carries a drawer loads as a block of its own — a wrapper. The renderer
dresses it as a virtual pill (the clone look), yet it behaves as what
it is: expanding it expands the wrapper's nothing, and hoisting shows
its content as a link. Nothing in the session converts it:
`convertToClone` runs on blur alone, and a loaded row never blurs.

The file's own round trip disagrees with the session: the serializer's
stand-in logic writes such a wrapper as a bare placement line, so the
NEXT load materialises it as a true clone. The session should reach
the equilibrium the file already reaches.

Where these rows come from: an edit outside Aleph, an older file, and
conversions the guards refused whose refusal reason has since gone
(the target's competing placement trashed, say).

## The change

At load, after the blocks are in, a pass over every block that is
- a sole `[[id:…]]` link as its whole content,
- with a property drawer identity (it loaded as a block),
- with no children, no note, no task, no tags, no kind, no properties,
- and exactly one placement,

converts it through the same path blur uses — `convertToClone`, with
every guard it has. A guard that refuses (the target already placed
under that parent, a calendar date, inside itself…) leaves the row as
it is: a drawer-carrying link row, today's designed state for exactly
those refusals.

## Edges to decide in review

- **The kept index** (P1): the pass runs in the loader, so a kept
  index that skipped the load keeps any wrapper it held until the next
  rebuild. Acceptable: the states only arrive via outside edits, which
  force a rebuild anyway. `org-sync/kept-index.test.ts` must hold the
  kept index equal to a rebuild — the pass must be part of what a
  rebuild produces, so a kept index carries its results already.
- **Undo**: a load-time conversion is no user action; it must not
  enter history (the loader writes raw).
- **The inverse bug** stays its own entry (a wrapper WITH children
  that stops looking like a clone): this pass never touches a wrapper
  with children.

## Tests

- Loader: a drawer-carrying sole-link heading becomes a placement of
  its target at load; one whose target is already placed under the
  same parent stays a block; one with a note stays.
- `kept-index.test.ts` extended with a converted wrapper.
- e2e: the probe fixture from the diagnosis — load, expand shows the
  target's children, hoist shows the target's title.
