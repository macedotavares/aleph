# ST1 — The sticky trail

From `TASKS.md`, Outliner: "Stacking headings while scrolling a long
outline", "Sticky horizontal breadcrumbs at the top of every outline view"
and "The breadcrumb trail starts with the section's icon", with your
answers of 2026-10-08. One stage: the three are one line at the top of the
view.

**Status: planned and shipped 2026-10-09, overnight** (As built, below).

## Your answers

- One trail that grows. The title joins the sticky trail as it scrolls
  out, then each parent row you scroll into, and leaves it as you scroll
  back; no stacked rows (2026-10-08).
- At the top of every outline view, as in Tana: on load the trail runs up
  to the title's parent; once the title scrolls out of view, it joins the
  trail as the last level (2026-10-08).
- It starts with the section's icon (Home, Calendar, Library…), in place
  of its name, and so does every breadcrumb trail (your note of
  2026-10-08).

## What the code does today

The path above a page (`BreadcrumbBar`, through `CrumbPath`) sits at the
top of the page and scrolls away with it. Its first crumb names the
section in words. The titlebar's frosted band shows once anything scrolls
under it.

## The design

**Where it sits.** The trail is the page's path, as now, held at the top
of the view once you scroll: it stops just under the titlebar's buttons,
and the frosted band grows by one line to take it, so the chrome stays one
band. Unscrolled, the page looks as it does today.

**What it holds.** The path (the way you came, as today); then, once the
page's title has scrolled under it, the title; then each row of the
page's outline whose own line has scrolled under it while its children are
still in view, outermost first. Scrolling back, they leave in turn. A page
with no path (a jump, a section's own page) shows no trail until its title
scrolls out. Rows in References, the day's walks and the fields above the
outline don't join: they aren't under the title.

**What a crumb does.** A crumb of the path opens that place, as today. The
title's crumb scrolls back to the top; a row's scrolls to that row, which
lands just under the trail (and so leaves it).

**The section's icon.** The first crumb of a path that starts at Home,
the Calendar, the Library, Tags or Properties shows the section's icon
(the sidebar's), its name as the tooltip and for screen readers. The same
in References' paths, which use the same primitive. Until 2026-10-14,
when they became two sections, Tags and Properties stayed words after the
icon of the one section that held them.

## Choices made overnight

These were open in the answers, and are yours to change:

- The trail's place when stuck: under the buttons, inside a band that
  grows. The alternative was the buttons' own line, which collides with
  Back and Forward on a narrow window.
- A row's crumb scrolls to the row; it doesn't open it as a page. The
  path's crumbs open places, so a row crumb that opened the row would
  leave the page you're reading.
- The pickers' text paths ("Home › People" in the @ menu and Cmd+F) keep
  their words: they are lines of text in a list.

## Tests

- e2e: a page with a long outline; scrolling, the title then a parent row
  join the trail, the band grows; scrolling back, they leave; a row's crumb
  scrolls to it; the first crumb is the section's icon.

## As built (2026-10-09)

- `BreadcrumbBar` is the trail: a sticky wrapper (`.sticky-trail`) around
  `CrumbPath`, with the path's crumbs, then the title's, then the rows'.
  With no path the wrapper is 0 tall and the crumbs hang from it.
- `hooks/useStickyTrail.ts` reads, at each scroll and each change of the
  page's height, whether the trail holds, whether the title is under it,
  and which rows: the row at the trail's line (its middle, where the
  deepest row runs), then its outline ancestors whose own line has gone
  under it. A chain whose top row isn't straight in the page (References,
  the walks, the fields) is left out.
- A sticky offset counts from inside the scroller's padding: `.app-main`'s
  padding is the band and its gap, so the trail's `top` is the band less
  that padding.
- `--trail-height` (28px) sets the trail's line; while the trail holds
  (`data-stuck`), `:has()` grows the band by it and moves the scroller's
  `scroll-padding-top` under it, so keyboard moves and a row's crumb land
  below the trail.
- `CrumbItem` takes a `section`, drawing `SectionIcon` with the name
  visually hidden (the tooltip, screen readers, and every test that reads
  the crumbs' text); `anchorSection` in `lib/sections.ts` maps the four
  anchors.
- Tests: `e2e/sticky-trail.spec.ts`; the breadcrumb specs pass unchanged.
