# A page's icon and cover, custom emoji, and a card's picture

Backlog macedotavares/aleph-backlog#12 (a node's icon), #94 (a page's cover,
filed as a banner) and #1649 (a card's picture), planned once at your word of
2026-12-16: "Let's pair this with a Notion-style cover image and custom emoji.
Plan for it." Your answers on #12 and #94 of 2026-11-25 stand: both in Phase 1,
one plan for both drawer keys and both apps' page headers; the icon picked from
the emoji panel built for Settings; drawn before the node's name "as if it had
been typed there", but no part of the name, so the name sorts and is found
without it; shown in the node's pills and in links to it; none of it on image
or video nodes, their pages or their pills.

**Status: planned, not built.** Its Decide first is yours to answer before
code. Written by the session, at opus: the items' routing line names a fable
planner, which this account could not run on 2026-12-16 (no usage credits).

## What exists

- **Pictures in the folder**: a file pasted, dropped or picked goes into
  `assets/`, and a row's text links it, `[[file:assets/NAME][LABEL]]`
  (`services/assets.ts`, `@aleph/shared` `types/assets.ts`). Rename file…
  renames the file and every link to it (`services/asset-links.ts`). An edit
  never deletes bytes. An image's width is kept out of the file, in the index
  with a copy in `.aleph/image-widths.json` (`services/asset-widths.ts`).
- **The emoji panel** (`components/settings/EmojiPanel.tsx`,
  `docs/plans/emoji-panel.md`): search in six languages, categories as tabs,
  Recent, a skin tone; `onPick(emoji)`. Settings › Workspace is its one user.
- **A view in the drawer**: `:SORT:`, `:GROUP:`, `:FILTER:`, `:SHOW:`,
  `:LAYOUT:` (`types/view.ts`, `packages/org` parse and serialize, the
  `block_views` table). A card's fields are worked out with the list in the
  main process (`placeInView`, `viewDetails` in `services/views.ts`) and
  drawn by `RowDetails`; the card is the child's own `OutlineItem` dressed by
  `ListLayoutContext` (rule §10).
- **The page's title** (`outliner/HoistTitle.tsx`): its View button at the top
  right, shown under the pointer; the chip line and Properties under it.
- **Pills and links** draw through `PillWidget.tsx`; crumbs through
  `Crumbs.tsx`; a file node (a row whose whole text is one file link) through
  its chip (`FileNode`).
- **Aleph's own names** carry `:ALEPH_ROLE:` (rule 12, `docs/engine.md`, Names
  Aleph relies on); Keep page's Picture field is one, holding an image.
- **The phone** reads `.aleph/snapshot.json` (`packages/mobile`,
  `Snapshot.swift`) and draws no picture from `assets/` today.

## Decide first

Each has a recommendation; your answer replaces it.

1. **What "custom emoji" means.**
   (a) An image you upload as one page's icon, as Notion's icon picker's
   Upload tab. (b) A set of named custom emoji for the workspace, each an
   image: picked as any page's icon from the panel's own tab, and typed in
   text as `:name:`. **Recommended: (b)**, built in two parts: as icons
   first (part 3), in text after (part 4). (a) is what (b) does when you add
   an image from the icon picker: it joins the set under the name you give.
2. **What a cover can come from.** A file you choose; an image pasted or
   dropped on the page's header; an image already in the workspace (a picker
   over the workspace's images); Aleph's own colours and gradients, drawn
   with no file. An image from the web (Unsplash, a link) would reach a
   service outside your Mac, which needs a sentence of its own and a key.
   **Recommended:** the first four; the web left out of this plan.
3. **Add cover's first step.** Notion sets a random gallery cover at once.
   **Recommended:** Add cover opens the picker on its Colours tab, and one
   click sets one; nothing is set before you pick.
4. **Where a cover's position is kept** (Reposition, the image moved up or
   down in its band). **Recommended:** as an image's width is: in the index,
   with a copy in `.aleph/`, out of the file. A new image starts centred.
5. **A card's picture.** Sources: none; the node's cover; the first image in
   the node (its own text, then its rows of the first level, in your order);
   a property holding an image (Keep page's Picture is one). **Recommended:**
   the setting is View… › Picture, kept as `:CARD_PICTURE:`; its default is
   the cover, so a card shows nothing new until its node has one, and the
   other sources are one click away. The picture fills a band 3:2 to the
   card's width, cropped at its centre; "Fit" shows it whole instead.
6. **Icons on tags.** A tag is a node, so its page can take an icon, shown
   where the tag's node shows (its page, Tags, a pill of the node).
   **Recommended:** the tag's chip on a row keeps its colour and shows no
   icon, so rows stay quiet; an icon in the chip is a later question.
7. **A day's page.** **Recommended:** a day, a month and a year take no icon
   and no cover in this plan: their titles are dates, and the continuous
   Calendar would carry a cover per day.
8. **The icon at the title's start.** It draws "as if typed", but it is not
   text. **Recommended:** it stands before the editor as a button: the caret
   never enters it, Backspace at the start leaves it, a click opens the panel
   (with Remove). An emoji you type at the start stays text.
9. **Titles that start with an emoji today.** **Recommended:** they stay as
   they are; this plan converts nothing. (A "Use 🌱 as the icon" entry is in
   Not in this plan.)

## What you see

**Adding.** Under the pointer, the page's title shows two more ghost buttons
beside View, at its top right: Add icon (Fluent's `emoji`, in the committed
set) and Add cover (Fluent's `image`, added to the set), each only while the
page has none. They take no room. The command palette offers "Add icon…" and
"Add cover…" for the page in front, and a row's menu "Icon…" for its node,
opening the panel at the row. Image and video nodes offer neither.

**The icon.** It draws before the node's name at the name's size, on its
first line, the text's gap after it, wherever the name shows: the page's
title, the node's rows in every place, pills and links to it, crumbs, the
sidebar's pins, window tabs, ⌘F's results, References' paths, cards, the
Tabs layout's tabs. The Graph's labels and the row's sort and search use the
name alone. A click on the icon on its page opens the panel, which gains
Remove in its footer and, under (b), a Custom tab: the set's images, and Add
custom emoji… (an image file and a name).

**The cover.** A band across the page's top, the main column's full width
and 30% of the window's height (at least 120 px, at most 280), the title
under it as now. Under the pointer, three ghost buttons at its bottom right:
Change cover, Reposition, Remove. Reposition lets you drag the image up or
down in its band, with Save position and Cancel; Esc cancels. Paste or drop
an image on the band to replace it. The picker: Colours, Gradients, In this
workspace, From a file. Colours and gradients are drawn by CSS from tokens,
in both themes.

**A card's picture.** With Picture set in View… (Cards only, after Layout's
row), each card shows its picture in a band at its top, above the bullet and
text. A card with no picture from its source shows none, and its text starts
at the top as now.

## The file

Each key is written only when set, in the drawer's fixed order
(`docs/engine.md`, Times, ids and the drawer), and every value reads in plain
Emacs, where `C-c C-o` follows a link in a drawer.

```
*** Field trip plans
:PROPERTIES:
:ID: 01aa0000-…
:ICON: 🧭
:COVER: [[file:assets/cover-river-bend.jpg]]
:END:
*** Launch checklist
:PROPERTIES:
:ID: 01aa0001-…
:ICON: [[file:assets/emoji/blue-rocket.png][:blue-rocket:]]
:COVER: gradient dusk
:LAYOUT: cards
:CARD_PICTURE: first fit
:END:
```

- `:ICON:` holds an emoji (a toned one as its sequence) or, under (b), a
  custom emoji as a link to its image labelled `:name:`.
- `:COVER:` holds a file link, or `colour <name>` or `gradient <name>`, names
  from Aleph's palette. A name this build doesn't know reads as no cover and
  is written back unchanged.
- `:CARD_PICTURE:` is a view key beside `:LAYOUT:`: `cover`, `first`, `none`
  or a field's drawer key (`prop@<id>` for one in the trash, as `:SORT:`
  names it), then `fit` when it fits. Absent means the default.
- **Custom emoji** live in `assets/emoji/`, one image each, named for the
  emoji (`blue-rocket.png`), downscaled to 128 px on its long side as it is
  added. In text (part 4) one is the same link, `[[file:…][:blue-rocket:]]`:
  Emacs shows `:blue-rocket:` as the link's text, and since the line ends in
  `]]`, never as a tag. An image link whose label is `:word:` draws as an
  emoji, at the text's size, anywhere; any other stays a chip.
- **Rename and clean-up.** Rename file… relinks drawer values too: a cover
  and a custom emoji follow their file. "Clean up unused attachments" (A3,
  `docs/plans/attachments.md`) counts a drawer's link as a use. Renaming a
  custom emoji in the panel is Rename file… on its image, the label
  following.
- **Travels with the heading**: History's versions, the trash file, a copy of
  rows (`serializeSubtree`) and a paste. A paste into another workspace keeps
  the keys; a file not there draws as a missing picture, as an attachment's
  does.
- **Image and video nodes**: a key found on one is kept in the file and drawn
  nowhere.

## Types, index and services

- **Shared first** (`@aleph/shared`): `NodeIcon` (`{ emoji }` or `{ custom:
  { path, name } }`), `NodeCover` (`{ path }`, `{ colour }`, `{ gradient }`),
  their parse and format helpers beside `parseViewLayout`; `Block.icon` and
  `Block.cover`, null when unset; `BlockView.cardPicture`
  (`{ source: 'cover' | 'first' | 'none' | 'field', propertyId, fit }`).
- **Index**: a migration adds `icon` and `cover` to `blocks` and
  `card_picture` to `block_views`; a load fills them from the drawer, and the
  kept index equals a rebuild. Cover positions get a table beside image
  widths, keyed by block and path, with `.aleph/cover-positions.json`.
- **Services** (`electron/main/services/node-looks.ts`): set and clear an
  icon and a cover, each one undo step that History keeps; add a custom
  emoji (copy, downscale through Electron's `nativeImage`, name);
  `placeInView` works a card's picture out with its fields, in the same
  pass, as `ViewPlace.picture`. IPC channels check their paths as every
  channel does (#123).
- **Renderer**: `useNodeLook(id)` for the page header; the icon is a
  decoration of the name wherever it is drawn (`BlockTitleText`, the pill,
  the crumb), keyed off `Block.icon`, never a parallel component; the cover
  band is part of `HoistTitle`; the card's picture is a decoration of the
  card's dress in `ListLayoutContext`. `EmojiPanel` moves to `components/`,
  shared by Settings and the icon.

## The phone

The snapshot carries each node's `icon` and `cover`. The phone draws an
emoji icon before the name in rows, a page's title and pills (part 6); a
custom emoji and a cover read their image from the folder's `assets/`, the
first pictures the phone reads there, at the cover's size on a node page.
The page header has room: the title is the page's first line today, and the
cover takes the band above it. Cards stay the outline on the phone.

## States and motion

| State | What happens | Rule, token |
| --- | --- | --- |
| Hovering the title | Add icon and Add cover show beside View | 6, `quick` |
| The panel or the cover picker opening and closing | The overlay's pop | the overlay's pop |
| An icon picked or removed | It shows or goes before the name at once, in every place on screen in the same commit; the name moves with it, no travel | 6, instant |
| A cover added | Its band opens over `base`, pushing the title and rows down; the picture fades in at `base` once decoded, the band holding its tint until then | 4, `base`; 5 |
| A cover removed | The picture fades at `quick` while its band closes on the same tween, pulling the page up | 4, `quick` |
| A cover changed | The new picture cross-fades over the old at `base` | 4, `base` |
| Hovering the cover | Its three buttons fade in at its bottom right | 6, `quick` |
| Repositioning | The picture follows the pointer, with no animation; Cancel or Esc puts it back at once | 1 (direct) |
| A card's picture arriving | Its band holds its room in the surface's tint; the picture fades in at `quick` as it decodes, at once when already decoded | 4, `quick` |
| View… › Picture changed | The cards redraw with or without their band at once, as Show's change does | 6 |
| Reduced motion | Bands open and close at once; fades stay, at `quick` | 7 |

Every button is the design system's ghost `Button` with a Fluent icon; no new
primitive. New tokens: the cover's colours and gradients, each with a dark
variant, named in the design system's row for the build.

## Efficiency

- An icon and a cover are read with their block: no new statement per row,
  per pill or per crumb.
- A card's picture comes with its list, in the statements that read its
  fields: one for covers, one for the first image of every card, one for a
  property's values. `placeInView`'s statement count for 500 cards stays
  flat in the card count.
- Pictures are big. A cover draws one image at the column's width. A list of
  cards may draw hundreds: part 5 starts with a probe of 300 cards each
  holding a 12-megapixel photo, measuring memory and the longest frame with
  plain `loading="lazy" decoding="async"` images. Thumbnails (card-sized
  WebP copies in the app's cache, never in the folder) are built only if
  the probe shows they are needed, and then off the main process's thread.
- A custom emoji is 128 px at most, so a page of them decodes small.

## Tests

- `packages/org`: `:ICON:`, `:COVER:` and `:CARD_PICTURE:` parse and
  serialize, in the drawer's order, written only when set; the Emacs test
  (a plain Org reader sees each value).
- `@aleph/shared`: the parse and format helpers, a name this build doesn't
  know kept verbatim.
- Main services: set and clear as one undo step each; a load rebuilds the
  columns and the kept index equals a rebuild; Rename file… relinks a cover
  and a custom emoji in a drawer; the clean-up counts them as uses; an image
  node refuses an icon and a cover; `placeInView`'s picture for each source,
  a field in the trash included, and its statement count flat from 50 to
  500 cards.
- E2E (`e2e/page-icons.spec.ts`, `e2e/page-covers.spec.ts`,
  `e2e/page-layouts.spec.ts`): an icon picked on a page shows in its rows, a
  pill, a crumb, the sidebar's pin and a tab, and leaves with Remove; Sort by
  text and ⌘F ignore it; the caret never enters it; a custom emoji added and
  picked; a cover from each source, repositioned and kept after a relaunch,
  removed; undo of each; a card's picture from each source; both themes'
  screenshots, and the icon's ink against the name's capitals measured from
  the pixels (`e2e/ink.ts`).
- The phone (`AlephTests`): the snapshot's `icon` and `cover` decode, and a
  row draws its emoji icon.

## Parts, in order

Each part is a commit that ships alone.

1. **The file and the index**: types, parse and serialize, the migration,
   load and save, rename and clean-up. No UI.
2. **An emoji icon**: Add icon, the panel with Remove, Icon…, the palette;
   drawn in every place the name shows.
3. **Custom emoji as icons**: `assets/emoji/`, Add custom emoji…, the panel's
   Custom tab.
4. **Custom emoji in text**: an image link labelled `:word:` draws as an
   emoji; typing `:` and a word offers the set, as the emoji panel's search
   does.
5. **The cover**: the band, its picker, paste and drop, Reposition, Remove,
   the colours and gradients.
6. **A card's picture**: the probe, View… › Picture, `:CARD_PICTURE:`, the
   sources.
7. **The phone**: emoji icons, then covers and custom emoji read from
   `assets/`.

## Not in this plan

- A cover or an icon from the web (Unsplash, a link).
- "Use 🌱 as the icon" for a title that starts with an emoji.
- An icon in a tag's chip, and in the Graph's labels.
- A day's, a month's or a year's icon or cover.
- Animated custom emoji: a GIF draws its first frame.
- Icons and covers on a published page (phase 3), and in the MCP's and the
  API's tools.
- The phone's Cards layout, with the document view's part 5.
