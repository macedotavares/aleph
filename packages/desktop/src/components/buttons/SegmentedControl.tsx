import { useLayoutEffect, useRef, useState } from 'react'

// A row of mutually exclusive options, one selected.
//
// Generic on the option id so a caller keeps its own union type end to end.
// Keyboard behaviour follows the ARIA radiogroup pattern: one tab stop for the
// whole control, arrows move the selection.
//
// The selection is one mark under the options (`.segmented-mark`), so a
// pick slides it to the option picked, on the row spring (motion rule 5),
// and reduced motion puts it there at once. It is placed before the first
// paint, and an option that changes size (a text-size step, a count in a
// label) moves it at once: only a pick slides it.
//
interface Segment<T extends string> {
  id: T
  label: string
  /** Drawn before the label; decoration only, so pass it aria-hidden (`Icon` is). */
  icon?: React.ReactNode
}

interface SegmentedControlProps<T extends string> {
  segments: ReadonlyArray<Segment<T>>
  value: T
  onChange: (id: T) => void
  /** Names the group for assistive technology. */
  label: string
}

export function SegmentedControl<T extends string>({
  segments,
  value,
  onChange,
  label,
}: SegmentedControlProps<T>) {
  const groupRef = useRef<HTMLDivElement>(null)
  const [mark, setMark] = useState<{ left: number; width: number; slide: boolean } | null>(null)
  /** The option the mark was last placed on. */
  const placed = useRef<T | null>(null)
  const labels = segments.map(s => s.label).join('\n')

  useLayoutEffect(() => {
    const group = groupRef.current
    if (group === null) return
    const place = () => {
      const option = group.querySelector<HTMLElement>('.segmented-option[aria-checked="true"]')
      if (option === null) {
        placed.current = null
        setMark(null)
        return
      }
      const slide = placed.current !== null && placed.current !== value
      placed.current = value
      const { offsetLeft: left, offsetWidth: width } = option
      setMark(m => (m !== null && m.left === left && m.width === width ? m : { left, width, slide }))
    }
    place()
    const sized = new ResizeObserver(place)
    sized.observe(group)
    return () => { sized.disconnect() }
  }, [value, labels])

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End']
    if (!keys.includes(e.key)) return
    e.preventDefault()
    const here = segments.findIndex(s => s.id === value)
    const last = segments.length - 1
    const next =
      e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? Math.min(here + 1, last)
      : Math.max(here - 1, 0)
    const target = segments[next]
    if (target && target.id !== value) onChange(target.id)
  }

  return (
    <div ref={groupRef} className="segmented-control" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {mark !== null && (
        <span
          className={`segmented-mark${mark.slide ? '' : ' segmented-mark--still'}`}
          style={{ width: mark.width, transform: `translateX(${mark.left}px)` }}
          aria-hidden="true"
        />
      )}
      {segments.map(s => {
        const selected = s.id === value
        return (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={selected}
            // One tab stop for the group: only the selected option is
            // reachable by Tab, and arrows move from there.
            tabIndex={selected ? 0 : -1}
            className={`segmented-option${selected ? ' segmented-option--selected' : ''}`}
            onClick={() => { if (!selected) onChange(s.id) }}
            // Suppress the double-click word selection the label would
            // otherwise pick up.
            onMouseDown={e => { e.preventDefault() }}
          >
            {s.icon}
            {s.label}
          </button>
        )
      })}
    </div>
  )
}
