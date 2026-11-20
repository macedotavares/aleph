# Keep page

The backlog's item of 2026-10-20 ("Future-proof web links", your Glass Dome
workflow), with your answers of 2026-11-14 written under it. Pasting or
typing a web link offers Keep page: the article as a page of its own, a
local copy of the page, and its address sent to web archives; any or all of
them, the size shown before you commit, the progress in an inline card that
never holds Aleph up.

## What it does

- **The offer** sits on the link's card under its row (MD3's preview, for
  a site you said yes to, `link-preview.ts`): a "Keep page…" button opens a
  small panel on the card, three checkboxes and Keep. Each starts as you
  left it last time. A link with no card (a site not said yes to) offers it
  in the link's menu, which asks the site first, as MD3 asks.
  - **Article**: the page's text as a page of its own in the Library, named
    by its title, its paragraphs as rows (a note holds one line, so long
    content is rows), your row linking to it.
  - **Local copy**: the page as one self-contained HTML file in `assets/`,
    its images and styles inside it, its scripts left out, opening in any
    browser; your row's link to it a file chip (A1).
  - **Web archives**: its address sent to the Wayback Machine, the page
    keeping the archived address.
- **The size before you commit**: under the checkboxes, the article's
  words and the copy's size, read from the page the card already fetched
  and its images' sizes (each asked by a HEAD request, in the main process),
  "≈ 2.4 MB". Nothing is written before Keep.
- **Progress** in the card, each part a line that ticks as it lands
  ("Article · 34 rows", "Local copy · 2.1 MB", "Wayback Machine · archived"),
  a part that fails saying why with Retry. The work runs in the main process
  and a hidden window; typing, scrolling and every gesture go on (no
  hampered usage: nothing blocks, and nothing half-usable shows).
- **The kept page**: a node in the Library, tagged `#page` (taken as: one
  tag Aleph makes once, which you can rename like any), its fields Address
  (the URL), Kept (the date), Archived at (each archive's address), its rows
  the article. Your row's link points at it; the original address stays on
  it, so the row still opens the web.

## How

- **The article**: Readability (`@mozilla/readability`, Apache-2.0, a new
  dependency) on the page's DOM, in a hidden window that loads it with
  scripts off; its blocks to rows by `paste-outline` (headings as rows
  holding their paragraphs), its images as file chips saved to `assets/`.
- **The local copy**: the same hidden window, its stylesheets and images
  inlined as data URLs and its scripts removed, the DOM written as one
  `.html` (taken as: no bundled binary, so it runs the same on Mac, Windows
  and Linux; Monolith or SingleFile only if a page it can't fold shows up).
- **The archives** sit behind one list (`archives.ts`): each a small part
  that takes an address and returns the saved one, so another archive
  replaces or joins the Wayback Machine without touching the rest. The
  Wayback Machine's is Save Page Now's anonymous request
  (`https://web.archive.org/save/<url>`), the archived address read from
  its answer. The first send asks a yes of its own ("Send this address to
  the Wayback Machine?"), kept per archive in the workspace's settings.
- **Outside writes**: what Keep page writes is your gesture's (rule §11),
  one undo step: the page, its rows, its fields, the files, your row's
  link. An archive's address arriving later is the same step's upkeep.

## States and motion

| State | What shows | Motion |
|---|---|---|
| Offered | "Keep page…" on the card | none |
| Choosing | The panel: three checkboxes, the size, Keep | the panel opens as the card's menus do (D87's pop) |
| Keeping | A line per part, each ticking as it lands | each line fades in over `quick`; a tick replaces its spinner-less "…" |
| Kept | The card's "Kept · Open page", the row's link | the panel closes as it opened |
| A part failed | Its line in the warning ink, why, Retry | none |

## Tests

- `keep-page.test.ts`: an article page's rows from a fixture page, the copy
  holding its images inline and no scripts, the archive list with a fake
  archive, one undo taking it all.
- e2e: a link to a local fixture site, its card's Keep page, the panel's
  size, the page in the Library, the file chip, undo.

## As built (2026-11-16, autopilot)

- **Reading the web** (`electron/main/keep-page.ts`): a hidden window in a
  session of its own whose requests for scripts are refused and whose page
  is told `script-src 'none'`; Readability (`@mozilla/readability`,
  Apache-2.0, its license in `licenses/`) runs in the page's isolated world
  and its article becomes blocks (headings by level, the rest paragraphs).
  The copy is the same window's DOM with its stylesheets and images inlined
  as data, its scripts, frames and `on…` attributes gone, a `<base>` kept.
  The archives are one list (`ARCHIVES`), the Wayback Machine's Save Page
  Now its one entry. The size is the article's words and the page's HTML
  with its images' sizes asked by HEAD.
- **The kept page** (`services/keep-page.ts`): in the Library, tagged
  `#page`, the fields Address (text), Kept (date) and Archived at (text)
  made and bound once, the local copy a file chip on its first row, then
  the article's rows. Taken as: **a row under yours links to the page**,
  since your row's text staying its address keeps its card (a row shows a
  card only while its text is one link); article images are left to the
  copy.
- **The card** (`WebEmbed.tsx`): Keep page… opens a panel under it, the
  three choices as you left them (this Mac's), the size, Keep; a line a
  part, ticking with the main process's progress; Kept · Open page. The
  first send to an archive asks "Send this address to the Wayback
  Machine?". Taken as: that yes is this Mac's (localStorage), where the
  plan put it in the workspace's settings.
- **Undo**: one step, `Keep page: <title>`, its undo taking the link row
  and the page away, its redo bringing them back (a connection step whose
  app is none: yours).
- **As a browser shows it** (2026-11-17, your answer): the page's own
  scripts run before the copy and the article are read, so what they draw
  is kept (example.com's icon, its five translations, Learn more; the copy
  held one paragraph before). Two windows (`keep-page.ts`): a live one with
  every browser check on, an in-memory session, no permission, pop-up,
  download or sound, read once the page holds still for 0.7 s (6 s at
  most); then what it drew, scripts left out, folded in today's window,
  which runs no script and fetches stylesheets and images across sites.
- **A picture of the page** (2026-11-17, your answer): a fourth choice on
  the card, remembered as the others are; the live window, 1,280 px wide
  and its banners cleared, is taken whole by Chromium's full-page capture
  as WebP (quality 82), at twice the pixels while the page fits and once
  past that, up to 16,383 px tall (WebP's most), where a taller page is
  cut; an empty capture fails its line. A file chip on the kept page after
  the local copy (`capturePicture`).
- **Progress always in view** (2026-11-17, your Inbox): pressing Keep
  lists every chosen part at once, each waiting, running, done or failed,
  and a Page line, added once they've answered; the parts run side by
  side. The Wayback Machine's address falls back to its latest capture of
  the page when the save names none, and an empty one is never written.
- **Clear of banners** (2026-11-17, your answer): before the page is
  read, the live window removes the known consent tools by name
  (OneTrust, Cookiebot, Didomi and others), then whatever is pinned over
  more than a fifth of the window and any dialog, and unlocks the scroll a
  pop-up locked (`CLEAR`, `keep-page.ts`).
- **The archive opens** (2026-11-17, your Inbox): the Wayback Machine's
  line on the card is a link to the archived address, and a web link's
  row (a kept page's Archived at too) opens its menu with Open link.
  `ALEPH_ARCHIVE_URL` stands in for the archive under test.
- **From the row's menu** (2026-11-17, your Inbox): a web link's row opens
  its menu with its link's own group, Keep page…, the preview's switch
  (Remove or Show, for a site you said yes to) and Edit link label…. Keep
  page… opens the card's panel, or, where no card shows (taken off, a site
  not said yes to, a page with nothing to show), the panel alone under the
  row, its Cancel closing it; the ask is your yes to read that page. Edit
  link… is a link pill's Edit label (`LinkLabelEditor`,
  `useEditLinkLabel`, extended to web links) with the address in a field
  under the label, both one edit, an empty label going back to the
  address. A kept page's Address keeps its address: a field's value takes
  no title as its label.
- **Its files in its fields** (2026-11-17, your word: "Add the
  self-contained html and the screenshot to their own fields in the
  properties table (collapsed by default). only the page content (if any)
  goes as rows."): two fields join #page, Local copy and Picture, each
  found by its role (`kept-page-copy`, `kept-page-picture`) and holding one
  file chip named by the page; the page's rows are the article alone. Your
  answer the same day on "collapsed by default": the table stays open, as
  on every node, and the picture's figure stays closed until its chip is
  clicked, as every file chip's does. Pages kept before keep their chip
  rows.
- **Renamed** (2026-11-17, CLAUDE.md rule 12,
  `docs/plans/own-tags-and-fields.md`): #page and its three fields are
  found by their roles (`:ALEPH_ROLE: kept-pages`, `kept-page-address`,
  `kept-page-date`, `kept-page-archived-at`), so each takes any name you
  give it and the next kept page uses it.
- Checks: `keep-page.test.ts`, `e2e/keep-page.spec.ts` (a local article: its
  rows, its copy holding its image and no script, Open page, one undo),
  `e2e/web-embeds.spec.ts` unchanged.
- **From the link's toolbar** (2026-11-17, `docs/plans/web-link-pill.md`):
  Keep page left the card, which holds the preview alone; the link's
  toolbar and the row's menu open its panel under the row, for any web
  link. Once the address has a kept page the toolbar shows Open page, and
  the menu Open page and Keep today's version…, which keeps it again beside
  the first, its title dated (your answer of 2026-11-17: an update in place
  would lose the copy, the picture and your rows under it).

## The kept page is its link's (proposed 2026-11-17)

Your words, with a screenshot of "the Lebanon Hanover Official website",
its kept page still a row under it: "this row originally only held the
link, and the #website node as a child. then i added text around it …
and the child stayed there. this is not as other inline links work. the
moment i add text to the row, the child should leave from view, because
its parent is no longer the row above, but *the link* inside it. I'm
thinking maybe we should introduce a portal here too, like for internal
aleph links."

**What is so today.** Keep page makes the page in the Library and places it
under your row, a reference (`makeKeptPage`, `convertToClone`). The row is
an ordinary block whose text is the address, so the page stays its child
whatever is typed around the link. A link to a node works otherwise: a row
that is one link *is* the node, and typing beside it makes a new row that
mentions the node, whose rows then show only through its portal
(Alt+click, `PortalView`).

**The fact that carries it.** A kept page says whose it is in its Address
field, found by the field's role (`keptPagesOf`), which the link's toolbar
already reads for Open page. A place under a row says the same thing a
second time, for one row only, and nothing keeps the two in step.

**Three ways, weighed.**

1. *Through the link, everywhere.* Keep page stores nothing under the row.
   Any link to a kept address shows its page in place, in the portal a node
   link has: its toolbar's button, or Alt+click on the pill; it opens by
   itself when Keep page finishes. No write, so nothing in the save, undo,
   row-gesture or sync paths changes. A row that is only the link no longer
   shows the page until asked.
2. *The same, and a one-link row shows it unasked.* The portal starts open
   under a row that is only the link. Each such row asks the index whether
   its address is kept as it comes on screen, which wants an index on the
   addresses to stay quick at a million blocks (a migration), and a way to
   notice a page kept or trashed elsewhere.
3. *Stored under a one-link row, moved by upkeep.* As today, and the
   services take the place away when a write makes the row more than its
   link, and put it back when it is the link alone again. Every such text
   change also writes the outline, from inside typing; undo, the instant
   row gestures (`outline-edits.ts`), the files and the devices' document
   must each agree with it; another row holding the same link shows
   nothing.

Considered and left: the link becoming a link to the kept page's node (the
row would stop holding its address, Cmd+click would open the node where it
opened the web, and a second version would have no link of its own); the
child kept in the file and hidden from view (a row would hold a child it
doesn't show: its count, its disclosure, a delete and Emacs would all
disagree with the screen).

**Proposed: 1**, since the Address is the one fact, and 2 can follow later
with no data to move.

### Decided with you (2026-11-17)

Through the link, everywhere (1). The five kept pages under their rows in
your workspace lose those places; the pages stay in the Library.

### As built (2026-11-17)

- `makeKeptPage` makes the page in the Library and nothing under the row;
  the request names no row (`keep_page`).
- A web link's toolbar shows **Show page** once its address has a kept
  page (`keptPagesOf`), on while the page shows: it opens the newest in the
  portal a link to a node has (`PortalView`, `togglePortal`), under the row.
  Alt+click on the pill does the same, and rings the bell where the address
  has none. The row's menu has Show page, Open page (which goes to it) and
  Keep today's version….
- Keep page's panel says "kept in the Library", opens the portal as the
  keeping ends (`onKept`), and closes by Done.
- One undo step takes the page away, as before.
- **No orphan** (taken as, found while moving your pages: a node in the
  Library alone that nothing names is an orphan, your rule of 2026-11-14,
  and a delete of its last place outside sends it to the Trash): a kept
  page is named by the address it keeps (`keptByItsAddress`,
  `library-filing.ts`), so it carries no Orphan chip and a place of it
  taken away leaves it filed. The stricter rule, a kept page named only
  while a web link to its address stands somewhere, wants an index of web
  links by address; filed as a question. Answered 2026-11-20: the rule
  above stays, and the stricter one comes back, with no data to move, once
  something else needs web links listed by address (way 2 above).
- **Your pages**: three stood under their rows (Morphine Band, Lebanon
  Hanover, Card Avantaj) and were taken out with `pnpm backlog`; the first
  try, before the rule above, sent them to the Trash, and they were brought
  back whole. The two Example Domain pages' rows were in the Trash already.
- Checks: `keep-page.test.ts` (no place under the row; found by its
  address; no orphan; a place taken away leaves it filed),
  `e2e/keep-page.spec.ts` (the portal after Keep, the toolbar's switch,
  Alt+click, text typed around the link, today's version).

