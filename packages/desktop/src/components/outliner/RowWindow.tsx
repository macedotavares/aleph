import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { ROW_WANTED_EVENT, useOutlinerContext } from '../../contexts/OutlinerContext.js'
import { outlineScroller } from '../../lib/edge-scroll.js'
import { OVERSCAN_ROWS, ROW_ESTIMATE_PX, windowIndexes } from '../../lib/row-window.js'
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

interface RowWindowProps {
  /** The entries' keys, in order: a row's placement id, a group head's key. */
  keys: readonly string[]
  /** The block each entry shows, or null for a group head: a focus request names one. */
  blockIds: readonly (string | null)[]
  /** The entry at `index`, the element the page renders without the window. */
  render: (index: number) => ReactNode
}

/** How long a focus request for a block not yet listed waits for the list. */
const WANTED_FOR_MS = 2000

export function RowWindow({ keys, blockIds, render }: RowWindowProps) {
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
  const rangeExtractor = useCallback(
    (range: Range) => {
      const base = defaultRangeExtractor(range)
      flowRef.current = { first: base[0] ?? 0, last: base[base.length - 1] ?? -1 }
      return windowIndexes(base, pinnedIndexes, range.count)
    },
    [pinnedIndexes],
  )
  const getScrollElement = useCallback(
    () => (containerRef.current === null ? null : outlineScroller(containerRef.current)),
    [containerRef],
  )
  const virtualizer = useVirtualizer({
    count: keys.length,
    getScrollElement,
    estimateSize: () => ROW_ESTIMATE_PX,
    overscan: OVERSCAN_ROWS,
    scrollMargin,
    getItemKey: (index) => keys[index] ?? index,
    rangeExtractor,
  })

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
  let flowStart: number | null = null
  let flowEnd: number | null = null
  for (const item of items) {
    if (item.index < first || item.index > last) continue
    if (flowStart === null) flowStart = item.start
    flowEnd = item.end
  }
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
            ref={virtualizer.measureElement}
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
