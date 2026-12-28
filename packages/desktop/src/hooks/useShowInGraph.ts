import { useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'
import { GRAPH_NODE_DAY, present } from '@aleph/shared'
import type { LocalFocus } from '../lib/graph-local.js'
import type { GraphLines } from '../lib/graph-lines.js'
import { fieldToTick, hiddenWithLines, isMuted, lineOffOf, lineSlotsOf } from '../lib/graph-switches.js'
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
  /** The line filter as it stands, and what lifts it for one node (backlog #2139). */
  lineFilter: { hidden: ReadonlySet<number>; off: ReadonlySet<string>; showProperties: boolean }
  lines: GraphLines
  setShowProperties: Dispatch<SetStateAction<boolean>>
  tickFields: (ids: readonly string[]) => void
  applyFocusRef: MutableRefObject<((i: number) => void) | null>
}

/** "Show in graph": its node by slot, the switch or the line filter hiding it lifted, the focus applied to the scene. */
export function useShowInGraph(args: ShowInGraphArgs): void {
  const { focusBlockId, data, graph, localOnRef, focusOn, setShowUntagged, setShowDays, applyFocusRef } = args
  const { lineFilter, lines, setShowProperties, tickFields } = args
  // Read when "Show in graph" lands, so a change of the filter asks for no new slot.
  const lineFilterRef = useRef(lineFilter)
  lineFilterRef.current = lineFilter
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
      // A node the line filter hides with its lines: Show properties on, and
      // the property on most of its lines ticked, enough for one to show.
      const filter = lineFilterRef.current
      if (hiddenWithLines(data, lineOffOf(data, filter.hidden))[i] !== 1) return
      if (!filter.showProperties) setShowProperties(true)
      const slots = lineSlotsOf(data, i)
      void lines.want(slots).then(() => {
        if (!current) return
        const id = fieldToTick(
          slots.map((slot) => lines.line(slot)),
          lineFilterRef.current.off,
        )
        if (id !== null) tickFields([id])
      })
    })
    return () => {
      current = false
    }
  }, [focusBlockId, data, focusOn, localOnRef, setShowUntagged, setShowDays, lines, setShowProperties, tickFields])
  useEffect(() => {
    applyFocusRef.current?.(focus !== null && focus.shape === graph ? focus.i : -1)
  }, [focus, graph, applyFocusRef])
}
