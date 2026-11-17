# A web link as a pill, with its toolbar

From the backlog, Outliner, "A web link's row shows its link as a pill…"
(01a1eac0, filed 2026-11-17, Ask first), and the part left of "A web link
you paste or type takes the page's title as its label and shows the site's
icon" (01a1e980-b): the site's icon, which sits in the pill.

**Status: planned 2026-11-17**, with your answers the same day (Decided).

## What's wrong today

- Keep page… sits under the card even once the page is kept: the button is
  the card's own state (`KeepPage` in `WebEmbed.tsx`), and nothing tells it
  a kept page exists.
- Take the preview off and Keep page goes with the card: the row's menu is
  then the only way to it.
- Open link, Keep page, the preview's switch and Edit link live only in the
  row's menu (`previewExtras` in `OutlineItem.tsx`).
- The label is typed in the row as text (`webLinkHtml`, an `<a>` the caret
  moves through), which Edit link's panel (`LinkLabelEditor`) now does
  better.

## Decided (your Inbox, 2026-11-17)

- The link draws as a pill, and Cmd+click opens it.
- A click on the pill shows a toolbar on the formatting toolbar's surface
  (`SelectionToolbar.tsx`, D86): Open link, Keep page, Show or Remove
  preview, Edit link.
- The label is changed in Edit link's panel; nothing is typed inside it.

## How

- **The pill** wears a node pill's look (`.inline-link`, D50 to D52), the
  site's icon first, then the label. A site you haven't said yes to shows a
  globe, and nothing is fetched from it (your answer of 2026-10-16). The
  icon is read in the main process beside the card's page read and kept by
  site, as the preview is.
- **A row whose whole text is one web link** draws as a row that is one
  link to a node does (`PillWidget`'s three places: the caret before the
  pill, the pill, the caret after it). Typing beside the pill hands the text
  to the editor with a space between, as a node pill's row does. Its card
  stays under it: the preview and its ×.
- **The toolbar** shows when a click selects the pill, and goes on Escape,
  a click elsewhere or a key that types. Enter or a double-click on the
  selected pill opens Edit link. Its buttons run actions of the catalog, so
  the palette, Settings › Shortcuts and the row's menu share them.
- **The row's menu** keeps its link group (taken as: every action stays in
  the menu too, as a Mac app's do), with Open page and Keep today's
  version… once the address has a kept page.
- **A pill inside a sentence** is one piece in the editor, as a node pill
  is: the caret steps over it, Backspace selects it then removes it, copy
  and paste carry it whole, a style around it keeps it. Its toolbar has no
  preview switch, since a card shows only under a row that is one link. An
  address typed by hand turns into a pill at the space after it, or when
  the row is left (taken as); a pasted one at once, as today. A bare
  address keeps its text in the file: the pill is how it draws.
- **Kept or not**: the #page nodes whose Address is the link, read when the
  toolbar or the menu opens (one read on a click, nothing per row on
  screen). Today's version's title carries its date, "Example Domain
  (17 Nov 2026)", so the Library and the pickers tell the two apart.
- **The site's icon** is drawn by a stylesheet of one rule per site (taken
  as), as `LinkTints` colours links, so a row's text stays the string it is
  and an icon arriving restyles every pill of its site at once.
- **The phone**: the snapshot carries the icon of each site you said yes
  to, small, and the phone draws it before the link's text, the ↗ after it
  kept (taken as: it says a tap leaves the app).
- **Keep page's panel** opens under the row, a card above it or not, as it
  does from the menu today.

## States and motion

- The pill at rest; under the pointer, the link's hover fill; selected, the
  accent fill (D51); in the active row and not selected, the hairline ring
  (D50).
- The icon: the globe until the site's icon arrives, then the icon at once
  (ambient state, motion rule 6).
- The toolbar: in with the overlays' pop (`popFrom`), out at once, as the
  formatting toolbar.
- Keep page's panel and its lines: as today.

## Tests

- `e2e/web-embeds.spec.ts`: a web link row draws a pill with the site's
  icon, a globe before a yes; a click selects it and shows the toolbar; each
  button; Cmd+click opens; typing beside it; Enter opens Edit link; the card
  holds no Keep page.
- `e2e/keep-page.spec.ts`: the toolbar once the page is kept.
- The icon beside the label and the toolbar's buttons measured from the
  pixels (`e2e/ink.ts`), both themes.

## Decided with you (2026-11-17)

1. **Every web link is a pill**, inside a sentence too, as a node link is
   wherever it stands. Your answers of 2026-10-14 and 2026-10-17 on typing
   at a link's edge (the `<a>` and its end mark, `WEB_LINK_END`) go with
   the label typed in the row.
2. **Once the page is kept**, the toolbar's Keep page is Open page, which
   opens the newest kept page of that address. Keeping it again adds
   today's version beside the first: "Keep today's version…" in the row's
   menu ("keep again" is awkward). Updating the first in place would lose
   its copy and picture, which History doesn't keep, and the rows you wrote
   under it, which nothing tells apart from the article's.
3. **The toolbar's buttons are icons with tooltips**, as the formatting
   toolbar's.
4. **The phone draws each site's icon** before its link too.
