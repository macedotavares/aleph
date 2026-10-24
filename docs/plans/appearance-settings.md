# Appearance settings: chrome tint, accent, and the Settings pane

Plan for the TASKS.md Inbox item of 2026-10-01 (expanding "Allow the user to
choose a different subtle tint for the app's chrome", Styling), answered the
same day: the controls live in a new **Settings pane** (starting the App &
settings item, Appearance first); the tint is **one 2D pad**, hue across and
saturation up, Aleph fixing the lightness; the guardrails **pull the other
value to the nearest valid point**; **one choice covers both themes**, and
Reset returns to the Aleph default, with a revert to the pane-opening values
offered while the pane is open.

## What the user gets

- A Settings pane (Cmd+, or "Settings…" in the profile menu) with a section
  sidebar holding Appearance, with room for later sections. The theme switch
  (Match system / Light / Dark) moves here from the profile menu.
- **Chrome tint**: one 2D pad (hue × saturation). Aleph sets the lightness of
  every surface. The whole app re-tints live under the pad.
- **Accent**: the same pad, constrained. Guardrails keep the accent readable
  against the chosen tint: an out-of-range value on either side is pulled to
  the nearest valid point, and the pad shows its valid region.
- **Tag colours** stay twelve primitives with their recorded names and hues;
  their chroma compensates for a saturated chrome so chips, bullet tints and
  graph colourings keep standing out from the tinted neutrals. No user
  control.
- **Reset**: "Use defaults" restores the Aleph blue; "Revert" (enabled once
  something changed) restores what the pane opened with.

## How it works

### Tokens derive from four custom properties

`tokens.css` already derives most steps from `--surface` / `--ink` /
`--accent`. The remaining literal hexes of the chrome and accent families
become `oklch()` expressions over four new properties on `:root`:

- `--chrome-h` (default 282) and `--chrome-s` (a unitless multiplier,
  default 1): every chrome token keeps its measured lightness and takes
  chroma `calc(var(--chrome-s) * K)` with K its measured chroma, hue
  `var(--chrome-h)`. At the defaults this reproduces today's hexes within
  ΔEok ≤ 0.003 (sub-JND; the measured per-token hues spread 276–286 at
  C ≤ 0.03). Light `--surface` stays `#ffffff`: the ground carries the tint
  and cards stay paper (direction rule 3). Dark tokens scale their own
  measured chromas, so one choice drives both themes.
  *Revised 2026-10-04 (design-system D42), on Miguel's report that light
  mode stayed white:* the outline page is `--surface`, so rule 3 kept the
  page white. Saturation past the default now buys the light theme
  lightness: `--light-drop` (0.06 at the top) steps every light chrome
  token and the two faint inks down together, and `--surface` takes up
  to 0.03 of chroma. At the default nothing moves.
- `--accent-h` (default 272) and `--accent-c` (default 0.189, the light
  accent's chroma): the accent family keeps per-token L, hue
  `var(--accent-h)` (+6° in dark, preserving today's light/dark hue split),
  and chroma as a fixed fraction of `--accent-c` per step (hover 0.895,
  pressed 0.778, wash 0.093, wash-hover 0.146, edge 0.304; dark scales by
  0.75 on top). `--accent-on` stays literal: the lightness is fixed, so the
  text on the accent never flips.
- `--tag-c` gains compensation: `calc(base + 0.012 * max(0, var(--chrome-s) - 1))`,
  so tags rise a step in chroma as the neutrals gain some. Hues and names
  never move (they're written into the user's file).
- Status colours, scrim, shadows, glass stay as they are (glass already
  follows `--surface`).

Both dark blocks (explicit and `prefers-color-scheme`) change identically;
`tokens.test.ts` already enforces the same keys in both.

### Guardrails, computed in the renderer

`src/lib/appearance-color.ts`: OKLCH↔sRGB conversion, gamut ceiling per hue
at a fixed L, ΔEok. Rules:

1. The accent stays in the sRGB gamut at its fixed L: the pad's saturation
   axis maps to [0, gamutCeiling(h)].
2. The accent stays an accent: `--accent-c ≥ 0.05` (never grey), and ΔEok
   between the accent and the chrome tint projected to the accent's L stays
   ≥ a floor — a strongly saturated chrome near the accent's hue raises the
   accent's minimum chroma, and a saturated accent near the chrome's hue
   lowers the tint's saturation ceiling.
3. `clampPair(tint, accent, edited)` pulls the *other* value to the nearest
   valid point when an edit shrinks its range (the user's answer).

The exact floors are tuned against measured WCAG contrast in the unit tests,
which sweep the control space and assert the floors in both themes.

### Persistence and early apply

`AppearanceSettings` (`{ chromeHue, chromeSat, accentHue, accentSat }`,
normalized 0–1 saturations) + defaults + guard in `@aleph/shared`, like
`ThemePreference`. Stored in localStorage (`aleph.appearance`) — a per-user
convenience like the theme, never in the org file. `useAppearance` owns it;
`applyStoredAppearanceEarly()` runs in `main.tsx` beside the theme so the
window never paints blue for a frame.

### The pane

- `components/settings/SettingsPane.tsx`: a floating panel (no scrim — the
  app behind it *is* the preview), closed by Esc, click outside, or Cmd+,.
  Section list on the left (Appearance), content right.
- `components/settings/ColorPad.tsx`: one control used by both pickers.
  Canvas-painted hue × saturation field rendered at the token's lightness in
  the active theme, a round thumb, pointer drag and arrow keys, the accent
  pad dimming its invalid region. Changes apply live (set on
  `documentElement`) and persist debounced.
- The profile menu's three appearance radios become one "Settings…" item;
  the theme control re-renders in the pane as a `SegmentedControl`.

## Tests

- `appearance-color.test.ts`: conversions round-trip; the defaults reproduce
  today's hexes within tolerance; the guardrail sweep holds WCAG floors
  (accent on ground/surface ≥ 4.5:1, tag text on surface ≥ 4.5:1) across the
  whole control space, both themes.
- `tokens.test.ts` keeps passing (same keys in both dark blocks).
- `e2e/settings-appearance.spec.ts`: open the pane, move the tint, the
  ground's computed colour changes live; relaunch keeps it; Use defaults
  restores the stock blue; the accent pull-to-valid fires.

## Out of scope

Per-theme tint choices, user control of tag colours, exposing lightness, the
other Settings sections (the pane leaves room), and syncing the tint across
machines (localStorage only, like the theme).

## Revised 2026-10-01, same day, on Miguel's four points

1. The profile menu's Settings… item carries a gear (`settings`, added to
   the icon manifest), not the theme icon.
2. **The pane is a window, and closing never commits.** A click outside
   does nothing. Edits preview live and persist only on **Save**; Esc, the
   close button, or Cmd+, toggling the pane away all discard what was not
   saved (the unmount cleanup guarantees it on every path). Revert discards
   without closing; Use defaults stages the designed palette and still
   needs Save. The theme stays immediate — a discrete setting, applied as
   it was from the menu.
3. **Bigger, moveable, resizable**: 720×560 by default, dragged by its
   header (kept on screen), resized by the native corner grip
   (`resize: both`), with minimums that keep the controls usable.
4. **The pads no longer constrain each other.** The pull-the-other
   guardrail is gone. Instead the controls are mutually safe by
   construction: the inks keep their *designed* chroma whatever the tint
   (only their hue follows, tokens.css), which makes the accent's worst
   case — the tint's hue on its own — a constant; the accent pad's
   saturation axis is then a **safe strip per hue**, from a floor
   (max(0.05, ink separation ΔEok 0.03 in both themes ≈ 0.0766, conceded
   down to ceiling − 0.02 where the sRGB gamut is too tight — cyan hues)
   to the two-theme gamut ceiling. Every point of either pad is valid
   against every point of the other: no pulling, no dimmed region, nothing
   clamped. The cost, on record: a heavily saturated tint colours surfaces
   and rules while text keeps the designed tint at the new hue, and the
   accent strip is thin around hue 170.

## Five strips (2026-10-19, autopilot)

Your answers of 2026-10-09 and 2026-10-18 (TASKS.md, Styling): two hue
controls and a vividness each, and a depth for the chrome, five strips,
each bounded by the AA floors (4.5:1 for text on the accent, 3:1 for the
accent on the chrome); vividness drives chroma, lightness yielding where it
must; one setting for both themes, mapped into each; the depth sets how far
the light chrome sits from white at any vividness, white the default, and
in dark how deep the greys go. A near-grey chrome with a vivid accent stays
possible. Built by the autopilot, with screenshots of both themes for your
review.

**The settings.** `chromeSat` and `accentSat` keep their names and now mean
vividness; `chromeDepth` (0–1, 0 the default) joins them. A stored record
missing a key takes its default, so your saved red accent and greyer
chrome load as they are, the accent more vivid at the top of its strip.

**The chrome.** Vividness keeps its mapping (`--chrome-s`, 1 at the
default, 4 at the top). The depth replaces D42's coupling: `--light-drop`
is `depth × 0.075`, every light chrome token and the two faint inks giving
it up together, as before; the light surface takes `depth × --chrome-s ×
0.0075` of chroma, white at depth 0 whatever the vividness. In dark,
`--dark-drop` is `depth × 0.05`: the chrome's greys go deeper toward black,
the inks staying where they are. 0.075 is the most the light ramp gives
before the muted ink on a pressed row falls under 4.5:1.

**The accent.** Its chroma runs from the floor (unchanged, an accent stays
an accent) to a ceiling that is now the most chroma the hue reaches at any
lightness the floors allow, in both themes (the dark one 0.749 of the light
one's, at +6°, as designed). Its lightness stays the designed one (0.475,
0.7008) until that chroma doesn't fit there, and then moves to the nearest
lightness where it does: `--accent-l` and `--accent-l-dark`, the hover and
pressed steps keeping their offsets. The floors bound the lightness against
the chrome at its least favourable depth, so every point of each strip is
valid against every point of the others, as the pads were: in light, white
text on the accent at 4.5:1 and the accent at 3:1 on the deepest pressed
row; in dark, the near-black text at 4.5:1 and the accent at 3:1 on the
lightest pressed row. Links are text in the hover step, so it holds 4.5:1
on the pages too. The label on the accent never needs to flip. The
default lands where it is today (L 0.475, C 0.189 at 272°).

**The strips.** `ColorStrip` (`.color-strip`), one 1D control in place of
the pad: a rounded bar painted on a canvas with the colours its values
give, a round thumb in the colour at the value, pointer drag and the arrow
keys (Shift for a bigger step), Home and End. Each is a `SettingsRow`, the
label on the left, the strip on the right: Chrome hue, Chrome vividness,
Chrome depth, Accent hue, Accent vividness. The hue strips show the hues at
the colour's own vividness (the chrome's at a readable lightness, with a
floor of chroma so the hues still read at grey); the depth strip shows the
ground from white to its deepest, in the theme on screen. Save, Revert and
Use defaults stay the group's (Save went 2026-10-24, below).

**States and motion.** Rest; hover (the pointer); focused (`--focus-ring`);
dragging (the thumb under the pointer, the app re-tinting live); nothing
disabled. The thumb follows the pointer and the keys with no tween, as the
pad's did: direct manipulation.

**Tests.** `appearance-color.test.ts`: the default reproduces the designed
palette; across hues, vividness, depth and chrome vividness, the text on
the accent holds 4.5:1 and the accent 3:1 on every chrome surface it sits
on, in both themes; ink and muted ink hold 4.5:1 on the chrome at every
depth; the ceiling sits above the floor; a stored record without a depth
loads. `SettingsPane.test.tsx` drives a strip from the keyboard;
`e2e/settings-appearance.spec.ts` drives the pixels.

## Kept at once (2026-10-24, autopilot)

From your Inbox: "Settings › Appearance keeps a colour as soon as you
change it: no Save, only Revert and Use default." The colours now apply
and stay, as the theme and the text settings do, and point 2 of the
2026-10-01 revision gives way: the pane is still a window, a click outside
still does nothing, and closing it keeps what it shows.

- **When a change is kept.** A strip keeps its change as its press or drag
  lets go (`ColorStrip`'s `onCommit`, on `lostpointercapture`, which a
  pointer up, a cancel and a lost capture all fire) and at each key step.
  A drag writes the workspace's settings once, at its end, and a quit just
  after a press finds the change already sent. The pane closing mid-drag
  keeps what the drag reached. Until a drag is kept, another window's
  change leaves this window's screen to it, as a draft did.
- **Revert** takes the colours back to what they were when the pane
  opened, kept at once, and is enabled once they differ. **Use defaults**
  puts back the designed palette, kept at once. Save is gone.
- **States and motion.** The strips' are unchanged (Five strips). Revert
  is disabled until the colours differ from the pane's opening ones, Use
  defaults at the defaults; neither moves.
- **Tests.** `SettingsPane.test.tsx`: a key step applied and kept, kept
  through the pane going, Revert and Use defaults kept, another window's
  change drawn, no Save. `e2e/settings-appearance.spec.ts`: a press kept
  through a relaunch with the pane still open, Revert, Use defaults
  through a relaunch.
