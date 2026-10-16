import { useEffect, useRef, useState } from 'react'
import type { GraphData } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { GRAPH_SETTLED_TOPIC } from '../services/data-version-bridge.js'

/**
 * The graph's nodes and edges, read again once the writes pause
 * (`GRAPH_SETTLED_TOPIC`), whoever wrote: a clone into a day, a link, a tag
 * (your report, 2026-10-16: a clone took a restart to show). While the view
 * is hidden (`shown` false, the graph kept mounted) the writes are noted and
 * read at the next show, so a write in the outliner never pays the graph's
 * read. A write that leaves what the graph draws as it was (its nodes,
 * labels, tags and edges) keeps the data it has, so the scene isn't built
 * again under a drag or a selection; Reset layout bumps `graph` itself, and
 * its positions always land.
 */
export function useGraphData(shown = true) {
  const version = useTopicVersion('graph')
  const writes = useTopicVersion(GRAPH_SETTLED_TOPIC)
  // The writes the graph has caught up with: all of them while shown.
  const seen = useRef(writes)
  if (shown) seen.current = writes
  const writesSeen = seen.current
  const [data, setData] = useState<GraphData | null>(null)
  const readFor = useRef(version)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    localDataService.getGraphData()
      .then(d => {
        if (cancelled) return
        const forced = readFor.current !== version
        readFor.current = version
        setData(prev => (!forced && prev !== null && drawsTheSame(prev, d) ? prev : d))
        setLoading(false)
      })
      .catch(err => {
        if (cancelled) return
        console.error('[graph] getGraphData failed:', err)
        setError(String(err?.message ?? err))
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [version, writesSeen])

  return { data, loading, error }
}

/** What the graph draws, positions aside: its nodes, their labels and tags, and its edges. */
function shape(d: GraphData): string {
  const nodes = d.nodes.map(n => `${n.kind} ${n.id} ${n.tag ?? ''} ${n.label}`).sort()
  const edges = d.edges.map(e => `${e.kind} ${e.source} ${e.target}`).sort()
  return `${nodes.join('\n')}\n--\n${edges.join('\n')}`
}

function drawsTheSame(a: GraphData, b: GraphData): boolean {
  return a.nodes.length === b.nodes.length && a.edges.length === b.edges.length && shape(a) === shape(b)
}
