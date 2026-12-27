import { useMemo } from 'react'
import { useRemoteHeads } from '../hooks/useRemoteNode.js'
import { nameRules } from '../lib/remote-names.js'

/**
 * The current name of each other person's node a row shows, drawn over the
 * pills of its reference as one stylesheet (`nameRules`, D30), written again
 * when a head in the window's store changes.
 */
export function RemoteNames() {
  const heads = useRemoteHeads()
  const css = useMemo(() => nameRules(heads), [heads])
  return <style data-remote-names="">{css}</style>
}
