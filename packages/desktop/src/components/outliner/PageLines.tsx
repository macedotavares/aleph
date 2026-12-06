import { isRestingView, NO_VIEW } from '@aleph/shared'
import { useBlock } from '../../hooks/useBlock.js'
import { useMadeIn } from '../../hooks/useMadeIn.js'
import { useNavigationContext } from '../../contexts/NavigationContext.js'
import { useOrphansOnly } from '../LibraryFilter.js'
import { PageViewButton } from '../PageViewButton.js'
import { ViewChip } from '../ViewChip.js'

/**
 * Where the page's node was made (docs/plans/where-made.md), under its
 * title: "Made in Casa", the place alone, opening its page, where the places
 * above it are followed by its field (your answer of 2026-11-17). Nothing for
 * a node that recorded none. Its words change in place.
 */
export function MadeInLine({ blockId }: { blockId: string }) {
  const places = useMadeIn(blockId)
  const { jumpToBlock } = useNavigationContext()
  const place = places[0]
  if (place === undefined) return null
  return (
    <div className="page-made-in">
      Made in{' '}
      <button type="button" className="page-made-in-place" onClick={() => void jumpToBlock(place.id, 'link')}>
        {place.name}
      </button>
    </div>
  )
}

/**
 * A section's title: its name, with the View button at its top right and the
 * view's chip under it, as a hoisted page's title has them (V1,
 * docs/plans/views.md). Every section's list takes a view like any other,
 * written on the anchor's drawer: Home's and the Library's (TASKS.md,
 * 2026-10-11: "No View options in Library, Home, or Calendar nodes"), and
 * Tags' and Properties' since 2026-10-20, where a tag's and a property's own
 * page still keep the schema's order.
 */
export function SectionTitle({ title, blockId }: { title: string; blockId: string }) {
  const { block } = useBlock(blockId)
  return (
    <div className="section-title-wrapper">
      <div className="section-title">{title}</div>
      <PageViewButton blockId={blockId} view={block?.view} />
    </div>
  )
}

/**
 * How the page's list shows (V1): the view's chip on a line of its own right
 * above the list, under the page's Properties or a search node's setup, as
 * on a row. Under the title it read as the Properties' and met the title's
 * tags (2026-10-11). Its own component, so a change to the block re-renders
 * the line alone.
 */
export function PageViewLine({ blockId }: { blockId: string }) {
  const { block } = useBlock(blockId)
  const orphansOnly = useOrphansOnly(blockId)
  if ((block?.view === undefined || isRestingView(blockId, block.view)) && !orphansOnly) return null
  return (
    <div className="hoist-title-view">
      <ViewChip blockId={blockId} view={block?.view ?? NO_VIEW} />
    </div>
  )
}
