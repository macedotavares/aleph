# E2 — Text settings

From `TASKS.md`, Styling: "Text settings: a choice of font, a text size,
and a page width" (filed 2026-10-07), with your answers of 2026-10-08.

**Status: planned and shipped 2026-10-09, overnight.**

## Your answers

- Three faces: Default (SF Pro), Serif (New York) and Mono (IBM Plex Mono).
- Steps for both: text size Small, Default, Large; page width Standard,
  Wide, Full; each a token.

## The design, as built

- **Where**: Settings › Appearance, after Theme: Font, Text size and Page
  width, each a segmented control that applies at once, as the theme does.
  Kept in localStorage (`aleph.textSettings`), view state on this machine,
  applied before the first paint.
- **Font** is what you write: rows, titles and notes (`--font-text`). The
  chrome keeps the UI's face. A row resting as a pill (`.pill-widget`: a
  clone, a value's node, a date value) is a row too; it kept the UI's face
  until 2026-10-14 (Miguel's Inbox).
- **Text size** moves `--type-scale`, which every size and icon already
  follows (C1): the body at 14, 15 or 17px.
- **Page width** is `--page-width`, the page column's: 720px, 960px, or the
  window's.
- **Tokens**: the steps are attributes on the root (`data-text-face`,
  `data-text-size`, `data-page-width`), each mapped to its token in
  `tokens.css`; a default takes its attribute off.
- **Tests**: `e2e/text-settings.spec.ts`.
