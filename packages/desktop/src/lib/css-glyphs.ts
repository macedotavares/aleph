import { FLUENT_ICONS } from '../assets/icons/fluent-icons.js'

// The icons CSS draws itself (design-system D100), the second way an icon is
// drawn, beside `<Icon>`: a glyph in a pseudo-element, where an element
// can't go, as the mark after a web link inside a row's editor, whose every
// element is text the row saves, and the quote mark after a link to a
// clipping. Each is Fluent's drawing from the same set
// `Icon` draws, set on the root as an image, `--glyph-<name>`, for a mask
// painted in the text's colour.

const CSS_GLYPHS = [['open', 12], ['text_quote', 16]] as const

export function installCssGlyphs(root: HTMLElement = document.documentElement): void {
  for (const [name, size] of CSS_GLYPHS) {
    const paths: readonly string[] = (FLUENT_ICONS[name] as Record<number, { regular: readonly string[] }>)[size]!.regular
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${paths.map((d) => `<path d="${d}"/>`).join('')}</svg>`
    root.style.setProperty(`--glyph-${name}`, `url("data:image/svg+xml,${encodeURIComponent(svg)}")`)
  }
}
