// The rows of nodes named by id, each as a listing's entry at its own place:
// Network's public nodes (docs/plans/network-2-links.md, 2a step 5). One call
// reads them all, when the ids change and once writing pauses.

import { useEffect, useRef, useState } from 'react'
import type { ReferenceEntry } from '@aleph/shared'
import { useDataVersion, useTopicVersion } from '../contexts/DataVersion.js'
import { invoke } from '../lib/ipc.js'
import { keepUnchangedRows } from '../lib/keep-rows.js'
import { GRAPH_SETTLED_TOPIC } from '../services/data-version-bridge.js'

/** The entries of `ids`, in their order; a node in no place has none. An entry that didn't change keeps its object. */
export function useNodeEntries(ids: readonly string[]): ReferenceEntry[] {
  const settled = useTopicVersion(GRAPH_SETTLED_TOPIC)
  const { version } = useDataVersion()
  const [entries, setEntries] = useState<ReferenceEntry[]>([])
  const asked = ids.join(' ')
  const turn = useRef(0)
  useEffect(() => {
    const mine = ++turn.current
    if (asked === '') {
      setEntries([])
      return
    }
    void invoke<ReferenceEntry[]>('node_entries', { ids: asked.split(' ') }).then(
      (next) => {
        if (mine === turn.current) setEntries((prev) => keepUnchangedRows(prev, next))
      },
      (err: unknown) => {
        console.error('the nodes failed to read:', err)
      },
    )
  }, [asked, settled, version])
  return entries
}
