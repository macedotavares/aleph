import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ListWindow } from '@aleph/shared'
import { useTopicVersions } from '../contexts/DataVersion.js'
import { useShownCheck } from '../lib/shown-check.js'
import { present } from '@aleph/shared'

// A list of entries a page shows through a window (EA10,
// docs/plans/ea10-long-lists-by-window.md, §5): a tag's rows, a References
// section, a named section, the Trash. It holds the list's length and the
// entries of the windows read, a chunk at a time: the view asks for the
// entries it reaches (`want`), the chunks farthest from it go past a few,
// and a change to the list's topics reads the chunks held again, together.

/** Entries read at a time: a few screens. */
const ENTRIES_CHUNK = 100

/** Chunks held at most: those farthest from the view go first. */
const HELD_CHUNKS = 20

export interface HeldEntries<T> {
  /** The list's own read has landed: its length is the list's. */
  loaded: boolean
  length: number
  /** The entry at `index`, when a window holds it. */
  at: (index: number) => T | undefined
  /** The chunk holding `index`, its entries and where it starts: an entry's siblings. */
  chunkOf: (index: number) => { start: number; entries: readonly T[] } | undefined
  /** Each held entry with its index, in order. */
  held: ReadonlyArray<readonly [number, T]>
  /** Entries `lo` to `hi` are on screen or near it: the chunks holding none of them are read. */
  want: (lo: number, hi: number) => void
}

interface Held<T> {
  key: string
  loaded: boolean
  length: number
  /** Each chunk by its number: its entries, all of them or a first read's. */
  chunks: ReadonlyMap<number, readonly T[]>
}

/** Whether the chunk is held in full: all its entries, not a first read's. */
const complete = (h: Pick<Held<unknown>, 'chunks' | 'length'>, chunk: number) => h.chunks.get(chunk)?.length === Math.min(ENTRIES_CHUNK, h.length - chunk * ENTRIES_CHUNK)

/**
 * The list `key` names, read by `read` (each window a start and a count), as
 * its length and the chunks held. `first` is the page its section read,
 * which shows until the list's own read lands. A change to `topics` reads
 * the chunks held again. `label` registers it with the window's check.
 */
export function useListWindow<T>(
  key: string,
  read: (windows: ReadonlyArray<readonly [start: number, count: number]>) => Promise<Array<ListWindow<T>>>,
  topics: readonly string[],
  first: { entries: readonly T[]; total: number } | null,
  label: string,
): HeldEntries<T> {
  // The section's page, held until the list's own read lands.
  const firstRef = useRef(first)
  firstRef.current = first
  const seeded = useCallback((): Held<T> => {
    const page = firstRef.current
    return { key, loaded: false, length: page?.total ?? 0, chunks: page === null || page.entries.length === 0 ? new Map() : new Map([[0, page.entries]]) }
  }, [key])
  const [state, setState] = useState<Held<T>>(seeded)
  const held = state.key === key ? state : seeded()
  const heldRef = useRef(held)
  heldRef.current = held
  const readRef = useRef(read)
  readRef.current = read
  // One more for each read of the whole held list: a window read before it lands into nothing.
  const generation = useRef(0)
  const asking = useRef(new Set<number>())
  const view = useRef<readonly [number, number]>([0, ENTRIES_CHUNK - 1])

  /** The chunks given, read and held; the farthest from the view let go past `HELD_CHUNKS`. */
  const land = useCallback((chunks: readonly number[], windows: ReadonlyArray<ListWindow<T>>, replace: boolean) => {
    setState((prev) => {
      const base = prev.key === key ? prev : seeded()
      const length = windows[windows.length - 1]?.length ?? base.length
      // Read at another length, the list changed: only the fresh windows hold.
      const next = new Map(replace || length !== base.length ? [] : base.chunks)
      windows.forEach((w, i) => next.set(present(chunks[i]), w.rows))
      const [lo, hi] = view.current
      const centre = (lo + hi) / 2 / ENTRIES_CHUNK
      const kept = [...next.keys()].sort((a, b) => Math.abs(a - centre) - Math.abs(b - centre)).slice(0, HELD_CHUNKS)
      return { key, loaded: true, length, chunks: new Map(kept.map((c) => [c, present(next.get(c))])) }
    })
  }, [key, seeded])

  const want = useCallback(
    (lo: number, hi: number) => {
      const h = heldRef.current
      view.current = [Math.max(0, lo), Math.max(0, hi)]
      if (h.length === 0) return
      const from = Math.floor(Math.max(0, lo) / ENTRIES_CHUNK)
      const to = Math.floor(Math.min(h.length - 1, Math.max(0, hi)) / ENTRIES_CHUNK)
      const missing: number[] = []
      for (let c = from; c <= to; c++) if (!complete(h, c) && !asking.current.has(c)) missing.push(c)
      if (missing.length === 0) return
      const at = generation.current
      for (const c of missing) asking.current.add(c)
      void readRef.current(missing.map((c) => [c * ENTRIES_CHUNK, ENTRIES_CHUNK] as const))
        .then((windows) => {
          if (generation.current === at) land(missing, windows, false)
        })
        .finally(() => {
          for (const c of missing) asking.current.delete(c)
        })
    },
    [land],
  )

  // The list's own read at its first show, and every chunk held again when
  // its topics move.
  const version = useTopicVersions(topics)
  useEffect(() => {
    const h = heldRef.current
    const chunks = h.chunks.size === 0 ? [0] : [...h.chunks.keys()].sort((a, b) => a - b)
    const at = ++generation.current
    asking.current.clear()
    let current = true
    void readRef.current(chunks.map((c) => [c * ENTRIES_CHUNK, ENTRIES_CHUNK] as const)).then((windows) => {
      if (current && generation.current === at) land(chunks, windows, true)
    })
    return () => {
      current = false
    }
  }, [key, version, land])

  const sorted = useMemo(() => [...held.chunks.keys()].sort((a, b) => a - b), [held.chunks])
  const heldEntries = useMemo(
    () => sorted.flatMap((c) => present(held.chunks.get(c)).map((entry, i) => [c * ENTRIES_CHUNK + i, entry] as const)),
    [sorted, held.chunks],
  )
  useShownCheck(
    label,
    () => readRef.current(sorted.map((c) => [c * ENTRIES_CHUNK, ENTRIES_CHUNK] as const)).then((ws) => ws.map((w, i) => [w.length, w.rows.slice(0, present(held.chunks.get(present(sorted[i]))).length)])),
    sorted.map((c) => [held.length, held.chunks.get(c)]),
  )

  return useMemo(
    () => ({
      loaded: held.loaded,
      length: held.length,
      at: (index: number) => held.chunks.get(Math.floor(index / ENTRIES_CHUNK))?.[index % ENTRIES_CHUNK],
      chunkOf: (index: number) => {
        const chunk = Math.floor(index / ENTRIES_CHUNK)
        const entries = held.chunks.get(chunk)
        return entries === undefined ? undefined : { start: chunk * ENTRIES_CHUNK, entries }
      },
      held: heldEntries,
      want,
    }),
    [held, heldEntries, want],
  )
}
