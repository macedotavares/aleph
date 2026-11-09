import { useEffect, useRef, useState } from 'react'
import type { GraphData, GraphDelta } from '@aleph/shared'
import { GRAPH_NODE_WORDS } from '@aleph/shared'
import { GRAPH_SETTLED_MS, localDataService, onGraphDelta } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { HeldGraph, graphDataOf, heldRecords } from '../lib/held-graph.js'
import { useShownCheck } from '../lib/shown-check.js'

/**
 * The graph's nodes and edges, from the window's copy of the kept graph
 * (EA14b, docs/plans/ea14-the-graph-at-a-million.md, §1): opened whole from
 * its chunks, then kept by each change set's graph part, with the ids and
 * labels of the slots it changed read again. Nothing reads the whole graph
 * after a write. While the view is hidden (`shown` false, the graph kept
 * mounted) the parts are taken and the data is made at the next show;
 * while it shows, once the writes pause, as the whole read was, so a word
 * typed beside it builds no scene. A part that moves only places, or
 * names a label that reads as it did, keeps the data it has, so the scene
 * isn't built again under a drag; Reset layout bumps `graph`, and the
 * graph opens again.
 *
 * The ids and labels of every node are read at the open while today's
 * canvas places every label (EA14c reads them for the nodes on screen).
 */
export function useGraphData(shown = true) {
  const version = useTopicVersion('graph')
  const [data, setData] = useState<GraphData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const copyRef = useRef<GraphCopy | null>(null)
  const shownRef = useRef(shown)
  shownRef.current = shown

  useEffect(() => {
    const copy = new GraphCopy(
      next => {
        setData(next)
        setLoading(false)
      },
      err => {
        console.error('[graph] the graph could not be opened:', err)
        setError(String((err as Error | undefined)?.message ?? err))
        setLoading(false)
      },
      () => shownRef.current,
    )
    copyRef.current = copy
    const off = onGraphDelta((seq, delta, all) => copy.take(seq, delta, all))
    return () => {
      off()
      copy.close()
      copyRef.current = null
    }
  }, [])

  // Opened at mount and again at each `graph` bump: a Reset layout, its undo.
  useEffect(() => {
    setError(null)
    copyRef.current?.open()
  }, [version])

  // Made at the show when parts came while hidden.
  useEffect(() => {
    if (shown) copyRef.current?.show()
  }, [shown])

  // The window's check (EA6): the copy, as the change sets kept it, against
  // the kept graph opened fresh.
  useShownCheck(
    () => (copyRef.current?.opened() === true ? 'the kept graph' : null),
    () => localDataService.openGraph().then(open => heldRecords(new HeldGraph(open))),
    { toJSON: () => copyRef.current?.records() ?? null },
  )

  return { data, loading, error }
}

/** The window's copy, and the ids and labels of its nodes. */
class GraphCopy {
  closed = false
  private held: HeldGraph | null = null
  private readonly ids = new Map<number, string>()
  private readonly labels = new Map<number, string>()
  /** The parts heard while an open is out, taken once it lands. */
  private waiting: Array<[seq: number, delta: GraphDelta | null, all: boolean]> | null = null
  /** Slots whose id and label are to be read again. */
  private readonly unnamed = new Set<number>()
  private naming = false
  /** Parts changed what the data shows since it was last made. */
  private stale = false
  /** The data is made once the writes pause, */
  private pause: ReturnType<typeof setTimeout> | null = null
  /** or at once, after an open or a show. */
  private urgent = false

  constructor(
    private readonly emit: (data: GraphData) => void,
    private readonly fail: (err: unknown) => void,
    private readonly shown: () => boolean,
  ) {}

  /** Whether the copy is open, and no open is out. */
  opened(): boolean {
    return this.held !== null && this.waiting === null
  }

  /** The copy's records, for the window's check; null before it opens. */
  records(): ReturnType<typeof heldRecords> | null {
    return this.opened() ? heldRecords(this.held!) : null
  }

  close(): void {
    this.closed = true
    if (this.pause !== null) clearTimeout(this.pause)
    this.pause = null
  }

  open(): void {
    const waiting: NonNullable<GraphCopy['waiting']> = []
    this.waiting = waiting
    void localDataService
      .openGraph()
      .then(async open => {
        const held = new HeldGraph(open)
        const slots: number[] = []
        for (let slot = 0; slot < held.nodeSlots; slot++) if (held.nodes[slot * GRAPH_NODE_WORDS] !== 0) slots.push(slot)
        const names = await localDataService.graphNames(slots)
        if (this.closed || this.waiting !== waiting) return
        this.held = held
        this.ids.clear()
        this.labels.clear()
        this.unnamed.clear()
        names.slots.forEach((slot, i) => this.name(slot, names.ids[i] ?? null, names.labels[i] ?? null))
        this.waiting = null
        this.stale = true
        this.urgent = true
        for (const [seq, delta, all] of waiting) this.take(seq, delta, all)
        this.flush()
      })
      .catch(err => {
        if (!this.closed) this.fail(err)
      })
  }

  /** A change set's graph part. */
  take(seq: number, delta: GraphDelta | null, all: boolean): void {
    if (this.waiting !== null) {
      this.waiting.push([seq, delta, all])
      return
    }
    const held = this.held
    if (held === null || seq <= held.seq) return
    if (all || delta === null) {
      if (all) this.open()
      return
    }
    // What the data shows that the part changes: a node made, gone or
    // retagged, an edge, a tag; a label once it is read. Places alone change the copy and
    // nothing shown: a scene built again under a drag would drop it, and
    // the canvas keeps its own.
    let shape = delta.edges.length > 0 || delta.tags.length > 0
    for (let i = 0; i < delta.nodes.length; i += 5) {
      const slot = delta.nodes[i]!
      const at = slot * GRAPH_NODE_WORDS
      const was = slot < held.nodeSlots ? held.nodes[at]! : 0
      if (was !== delta.nodes[i + 1] || (slot < held.nodeSlots ? held.nodes[at + 1] : -1) !== delta.nodes[i + 2]) shape = true
      if (was === 0 && delta.nodes[i + 1] !== 0) this.unnamed.add(slot)
    }
    if (!held.apply(seq, delta)) {
      this.open()
      return
    }
    for (const slot of delta.labels) this.unnamed.add(slot)
    if (shape) this.stale = true
    this.flush()
  }

  show(): void {
    this.urgent = true
    this.flush()
  }

  /**
   * The names wanted read, then the data made where it's shown: once the
   * writes pause, or at once after an open or a show.
   */
  private flush(): void {
    if (this.naming) return
    if (this.unnamed.size > 0) {
      this.naming = true
      const slots = [...this.unnamed]
      this.unnamed.clear()
      void localDataService
        .graphNames(slots)
        .then(names => {
          this.naming = false
          if (this.closed) return
          names.slots.forEach((slot, i) => {
            if (this.name(slot, names.ids[i] ?? null, names.labels[i] ?? null)) this.stale = true
          })
          this.flush()
        })
        .catch(err => {
          this.naming = false
          if (!this.closed) this.fail(err)
        })
      return
    }
    if (!this.stale || this.held === null || !this.shown()) return
    if (this.pause !== null) clearTimeout(this.pause)
    this.pause = null
    if (!this.urgent) {
      this.pause = setTimeout(() => {
        this.pause = null
        this.urgent = true
        if (!this.closed) this.flush()
      }, GRAPH_SETTLED_MS)
      return
    }
    this.urgent = false
    this.stale = false
    this.emit(graphDataOf(this.held, this.ids, this.labels))
  }

  /** A slot's id and label as read: whether either changed. */
  private name(slot: number, id: string | null, label: string | null): boolean {
    if (id === null) {
      const had = this.ids.delete(slot)
      this.labels.delete(slot)
      return had
    }
    const changed = this.ids.get(slot) !== id || this.labels.get(slot) !== (label ?? '')
    this.ids.set(slot, id)
    this.labels.set(slot, label ?? '')
    return changed
  }
}
