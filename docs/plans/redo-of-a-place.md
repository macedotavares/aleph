# The redo of an app's place brings the place back (backlog #83)

## The bug

`add_nodes` makes a new node whose whole text is one link to a node in
another place a place of that node, inside its write, as the blur and the
load do (the clone rule, `docs/plans/exact-clones.md`). Since #82 it does so
at the top and among the children. The new node goes; the linked node gains
a place under the parent.

The step the window keeps for that write undoes it with `remove`: the place
is taken out of its parent. Its redo has no op that makes a place of a node
that exists, so it writes `add` with the link's text and the new node's old
id. The redo then leaves a node holding the link where the write had left a
place. A load would build a place there, so the index and the files disagree
until the next load or blur. And the next undo asks to `remove` the linked
node from a parent that holds the link node instead, so it fails to take it
out.

## The fix

The step runner (`applyStepOps`, which `apply_connection_ops` calls for
every undo and redo of a connection's step) asks the clone rule of each node
its ops add back once they have run (`asPlaceOf`). A node whose whole text is
one link to a node in another place, with nothing under it, is made a place
of that node, as the step's first write made it. The redo of a place is then
the place again, at the link's position, and its undo takes it out as
before.

## Decisions (the plan's calls, yours to overturn)

- **No new op.** A `place` op in `WorkspaceOp` would say what the redo means
  and serve `pnpm backlog` and the MCP's ops too. It changes the shared op
  vocabulary, its parser, its docs and the guide's words, for one redo. The
  rule the write already follows answers the redo too: any node a step adds
  back meets the clone rule as a load would meet it. A `place` op can come
  when a second caller needs one.
- **Every step, not only `add_nodes`' redo.** A step's `add` that makes a
  node holding one link, with nothing under it, to a node in another place,
  writes what a load wouldn't keep. Asking for every step keeps the index
  what a load builds. Today only `add_nodes`' redo adds such a node; the
  undo of a node deleted for good makes an empty one.
- **Names left alone.** An `add` whose parent is named by an earlier op
  (`$name`) is asked nothing. Steps name their parents by id.

## Cost

One look at each node a step adds back: its text, then for a link alone
its children and its places, the same reads `add_nodes` makes at its write.
A step adds a handful of nodes.

## States and motion

None of its own: the redo shows the place as the write did, through the
window's change set.

## Tests

`services/connection-tools.test.ts`:

1. A node at the top whose whole text is one link to a node in another
   place: its redo makes the place again, with no node holding the link, and
   the index is what a load of its files builds; undone and redone twice,
   the same.
2. A child made a place (#82): its redo brings its parent back with the
   place first under it, and the index is what a load builds; its undo
   leaves nothing.

Both fail before the fix.
