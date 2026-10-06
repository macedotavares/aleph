import { useLinkTintCss } from '../hooks/useLinkTintCss.js'

/** The stylesheet that gives each link to a tagged node its tag's colour (D52). */
export function LinkTints() {
  const css = useLinkTintCss()
  return <style data-link-tints="">{css}</style>
}
