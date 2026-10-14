import { useRef, useState } from 'react'
import { isNoView, type BlockView } from '@aleph/shared'
import { Icon } from './Icon.js'
import { ViewPanel } from './ViewPanel.js'
import { useOrphansOnly } from './LibraryFilter.js'

// The page title's View button (V1 review, docs/plans/views.md): View…
// one click away, at the title's top right, shown while the pointer is over
// the title, and all the time while the list has a view (review,
// 2026-10-09). A dot on it says so: a sort, a group, done tasks hidden, or
// the Library's orphans alone.

export function PageViewButton({
  blockId,
  parentBlockId,
  view,
}: {
  blockId: string
  parentBlockId: string | null
  view: BlockView | undefined
}) {
  const ref = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const orphansOnly = useOrphansOnly(blockId)
  const on = !isNoView(view) || orphansOnly
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={on ? 'btn btn--ghost page-view-button is-on' : 'btn btn--ghost page-view-button'}
        aria-label={on ? 'View, set' : 'View'}
        aria-expanded={open}
        title="View…"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="options" size={20} />
        {on && <span className="page-view-button-dot" aria-hidden="true" />}
      </button>
      {open && (
        <ViewPanel blockId={blockId} parentBlockId={parentBlockId} anchorEl={ref.current} trigger={ref.current} onClose={() => setOpen(false)} />
      )}
    </>
  )
}
