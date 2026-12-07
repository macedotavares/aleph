import { useEffect, useMemo, useState } from 'react'
import type { GraphNames } from '../lib/graph-names.js'
import { isLocal } from '../lib/graph-runs.js'
import { hiddenBy, hidingSwitches, SWITCH_ORDER } from '../lib/graph-switches.js'
import type { GraphShape } from '../lib/held-graph.js'
import { localDataService } from '../services/local-data-service.js'
import { present } from '@aleph/shared'

interface GraphFindArgs {
  searchQuery: string
  data: GraphShape | null
  graph: GraphShape | null
  names: GraphNames
  showTags: boolean
  showOptions: boolean
  showUntagged: boolean
  showDays: boolean
}

/** Find a node: the matches the switches show, and those they hide. */
export function useGraphFind({ searchQuery, data, graph, names, showTags, showOptions, showUntagged, showDays }: GraphFindArgs) {
  // "Find a node" (EA14c): the main process finds the nodes by the one
  // search rule (services/graph-find.ts), asked again as the graph changes;
  // the window lights those the switches show, by slot, and keeps the last
  // answer's until the next lands. A hidden node would take the camera to
  // nothing.
  const [found, setFound] = useState<ReadonlySet<number>>(() => new Set())
  useEffect(() => {
    if (searchQuery.trim().length === 0) {
      setFound(new Set())
      return
    }
    let current = true
    void localDataService.findGraphNodes(searchQuery).then((answer) => {
      if (current) setFound(new Set(answer.slots))
    })
    return () => {
      current = false
    }
  }, [searchQuery, data])
  const searching = searchQuery.trim().length > 0
  // In a local graph, of its nodes: the walk took only what the switches show, and the focus.
  const searchMatches = useMemo<Set<number>>(() => {
    const out = new Set<number>()
    if (!searching || !graph) return out
    const v = { showTags, showOptions, showUntagged, showDays }
    for (const slot of found) {
      const i = slot < graph.indexOf.length ? present(graph.indexOf[slot]) : -1
      if (i >= 0 && (isLocal(graph) || !hiddenBy(graph, i, v))) out.add(i)
    }
    return out
  }, [found, searching, graph, showTags, showOptions, showUntagged, showDays])
  // What a search finds that the switches all hide, and which switches: the
  // card says so under the field, and the view stays off them (your Inbox,
  // 2026-11-15). A local graph's walk took only what the switches show.
  const searchHidden = useMemo<{ slots: number[]; switches: string[] } | null>(() => {
    if (!searching || !graph || isLocal(graph) || searchMatches.size > 0) return null
    const v = { showTags, showOptions, showUntagged, showDays }
    const slots: number[] = []
    const switches = new Set<string>()
    for (const slot of found) {
      const i = slot < graph.indexOf.length ? present(graph.indexOf[slot]) : -1
      if (i < 0) continue
      slots.push(slot)
      for (const s of hidingSwitches(graph, i, v)) switches.add(s)
    }
    return slots.length === 0 ? null : { slots, switches: SWITCH_ORDER.filter((s) => switches.has(s)) }
  }, [found, searching, graph, searchMatches, showTags, showOptions, showUntagged, showDays])
  // The one hidden match's name, read by slot as the focus's is.
  const [hiddenLabel, setHiddenLabel] = useState<string | null>(null)
  const hiddenSlot = searchHidden !== null && searchHidden.slots.length === 1 ? present(searchHidden.slots[0]) : null
  useEffect(() => {
    setHiddenLabel(null)
    if (hiddenSlot === null) return
    let current = true
    void names.want([hiddenSlot]).then(() => {
      if (current) setHiddenLabel(names.label(hiddenSlot) ?? null)
    })
    return () => {
      current = false
    }
  }, [hiddenSlot, names, data])
  return { searching, searchMatches, searchHidden, hiddenLabel }
}
