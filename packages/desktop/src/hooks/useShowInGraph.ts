import { useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'
import { GRAPH_NODE_DAY, GRAPH_NODE_OPTION, present } from '@aleph/shared'
import type { LocalFocus } from '../lib/graph-local.js'
import { isMuted } from '../lib/graph-switches.js'
import type { GraphShape } from '../lib/held-graph.js'
import { localDataService } from '../services/local-data-service.js'

interface ShowInGraphArgs {
  focusBlockId: string | null
  data: GraphShape | null
  graph: GraphShape | null
  localOnRef: MutableRefObject<boolean>
  focusOn: (next: LocalFocus) => void
  setShowUntagged: Dispatch<SetStateAction<boolean>>
  setShowDays: Dispatch<SetStateAction<boolean>>
  setShowOptions: Dispatch<SetStateAction<boolean>>
  applyFocusRef: MutableRefObject<((i: number) => void) | null>
}

/** "Show in graph": its node by slot, the switch hiding it turned on, the focus applied to the scene. */
export function useShowInGraph(args: ShowInGraphArgs): void {
  const { focusBlockId, data, graph, localOnRef, focusOn, setShowUntagged, setShowDays, setShowOptions, applyFocusRef } = args
  // "Show in graph" names its node by id, and the window holds the graph by
  // slot (EA14d, part 3): the main process says the node's slot, then the
  // focus applies to the scene the shape built. Applied again whenever the
  // graph changes, to the freshly built scene.
  const [focus, setFocus] = useState<{ shape: GraphShape; i: number } | null>(null)
  // "Show in graph" asks to see one block, so the switch hiding it turns on.
  // Once per focus while mounted: a rebuild re-applies the focus, and a
  // switch turned back off after that stays off.
  const revealedFocusRef = useRef<string | null>(null)
  useEffect(() => {
    if (!focusBlockId || !data) {
      setFocus(null)
      return
    }
    let current = true
    void localDataService.graphSlots([focusBlockId]).then((answer) => {
      if (!current) return
      const slot = answer.slots[0] ?? null
      const i = slot === null || slot >= data.indexOf.length ? -1 : present(data.indexOf[slot])
      // With the local graph's switch on, "Show in graph" moves its focus
      // to the row's node, once (EA14e); the focus shows whatever the
      // switches say.
      if (localOnRef.current) {
        setFocus(null)
        if (i < 0 || revealedFocusRef.current === focusBlockId) return
        revealedFocusRef.current = focusBlockId
        focusOn({ id: focusBlockId, slot: present(slot) })
        return
      }
      setFocus({ shape: data, i })
      if (i < 0 || revealedFocusRef.current === focusBlockId) return
      revealedFocusRef.current = focusBlockId
      if (isMuted(data, i)) setShowUntagged(true)
      if (data.kind[i] === GRAPH_NODE_DAY) setShowDays(true)
      if (data.kind[i] === GRAPH_NODE_OPTION) setShowOptions(true)
    })
    return () => {
      current = false
    }
  }, [focusBlockId, data, focusOn, localOnRef, setShowUntagged, setShowDays, setShowOptions])
  useEffect(() => {
    applyFocusRef.current?.(focus !== null && focus.shape === graph ? focus.i : -1)
  }, [focus, graph, applyFocusRef])
}
