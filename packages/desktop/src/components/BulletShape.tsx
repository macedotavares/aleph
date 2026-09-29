import type { ReactElement } from 'react'
import type { BulletGlyph } from '../lib/bullet-glyph.js'

// The bullet glyphs, each drawn in a 16×16 box in `currentColor`, from the
// Figma sheet "Aleph node bullets" (node 2004:50). Custom SVG, like every
// outliner bullet, never an `Icon` (design-system D30).
//
// The field glyphs are Fluent UI's 12px Regular icons, moved into the box as
// the sheet places them (the offset on each path). Number and image have no
// 12px Fluent icon, so they are drawn here at the same 1px weight, after
// Fluent's 16px ones; file is Fluent's paperclip.
const GLYPHS: Record<BulletGlyph, ReactElement> = {
  dot: <circle cx="8" cy="8" r="3" />,
  diamond: <rect x="8" y="4" width="5.657" height="5.657" transform="rotate(45 8 4)" />,
  search: <path d="M8 4a4 4 0 0 1 3.158 6.451l1.48 1.48a.5.5 0 0 1-.707.708l-1.48-1.48A4 4 0 1 1 8 4m0 1a3 3 0 1 0 0 6a3 3 0 0 0 0-6" />,
  tag: <path d="M10.071 4a2 2 0 0 1 2 2v2.121a2 2 0 0 1-.586 1.414L8.95 12.071a2 2 0 0 1-2.828 0L3.999 9.949a2 2 0 0 1 0-2.828l2.537-2.535A2 2 0 0 1 7.95 4zM7.851 5.005a1 1 0 0 0-.608.288L4.707 7.828a1 1 0 0 0 0 1.414l2.122 2.122.075.068a1 1 0 0 0 1.263 0l.076-.068 2.535-2.536a1 1 0 0 0 .293-.707V6a1 1 0 0 0-1-1H7.95zM9.25 6a.75.75 0 1 1 0 1.5a.75.75 0 0 1 0-1.5" />,
  // text-t-12-regular
  'field-text': <path transform="translate(3 2)" d="M2 2.5a.5.5 0 0 1 .5-.5h6a.5.5 0 0 1 .5.5V4a.5.5 0 0 1-1 0V3H6v6h.5a.5.5 0 0 1 0 1h-2a.5.5 0 0 1 0-1H5V3H3v1a.5.5 0 0 1-1 0z" />,
  // calendar-ltr-12-regular
  'field-date': <path transform="translate(2 2)" d="M3 5.5a.5.5 0 1 1 1 0a.5.5 0 0 1-1 0M3.5 7a.5.5 0 1 0 0 1a.5.5 0 0 0 0-1M5 5.5a.5.5 0 1 1 1 0a.5.5 0 0 1-1 0M5.5 7a.5.5 0 1 0 0 1a.5.5 0 0 0 0-1M7 5.5a.5.5 0 1 1 1 0a.5.5 0 0 1-1 0m-6-2A2.5 2.5 0 0 1 3.5 1h5A2.5 2.5 0 0 1 11 3.5v5A2.5 2.5 0 0 1 8.5 11h-5A2.5 2.5 0 0 1 1 8.5zM3.5 2a1.5 1.5 0 0 0-1.415 1h7.83A1.5 1.5 0 0 0 8.5 2zM10 4H2v4.5A1.5 1.5 0 0 0 3.5 10h5A1.5 1.5 0 0 0 10 8.5z" />,
  // link-square-12-regular
  'field-url': <path transform="translate(2 2)" d="M1 3a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2V7a1 1 0 0 0 1-1V3a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v3a1 1 0 0 0 1 1v1a2 2 0 0 1-2-2zm3 6a2 2 0 0 0 2 2h3a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2v1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1V4a2 2 0 0 0-2 2z" />,
  // location-12-regular
  'field-location': <path transform="translate(2 2.5)" d="M6 .5A4.5 4.5 0 0 1 10.5 5c0 1.863-1.42 3.815-4.2 5.9a.5.5 0 0 1-.6 0C2.92 8.815 1.5 6.863 1.5 5A4.5 4.5 0 0 1 6 .5m0 1A3.5 3.5 0 0 0 2.5 5c0 1.355 1.059 2.918 3.224 4.653L6 9.871l.276-.218C8.441 7.918 9.5 6.355 9.5 5A3.5 3.5 0 0 0 6 1.5M6 4a1 1 0 1 1 0 2a1 1 0 0 1 0-2" />,
  // checkmark-circle-12-regular
  'field-boolean': <path transform="translate(2 2)" d="M8.354 5.104a.5.5 0 1 0-.708-.708L5.5 6.543L4.354 5.396a.5.5 0 1 0-.708.708l1.5 1.5a.5.5 0 0 0 .708 0zM6 1a5 5 0 1 0 0 10A5 5 0 0 0 6 1M2 6a4 4 0 1 1 8 0a4 4 0 0 1-8 0" />,
  // after number-symbol-16-regular
  'field-number': <path fill="none" stroke="currentColor" strokeLinecap="round" d="M6.75 3.5L5 12.5M11 3.5l-1.75 9M4.25 6h8.25M3.5 10h8.25" />,
  // after image-16-regular
  'field-image': (
    <>
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3.5" y="3.5" width="9" height="9" rx="2" />
        <path d="M4.086 11.914L7.293 8.707Q8 8 8.707 8.707L11.914 11.914" />
      </g>
      <circle cx="10" cy="6" r="0.85" />
    </>
  ),
  // attach-12-regular
  'field-file': <path transform="translate(2 2)" d="M9.01 2.582a2.014 2.014 0 0 0-2.83-.01L2.85 5.844a.5.5 0 0 1-.707-.004a.497.497 0 0 1 .005-.705l3.329-3.271a3.017 3.017 0 0 1 4.24.013a2.987 2.987 0 0 1 0 4.237l-4.332 4.314a1.966 1.966 0 0 1-2.772 0a1.947 1.947 0 0 1 0-2.761l4.04-4.023a.5.5 0 0 1 .706 0a.497.497 0 0 1 0 .704L3.32 8.371a.954.954 0 0 0 0 1.353a.963.963 0 0 0 1.36 0L9.01 5.41a1.994 1.994 0 0 0 0-2.828" />,
}

/**
 * A bullet's glyph, and behind it, when the row hides content, the disc
 * that says so.
 */
export function BulletShape({ glyph, halo }: { glyph: BulletGlyph; halo: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      {halo && <circle className="outline-item-bullet-halo" cx="8" cy="8" r="8" />}
      {GLYPHS[glyph]}
    </svg>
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
