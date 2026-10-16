import { defaultRangeExtractor, useVirtualizer, type Range, type VirtualItem } from '@tanstack/react-virtual'
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from 'react'
import { ROW_WANTED_EVENT, useOutlinerContext } from '../../contexts/OutlinerContext.js'
import { outlineScroller } from '../../lib/edge-scroll.js'
import { OVERSCAN_ROWS, ROW_ESTIMATE_PX, spanByDistance, windowIndexes } from '../../lib/row-window.js'
import { RowsModel } from '../../lib/visible-rows.js'

// The window over a page's top-level rows (VZ1, stage 3,
// docs/plans/virtualization.md). A layout around the same entries the page
// renders without it: each entry is the element `render` gives, the same
// `OutlineItem` with the same props, inside a wrapper the virtualizer
// measures. The rows the scroll reaches sit in flow between two paddings,
// the space of the entries above and below, so the DOM under the window
// reads as it did. An entry pinned mounted (`OutlinerContext.pins`: the
// focused row's, the dragged rows') outside that range renders at its own
// offset, positioned absolutely, off screen by construction, and comes back
// into flow as the range reaches it.
//
// The continuous calendar (VZ2) windows its days with it too: a day is an
// entry, taller than a row, so the estimate and the overscan are the
// caller's, and the calendar moves the view through `handle`.

/** What a caller can ask of the window. */
export interface RowWindowHandle {
  /**
   * The scroll offset that brings an entry's top to the scroller's top, from
   * the heights measured and estimated so far: a caller sets it, then settles
   * on the entry's own box once it mounts. The virtualizer's own
   * `scrollToIndex` keeps re-aiming at its index as heights land, which
   * fought every scroll after it.
   */
  offsetOf: (index: number) => number | null
  /** The entries measured so far, to give back as `initialMeasurements` on a remount. */
  snapshot: () => VirtualItem[]
}

interface RowWindowProps {
  /** The entries' keys, in order: a row's placement id, a group head's key. */
  keys: readonly string[]
  /** The block each entry shows, or null for a group head: a focus request names one. */
  blockIds: readonly (string | null)[]
  /** The entry at `index`, the element the page renders without the window. */
  render: (index: number) => ReactNode
  /** An entry's height before it is measured; a row's by default. */
  estimate?: number | undefined
  /** Entries rendered beyond each edge of the view. */
  overscan?: number | undefined
  /**
   * Entries that mounted stay mounted until the view is this many entries
   * past them: an entry whose content loads after it mounts (a day of the
   * continuous calendar, its rows, Walks and References) gets to its full
   * height, where one unmounted on the next scroll mounted again small, and
   * moved the view each time.
   */
  keep?: number | undefined
  /**
   * Overscan and keep in pixels, in place of the counts: entries within
   * `overscanPx` of the view mount, and stay until they are more than
   * `keepPx` past it (`spanByDistance`). For entries whose heights vary a
   * hundredfold, as the continuous calendar's days do.
   */
  overscanPx?: number | undefined
  keepPx?: number | undefined
  /** Heights measured before a remount, so an offset lands where it did. */
  initialMeasurements?: VirtualItem[] | undefined
  /**
   * An entry, once drawn, skips its layout and paint while it is off
   * screen (`data-drawn`, styled by the page): it mounts at its full height,
   * as `keep` wants, and stands at that height while skipped.
   */
  skipOffscreen?: boolean | undefined
  /** The first and last entries in flow, as the scroll changes them. */
  onShown?: ((first: number, last: number) => void) | undefined
  handle?: Ref<RowWindowHandle> | undefined
}

/** How long a focus request for a block not yet listed waits for the list. */
const WANTED_FOR_MS = 2000

export function RowWindow({ keys, blockIds, render, estimate = ROW_ESTIMATE_PX, overscan = OVERSCAN_ROWS, keep = 0, overscanPx, keepPx = 0, initialMeasurements, skipOffscreen = false, onShown, handle }: RowWindowProps) {
  const { containerRef, rows, pins } = useOutlinerContext()
  const listRef = useRef<HTMLDivElement>(null)
  // The list's offset from the scroller's top: the virtualizer's origin.
  const [scrollMargin, setScrollMargin] = useState(0)
  const pinned = useSyncExternalStore(pins.subscribe, pins.keys)
  const indexByKey = useMemo(() => {
    const map = new Map<string, number>()
    keys.forEach((key, index) => map.set(key, index))
    return map
  }, [keys])
  const pinnedIndexes = useMemo(() => {
    const out: number[] = []
    for (const key of pinned) {
      const index = indexByKey.get(key)
      if (index !== undefined) out.push(index)
    }
    return out
  }, [pinned, indexByKey])

  // The contiguous range the scroll gives, before the pins: what is in flow.
  const flowRef = useRef({ first: 0, last: -1 })
  // The span kept mounted (`keep`): it takes in each range the scroll gives,
  // and lets an edge go only once the range is `keep` entries past it.
  const keptRef = useRef<{ lo: number; hi: number } | null>(null)
  // An entry's height for the distances: measured, else the estimate.
  const sizeRef = useRef<(index: number) => number>(() => estimate)
  const rangeExtractor = useCallback(
    (range: Range) => {
      let base = defaultRangeExtractor(range)
      if (overscanPx !== undefined) {
        const span = spanByDistance({ lo: range.startIndex, hi: range.endIndex }, range.count, sizeRef.current, overscanPx, keepPx, keptRef.current)
        keptRef.current = span.hi >= span.lo ? span : null
        base = []
        for (let i = span.lo; i <= span.hi; i++) base.push(i)
      } else if (keep > 0 && base.length > 0) {
        const first = base[0]!
        const last = base[base.length - 1]!
        const kept = keptRef.current
        const lo = kept === null || first < kept.lo || first - kept.lo > keep ? Math.max(0, first - (kept === null || first < kept.lo ? 0 : keep)) : kept.lo
        const hi = kept === null || last > kept.hi || kept.hi - last > keep ? Math.min(range.count - 1, last + (kept === null || last > kept.hi ? 0 : keep)) : kept.hi
        keptRef.current = { lo, hi }
        base = []
        for (let i = lo; i <= hi; i++) base.push(i)
      }
      flowRef.current = { first: base[0] ?? 0, last: base[base.length - 1] ?? -1 }
      return windowIndexes(base, pinnedIndexes, range.count)
    },
    [pinnedIndexes, keep, overscanPx, keepPx],
  )
  const getScrollElement = useCallback(
    () => (containerRef.current === null ? null : outlineScroller(containerRef.current)),
    [containerRef],
  )
  const virtualizer = useVirtualizer({
    count: keys.length,
    getScrollElement,
    estimateSize: () => estimate,
    overscan: overscanPx === undefined ? overscan : 0,
    scrollMargin,
    getItemKey: (index) => keys[index] ?? index,
    rangeExtractor,
    ...(initialMeasurements === undefined ? {} : { initialMeasurementsCache: initialMeasurements }),
  })
  // An entry measured again while wholly above the view (it mounted at the
  // window's top edge, its rows loading, then loaded) moves the scroll by
  // its change, whichever way the view scrolls, so what shows holds still.
  // The virtualizer leaves that out while scrolling up, and each day of the
  // continuous calendar (VZ2) that mounted above the view, showing its name
  // alone for a frame and then its rows, pulled the view down: scrolling up
  // could not get past it (your recording, 2026-10-16). An entry spanning
  // the top grows below it, and isn't followed.
  // This is the virtualizer's own rule (3.14), its offset with the
  // adjustments not yet applied, less its condition on the direction.
  sizeRef.current = (index) => virtualizer.measurementsCache[index]?.size ?? estimate
  virtualizer.shouldAdjustScrollPositionOnItemSizeChange = (item, _delta, instance) => {
    const own = instance as unknown as { getScrollOffset: () => number; scrollAdjustments: number }
    const offset = own.getScrollOffset() + own.scrollAdjustments
    return instance.itemSizeCache.has(item.key) ? item.end <= offset : item.start < offset
  }

  // The virtualizer on the window's element, as `__window`, for a probe that
  // reads the sizes it holds (the outline's model is `__rows`).
  useEffect(() => {
    const el = listRef.current as (HTMLDivElement & { __window?: unknown }) | null
    if (el !== null) el.__window = virtualizer
  }, [virtualizer])
  useImperativeHandle(handle, () => ({
    offsetOf: (index) => virtualizer.getOffsetForIndex(index, 'start')?.[0] ?? null,
    snapshot: () => virtualizer.takeSnapshot(),
  }), [virtualizer])

  // The offset, measured as the list mounts and whenever the scroller's
  // content changes height: the title's tags, an opened properties table
  // and the trail bar all move the list.
  useLayoutEffect(() => {
    const list = listRef.current
    const scroller = getScrollElement()
    if (list === null || scroller === null) return
    const measure = () => {
      const margin = Math.round(
        list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop,
      )
      setScrollMargin((prev) => (prev === margin ? prev : margin))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroller.firstElementChild ?? scroller)
    return () => observer.disconnect()
  }, [getScrollElement])

  // A focus request for a block nothing registered, with how long it is
  // honoured: its entry may be listed already, or arrive with the next list.
  const wanted = useRef<{ blockId: string; at: number } | null>(null)
  const virtualizerRef = useRef(virtualizer)
  virtualizerRef.current = virtualizer
  const reveal = useCallback((blockId: string): boolean => {
    const index = blockIds.indexOf(blockId)
    if (index < 0) return false
    const v = virtualizerRef.current
    if (!v.getVirtualItems().some((item) => item.index === index)) v.scrollToIndex(index, { align: 'auto' })
    return true
  }, [blockIds])
  const revealRef = useRef(reveal)
  revealRef.current = reveal
  useLayoutEffect(() => {
    const want = wanted.current
    if (want === null) return
    if (performance.now() - want.at > WANTED_FOR_MS || reveal(want.blockId)) wanted.current = null
  }, [reveal])

  // The focused row's entry stays mounted; a focus landing ends any wait.
  useEffect(() => {
    const container = containerRef.current
    if (container === null) return
    const onFocusIn = (e: FocusEvent) => {
      wanted.current = null
      const row = rows.rowAt(e.target instanceof Node ? e.target : null)
      if (row !== null) pins.set('focus', [RowsModel.topOf(row).key])
    }
    const onWanted = (e: Event) => {
      const blockId = (e as CustomEvent<{ blockId?: unknown }>).detail?.blockId
      if (typeof blockId !== 'string') return
      wanted.current = revealRef.current(blockId) ? null : { blockId, at: performance.now() }
    }
    container.addEventListener('focusin', onFocusIn)
    container.addEventListener(ROW_WANTED_EVENT, onWanted)
    return () => {
      container.removeEventListener('focusin', onFocusIn)
      container.removeEventListener(ROW_WANTED_EVENT, onWanted)
      pins.clear('focus')
    }
  }, [containerRef, rows, pins])

  const items = virtualizer.getVirtualItems()
  const total = virtualizer.getTotalSize()
  const { first, last } = flowRef.current
  const onShownRef = useRef(onShown)
  onShownRef.current = onShown
  useEffect(() => {
    if (last >= first) onShownRef.current?.(first, last)
  }, [first, last])
  let flowStart: number | null = null
  let flowEnd: number | null = null
  for (const item of items) {
    if (item.index < first || item.index > last) continue
    if (flowStart === null) flowStart = item.start
    flowEnd = item.end
  }
  // Marked drawn two frames after it mounts: the first lays it out whole
  // and records its height (`contain-intrinsic-size: auto`), so it is never
  // skipped before it has a height of its own to stand at.
  const measure = virtualizer.measureElement
  const entryRef = useCallback((el: HTMLDivElement | null) => {
    measure(el)
    if (el === null || !skipOffscreen || el.dataset.drawn !== undefined) return
    requestAnimationFrame(() => requestAnimationFrame(() => { el.dataset.drawn = '' }))
  }, [measure, skipOffscreen])
  // An item's offsets count from the scroller's top; the paddings from the list's.
  const paddingTop = flowStart === null ? total : flowStart - scrollMargin
  const paddingBottom = flowEnd === null ? 0 : Math.max(0, total - (flowEnd - scrollMargin))
  return (
    <div ref={listRef} className="outline-window" style={{ paddingTop, paddingBottom }}>
      {items.map((item) => {
        const inFlow = item.index >= first && item.index <= last
        return (
          <div
            key={item.key}
            data-index={item.index}
            ref={entryRef}
            className={inFlow ? 'outline-window-item' : 'outline-window-item is-pinned-away'}
            style={inFlow ? undefined : { transform: `translateY(${item.start - scrollMargin}px)` }}
          >
            {render(item.index)}
          </div>
        )
      })}
    </div>
  )
}
