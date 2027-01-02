import { useMemo } from 'react'
import { useLinkedNodeIcons } from '../contexts/NodeIconsContext.js'
import { linkIconCss } from '../lib/link-icons.js'
import { RemoteNames } from './RemoteNames.js'

/**
 * Every node's icon before its links and pills, as one stylesheet
 * (`linkIconCss`), and beside it the names other people's nodes draw over
 * their pills (`RemoteNames`), so both stand wherever links are drawn.
 */
export function LinkIcons() {
  const icons = useLinkedNodeIcons()
  const css = useMemo(() => linkIconCss(icons), [icons])
  return (
    <>
      <style data-link-icons="">{css}</style>
      <RemoteNames />
    </>
  )
}
