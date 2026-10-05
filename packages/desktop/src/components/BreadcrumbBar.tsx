import { ANCHOR_LABELS,
  LIBRARY_BLOCK_ID,
  DAYS_BLOCK_ID,
  NON_NAVIGABLE_ANCHOR_IDS,
  PROPERTIES_BLOCK_ID,
  SCHEMA_BLOCK_ID,
  TAGS_BLOCK_ID,
  displayTagName,
} from '@aleph/shared'
import { useBlock } from '../hooks/useBlock.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { blockTitleText, contentToPlainText } from '../lib/render-links.js'
import { formatDayLabel, MONTH_NAMES } from '../lib/calendar.js'
import { formatPropertyName } from '../lib/property-display.js'
import { Icon } from './Icon.js'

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

  return (
    <button className="breadcrumb-crumb" onClick={onClick} title={label}>
      {label.length > 30 ? label.slice(0, 30) + '…' : label}
    </button>
  )
}

interface BreadcrumbBarProps {
  // Stack of ancestor blockIds (bottom → top of hoist history).
  hoistStack: string[]
  // Root block id — label derived from ROOT_LABELS.
  rootId: string
  // Pops back to the ancestor at the given stack index.
  onNavigate: (index: number) => void
  // When the hoisted block is an orphan property value, this is the
  // property key (human-readable). Rendered as a non-clickable suffix so
  // the user sees *where* the value lives.
  propertyContext?: string | null
}

export function BreadcrumbBar({ hoistStack, rootId, onNavigate, propertyContext }: BreadcrumbBarProps) {
  const { navigateToSection } = useNavigationContext()
  // ROOT and SCHEMA are left out of every path (the outliner roots at Tags or
  // Properties). Filter them out defensively in case one leaks through the
  // navigation stack — but preserve the original index so onNavigate still
  // pops the correct ancestor from `hoistStack`.
  //
  // A tag's or a property's page names its section first, Schema › Tags,
  // where the Schema switcher used to say it (2026-10-05). The crumb opens
  // the section where it lands, on Tags.
  const inSchema = rootId === TAGS_BLOCK_ID || rootId === PROPERTIES_BLOCK_ID
  const visible = hoistStack
    .map((blockId, index) => ({ blockId, index }))
    .filter((c) => !NON_NAVIGABLE_ANCHOR_IDS.has(c.blockId))

  // When the breadcrumb walks the calendar tree, fetch the year and month
  // blocks once here so the day-node crumb (index 3 in stack) can render as
  // "Friday, 1 May" rather than just "1".
  const isCalendar = rootId === DAYS_BLOCK_ID
  const yearBlockId = isCalendar ? hoistStack[1] : null
  const monthBlockId = isCalendar ? hoistStack[2] : null
  const { block: yearBlock } = useBlock(yearBlockId ?? '')
  const { block: monthBlock } = useBlock(monthBlockId ?? '')

  if (visible.length === 0 && !propertyContext) return null

  return (
    <nav className="breadcrumb-bar">
      {inSchema && visible.length > 0 && (
        <span className="breadcrumb-segment">
          <button
            className="breadcrumb-crumb"
            onClick={() => navigateToSection('schema', { resetToRoot: true })}
            title={ROOT_LABELS[SCHEMA_BLOCK_ID]}
          >
            {ROOT_LABELS[SCHEMA_BLOCK_ID]}
          </button>
          <span className="breadcrumb-sep"><Icon name="chevron_right" size={12} /></span>
        </span>
      )}
      {visible.map((c) => {
        // Calendar day node lives at hoistStack[3]: Days > year > month > day.
        const isDayCrumb = isCalendar && c.index === 3
        return (
          <span key={c.index} className="breadcrumb-segment">
            <Crumb
              blockId={c.blockId}
              rootId={rootId}
              yearLabel={isDayCrumb ? yearBlock?.content ?? null : null}
              monthLabel={isDayCrumb ? monthBlock?.content ?? null : null}
              isTag={hoistStack[c.index - 1] === TAGS_BLOCK_ID}
              onClick={() => onNavigate(c.index)}
            />
            <span className="breadcrumb-sep"><Icon name="chevron_right" size={12} /></span>
          </span>
        )
      })}
      {propertyContext && (
        <span className="breadcrumb-segment">
          {(() => {
            const label = formatPropertyName(propertyContext)
            const truncated = label.length > 30 ? label.slice(0, 30) + '…' : label
            return (
              <span className="breadcrumb-crumb breadcrumb-crumb--static" title={label}>
                {truncated}
              </span>
            )
          })()}
          <span className="breadcrumb-sep"><Icon name="chevron_right" size={12} /></span>
        </span>
      )}
    </nav>
  )
}
