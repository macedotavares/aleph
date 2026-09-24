// A row of mutually exclusive options, one selected.
//
// Generic on the option id so a caller keeps its own union type end to end.
// Keyboard behaviour follows the ARIA radiogroup pattern: one tab stop for the
// whole control, arrows move the selection.
//
// Labels only. An `icon` prop would have to reach the ligature span through a
// variable, and `scripts/build-icon-font.mjs` cannot see a name that arrives
// that way — the glyph would be dropped from the shipped subset and render as
// its own name with no network.

export interface Segment<T extends string> {
  id: T
  label: string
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
    <div className="segmented-control" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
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
            onMouseDown={e => e.preventDefault()}
          >
            {s.label}
          </button>
        )
      })}
    </div>
  )
}
