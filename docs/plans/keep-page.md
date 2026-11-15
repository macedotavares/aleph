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
