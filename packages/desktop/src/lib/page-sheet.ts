// The page's rules as one constructed sheet, for a closed shadow root that
// shows an inert picture of something leaving: an overlay (D29,
// `lib/overlay-motion.ts`) or a row (`lib/row-leave.ts`). Inside the root a
// picture computes the styles it had in the page, and no lookup reaches it.

let cached: { sources: CSSStyleSheet[]; sheet: CSSStyleSheet } | null = null

/** The page's rules, copied once, and again only when the sheets change
 *  (the dev server's hot reload). */
export function pageSheet(): CSSStyleSheet {
  const sources = [...document.styleSheets]
  const hit = cached
  if (hit !== null && sources.length === hit.sources.length && sources.every((s, i) => s === hit.sources[i])) {
    return hit.sheet
  }
  let text = ''
  for (const source of sources) {
    try {
      for (const rule of source.cssRules) text += rule.cssText + '\n'
    } catch {
      // why: a sheet from another origin can't be read; the app has none.
    }
  }
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(text)
  cached = { sources, sheet }
  return sheet
}
