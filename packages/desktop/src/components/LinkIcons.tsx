import { useMemo } from 'react'
import { useNodeIcons } from '../contexts/NodeIconsContext.js'
import { linkIconCss } from '../lib/link-icons.js'

/** Every node's icon before its links and pills, as one stylesheet (`linkIconCss`). */
export function LinkIcons() {
  const icons = useNodeIcons()
  const css = useMemo(() => linkIconCss(icons), [icons])
  return <style data-link-icons="">{css}</style>
}
