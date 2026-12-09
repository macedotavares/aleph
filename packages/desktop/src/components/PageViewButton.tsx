import { useRef, useState } from 'react'
import { isRestingView, type BlockView } from '@aleph/shared'
import { Icon } from './Icon.js'
import { Button } from './buttons/Button.js'
import { ViewPanel } from './ViewPanel.js'
import { useOrphansOnly } from './LibraryFilter.js'

// The page title's View button (V1 review, docs/plans/views.md): View…
// one click away, at the title's top right, shown while the pointer is over
// the title, and all the time while the list has a view (review,
// 2026-10-09). A dot on it says so: a sort, a group, done tasks hidden, or
// the Library's orphans alone. The Library's own view, Created, newest
// first, shows none (2026-11-13).

export function PageViewButton({
  blockId,
  view,
}: {
  blockId: string
  view: BlockView | undefined
}) {
  const ref = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const orphansOnly = useOrphansOnly(blockId)
  const on = !isRestingView(blockId, view) || orphansOnly
  return (
    <>
      <Button
        ref={ref}
        variant="ghost"
        className={on ? 'page-view-button is-on' : 'page-view-button'}
        aria-label={on ? 'View, set' : 'View'}
        aria-expanded={open}
        pressed={open}
        title="View…"
        onMouseDown={(e) => { e.preventDefault() }}
        onClick={() => { setOpen((o) => !o) }}
      >
        <Icon name="options" size={20} />
        {on && <span className="page-view-button-dot" aria-hidden="true" />}
      </Button>
      {open && (
        <ViewPanel blockId={blockId} anchorEl={ref.current} trigger={ref.current} onClose={() => { setOpen(false) }} />
      )}
    </>
  )
}
