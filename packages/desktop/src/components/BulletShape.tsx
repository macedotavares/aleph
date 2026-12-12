import type { ReactElement } from 'react'
import type { BulletGlyph } from '../lib/bullet-glyph.js'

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
// calendar-ltr-12-regular: a Date field's, and a system field's (FD4), whose
// value is the block's own time.
const DATE_GLYPH = <path transform="translate(2 2)" d="M3 5.5a.5.5 0 1 1 1 0a.5.5 0 0 1-1 0M3.5 7a.5.5 0 1 0 0 1a.5.5 0 0 0 0-1M5 5.5a.5.5 0 1 1 1 0a.5.5 0 0 1-1 0M5.5 7a.5.5 0 1 0 0 1a.5.5 0 0 0 0-1M7 5.5a.5.5 0 1 1 1 0a.5.5 0 0 1-1 0m-6-2A2.5 2.5 0 0 1 3.5 1h5A2.5 2.5 0 0 1 11 3.5v5A2.5 2.5 0 0 1 8.5 11h-5A2.5 2.5 0 0 1 1 8.5zM3.5 2a1.5 1.5 0 0 0-1.415 1h7.83A1.5 1.5 0 0 0 8.5 2zM10 4H2v4.5A1.5 1.5 0 0 0 3.5 10h5A1.5 1.5 0 0 0 10 8.5z" />

const GLYPHS: Record<BulletGlyph, ReactElement> = {
  dot: <circle cx="8" cy="8" r="3" />,
  diamond: <rect x="8" y="4" width="5.657" height="5.657" transform="rotate(45 8 4)" />,
  search: <path d="M8 4a4 4 0 0 1 3.158 6.451l1.48 1.48a.5.5 0 0 1-.707.708l-1.48-1.48A4 4 0 1 1 8 4m0 1a3 3 0 1 0 0 6a3 3 0 0 0 0-6" />,
  tag: <path d="M10.071 4a2 2 0 0 1 2 2v2.121a2 2 0 0 1-.586 1.414L8.95 12.071a2 2 0 0 1-2.828 0L3.999 9.949a2 2 0 0 1 0-2.828l2.537-2.535A2 2 0 0 1 7.95 4zM7.851 5.005a1 1 0 0 0-.608.288L4.707 7.828a1 1 0 0 0 0 1.414l2.122 2.122.075.068a1 1 0 0 0 1.263 0l.076-.068 2.535-2.536a1 1 0 0 0 .293-.707V6a1 1 0 0 0-1-1H7.95zM9.25 6a.75.75 0 1 1 0 1.5a.75.75 0 0 1 0-1.5" />,
  // math-formula-20-regular, scaled to 12/20: a formula row's f(x) (FX2,
  // D144). The `=` it replaced clashed with the `=` in the row's own text. The
  // 20px drawing at .6 about the box's middle is a 12px glyph placed as the
  // field glyphs are, its ink inside the halo's disc, its strokes heavier than
  // the 16px drawing's at .7.
  formula: <path transform="translate(2 2) scale(.6)" d="M9.68 3.09q-.26-.06-.7 0-.76.14-1.12.68-.39.57-.46 1.45c0 .2-.04.87-.09 1.78H9.5a.5.5 0 0 1 0 1H7.26c-.13 2.25-.3 5.15-.36 5.94v.07c-.05.57-.11 1.25-.31 1.88-.21.67-.6 1.3-1.33 1.74-1.02.63-2.13.34-2.98-.08a.5.5 0 1 1 .44-.9c.75.38 1.44.49 2.02.13v-.01c.47-.27.73-.68.9-1.18.16-.52.2-1.1.26-1.7v-.03c.06-.8.23-3.64.36-5.86H4.5a.5.5 0 1 1 0-1h1.81l.1-1.84c.05-.7.24-1.4.63-1.96.4-.57 1-.97 1.78-1.1q.59-.08 1.05.01.47.1.89.36a.5.5 0 0 1-.52.86q-.32-.19-.56-.24m7.17 6.06c.2.2.2.5 0 .7l-3.22 3.22 1.4 2.47.04.07q.09.18.15.25.07.12.25.22c.21.03.28-.01.3-.03l.13-.13.1-.14.1-.13a.5.5 0 0 1 .8.6l-.06.08c-.11.16-.28.39-.5.54q-.46.32-1.14.17l-.12-.04q-.43-.21-.67-.56-.12-.16-.2-.33l-.05-.08-.19-.32-1.07-1.9-3.05 3.04a.5.5 0 0 1-.7-.7l3.24-3.25-1.47-2.57a1 1 0 0 0-.32-.32q-.09-.03-.21.04-.18.12-.39.4a.5.5 0 1 1-.8-.6c.16-.2.38-.47.66-.65a1.2 1.2 0 0 1 1.16-.1c.3.16.53.4.7.63q.26.36.42.68l.99 1.76 3.02-3.02c.2-.2.5-.2.7 0" />,
  // after shapes-16-regular: the circle's arc stops 1px short of the square
  'field-free': (
    <g fill="none" stroke="currentColor" strokeLinecap="round">
      <path d="M9.24 6.5A3 3 0 1 0 6.5 9.24" />
      <rect x="7.75" y="7.75" width="5" height="5" rx="1.25" />
    </g>
  ),
  // calendar-ltr-12-regular
  'field-date': DATE_GLYPH,
  // checkmark-circle-12-regular
  'field-boolean': <path transform="translate(2 2)" d="M8.354 5.104a.5.5 0 1 0-.708-.708L5.5 6.543L4.354 5.396a.5.5 0 1 0-.708.708l1.5 1.5a.5.5 0 0 0 .708 0zM6 1a5 5 0 1 0 0 10A5 5 0 0 0 6 1M2 6a4 4 0 1 1 8 0a4 4 0 0 1-8 0" />,
  // after number-symbol-16-regular
  'field-number': <path fill="none" stroke="currentColor" strokeLinecap="round" d="M6.75 3.5L5 12.5M11 3.5l-1.75 9M4.25 6h8.25M3.5 10h8.25" />,
}

/**
 * A bullet's glyph, and behind it, when the row hides content, the disc
 * that says so. The disc is an element of its own, since an SVG circle takes
 * no gradient: a row with several tags fills it with `haloFill`, the
 * conic gradient through their colours (`haloGradient`); otherwise it is the
 * glyph's colour (`outliner.css`). A row with content to hide keeps the disc
 * mounted (`halo`) and draws it while folded (`haloShown`), so it fades in
 * and out as the row folds and opens (motion rule 2's bullet exception).
 */
export function BulletShape({ glyph, halo, haloShown, haloFill }: { glyph: BulletGlyph; halo: boolean; haloShown: boolean; haloFill?: string | null | undefined }) {
  return (
    <>
      {halo && <span className={haloShown ? 'outline-item-bullet-halo is-shown' : 'outline-item-bullet-halo'} style={haloFill ? { background: haloFill } : undefined} />}
      <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        {GLYPHS[glyph]}
      </svg>
    </>
  )
}

/**
 * The tag glyph alone, cropped to its shape, for the places a tag is named:
 * its chip and the graph's tooltip. The chip and a tag's bullet draw the same
 * tag. Sized by the surrounding font-size, like `Icon`.
 */
export function TagIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width="1em"
      height="1em"
      viewBox="2.75 3.25 10 10"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {GLYPHS.tag}
    </svg>
  )
}
