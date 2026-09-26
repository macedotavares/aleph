# Part 1, Stage 4 — Values that are nodes with a tag

The roadmap's Stage 4: "a property's value can be a block link, optionally
constrained to blocks carrying a particular tag (`task.project` must be
`#project`)". It planned a `referenceTagFilter` field, a
`reference_tag_filter` column and a `ReferenceValueEditor`.

## What already works (probed 2026-09-26, packaged app)

- **A value can be a node.** Every value is a block, and a pick rebinds the
  value onto the picked node: `:project: [[id:…][Apollo]]`, shown as a pill
  that carries Apollo's own `#project` chip.
- **A tag can scope the options.** A fixed property whose `Options`
  container holds a search node for `#project` lists every `#project` node,
  and a node tagged later joins with nothing edited ("Case A",
  `tag-property-outline.md`, verified 2026-09-22).
- **The picker** (Stage 3) filters that list as you type; Enter picks.

So the column, the field and the new editor are superseded: the scope is a
search node, and the editor is Stage 3's picker.

## What is left

1. **Saying it takes four steps nobody would guess**: Values · Fixed
   options, a row inside Options, "Turn into search node", a Tag clause.
2. **A new name is made wrong**: `+ Add "Mercury" to options` puts a plain
   leaf beside the search, an option that is no `#project` node.

## Decisions (2026-09-26, user)

- **Q1. Declaring it. Decided: a Values choice.** Values offers Freeform,
  Fixed options and **Nodes tagged**. Picking it asks for the tag and writes
  the `#project` search into Options; the row then reads "Values · Nodes
  tagged #project". The alternative was a shortcut inside the Options
  container, with the tag shown only in its outline.
- **Q2. A name that matches no node. Decided: create it.** The list ends
  with `+ New #project "Mercury"`: a node tagged `#project`, filed in the
  Library by its tag, and picked. The alternative was to refuse it.

## Shape

- **`:VALUES: tagged`** on the definition, a third `ValuesMode`. The column
  is plain `TEXT`, so no migration. The parser, the loader, the serializer
  and `readDeclaration` learn the value; an older build reads it as
  freeform, the safe direction.
- **The tag lives in the search node** the setting writes into `Options`
  (titled "Nodes tagged project"), one source of truth. The definition
  reports it back as `valuesTag`, read from that node's first tag clause,
  so the settings row and the value cells get it with the definition. The
  node stays visible and editable under the definition: expanded, it lists
  the option set live, and a clause added to it narrows the options.
- **Changing modes keeps the container**, as Fixed → Freeform already does
  (decided 2026-09-22). Tagged → Fixed keeps the search as a source;
  Fixed → Tagged adds one beside the existing leaves.
- **A value cell of a tagged property behaves as a fixed one** (it keeps
  only a pick), with `+ New #project "…"` in place of `+ Add … to options`.
  One undo step: the node, its tag and the pick.
- **The Values row** gains a second word, the tag, with the same popover as
  every setting (the workspace's tags). No new visual primitive.

## Out of scope

Inverse relations on the referenced node (Stage 5); the options list is the
search's first 200 results (`DEFAULT_SEARCH_LIMIT`), enough at personal
scale; a tagged property of type `date` or `boolean`, where Values doesn't
bind.

## Tests

- **Unit:** `:VALUES: tagged` round-trips through the org file.
- **E2E:** choosing Nodes tagged and a tag lists that tag's nodes in the
  cell; a pick references the node; `+ New #project "Mercury"` creates a
  node tagged `#project`, filed in the Library, and picks it, and undo takes
  it back; the setting reads "Nodes tagged #project" after a restart.

## Docs

SPEC §5.5 (fixed options gains its third mode); the roadmap marks Stage 4
shipped; `TASKS.md` checks the item.

## Built (2026-09-26)

- **One word more on the Values row.** The setting's value button became a
  component of its own (`ChoiceButton`), used twice: the mode, and the tag.
  Choosing Nodes tagged opens the tag list at once.
- **The tag's undo.** Undo of a new tag restores the old one; undo of the
  first tag leaves the search, as undo of Fixed leaves the Options
  container (the documented asymmetry).
- **A value leads to its node** with a double-click on its bullet, the
  hoist gesture everywhere; a single click folds, as on every bullet.
