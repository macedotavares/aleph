# Serif titles

Titles in Source Serif 4 over an outline in Geist, on the Mac and the
phone, and Settings › Appearance without its choice of face
(design-system D141).

**Status: built 2026-11-23 in a cloud session, merged into main the same
day.** On the Mac the desktop's unit tests pass, and so do the e2e specs
below with the specs beside a title (`today-marker`, `hoisted-web-link`,
`calendar-title-menu`, `continuous-calendar`). Two specs were corrected
there: `serif-titles` measures today's day heading, since the first one in
the stream sits above the window, and `today-marker` reads its drop at the
cut the title draws. The phone's change was built the same day: its 57
tests pass in the simulator, a page's and a day's title draw in Aleph Title
in both themes, and a tag chip on a title's line sits 0.67pt above its
capitals' middle, inside 0.75. Installed on the iPhone.

## Your answers

From the Typography session of 2026-11-22/23, with the comparisons it drew:

- **The face and its setting**: Source Serif 4 at 600, 29px, its optical
  size pinned at 18 (`font-optical-sizing: none; font-variation-settings:
  'opsz' 18`), against today's Geist 600 at 26px: "I'm more inclined
  towards 600/29".
- **Where**: the page title, a day's page's title, the hoisted title, "but
  also day headings in the continuous calendar (with whatever adjustments
  are needed to ensure the same coherence we just discussed)": the day
  headings' weight and optical size chosen by measuring ink and x-height
  against today's Geist heading, not by eye.
- **Settings**: "I'm removing those type combo options from the settings
  indefinitely. Our default typography only." The Font control (Default,
  Serif, Mono) goes, with `--font-serif` and its per-face tokens. The text
  size and the page width stay: the answer named the face combinations, and
  the row offered for the other two was not added.
- **Apps**: both.

## What was measured

In Chromium (Playwright's, on Linux, at 2×), the darkness each setting puts
down against the same words in today's Geist, and each face's x-height from
its outlines (fontTools, at the instance):

| Setting | Ink against Geist | x-height |
|---|---|---|
| Title: Geist 600 · 26px (before) | 100% | 13.9px |
| Title: Source Serif 600 · 29px, opsz 18 | 98% | 14.0px |
| Day heading: Geist 600 · 19px (before) | 100% | 10.1px |
| Source Serif 600 · 21px, opsz 18 | 96% | 10.2px |
| Source Serif 600 · 21px, opsz 16 (**chosen**) | 99% | 10.3px |
| Source Serif 600 · 21px, opsz 14 | 102% | 10.4px |
| Source Serif 650 · 21px, opsz 16 | 110% | 10.3px |
| Source Serif 600 · 21px, auto (opsz 21) | 93% | 10.0px |

The day heading at 600, 21px (19 × 29/26) and opsz 16 stands to its Geist
as the title stands to its own: a hair under the ink, a hair over the
x-height. The other session measured the title at 102% on another string;
the string and the platform move it by a few points, never past a tenth.

The face's own tokens, from its vertical metrics and checked in Chromium:
a glyph box of 1.371em (1.38 in Chromium on Linux, where Geist reads 1.31
against the 1.3 measured on the Mac), a descent of 0.335em (0.34), and an
optical drop of 0.045em at opsz 18 (a quarter of its cap height, 664,
less its x-height, 484). Checked in Chromium on the Mac, 2026-11-23: a
glyph box of 1.37em, a descent of 0.333em and a drop of 0.04496em at opsz
18. The Today marker beside the date title sits 0.75px below the digits'
middle, 0.56px above the drop, inside the 0.75px the alignment rule allows.

## The design

- **Desktop** (`tokens.css`, `outliner.css`): `--font-title` names the face;
  `--font-title-scale` (29/26) makes `--type-title-size` 29px and the new
  `--type-day-heading-size` 21px, both from the base, so the text size
  setting moves them; `--font-title-opsz` (18) and `--font-heading-opsz`
  (16) pin the optical sizes. One rule sets `.hoist-title`, `.section-title`
  and `.day-heading-label` in the face and gives what runs inside a title
  its glyph box and descent (`--font-title-box`, `--font-title-descent`); the
  Today marker beside a title drops by `--font-title-optical-drop`. The
  title's line is 40px (was 36): what reads the title's line (the hoisted
  task box, the View button, the marker) reads the tokens and follows.
- **The face**: `@fontsource-variable/source-serif-4` 5.3.1, its `opsz`
  files (upright and italic), loaded in `main.tsx` before the first render;
  the OFL in `licenses/source-serif-4-OFL-1.1.txt`. Latin is 120KB, loaded
  only where a title is drawn.
- **Settings**: the Font row, its palette actions (`Font: Serif` and the
  rest) and `data-text-face` go; `TextSettings` keeps the size and the
  width. A record or a device's document that still holds `face` reads
  without it, and the next write leaves it out.
- **Phone** (`Theme.swift`, `DayPage.swift`, `NodePage.swift`): a page's
  and a day's title in `Face.title(.title2)`, the title2 size × 29/26, from
  `Fonts/AlephTitle-SemiBold.ttf` and its italic: Adobe's variable fonts
  (the `source-serif` npm package, 4.5.1) cut at 600 and opsz 18 by
  `scripts/title-font.py`. A cut font is a Modified Version under the OFL,
  which reserves "Source", so it is named Aleph Title. The navigation bar's
  titles are chrome and stay Geist. The phone has no continuous Calendar.

## States and motion

None new. A title is still text in its place; the hoist's morph (the row's
text growing into the title) now changes face as it starts, as it changed
size before, and a title drawn before the face loads shows in the fallback
serif for a frame at most (the face is bundled and loaded before the first
render, as Geist is).

## Tests

- `e2e/serif-titles.spec.ts` (new): each title's face, size, weight and
  pinned optical size, the face loaded, the rows still Geist, the ink of the
  date title within a tenth of Geist's in both themes and the day heading's
  in light, and Settings › Appearance without Font.
- `e2e/text-settings.spec.ts`, `segmented-control.spec.ts`,
  `command-palette.spec.ts`, `selection-toolbar.spec.ts`: off the face.
  `today-marker.spec.ts` holds the marker on the new title as it stands.
- Unit: `workspace.test.ts` and `workspace-leaves.test.ts` (shared), a record
  with the face read without it; `workspace-settings.test.ts`,
  `writer-role.test.ts`, `SettingsPane.test.tsx`; `type-tokens.test.ts`
  holds the new tokens to the base.
