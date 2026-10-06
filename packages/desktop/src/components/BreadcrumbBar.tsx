import { ANCHOR_LABELS,
  DAYS_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  SCHEMA_BLOCK_ID,
  TAGS_BLOCK_ID,
  displayTagName,
} from '@aleph/shared'
import { useBlock } from '../hooks/useBlock.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { blockTitleText, contentToPlainText } from '../lib/render-links.js'
import { formatDayLabel, MONTH_NAMES } from '../lib/calendar.js'
import { isLeftOutOfTrail } from '../lib/paths.js'
import { CrumbItem, CrumbTrail } from './Crumbs.js'

// The anchors' names, one map for the app (`@aleph/shared`).
const ROOT_LABELS = ANCHOR_LABELS

interface CrumbProps {
  blockId: string
  rootId: string
  // Calendar parents above this crumb, in order, so we can format day-node
  // crumbs as "Friday, 1 May". Only year and month parents are needed.
  yearLabel: string | null
  monthLabel: string | null
  onClick: () => void
  /** The crumb is a tag's block, directly under the Tags anchor. */
  isTag?: boolean
}

function Crumb({ blockId, rootId, yearLabel, monthLabel, isTag = false, onClick }: CrumbProps) {
  const { block } = useBlock(blockId)
  const raw = block?.content?.trim() || '…'

  let label: string
  if (blockId === rootId) {
    const known = ROOT_LABELS[rootId]
    if (known) {
      label = known
    } else {
      // Unknown anchor at the root position. This shouldn't happen — every
      // navigable anchor is a real block somewhere in the tree, and the
      // intentional roots (Calendar, Library, Properties) are listed
      // above. Fall back to the block's own content so the UI degrades
      // gracefully, and warn unconditionally so any future routing bug
      // shows up loudly instead of rendering the meaningless 'Home' string.
      // The condition itself shouldn't fire in normal operation; a warn in
      // prod is acceptable because it signals a real upstream bug.
      console.warn('[BreadcrumbBar] Unknown root anchor:', rootId)
      label = contentToPlainText(raw)
    }
  } else {
    const dayNum = /^\d+$/.test(raw) ? parseInt(raw, 10) : null
    const year = yearLabel ? parseInt(yearLabel, 10) : null
    if (
      dayNum != null
      && year != null
      && !Number.isNaN(year)
      && monthLabel
      && MONTH_NAMES.includes(monthLabel)
    ) {
      label = formatDayLabel(dayNum, monthLabel, year)
    } else {
      label = (block ? blockTitleText(block) : raw).trim() || '…'
      // A tag's page: its name, with spaces.
      if (isTag) label = displayTagName(label)
    }
  }

  return <CrumbItem label={label} onClick={onClick} />
}

interface BreadcrumbBarProps {
  // Stack of ancestor blockIds (bottom → top of hoist history).
  hoistStack: string[]
  // Where the way you came starts in the stack: crumbs are drawn from here
  // (docs/plans/library-out-of-paths.md, §1).
  trailFrom: number
  // Root block id — label derived from ROOT_LABELS.
  rootId: string
  // Pops back to the ancestor at the given stack index.
  onNavigate: (index: number) => void
}

/**
 * The trail above a page: the way you came through the outline, Pinned left
 * out (`lib/paths.ts`). It starts with "Library" only for a page walked to
 * from the Library page. A jump (a link, Cmd+F, the graph, a pin) shows none.
 */
export function BreadcrumbBar({ hoistStack, trailFrom, rootId, onNavigate }: BreadcrumbBarProps) {
  const { navigateToSection } = useNavigationContext()
  // A tag's or a property's page names its section first, Schema › Tags,
  // where the Schema switcher used to say it (2026-10-05). The crumb opens
  // the section where it lands, on Tags. Each crumb keeps its index in the
  // stack, so onNavigate pops the right ancestor.
  const inSchema = rootId === TAGS_BLOCK_ID || rootId === PROPERTIES_BLOCK_ID
  const visible = hoistStack
    .map((blockId, index) => ({ blockId, index }))
    .filter((c) => c.index >= trailFrom && !isLeftOutOfTrail(c.blockId))

  // When the breadcrumb walks the calendar tree, fetch the year and month
  // blocks once here so the day-node crumb (index 3 in stack) can render as
  // "Friday, 1 May" rather than just "1".
  const isCalendar = rootId === DAYS_BLOCK_ID
  const yearBlockId = isCalendar ? hoistStack[1] : null
  const monthBlockId = isCalendar ? hoistStack[2] : null
  const { block: yearBlock } = useBlock(yearBlockId ?? '')
  const { block: monthBlock } = useBlock(monthBlockId ?? '')

  if (visible.length === 0) return null

  return (
    <CrumbTrail>
      {inSchema && (
        <CrumbItem
          label={ROOT_LABELS[SCHEMA_BLOCK_ID] ?? 'Schema'}
          onClick={() => navigateToSection('schema', { resetToRoot: true })}
        />
      )}
      {visible.map((c) => {
        // Calendar day node lives at hoistStack[3]: Days > year > month > day.
        const isDayCrumb = isCalendar && c.index === 3
        return (
          <Crumb
            key={c.index}
            blockId={c.blockId}
            rootId={rootId}
            yearLabel={isDayCrumb ? yearBlock?.content ?? null : null}
            monthLabel={isDayCrumb ? monthBlock?.content ?? null : null}
            isTag={hoistStack[c.index - 1] === TAGS_BLOCK_ID}
            onClick={() => onNavigate(c.index)}
          />
        )
      })}
    </CrumbTrail>
  )
}
