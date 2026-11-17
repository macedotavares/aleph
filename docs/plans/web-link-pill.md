# A web link as a pill, with its toolbar

From the backlog, Outliner, "A web link's row shows its link as a pill…"
(01a1eac0, filed 2026-11-17, Ask first), and the part left of "A web link
you paste or type takes the page's title as its label and shows the site's
icon" (01a1e980-b): the site's icon, which sits in the pill.

**Status: planned and built 2026-11-17**, with your answers the same day (Decided with you, As built).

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
  selected pill opens Edit link. Its buttons and the row's menu run the same
  actions.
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
  to, small, and the phone draws it before the link's text, a globe where
  it has none.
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

## As built (2026-11-17)

- **The pill** (`render-links.ts`, `webLinkHtml`, `autoLinkHtml`): one
  `<span contenteditable="false">` for a labelled link and a bare address
  alike, its label in `.web-link-label`, `data-href` and `data-site`. The
  editor reads it as an atom (`editor-dom.ts`): a split, a pill, a paste or
  a caret asked for inside it lands beside it (`outsideIsland`,
  `ATOMIC_ISLANDS`), and what typed inside a label went: `WEB_LINK_END`,
  `typeOverWebLinkEnd`, the drawn caret's `pastWebLinkMark`, the click
  guard on `<a>` (`web-link-clicks.ts`). `selectWebLinkAround` finds the
  link a selection covers, for the Link picker.
- **Selected** as a chip is (`useChipSelection`, which reports the
  selection): an arrow against it selects it, Backspace or Delete takes it
  in two steps (`removeAtomFromEditor`), Enter opens Edit link, a cut takes
  it whole. A press selects it and shows the toolbar; an arrow selects it
  alone (taken as: the toolbar is the press's, as your words had it).
- **The toolbar** (`LinkToolbar.tsx`) stands on the formatting toolbar's
  surface, which both share now (`FloatingToolbar.tsx`, `.floating-toolbar`
  for `.selection-toolbar`). It reads the kept pages once, on its press
  (`keptPagesOf`, `services/keep-page.ts`, by the Address field's role, out
  of the trash, the newest first), and shows once it knows.
- **Keep page** leaves the card: its panel (`KeepPage`, `WebEmbed.tsx`)
  opens under the row, from the toolbar or the menu, for any web link, each
  ask afresh. A second keep of an address is titled with the day,
  "On keeping pages (17 November 2026)" (`makeKeptPage`).
- **The menu's link group** serves the pill pressed or the row's one link,
  read for a kept page before the menu opens.
- **The site's icon** (`electron/main/site-icons.ts`): for a site said yes
  to, the icon links its front page names, the nearest 64 px first, else
  `/favicon.ico`; a PNG or JPEG shrunk to 64 px and kept as a PNG, another
  kind kept as it came up to 24 KB; kept by site in app data
  (`site-icons.json`). `SiteIcons.tsx` writes one rule per site.
  `ALEPH_SITE_ICON_URL` stands in for the sites under test.
- **The icon's place**: a no-break space in `::before` whose start padding
  holds it, so it stays with the label's first letter wherever the row
  wraps; its centre the capitals', measured within 0.75 px at rest and
  selected, in both themes.
- **The ↗ after a web link went** (taken as: the icon before it says it is
  the web), on the desktop (D100's mark) and on the phone.
- **The phone** (`RowText.swift`): a row's text is drawn from its pieces,
  its runs and a mark before each web link, the site's icon at 16 points
  or SF Symbols' `globe`; the snapshot's `siteIcons` decoded once a read.
- Not done: the toolbar's actions are not palette actions, so Settings ›
  Shortcuts doesn't list them.
- Tests: `web-links.test.ts`, `render-links.test.ts`, `keep-page.test.ts`
  (the kept pages of an address, the dated title, the trash),
  `site-icons.test.ts`, `snapshot.test.ts` (the icons through the thread),
  the phone's `OutlineTests.swift`; e2e `web-links.spec.ts` (rewritten),
  `keep-page.spec.ts` (the toolbar, Open page, today's version),
  `web-embeds.spec.ts` (a site's icon after a yes, none read before, its
  centre), `selection-toolbar.spec.ts`.

## Previews amid text, and one switch for previews (2026-11-17)

Your words the same evening: "unlike image pills, these can't currently
hold previews under them when they're inline in the row. let's do what we
did for image pills: previews accumulate under the row's text, in the
order they appear in the row", and, with your answer on how they behave:
"since it's now easier for the user to add and remove links, remove the
per-link questions, and move that option to the settings pane (off by
default). The site-specific toggles go under that, and are hidden when
off."

- **A link amid text** has its card among the row's figures
  (`AttachmentPreviews`, `rowPreviewItems`), in the order the text names
  them, the figures and the cards as one list. Like an image's figure
  (your answer): closed until its toolbar's Show preview opens it, Remove
  preview or its × closing it, a pasted one opening its own; what is open
  is kept per view in the collapse store (`linkcard:<row>:<address>`), out
  of the file. A row whose whole text is one link keeps its own card, at
  once, its × written in the file (`:LINK_PREVIEW: off`).
- **No question under a link.** "Show previews from …?" and Settings ›
  Previews › Read pages before asking, which served it, are gone
  (`linkOffer`, `Offer`, `readAhead`).
- **Settings › Previews** has one switch, Show previews, off until turned
  on (`PreviewSettings.on`). While it is on, the sites show under it, each
  with its switch and its trash; a site joins the list, on, with its first
  preview (`notePreviewSite`). `previewsShow` is the one rule: the switch
  on, and the site not switched off. Cards, players, a page's title as a
  link's label, a site's icon and the phone's icons all wait on it.
- Taken as: settings from before the switch read it on where a site was
  said yes to, so nothing you had chosen went dark, and off elsewhere.
- **The site's icon** is asked for the sites whose links come on screen
  (`SiteIcons`, a watch on the rows added), where it was asked for the
  sites said yes to.
- Tests: `link-preview.test.ts` (the switch, old settings), 
  `workspace-settings.test.ts`, `site-icons.test.ts`,
  `render-links.test.ts` (a row's previews in order); e2e
  `web-embeds.spec.ts` (nothing read while off; the switch; a site's
  switch; cards amid text in the row's order; a pasted link),
  `keep-page.spec.ts`, `settings-across-windows.spec.ts`.

## The switch adds previews, and every card is kept per view (2026-11-17, later)

Your Inbox the same evening: "the settings' "Show previews" is meant to
toggle *automatically adding* previews, not to toggle the ones already
created." The section above built the switch as an on and off for every
preview; this replaces what it says of the switch and of a one-link row.

- **The switch, Add previews automatically**, off until turned on, and each
  site's switch under it while it is on, decide one thing: whether a link
  gets its preview by itself as it lands (`previewsAuto`). A pasted link's
  card opens at once, a typed one's once its row is left
  (`addPreviewsOnLeave`), never while it is typed. It adds to nothing that
  is already there and hides nothing.
- **By hand, always**: Show preview in a link's toolbar or the row's menu
  opens its card, the page read afresh; Remove preview or the card's ×
  closes it. Nothing is read from a site before a preview of it is shown.
- **Every card per view** (your answer: per view, like images): a row that
  is one link no longer has a card of its own and a line in its drawer. A
  link's card, alone on its row or amid text, is one of the row's figures,
  open or closed by its row and address in the collapse store
  (`linkcard:<row>:<address>`), so it stays as text is typed around the
  link. Not shared between devices, and closing one is no undo step, as a
  row's collapse is neither.
- **`:LINK_PREVIEW: off` is gone** from the files and the code: the parser
  and the writer (`@aleph/org`), the index's column (migration v36), the
  load (`LOAD_VERSION` 20), the devices' document, the row's facts,
  `setRowPreview` with its undo step, and the heading a field's value took
  to hold it (FD5). Your workspace's twelve lines were cleared through the
  services before the build that no longer reads them.
- **A site's icon** shows for a site a preview has shown from and not
  switched off, whatever the main switch says, and, while previews are
  added automatically, for any site not switched off (`siteIconShows`).
- Taken as: settings from before read the switch on where a site was said
  yes to. Your cards of before start closed, once: nothing recorded that
  they were there.
- Tests: `link-preview.test.ts` (the two rules), `site-icons.test.ts`,
  `load-version.test.ts`, the writer's and the document's suites unchanged
  and passing; e2e `web-embeds.spec.ts` rewritten (nothing read before a
  preview is shown; the switch adds none to links already there and hides
  none; a typed link, a pasted one, a site switched off; a card kept
  through a reload and as text is typed around its link).

