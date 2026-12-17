# A page's icon and cover, and a card's picture

Backlog macedotavares/aleph-backlog#12 (a node's icon), #94 (a page's cover,
filed as a banner) and #1649 (a card's picture), planned once at your word of
2026-12-16: "Let's pair this with a Notion-style cover image and custom emoji.
Plan for it." Your answers on #12 and #94 of 2026-11-25 stand: both in Phase 1,
one plan for both drawer keys and both apps' page headers; the icon picked from
the emoji panel built for Settings; drawn before the node's name "as if it had
been typed there", but no part of the name, so the name sorts and is found
without it; shown in the node's pills and in links to it; none of it on image
or video nodes, their pages or their pills.

**Status: parts 1, 2, 3a, 3b and 4a built (2026-12-16 and 17); 4b and 5 to come.** Written by the
session, at opus: the items' routing line names a fable planner, which this
account could not run on 2026-12-16 (no usage credits).

Part 1, as built: `:ICON:` and `:COVER:` in `packages/org` (`lookLines`,
after a block's other names and after a tag's or a field's times), the
`icon` and `cover` columns of `blocks` (migration v55, load version 41),
the document between devices (`OWN`), History's own signature, Rename
file… and the clean-up, `getBlock`, and the snapshot's `icon` and `cover`
(the phone's data now, its drawing in part 5). The service
(`services/node-looks.ts`: `takesLook`, `nodeLookOf`, `setNodeIcon`,
`setNodeCover`) has no IPC channel yet: parts 2 and 3 add each with its
undo step. `:CARD_PICTURE:` and the cover's position come with parts 4
and 3.

Part 2, as built (design-system D163): `list_node_icons` and
`set_node_icon` (through their own `lib/looks-ipc.ts` and `services/node-looks.ts`, beside the data service, whose files are at their ceilings), a change set's `looks` global (an icon set, cleared or
landing with its row), History's `setNodeIcon` step, and the renderer's one
map of icons (`NodeIconsContext`, read again on the `looks` topic, in
`LooksProvider` with the tag colours). Drawn by `RowLead` in a row,
`TitleIcon` at the page's title, `NodeIcon` in crumbs, tabs and suggestion
rows, and `LinkIcons`'s stylesheet before links and pills. Added from Add
icon, the icon itself, Icon… in a row's menu and the palette's "Add icon…"
or "Change icon…". Held by `services/node-looks.test.ts`,
`lib/link-icons.test.ts` and `e2e/page-icons.spec.ts`. The link's line
runs under its icon, which reads as part of the mention.

Part 3a, as built (design-system D164): `set_node_cover` beside the icon's
channel, the main process's own chooser (`aleph:pick_cover`, one picture,
copied into `assets/` as an attachment is), History's `setNodeCover` step,
and `PageCover`, which `Outliner` mounts first on a node's page: a band
flush against the title bar's bottom edge, the page's path and title under
it (your words of 2026-12-16: "The cover must be flush against the top,
and the breadcrumb directly above the title", then "flush against the
bottom of the title bar, not partially obscured by it"), bled from the
page's column to the main column by measure (`.app-main` may take no
containment, so no container query). Its place pulls up to the bar's edge
and takes that room again, so a page with none sits as it did; it grows by
the band in a CSS transition of its height. The bar stays clear at rest. Add cover
beside Add icon (Fluent's `image`, added to the set); Change cover and
Remove at the band's bottom right; "Add cover…", "Change cover…" and
"Remove cover" in the palette; an image dropped on the title or the band
(`useFileDrop`'s `cover` target, `data-cover-drop`), the first picture
among the files, a drop with none refused in a toast. Held by
`services/node-looks.test.ts`, the shared walk and
`e2e/page-covers.spec.ts`.

Part 3b, as built (2026-12-17): Reposition between Change cover and Remove.
The band becomes a vertical slider named Cover position, focused. The
picture follows the pointer with no animation, and the arrow keys move it
1% at a time (10% with Shift), Home and End to its top and bottom. Save
position and Cancel replace the tools, Enter saves, and Esc or a press
outside the band cancels (`useDismiss`). The place is the picture's
vertical `object-position`, kept to a tenth per block and path in
`cover_positions` (migration v56) by `get_cover_position` and
`set_cover_position`. As an image's width is, it is copied to
`.aleph/cover-positions.json` (`perImageCopy` in `workspace-files.ts`
makes both files), carried by the document between devices, through a
rebuild and a rename, and dropped with Delete for good. Also as a width,
Save position is no undo step: Cancel and Esc stand before it (the seam's
note had said one undo step; a width's rule won). A picture changed and
changed back finds its place again. Held by `services/node-looks.test.ts`,
`workspace-files.test.ts`, `kept-index.test.ts`, `trash-view.test.ts`,
`writer-role.test.ts` (set alone, it reaches the other computer and the
file), `lib/cover-position.test.ts` and `e2e/page-covers.spec.ts`'s third
test (drag, Esc, Cancel, keys, Save position, the file, a press outside, a
relaunch).

Part 4a, as built (2026-12-17): a card's picture in the file and the index,
worked out by the main process, with no UI yet. `:CARD_PICTURE:` in
`packages/org` after `:LAYOUT:`; `BlockView.cardPicture` (`{ source:
'cover' | 'field' | 'none', propertyId, fit }`, absent for the cover
cropped) with `parseCardPicture` and `formatCardPicture` in
`@aleph/shared`, and `ViewPlace.picture`, a card's image path. A field is
written as `:SORT:` writes one, `field <key>`, not bare as this plan first
had it: a field named Cover is no cover. The index keeps the source and
fit in `block_views.card_picture` and the field's id beside it in
`card_picture_property_id` (migration v57, load version 42), so a field
deleted for good leaves the picture as it leaves a sort, and the cards take
their covers; a field in the trash is named `prop@<id>` and shows no
pictures until it comes back, as Show shows no values. The setting is kept
under every layout, for a return to Cards. `services/card-pictures.ts`
reads the list's covers, or its first image in the field (a file node, a
value block holding one link to an image, or a value written as that link),
in one statement for the whole list (`viewExtras` beside the fields, in
`placeInView`, the window's placing and the kept list's window); the nodes
that take no look show none. `view_picture_field_ids` lists the fields
holding an image on any of the list's rows, for View… › Picture. Held by
`services/card-pictures.test.ts` (sources, the drawer, a rename, the trash,
a field gone, a word it doesn't know, statements flat from 50 cards to
500), `kept-index.test.ts`, the shared walk (a search node's cards from a
field, fitted, then the field renamed, trashed and deleted for good),
`drawer-keys.test.ts` and `view.test.ts`.

## Decided (your answers of 2026-12-16)

- **No custom emoji.** "I don't need workspace-specific emoji. We can reuse
  the regular ones from the setting panel." The icon is an emoji from the
  emoji panel, nothing else.
- **A cover comes from a file or a drop.** "No colors or gradients. Files and
  drops only for now. Images from Workspace's assets later." Add cover opens
  the file chooser; an image dropped on the page's header sets or replaces
  the cover. Paste, an image already in the workspace and anything from the
  web are later.
- **A card's picture comes from the node's cover or from a property.** First
  "Only the cover", then: "We need to allow picking a field as the source.
  Thinking about #persons' photo for instance." View… › Picture chooses: the
  cover (the default), a property holding an image, or none.
- **No icon on a tag, a property or a Calendar node.** "No icons for tags or
  properties or calendar nodes." A tag, a property's definition, a year, a
  month and a day take no icon. They take no cover either, by the same rule
  (yours to change).
- **A cover's position is kept as an image's width is** ("yes, those defaults
  hold", for the last three): Reposition's place is in the index with a copy
  in `.aleph/`, out of the file; a new image starts centred.
- **The icon is a button before the title's editor**: the caret never enters
  it, Backspace at the start leaves it, a click opens the panel with Remove.
  An emoji you type at the start stays text.
- **Titles that start with an emoji today stay as they are**: nothing is
  converted.

## What exists

- **Pictures in the folder**: a file dropped or picked goes into `assets/`,
  and a row's text links it, `[[file:assets/NAME][LABEL]]`
  (`services/assets.ts`, `@aleph/shared` `types/assets.ts`). Rename file…
  renames the file and every link to it (`services/asset-links.ts`). An edit
  never deletes bytes; "Clean up unused attachments" is its own command (A3,
  `docs/plans/attachments.md`). An image's width is kept out of the file, in
  the index with a copy in `.aleph/image-widths.json`
  (`services/asset-widths.ts`).
- **The emoji panel** (`components/settings/EmojiPanel.tsx`,
  `docs/plans/emoji-panel.md`): search in six languages, categories as tabs,
  Recent, a skin tone; `onPick(emoji)`. Settings › Workspace is its one user.
- **A view in the drawer**: `:SORT:`, `:GROUP:`, `:FILTER:`, `:SHOW:`,
  `:LAYOUT:` (`types/view.ts`, `packages/org` parse and serialize, the
  `block_views` table). A card's fields are worked out with the list in the
  main process (`placeInView`, `viewDetails` in `services/views.ts`) and
  drawn by `RowDetails`; the card is the child's own `OutlineItem` dressed by
  `ListLayoutContext` (rule §10).
- **An image as a property's value**: a file node (a row whose whole text is
  one file link, `FileNode`) or a value written as a file link; Keep page's
  Picture is one such property.
- **The page's title** (`outliner/HoistTitle.tsx`): its View button at the top
  right, shown under the pointer; the chip line and Properties under it.
- **Pills and links** draw through `PillWidget.tsx`, crumbs through
  `Crumbs.tsx`.
- **The phone** reads `.aleph/snapshot.json` (`packages/mobile`,
  `Snapshot.swift`) and draws no picture from `assets/` today.

## What you see

**Adding.** Under the pointer, the page's title shows two more ghost buttons
beside View, at its top right: Add icon (Fluent's `emoji`, in the committed
set) and Add cover (Fluent's `image`, added to the set), each only while the
page has none. They take no room. The command palette offers "Add icon…" and
"Add cover…" for the page in front, and a row's menu "Icon…" for its node,
opening the panel at the row. Image and video nodes, tags, properties and
Calendar nodes offer neither.

**The icon.** An emoji, drawn before the node's name at the name's size, on
its first line, the text's gap after it, wherever the name shows: the page's
title, the node's rows in every place, pills and links to it, crumbs, the
sidebar's pins, window tabs, ⌘F's results, References' paths, cards, the
Tabs layout's tabs. The Graph's labels, the sort and the search use the name
alone. A click on the icon on its page opens the emoji panel, which gains
Remove in its footer.

**The cover.** A band across the page's top, flush against the title bar's
bottom edge and never under it, the main column's full width and 30% of
the window's height (at least 120 px, at most 280), the page's path and
title under it, the path directly above the title (your words of
2026-12-16). Add cover opens the file chooser for an image; an image
file dropped on the title or the band sets the cover, or replaces it. Under
the pointer, three ghost buttons at the band's bottom right: Change cover
(the file chooser again), Reposition, Remove. Reposition lets you drag the
image up or down in its band, with Save position and Cancel; Esc cancels.
A drop that is not an image is refused, with the reason in a toast.

**A card's picture.** View… gains Picture, after Layout's row and only under
Cards: Cover, then each property holding an image on at least one of the
list's rows (a #person's Photo), then None. Each card shows its picture in a
band at its top, above the bullet and text, 3:2 to the card's width and
cropped at its centre; Fit, beside the choice, shows it whole. A card whose
node has no cover, or no image in the property, shows no band, its text
starting at the top as now.

## The file

Each key is written only when set, in the drawer's fixed order
(`docs/engine.md`, Times, ids and the drawer), and every value reads in plain
Emacs, where `C-c C-o` follows a link in a drawer.

```
*** Field trip plans
:PROPERTIES:
:ID: 01aa0000-…
:ICON: 🧭
:COVER: [[file:assets/river-bend.jpg]]
:END:
*** Team
:PROPERTIES:
:ID: 01aa0001-…
:LAYOUT: cards
:CARD_PICTURE: field photo fit
:END:
```

- `:ICON:` holds one emoji, a toned one as its sequence.
- `:COVER:` holds a file link into `assets/`. The file is the image you chose
  or dropped, copied into `assets/` as an attachment is, under its own name.
- `:CARD_PICTURE:` is a view key beside `:LAYOUT:`: `none`, `cover`, or
  `field` and a property's drawer key (`prop@<id>` for one in the trash, as
  `:SORT:` names it), then `fit` when it fits. Absent means the cover,
  cropped.
- **Rename and clean-up.** Rename file… relinks a cover's link in a drawer
  too, and "Clean up unused attachments" counts it as a use.
- **Travels with the heading**: History's versions, the trash file, a copy of
  rows (`serializeSubtree`) and a paste. A paste into another workspace keeps
  the keys; a cover whose file is not there draws as a missing picture, as an
  attachment's does.
- **Nodes that take neither** (image and video nodes, tags, properties,
  Calendar nodes): a key found on one, written by hand, is kept in the file
  and drawn nowhere.

## Types, index and services

- **Shared first** (`@aleph/shared`): `Block.icon` (the emoji, or null) and
  `Block.cover` (`{ path }`, or null), their parse and format helpers beside
  `parseViewLayout`; `BlockView.cardPicture` (`{ source: 'cover' | 'none' |
  'field', propertyId, fit }`); `ViewPlace.picture`, a card's image path.
- **Index**: a migration adds `icon` and `cover` to `blocks` and
  `card_picture` to `block_views`; a load fills them from the drawer, and the
  kept index equals a rebuild. Cover positions get a table beside image
  widths, keyed by block and path, with `.aleph/cover-positions.json`.
- **Services** (`electron/main/services/node-looks.ts`): set and clear an
  icon and a cover, each one undo step that History keeps; a cover from a
  file copies it into `assets/` through the attachments' own save; refused
  on the nodes that take neither. `placeInView` works a card's picture out
  with its fields, in the same pass. View…'s list of properties holding an
  image comes with `viewFieldIds`. IPC channels check their paths, as every
  channel does (#123).
- **Renderer**: `useNodeLook(id)` for the page header; the icon is a
  decoration of the name wherever it is drawn (`BlockTitleText`, the pill,
  the crumb), keyed off `Block.icon`, never a parallel component; the cover
  band is part of `HoistTitle`; the card's picture is a decoration of the
  card's dress in `ListLayoutContext`. `EmojiPanel` moves to `components/`,
  shared by Settings and the icon.

## The phone

The snapshot carries each node's `icon` and `cover`. The phone draws the icon
before the name in rows, a page's title and pills (part 5). A cover reads its
image from the folder's `assets/`, the first picture the phone reads there, at
the band's size on a node page. The page header has room: the title is the
page's first line today, and the cover takes the band above it. Cards stay
the outline on the phone.

## States and motion

| State | What happens | Rule, token |
| --- | --- | --- |
| Hovering the title | Add icon and Add cover show beside View | 6, `quick` |
| The emoji panel opening and closing | The overlay's pop | the overlay's pop |
| An icon picked or removed | It shows or goes before the name at once, in every place on screen in the same commit; the name moves with it, no travel | 6, instant |
| An image dragged over the title or the band | The band, or a band's outline where none is, takes the drop's tint | 6, `quick` |
| A cover added | Its band opens over `base`, pushing the title and rows down; the picture fades in at `base` once decoded, the band holding its tint until then | 4, `base`; 5 |
| A cover removed | The picture fades at `quick` while its band closes on the same tween, pulling the page up | 4, `quick` |
| A cover changed | The new picture cross-fades over the old at `base` | 4, `base` |
| Hovering the cover | Its three buttons fade in at its bottom right | 6, `quick` |
| Repositioning | The picture follows the pointer, with no animation; Cancel or Esc puts it back at once | 1 (direct) |
| A card's picture arriving | Its band holds its room in the surface's tint; the picture fades in at `quick` as it decodes, at once when already decoded | 4, `quick` |
| View… › Picture changed | The cards redraw with or without their band at once, as Show's change does | 6 |
| Reduced motion | Bands open and close at once; fades stay, at `quick` | 7 |

Every button is the design system's ghost `Button` with a Fluent icon; no new
primitive and no new token.

## Efficiency

- An icon and a cover are read with their block: no new statement per row,
  per pill or per crumb.
- A card's picture comes with its list, in the statements that read its
  fields: one for the covers, one for a property's values. `placeInView`'s
  statement count for 500 cards stays flat in the card count.
- Pictures are big. A cover draws one image at the column's width. A list of
  cards may draw hundreds (a #person per card, each with a photo): part 4
  starts with a probe of 300 cards each holding a 12-megapixel photo,
  measuring memory and the longest frame with plain `loading="lazy"
  decoding="async"` images. Thumbnails (card-sized copies in the app's cache,
  never in the folder) are built only if the probe shows they are needed,
  and then off the main process's thread.

## Tests

- `packages/org`: `:ICON:`, `:COVER:` and `:CARD_PICTURE:` parse and
  serialize, in the drawer's order, written only when set; the Emacs test (a
  plain Org reader sees each value).
- `@aleph/shared`: the parse and format helpers.
- Main services: set and clear as one undo step each; a load rebuilds the
  columns and the kept index equals a rebuild; Rename file… relinks a cover
  in a drawer; the clean-up counts it as a use; the nodes that take neither
  refuse both; `placeInView`'s picture from the cover and from a property, a
  property in the trash included, and its statement count flat from 50 to
  500 cards.
- E2E (`e2e/page-icons.spec.ts`, `e2e/page-covers.spec.ts`,
  `e2e/page-layouts.spec.ts`): an icon picked on a page shows in its rows, a
  pill, a crumb, the sidebar's pin and a tab, and leaves with Remove; Sort by
  text and ⌘F ignore it; the caret never enters it; a tag, a day and an image
  node offer no icon; a cover from the file chooser (stubbed) and from a
  drop, repositioned and kept after a relaunch, changed and removed; undo of
  each; a card's picture from the cover and from a person's Photo; both
  themes' screenshots, and the icon's ink against the name's capitals
  measured from the pixels (`e2e/ink.ts`).
- The phone (`AlephTests`): the snapshot's `icon` and `cover` decode, and a
  row draws its icon.

## Parts, in order

Each part is a commit that ships alone.

1. **The file and the index**: types, parse and serialize, the migration,
   load and save, rename and clean-up. No UI.
2. **The icon**: Add icon, the emoji panel with Remove, Icon…, the palette;
   drawn in every place the name shows.
3. **The cover**: the band, Add cover's file chooser, the drop, Change cover,
   Reposition, Remove.
4. **A card's picture**: the probe, View… › Picture, `:CARD_PICTURE:`, the
   cover and a property as sources.
5. **The phone**: icons, then covers read from `assets/`.

## Where the next part starts

Written 2026-12-16 at the seam after part 3a (03f63768, 2f511098,
835c5c04), for the session that picks it up; brought up to date when 3b
was built.

**3b** is built: "Part 3b, as built" above. #94 stays open for the phone.

**Part 4, a card's picture.** Start with the probe in Efficiency (300
cards, each a 12-megapixel photo; memory and the longest frame) before any
UI. Then `:CARD_PICTURE:` in `packages/org` (`none`, a property's key, or
`prop@<id>`, with `fit`), `BlockView.cardPicture` in `packages/shared`,
View… › Picture after Layout's row under Cards, and `placeInView`'s picture
from the covers and from a property's values, one statement each. It
closes #1649.

**After part 4.** A hand-off note on the board for the Mac covers the
phone (part 5, closing #12 and #94) and the branch's merge, beside note
1648 (the freeze fix). Then close the working note 1651 and take
`in-progress` off #12, #94 and #1649.

**Traps met in parts 3a and 3b.**
- `Outliner`'s children share one key space: `PageViewCard` is keyed by
  the page's id, so the cover is `cover:<id>`. A repeated key left stale
  copies that the window's check (`lib/shown-check.ts`) caught at close.
- `Button size="small"` is a 20 px glyph-only control. A worded button
  takes the regular size.
- A toast with no actions has no `.toast-text`: a spec reads `.toast`.
- `row-facts.test.ts` compares a listing's row with `getBlock`, leaving out
  what a row doesn't carry (its view, its icon and its cover).
- In the cloud container, `search-kept`, `tag-lineage-kept` and
  `outline-edit` time out at 5 s, on the commit before part 3a as well.
- (3b) A fixture's id must be hex: the `.aleph/` copies keep a block's row
  only when its id is a UUID, so `cv000000-…` kept a cover's place in the
  index and never in its file.
- (3b) A step added to `layoutOps` or `walkOps` reshuffles the document
  walk's picks, and seed 1 then meets a field value's label lost between a
  save and a load (caution #1652, not this plan's): a cover's place is held
  by `writer-role.test.ts` instead.

## Not in this plan

- Custom emoji, and an image as an icon (your answer of 2026-12-16).
- A cover from a paste, from an image already in the workspace (next, at your
  word), from colours or gradients, or from the web.
- A card's picture from the first image in its node.
- An icon or a cover on a tag, a property or a Calendar node, and an icon in
  the Graph's labels.
- "Use 🌱 as the icon" for a title that starts with an emoji.
- Icons and covers on a published page (phase 3), and in the MCP's and the
  API's tools.
- The phone's Cards layout, with the document view's part 5.
