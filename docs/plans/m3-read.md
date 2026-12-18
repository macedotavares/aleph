# M3 — Read

Phase 2's fourth stage (`docs/roadmap.md`, M3), planned 2026-10-21 on the
spike's code (`plans/m1-spike.md`). The SwiftUI app over the snapshot:
any node of the graph, its rows, links, tags, fields and notes, read-only.
A read-only SwiftUI outline is a second renderer of blocks, the documented
exception to CLAUDE.md rule §10 (phase 2's Decided), kept small because it
never edits.

**Your answers, 2026-10-21**:

1. The top level is a list that mirrors the desktop's sidebar, as Mail and
   Notes lay theirs out: Today, Home, Calendar, Library, Tags, then the
   pins. The app opens on Today, pushed over the list, and Back reaches it.
2. A tap on a row opens its node's page, as a bullet's click zooms on the
   desktop. A link in the text opens its node. Opening a row's children in
   place is a separate control at the row's leading edge.

**Claude's choice, open to change**: that control is the bullet, as on the
desktop, which has no chevron: a row with content shows the desktop's
disc behind its bullet while closed. The bullet's hit area is 44 pt wide.

**As built, 2026-10-21**: the root list carries a folder button at its
top right, which opens the folder's picker: switching from the spike's
copy to evalspace showed that Diagnostics hid it. The capture sheet sits on
the navigation stack, apart from the picker, since two presentations on
one view can keep one from showing.

## What a screen reads

- **The graph** (`Graph.swift`): the decoded snapshot, read on the change
  notices M1 kept, and, built off the main actor at each read, what the
  phone works out from it: each node's backlinks (the nodes whose runs or
  field values name it) and the tag ids. A new snapshot replaces the old
  in place; every screen addresses nodes by id, so it stays where it is.
- **Routes**: a node by id, and Today. Today is the node of today's date
  in `days`, or an empty day when the desktop hasn't made it yet.
- **Expansion** is the page's own state, kept while the page lives, each
  row keyed by its path from the page's node (a clone shows twice, each
  with its own state). Every row starts closed, as on the desktop. A row
  that would contain itself stops there, with a cycle bullet.

## A node's page

From the top:

1. Its title, in full, with its runs and tags (the navigation bar holds a
   short title, inline).
2. Its note, then its fields.
3. Its rows, or for a search node its results, as the outline.
4. **Linked from**: the backlinks, as rows, when there are any.

## The row checklist

What a desktop row shows, and the phone's row against it. Values are the
desktop's (`styles/outliner.css`, `styles/tokens.css`, `BulletShape.tsx`);
checked by screenshot against the desktop.

| Part | Desktop | Phone |
|---|---|---|
| Bullet, plain | dot, 6 px, ink-ghost | same |
| Bullet, clone (a node shown whole in two or more places, `exact-clones.md`, 2026-11-19) | diamond | same |
| Bullet, search node | magnifier, ink-faint | same |
| Bullet, tag block | tag glyph | same |
| Bullet, field definition | its type's glyph | same |
| Bullet, closed with content | 16 px disc, 30 % | same |
| Bullet, tagged row | tinted by its tags' colour | its coloured tags mixed in oklch, at the ghost's weight, as the desktop's (since 2026-11-16; the first tag's colour before) |
| Task box | 14 px, radius 4; done filled accent, text struck, ink-muted | same |
| Link to a node | accent-hover, 1 px underline; a tagged target's colour | accent, underlined; tagged targets take the accent too (SwiftUI tints every link alike) |
| Web link | accent, underline, open arrow | accent, underline, ↗ |
| File link | chip with its name | its name, ink-muted |
| Inline code | Plex Mono 0.92 em, ink 7 % ground | SF Mono 0.92 em, same ground |
| Emphasis | bold, italic, underline, strike, highlight | same |
| Tags | chips at the row's right edge, tag glyph, colour on a 10 % ground | after the text, the tag icon and the name in the colour on its ground, a colour of your own too (since 2026-11-16: the icon a glyph of `Fonts/AlephTag.ttf`; `#name` before) |
| Note | under the text, 12 px, ink-muted | same, footnote (15 pt) |
| Fields | a Properties table under an open row | name and values, one line each, under an open row and at the top of a page |
| Code block | mono, ink 7 % ground, radius 6 | same, no syntax colours |
| Quote | 3 px rule at the left | same |
| Search node | a Search panel, then the results as rows | the results as rows |
| Search result | Cmd+F: one line, from a few words before its match when the match lies past the line, marked; tags and path under it, a long path as first › … › last | the row, its text four lines and its note two, each from "…" a few words before its match when it lies past them, marked; its tags and path on one line under its text, a long path as … › its last crumbs |
| Day | label 19 px semibold, no bullet | the date as the page's title |
| Text | system 15 px, line 1.5 | system body a Dynamic Type step above the system's (19 pt at the default size), 3 pt leading, 12 pt between rows; bullets and boxes scale with it |
| Indent | 24 px a level, a 1 px guide | same |

Revised 2026-10-21, your word that the outline felt cramped: the text was
17 pt with the system's leading, 5 pt between rows, 20 pt a level and a
16 pt margin; the page's margin is 20 pt now.

## States

- **No folder**: what to pick, and Choose Folder (M1's).
- **First read**: a spinner with the download state.
- **Read**: the screens. A snapshot older than an hour shows its age under
  the list's title.
- **Failed**: the folder gone, no snapshot, or a decode error, in one line,
  with Try Again and Choose Folder. A failure after a good read keeps the
  last snapshot on screen and says so on the list.
- **A node not in the snapshot** (trashed on the Mac since a link was
  followed): "Not in the graph any more" on its page.
- **Empty**: a node with no rows shows none; Today with no node says
  "Nothing yet today."

## Motion

- Pushes and pops: the system's.
- A row's children opening and closing: they slide down from under it,
  with the bullet's disc fading out, `snappy` (about 250 ms); closing
  reverses it. Reduce Motion cross-fades.
- A new snapshot: the screen changes in place, without animation, so
  reading isn't disturbed.
- Pull to refresh: the system's.

## Keeping M1's screen

The spike's debug screen stays as Diagnostics at the foot of the list:
the snapshot's numbers and the change notices, which M1's deferred
measurements (the ten-write latency, cellular, airplane mode, eviction)
still need. Its test capture goes when M4's capture sheet lands.

## Tests

- `AlephTests`: the outline's visible rows for a page (closed, one row
  opened, a clone opened in two places, a cycle) over the snapshot
  fixture; the runs to an `AttributedString` (a link's URL, emphasis,
  code); backlinks from runs and field values.
- No UI tests: the screens are checked on the phone by screenshot against
  the checklist.

## Limits

- Links take the accent whatever their target's tags (above).
- No syntax colours in code blocks, no images, no file previews.
- The Tags root lists tags with their configuration rows as the desktop
  does; their fields' definitions show their glyph, nothing more.
