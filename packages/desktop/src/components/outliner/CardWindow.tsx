import { Fragment, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CARD_MIN_PX, cardColumns, cardLines } from '../../lib/card-lines.js'
import type { ViewEntry } from '../../lib/view-rows.js'
import { RowWindow } from './RowWindow.js'

// A long page's cards through the window (docs/plans/page-layouts.md, At
// every size): lines of cards, as many to a line as the page's width holds
// (`lib/card-lines.ts`), each line a window entry. A list held in part
// (EA10) reads its lines as the scroll reaches them, as the outline's rows.

/** A list held in part: its length, its lookups by row, a row by its index, and what the window shows, by row. */
interface HeldCards {
  count: number
  indexOfKey: (key: string) => number
  indexOfBlock: (blockId: string) => number
  renderHeld: (index: number) => ReactNode
  onShown: (first: number, last: number) => void
}

interface CardWindowProps {
  /** The list's entries, when it is whole; null for one held in part. */
  entries: readonly ViewEntry[] | null
  held: HeldCards | null
  renderEntry: (entry: ViewEntry) => ReactNode
}

const LINE_KEY = 'cards-line:'

/** The line a window key names, or -1. */
function lineOfKey(key: string): number {
  return key.startsWith(LINE_KEY) ? Number(key.slice(LINE_KEY.length)) : -1
}

export function CardWindow({ entries, held, renderEntry }: CardWindowProps) {
  const measureRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = measureRef.current
    if (el === null) return
    setWidth(el.clientWidth)
    const observer = new ResizeObserver(() => {
      setWidth(el.clientWidth)
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [])
  const columns = cardColumns(width === 0 ? CARD_MIN_PX : width)
  const lines = useMemo(() => (entries === null ? null : cardLines(entries, columns)), [entries, columns])
  // Each row's line, by its placement and by its block, and a group head's.
  const where = useMemo(() => {
    if (lines === null) return null
    const byKey = new Map<string, number>()
    const byBlock = new Map<string, number>()
    lines.forEach((line, i) => {
      if (line.kind === 'group') byKey.set(`group:${line.entry.group.key}`, i)
      else
        for (const e of line.entries) {
          byKey.set(e.item.placement.id, i)
          byBlock.set(e.item.block.id, i)
        }
    })
    return { byKey, byBlock }
  }, [lines])
  const grid = (cards: ReactNode) => (
    <div className="card-grid card-grid--line" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {cards}
    </div>
  )
  const measure = <div ref={measureRef} className="card-grid-measure" />
  if (lines !== null && where !== null) {
    return (
      <>
        {measure}
        <RowWindow
          count={lines.length}
          keyAt={(i) => `${LINE_KEY}${i}`}
          indexOfKey={(key) => (key.startsWith(LINE_KEY) ? lineOfKey(key) : (where.byKey.get(key) ?? -1))}
          indexOfBlock={(blockId) => where.byBlock.get(blockId) ?? -1}
          render={(i) => {
            const line = lines[i]
            if (line === undefined) return null
            return line.kind === 'group' ? renderEntry(line.entry) : grid(line.entries.map(renderEntry))
          }}
        />
      </>
    )
  }
  if (held === null) return measure
  const count = Math.ceil(held.count / columns)
  return (
    <>
      {measure}
      <RowWindow
        count={count}
        keyAt={(i) => `${LINE_KEY}${i}`}
        indexOfKey={(key) => {
          if (key.startsWith(LINE_KEY)) return lineOfKey(key)
          const index = held.indexOfKey(key)
          return index < 0 ? -1 : Math.floor(index / columns)
        }}
        indexOfBlock={(blockId) => {
          const index = held.indexOfBlock(blockId)
          return index < 0 ? -1 : Math.floor(index / columns)
        }}
        render={(i) => {
          const cards: ReactNode[] = []
          for (let at = i * columns; at < Math.min(held.count, (i + 1) * columns); at++) cards.push(<Fragment key={at}>{held.renderHeld(at)}</Fragment>)
          return grid(cards)
        }}
        onShown={(first, last) => {
          held.onShown(first * columns, last * columns + columns - 1)
        }}
      />
    </>
  )
}
