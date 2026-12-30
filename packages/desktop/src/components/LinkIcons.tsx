import { useMemo } from 'react'
import { useLinkedNodeIcons } from '../contexts/NodeIconsContext.js'
import { linkIconCss } from '../lib/link-icons.js'

/** Every node's icon before its links and pills, as one stylesheet (`linkIconCss`). */
export function LinkIcons() {
  const icons = useLinkedNodeIcons()
  const css = useMemo(() => linkIconCss(icons), [icons])
  return <style data-link-icons="">{css}</style>
}
