import { isRestingView, type BlockView } from '@aleph/shared'
import { Icon } from './Icon.js'
import { Button } from './buttons/Button.js'
import { usePageViewOptions } from '../contexts/PageViewOptions.js'
import { useOrphansOnly } from './LibraryFilter.js'

// The page title's View button (V1 review, docs/plans/views.md): View…
// one click away, at the title's top right, shown while the pointer is over
// the title, and all the time while the list has a view (review,
// 2026-10-09). A dot on it says so: a sort, a group, done tasks hidden, or
// the Library's orphans alone. The Library's own view, Created, newest
// first, shows none (2026-11-13). A press toggles the page's View options in
// line under the title (D147), and the button is pressed while they are open.

export function PageViewButton({
  blockId,
  view,
}: {
  blockId: string
  view: BlockView | undefined
}) {
  const options = usePageViewOptions()
  const orphansOnly = useOrphansOnly(blockId)
  const on = !isRestingView(blockId, view) || orphansOnly
  return (
    <Button
      variant="ghost"
      className={on ? 'page-view-button is-on' : 'page-view-button'}
      aria-label={on ? 'View, set' : 'View'}
      aria-expanded={options.open}
      aria-controls={options.regionId}
      pressed={options.open}
      title="View…"
      onMouseDown={(e) => { e.preventDefault() }}
      onClick={(e) => { options.toggle(e.detail === 0) }}
    >
      <Icon name="options" size={20} />
      {on && <span className="page-view-button-dot" aria-hidden="true" />}
    </Button>
  )
}
