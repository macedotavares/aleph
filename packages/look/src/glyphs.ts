// The shapes the app's rows and the instance's page draw: the bullet glyphs, and
// three of Fluent's drawings the page needs. Data alone, so each side writes the
// markup its own way.
//
// The bullet glyphs, each drawn in a 16×16 box in `currentColor`, from the
// Figma sheet "Aleph node bullets" (node 2004:50). Custom SVG, like every
// outliner bullet, never an `Icon` (design-system D30).
//
// The field glyphs are Fluent UI's 12px Regular icons, moved into the box as
// the sheet places them (the offset on each path). Number and Free have no
// 12px Fluent icon, so each is drawn here at the same 1px weight, after
// Fluent's 16px one. Free is Fluent's shapes, a circle behind a square: a
// Free field holds anything a row holds, words, links, files, pictures
// (your word of 2026-11-17; it drew Text's T before, which said words only).

/** A name for each glyph a bullet draws: the app's `BulletGlyph` holds the same ones. */
export type GlyphName = 'dot' | 'diamond' | 'search' | 'tag' | 'formula' | 'field-free' | 'field-date' | 'field-boolean' | 'field-number'

/** One shape of a glyph. With `stroke`, it has no fill, a stroke in `currentColor` and round caps. */
export type Shape =
  | { el: 'path'; d: string; transform?: string; stroke?: boolean }
  | { el: 'circle'; cx: number; cy: number; r: number; stroke?: boolean }
  | { el: 'rect'; x: number; y: number; width: number; height: number; rx?: number; transform?: string; stroke?: boolean }

// calendar-ltr-12-regular: a Date field's, and a system field's (FD4), whose
// value is the block's own time.
const DATE_GLYPH: Shape = {
  el: 'path',
  transform: 'translate(2 2)',
  d: 'M3 5.5a.5.5 0 1 1 1 0a.5.5 0 0 1-1 0M3.5 7a.5.5 0 1 0 0 1a.5.5 0 0 0 0-1M5 5.5a.5.5 0 1 1 1 0a.5.5 0 0 1-1 0M5.5 7a.5.5 0 1 0 0 1a.5.5 0 0 0 0-1M7 5.5a.5.5 0 1 1 1 0a.5.5 0 0 1-1 0m-6-2A2.5 2.5 0 0 1 3.5 1h5A2.5 2.5 0 0 1 11 3.5v5A2.5 2.5 0 0 1 8.5 11h-5A2.5 2.5 0 0 1 1 8.5zM3.5 2a1.5 1.5 0 0 0-1.415 1h7.83A1.5 1.5 0 0 0 8.5 2zM10 4H2v4.5A1.5 1.5 0 0 0 3.5 10h5A1.5 1.5 0 0 0 10 8.5z',
}

export const GLYPHS: Record<GlyphName, readonly Shape[]> = {
  dot: [{ el: 'circle', cx: 8, cy: 8, r: 3 }],
  diamond: [{ el: 'rect', x: 8, y: 4, width: 5.657, height: 5.657, transform: 'rotate(45 8 4)' }],
  search: [{ el: 'path', d: 'M8 4a4 4 0 0 1 3.158 6.451l1.48 1.48a.5.5 0 0 1-.707.708l-1.48-1.48A4 4 0 1 1 8 4m0 1a3 3 0 1 0 0 6a3 3 0 0 0 0-6' }],
  tag: [
    {
      el: 'path',
      d: 'M10.071 4a2 2 0 0 1 2 2v2.121a2 2 0 0 1-.586 1.414L8.95 12.071a2 2 0 0 1-2.828 0L3.999 9.949a2 2 0 0 1 0-2.828l2.537-2.535A2 2 0 0 1 7.95 4zM7.851 5.005a1 1 0 0 0-.608.288L4.707 7.828a1 1 0 0 0 0 1.414l2.122 2.122.075.068a1 1 0 0 0 1.263 0l.076-.068 2.535-2.536a1 1 0 0 0 .293-.707V6a1 1 0 0 0-1-1H7.95zM9.25 6a.75.75 0 1 1 0 1.5a.75.75 0 0 1 0-1.5',
    },
  ],
  // math-formula-24-filled, scaled to 12/24 = .5: a formula row's f(x) (FX2,
  // D144). The `=` it replaced clashed with the `=` in the row's own text. The
  // 24px filled drawing's strokes are 2 units, so at .5 they come to the field
  // glyphs' 1 px; the 20px regular at .6 gave 0.6 px, sub-pixel beside them
  // (#1573, `e2e/formula-bullet-weight.spec.ts`).
  formula: [
    {
      el: 'path',
      transform: 'translate(2 2) scale(.5)',
      d: 'M12.19 4.14a1.5 1.5 0 0 0-2.4 1.13L9.7 7H12a1 1 0 1 1 0 2H9.62l-.39 8.85a3.5 3.5 0 0 1-5.8 2.48l-.09-.08a1 1 0 0 1 1.32-1.5l.09.07c.94.83 2.43.2 2.48-1.06L7.63 9H6a1 1 0 0 1 0-2h1.71l.08-1.82a3.5 3.5 0 0 1 5.6-2.64l.21.16a1 1 0 1 1-1.2 1.6zm.9 8.9a.5.5 0 0 1 .69.23l.8 1.73-3.29 3.3a1 1 0 0 0 1.42 1.4l2.78-2.78.78 1.66a2.5 2.5 0 0 0 3.86.86l.5-.42a1 1 0 1 0-1.27-1.54l-.5.42a.5.5 0 0 1-.78-.17L17 15.42l2.7-2.71a1 1 0 1 0-1.4-1.42l-2.2 2.2-.52-1.07a2.5 2.5 0 0 0-3.46-1.13l-.6.33a1 1 0 0 0 .96 1.76z',
    },
  ],
  // after shapes-16-regular: the circle's arc stops 1px short of the square
  'field-free': [
    { el: 'path', d: 'M9.24 6.5A3 3 0 1 0 6.5 9.24', stroke: true },
    { el: 'rect', x: 7.75, y: 7.75, width: 5, height: 5, rx: 1.25, stroke: true },
  ],
  // calendar-ltr-12-regular
  'field-date': [DATE_GLYPH],
  // checkmark-circle-12-regular
  'field-boolean': [
    {
      el: 'path',
      transform: 'translate(2 2)',
      d: 'M8.354 5.104a.5.5 0 1 0-.708-.708L5.5 6.543L4.354 5.396a.5.5 0 1 0-.708.708l1.5 1.5a.5.5 0 0 0 .708 0zM6 1a5 5 0 1 0 0 10A5 5 0 0 0 6 1M2 6a4 4 0 1 1 8 0a4 4 0 0 1-8 0',
    },
  ],
  // after number-symbol-16-regular
  'field-number': [{ el: 'path', d: 'M6.75 3.5L5 12.5M11 3.5l-1.75 9M4.25 6h8.25M3.5 10h8.25', stroke: true }],
}

/** The box the tag glyph is cropped to where it stands alone: its chip and the graph's tooltip. */
export const TAG_BOX = '2.75 3.25 10 10'

// Fluent's drawings, each one path in a box of its own size: `checkmark` 12,
// `globe` 16 and `chevron_right` 12. The app draws them with `Icon` from its
// generated set, and a test holds the two equal.
export const CHECK = 'M9.85 3.15c.2.2.2.5 0 .7l-4.5 4.5a.5.5 0 0 1-.7 0l-2-2a.5.5 0 1 1 .7-.7L5 7.29l4.15-4.14c.2-.2.5-.2.7 0'
export const GLOBE =
  'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12M8 3c.37 0 .88.36 1.31 1.32q.14.3.26.68H6.43q.12-.37.26-.68C7.12 3.36 7.63 3 8 3m-2.22.9q-.23.5-.4 1.1H4a5 5 0 0 1 2.04-1.6q-.14.24-.26.5M5.16 6a12 12 0 0 0 0 4H3.42a5 5 0 0 1 0-4zm.22 5a8 8 0 0 0 .66 1.6A5 5 0 0 1 4 11zm1.05 0h3.14a6 6 0 0 1-.26.68C8.88 12.64 8.37 13 8 13s-.88-.36-1.31-1.32a6 6 0 0 1-.26-.68m3.4-1H6.17a11 11 0 0 1 0-4h3.64a11 11 0 0 1 0 4m.79 1H12a5 5 0 0 1-2.04 1.6q.15-.24.26-.5.23-.5.4-1.1m1.96-1h-1.74a12 12 0 0 0 0-4h1.74a5 5 0 0 1 0 4M9.96 3.4c.81.35 1.52.9 2.04 1.6h-1.38a8 8 0 0 0-.66-1.6'
export const CHEVRON = 'M4.65 2.15a.5.5 0 0 0 0 .7L7.79 6 4.65 9.15a.5.5 0 1 0 .7.7l3.5-3.5a.5.5 0 0 0 0-.7l-3.5-3.5a.5.5 0 0 0-.7 0'
