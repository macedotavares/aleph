# Clones, pills and links (✅ shipped 2026-10-06)

**Revised 2026-11-19, afternoon** ([`exact-clones.md`](./exact-clones.md),
revised): decision 2 holds again, as written: a link with rows of its own
under it is a row that mentions its node, round, and no place. Decision 3
stays reversed: a mention's lone row is the node, with a round bullet, and
its untagged node keeps its Library entry. The night before, both were
reversed.

Shipped the same day, one commit per item, and one Miguel added while it
ran: links to a tagged node take the tag's colour too (design-system D52),
which also gave the virtual pill its tag-coloured fill. Where the build
went past or away from what's below:

- **Wrappers at load** go only when nothing links to them and they sit
  under a plain row or Home, and they go outright, with no trash entry:
  they hold nothing but the link (`org-sync/clone-repairs.ts`, the guards
  shared with the blur as `cloneTarget`). On `evalspace.org` the load
  converts one row; no day clone was left.
- **The rename's labels**: undo restores a receipt of what the relabel
  changed (`RelabelReceipt`). Recomputing backwards had a second loss
  besides the hand-made label: an undo that left the name empty for a
  step emptied every mention's label.
- **A file's rename** keeps the chip rename's rule for a taken name, the
  next free one (`-2`, attachments, 2026-10-02), where the defaults said
  refused; and its undo now renames the file back, which the chip rename's
  never did.

Planned 2026-10-06, from Miguel's answers the same day. One session over
the ten open items on the clone and pill surface in `TASKS.md`. They
share the clone rule, the loader's repair passes, and the renderer's
reading of links, so they are worked together, each item its own
commit. The held plan
[`sole-link-wrappers-at-load.md`](./sole-link-wrappers-at-load.md) ships
here as written.

## Decisions (Miguel, 2026-10-06)

1. **Wrappers at load ship as written.** A loaded row whose whole text is
   one `[[id:…]]` link, with no children, note, task, tags, kind or
   properties and one placement, becomes a clone through `convertToClone`'s
   own guards, outside undo.
2. **A wrapper with children stays a plain row, and stops counting as a
   place.** A clone with children typed under it is a block of its own
   whose text is the link, drawn as a plain row with an inline link. The
   clone rule counts a sole-link row as one of its target's places only
   while it has no live children, which is while it draws as a pill. So
   once a child is typed under a node's clone, the node's other place
   goes back to being the node when it is the last one: round bullet,
   children into the node. That reverses the 2026-09-27 "a wrapper is
   still a place" fix ([`library-home-clones.md`](./library-home-clones.md),
   Found while building), on Miguel's word after the consequence was
   put to him. The Library's filing keeps counting every stand-in, or a
   node whose only place is a wrapper would leave the Library. Shape's
   "in more than one place" follows the clone rule, as it is written to.
3. **A mention's lone clone keeps its diamond.** Bruno stays as he is:
   the diamond says the row is a clone, so editing its text renames the
   node and children typed under it stay local. The entry closes with no
   change.
4. **A clone pill's selected fill takes its node's tag colour**, the
   blend for several tags, as the bullet does. At rest nothing changes.
5. **The focused pill's ring is quieter**: 1px, in the accent's edge
   step. The mention underline stays.
6. **A date property's value is a plain link**, as a date @-mention is: a
   click opens the day, and the value row has nothing to expand.
   *Taken back for value cells on 2026-10-11* (`datetime.md`, the fifth
   look): the value is a pill with the diamond, as a row that is one node
   is; a date mentioned in a row's text stays a link.
7. **Day clones become date links at load.** A placement of a calendar
   day outside the calendar (not a pin) becomes a row of its own holding
   `[[id:DAY][label]]`, the label a date mention writes. Same pass as 1,
   for any file, an Emacs edit included.
8. **The May note on pill selection and auto-space is dropped**: Miguel
   no longer sees either.

### From the 2026-10-04 answers (the image mention)

9. A mention of an image row stores a link to the node and draws as the
   image's chip, identical to every other placement of that image; the
   image page keeps the backlinks.
10. The image page opens with Cmd+. on a selected chip and from an entry
    in the chip's right-click menu.
11. The page's title is the file name as plain text, no thumbnail, the
    image under it. Renaming the title renames the file, its extension
    locked.

### Defaults taken (put to Miguel 2026-10-06 with the questions)

- A rename moves the bytes in `assets/` and every `[[file:…]]` link to
  that path follows, in any block; a label equal to the old file name
  follows too. A name already taken is refused. The rename is one undo
  step.
- A row holding any other file gets the same page, showing its chip.
- The renderer's one reader of links is `tokenize`; a label holding a
  link reads flattened, as the static renderers read it.

## The work, in order

### 1. The focused ring (item: "outline around node pills")

`.pill-widget:focus .clone-pill` and the virtual pill's focused rule
draw `1px` in `--accent-edge`. Their transparent resting border goes to
1px too, and the negative left margin that aligns pill text with plain
rows gives back 1px where it gave 1.5px, so the text doesn't move.
Design-system entry.

### 2. The selected fill in the tag's colour

The row already computes `bulletTint` (the node's tag colours, blended).
It sets `--tag-tint` on the pill widget when it has one, and the
selected rules read `var(--tag-tint, var(--color-accent))`. The label on
the fill takes white or near-black by the fill's lightness (relative
colour syntax), since some tag colours are pale in the dark theme.
Design-system entry.

### 3. One reader of links

`drawnPieces` (`lib/editor-dom.ts`) reads through `tokenize`
(`lib/render-links.ts`), and `LINK_RE` goes. A label holding a link
draws as one pill with the label flattened. A unit test holds the editor
and the static renderer equal on that label.

### 4. The clone rule and wrappers with children

`batchPlaceCounts` (`services/placements.ts`) counts a stand-in's
placements only when the stand-in has no live children; `shapeSql`
(`services/search.ts`) the same. `library-filing.ts` is unchanged.
`library-home.test.ts`'s "keeps counting a place that became a wrapper"
becomes its opposite, and a filing test holds the Library entry of a
node whose only place is a wrapper.

### 5. The load pass

A repair pass after step 13 (calendar homes) and before 15 (filing):

- **Day clones**: each placement of a calendar block whose parent is
  outside the calendar tree and isn't Favorites or the Library becomes a
  new block at the same parent and position, its text
  `[[id:DAY][label]]`, the label `formatDayLabel` of the day. The new
  block gets a fresh id and the placement's times; the next save writes
  it with a drawer, which the serializer already does for a date link
  row (the 2c refusal).
- **Sole-link wrappers**: each block that is a sole `[[id:X]]` link, has
  no children, note, task, tags, kind or properties, and one placement,
  and whose X isn't itself or a calendar block, goes through
  `convertToClone`'s guards; a refusal leaves it. The pass writes raw,
  so nothing enters history.

`kept-index.test.ts` gains both shapes: a kept index equals a rebuild
because the pass is part of the rebuild, and a converted file is stable
on its second load. `date-links.test.ts` gains the day clone.

### 6. A date value is a plain link

The value row for a date (`PropertyValueOutlineItem`, `isDate`) draws no
disclosure and no children: the day is opened by its link. The value
keeps its `ref_block_id` to the day, so the day's References still list
it.

### 7. Undo of a rename's labels

Undo of a rename writes the old text with labels `now`, which relabels
the mentions and values that say the new name back to the old one. That
is right for every label the rename moved, and wrong for a label that
said the new name by hand before the rename. Check the first with a
test; then record, on the text-edit step, the blocks and values the
relabel touched, so undo puts back exactly those.

### 8. The image mention and the image page

- **An image node**: a block whose whole text is one `[[file:…]]` link.
  The renderer keeps a map of them (id → path, label), fetched once and
  refreshed on the data version, so a link can be drawn synchronously.
- **A mention of one** (`[[id:IMG][…]]`) draws as the image's chip,
  carrying `data-link-id`, and serializes back to the `id:` link. A
  clone of one draws the chip and its figure, as the node's own row
  does, with the clone's caret and selection (`PillWidget` without the
  pill's chrome).
- **The page**: Cmd+. on a selected chip, or "Open image page" in the
  chip's right-click menu, hoists the image node. A chip amid text that
  is no node's opens the node that holds that path alone, if there is
  one, and offers no entry otherwise. The hoisted title is the file
  name as plain text, the extension shown and locked, and the figure
  under it.
- **The rename**: a main service renames the file in `assets/`, rewrites
  every link to the path and the labels that said the old name, and
  moves `asset_widths` rows; one undo step renames it back.

## Tests

Unit: the clone rule and Shape with a wrapper that has children; the
load pass (day clones, wrappers, refusals, idempotence, kept index);
the link reader on a nested label; rename and its undo, labels
included; the asset rename (links, labels, widths, collision).
E2E: a mention of an image row draws the chip, Cmd+. opens the page,
the title renames the file; a date value has no disclosure.

## Docs

Spec: clones (the rule's stand-ins), dates (values as links), files
(the image page, rename). `library-home-clones.md` gets a pointer to
decision 2. Design-system entries for 1 and 2. `TASKS.md` statuses in
each item's commit.
