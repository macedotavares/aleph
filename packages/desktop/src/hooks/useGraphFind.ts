import { useEffect, useMemo, useState } from 'react'
import type { GraphLines } from '../lib/graph-lines.js'
import type { GraphNames } from '../lib/graph-names.js'
import { isLocal } from '../lib/graph-runs.js'
import { hiddenBy, hiddenWithLines, hidingSwitches, lineOffOf, lineSlotsOf, SWITCH_ORDER } from '../lib/graph-switches.js'
import type { GraphShape } from '../lib/held-graph.js'
import { localDataService } from '../services/local-data-service.js'
import { present } from '@aleph/shared'

interface GraphFindArgs {
  searchQuery: string
  data: GraphShape | null
  graph: GraphShape | null
  names: GraphNames
  showTags: boolean
  showUntagged: boolean
  showDays: boolean
  /** Show properties, and the lines the card leaves out, by slot. */
  showProperties: boolean
  hiddenLines: ReadonlySet<number>
  /** The lines, which say a hidden node's properties, and the properties unticked. */
  lines: GraphLines
  off: ReadonlySet<string>
}

/** What a search finds that is hidden: the slots, the switches that hide them, and the properties unticked that do (null while read). */
export interface SearchHidden {
  slots: number[]
  switches: string[]
  unticked: string[] | null
}

/** Find a node: the matches the switches and the line filter show, and those they hide. */
export function useGraphFind(args: GraphFindArgs) {
  const { searchQuery, data, graph, names, showTags, showUntagged, showDays, showProperties, hiddenLines, lines, off } = args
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
  // On the map, the nodes the line filter hides with their lines (backlog #2139), hidden as a switch hides one.
  const left = useMemo(() => (graph !== null && graph === data ? hiddenWithLines(graph, lineOffOf(graph, hiddenLines)) : null), [graph, data, hiddenLines])
  // In a local graph, of its nodes: the walk took only what the switches show, and the focus.
  const searchMatches = useMemo<Set<number>>(() => {
    const out = new Set<number>()
    if (!searching || !graph) return out
    const v = { showTags, showUntagged, showDays }
    for (const slot of found) {
      const i = slot < graph.indexOf.length ? present(graph.indexOf[slot]) : -1
      if (i >= 0 && (isLocal(graph) || (!hiddenBy(graph, i, v) && left?.[i] !== 1))) out.add(i)
    }
    return out
  }, [found, searching, graph, left, showTags, showUntagged, showDays])
  // What a search finds that the switches all hide, and which switches: the
  // card says so under the field, and the view stays off them (your Inbox,
  // 2026-11-15). A local graph's walk took only what the switches show.
  // A node the line filter hides names Show properties, or its properties
  // unticked, read from its lines.
  const hidden = useMemo<{ slots: number[]; switches: string[]; byFilter: number[] } | null>(() => {
    if (!searching || !graph || isLocal(graph) || searchMatches.size > 0) return null
    const v = { showTags, showUntagged, showDays }
    const slots: number[] = []
    const byFilter: number[] = []
    const switches = new Set<string>()
    for (const slot of found) {
      const i = slot < graph.indexOf.length ? present(graph.indexOf[slot]) : -1
      if (i < 0) continue
      slots.push(slot)
      for (const s of hidingSwitches(graph, i, v)) switches.add(s)
      if (left?.[i] === 1) {
        if (showProperties) byFilter.push(i)
        else switches.add('Show properties')
      }
    }
    return slots.length === 0 ? null : { slots, switches: SWITCH_ORDER.filter((s) => switches.has(s)), byFilter }
  }, [found, searching, graph, left, searchMatches, showTags, showUntagged, showDays, showProperties])
  // The properties unticked that took every line of a hidden match, by name, read from its lines.
  const [unticked, setUnticked] = useState<{ of: typeof hidden; names: string[] } | null>(null)
  useEffect(() => {
    if (hidden === null || hidden.byFilter.length === 0 || graph === null) return
    let current = true
    const slots = hidden.byFilter.flatMap((i) => lineSlotsOf(graph, i))
    void lines.want(slots).then(() => {
      if (!current) return
      const byId = new Map<string, string>()
      for (const slot of slots) for (const f of lines.line(slot)?.fields ?? []) if (off.has(f.id)) byId.set(f.id, f.name)
      setUnticked({ of: hidden, names: [...byId.values()].sort((a, b) => a.localeCompare(b)) })
    })
    return () => {
      current = false
    }
  }, [hidden, graph, lines, off])
  const searchHidden = useMemo<SearchHidden | null>(() => {
    if (hidden === null) return null
    const names = hidden.byFilter.length === 0 ? [] : unticked?.of === hidden ? unticked.names : null
    return { slots: hidden.slots, switches: hidden.switches, unticked: names }
  }, [hidden, unticked])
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
