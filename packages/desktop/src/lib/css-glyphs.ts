import { FLUENT_ICONS } from '../assets/icons/fluent-icons.js'
import { present } from '@aleph/shared'

// The icons CSS draws itself (design-system D100), the second way an icon is
// drawn, beside `<Icon>`: a glyph in a pseudo-element or an element's own
// background, where an element can't go, as the globe a web link's pill
// shows until its site's icon arrives, the person's mark a reference to
// another person's node shows in its place, and the quote mark after a link
// to a clipping. Each is Fluent's drawing from the same set `Icon` draws, set
// on the root as an image, `--glyph-<name>`, for a mask painted in the text's
// colour.

// A filled drawing is `--glyph-<name>-filled`: a file chip's mark of its
// kind is solid (TASKS.md, Outliner, 2026-10-18).
const CSS_GLYPHS = [
  ['globe', 16, 'regular'],
  ['person_circle', 16, 'regular'],
  ['text_quote', 16, 'regular'],
  ['document', 16, 'filled'],
  ['document_pdf', 16, 'filled'],
  ['music_note_2', 16, 'filled'],
  ['play', 16, 'filled'],
] as const

export function installCssGlyphs(root: HTMLElement = document.documentElement): void {
  for (const [name, size, variant] of CSS_GLYPHS) {
    const drawings = present((FLUENT_ICONS[name] as Record<number, Partial<Record<'regular' | 'filled', readonly string[]>>>)[size])
    const paths = present(drawings[variant])
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${paths.map((d) => `<path d="${d}"/>`).join('')}</svg>`
    root.style.setProperty(`--glyph-${name}${variant === 'filled' ? '-filled' : ''}`, `url("data:image/svg+xml,${encodeURIComponent(svg)}")`)
  }
}
