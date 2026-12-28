import { useEffect, useMemo } from 'react'
import { useReadingOn, useRemoteHeads } from '../hooks/useRemoteNode.js'
import { useSharedTitles } from '../hooks/usePastedLink.js'
import { nameRules, sharedNameRules } from '../lib/remote-names.js'

/**
 * The current name of each other person's node a row shows, drawn over the
 * pills of its reference as one stylesheet (`nameRules`, D30), written again
 * when a head in the window's store changes. While reading is on, the root
 * takes the class `remote-on`, by which those names and the person's mark
 * before a reference's pill apply (docs/plans/n5-remote-nodes.md, 4.6).
 */
export function RemoteNames() {
  const heads = useRemoteHeads()
  const reading = useReadingOn()
  const nodes = useSharedTitles()
  const css = useMemo(() => [nameRules(heads), sharedNameRules(nodes)].filter((rules) => rules !== '').join('\n'), [heads, nodes])
  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('remote-on', reading)
    return () => {
      root.classList.remove('remote-on')
    }
  }, [reading])
  return <style data-remote-names="">{css}</style>
}
