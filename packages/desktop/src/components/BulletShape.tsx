import type { ReactElement } from 'react'
import { GLYPHS, TAG_BOX, type Shape } from '@aleph/look/glyphs'
import type { BulletGlyph } from '../lib/bullet-glyph.js'

// The shapes are `@aleph/look`'s, shared with the instance's page. Here they
// become elements.

const STROKE = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round' } as const

function shapeElement(shape: Shape, ink: typeof STROKE | undefined): ReactElement {
  switch (shape.el) {
    case 'path':
      return <path key={shape.d} {...ink} transform={shape.transform} d={shape.d} />
    case 'circle':
      return <circle key={shape.el} {...ink} cx={shape.cx} cy={shape.cy} r={shape.r} />
    case 'rect':
      return <rect key={shape.el} x={shape.x} y={shape.y} width={shape.width} height={shape.height} rx={shape.rx} transform={shape.transform} {...ink} />
  }
}

/** A glyph's elements. Several stroked shapes share one group that carries their stroke. */
function drawn(shapes: readonly Shape[]): ReactElement | ReactElement[] {
  if (shapes.length > 1 && shapes.every((s) => s.stroke)) return <g {...STROKE}>{shapes.map((s) => shapeElement(s, undefined))}</g>
  return shapes.map((s) => shapeElement(s, s.stroke ? STROKE : undefined))
}

/**
 * A bullet's glyph, and behind it, when the row hides content, the disc
 * that says so. The disc is an element of its own, since an SVG circle takes
 * no gradient: a row with several tags fills it with `haloFill`, the
 * conic gradient through their colours (`haloGradient`); otherwise it is the
 * glyph's colour (`outline.css`, packages/look). A row with content to hide keeps the disc
 * mounted (`halo`) and draws it while folded (`haloShown`), so it fades in
 * and out as the row folds and opens (motion rule 2's bullet exception).
 */
export function BulletShape({ glyph, halo, haloShown, haloFill }: { glyph: BulletGlyph; halo: boolean; haloShown: boolean; haloFill?: string | null | undefined }) {
  return (
    <>
      {halo && <span className={haloShown ? 'outline-item-bullet-halo is-shown' : 'outline-item-bullet-halo'} style={haloFill ? { background: haloFill } : undefined} />}
      <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        {drawn(GLYPHS[glyph])}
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
      viewBox={TAG_BOX}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {drawn(GLYPHS.tag)}
    </svg>
  )
}
