import {
  DAYS_BLOCK_ID,
  TAGS_BLOCK_ID,
  calendarLabel,
  displayTagName,
  isRemoteRowId,
  type CalendarLevel,
} from '@aleph/shared'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Block } from '@aleph/shared'
import { useBlock } from '../hooks/useBlock.js'
import { useHistoryInView } from '../contexts/HistoryContext.js'
import { localDataService } from '../services/local-data-service.js'
import { scrollToPageTop, scrollToRow, useStickyTrail } from '../hooks/useStickyTrail.js'
import { ANCHOR_LABELS } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { anchorSection } from '../lib/sections.js'
import { blockTitleText, contentToPlainText } from '../lib/render-links.js'
import { useShownText } from '../hooks/useShownText.js'
import { calendarLevelAt } from '../lib/calendar.js'
import { isLeftOutOfPath, NETWORK } from '../lib/paths.js'
import { useMarkOnPath } from '../hooks/useMarkOnPath.js'
import { useNodeAuthor } from '../hooks/useNodeAuthor.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { CrumbItem, CrumbPath } from './Crumbs.js'
import { LinkButton, ReleaseButton } from './outline-item/PublishedMark.js'

// The anchors' names, one map for the app (`ANCHOR_LABELS`, `lib/sections.ts`).
const ROOT_LABELS: Readonly<Record<string, string>> = { ...ANCHOR_LABELS, [SHARED_BLOCK_ID]: NETWORK }

interface CrumbProps {
  blockId: string
  rootId: string
  /** The crumb's level, when the trail walks the calendar: it reads as "September", "Friday, 1 May". */
  calendarLevel: CalendarLevel | null
  /** A day's crumb under its year's: the day alone (your answer, 2026-10-28). */
  yearShown?: boolean
  onClick: () => void
  /** The crumb is a tag's block, directly under the Tags anchor. */
  isTag?: boolean
}

/**
 * A crumb's block as it is today, when the past version in view doesn't hold
 * it yet: the path keeps its name, faded, and leads nowhere, where it read
 * "…" and opened an empty page (your answer, 2026-10-18).
 */
function useTodayBlock(blockId: string | null): Block | null {
  const [today, setToday] = useState<Block | null>(null)
  useEffect(() => {
    if (blockId === null) return
    let cancelled = false
    void localDataService.historyTodayBlock(blockId).then((b) => {
      if (!cancelled) setToday(b)
    }).catch(() => { /* why: no version of today, so the bar keeps what it shows. */ })
    return () => { cancelled = true }
  }, [blockId])
  return blockId === null ? null : today
}

interface CrumbLabelFacts {
  blockId: string
  rootId: string
  calendarLevel: CrumbProps['calendarLevel']
  yearShown: boolean
  isTag: boolean
  block: ReturnType<typeof useBlock>['block']
  raw: string
}

/** The words a crumb shows. */
function crumbLabel({ blockId, rootId, calendarLevel, yearShown, isTag, block, raw }: CrumbLabelFacts): string {
  if (blockId === rootId) {
    const known = ROOT_LABELS[rootId]
    if (known) return known
    // Unknown anchor at the root position. This shouldn't happen — every
    // navigable anchor is a real block somewhere in the tree, and the
    // intentional roots (Calendar, Library, Properties) are listed
    // above. Fall back to the block's own content so the UI degrades
    // gracefully, and warn unconditionally so any future routing bug
    // shows up loudly instead of rendering the meaningless 'Home' string.
    // The condition itself shouldn't fire in normal operation; a warn in
    // prod is acceptable because it signals a real upstream bug.
    console.warn('[BreadcrumbBar] Unknown root anchor:', rootId)
    return contentToPlainText(raw)
  }
  const calendar = calendarLevel === null ? null : calendarLabel(calendarLevel, raw, yearShown ? 'never' : 'other-years')
  if (calendar !== null) return calendar
  const label = (block ? blockTitleText(block) : raw).trim() || '…'
  // A tag's page: its name, with spaces.
  return isTag ? displayTagName(label) : label
}

function Crumb({ blockId, rootId, calendarLevel, yearShown = false, isTag = false, onClick }: CrumbProps) {
  const { block: shown, missing } = useBlock(blockId)
  const absent = useHistoryInView() && missing && blockId !== rootId
  const today = useTodayBlock(absent ? blockId : null)
  const block = shown ?? today
  const raw = block?.content.trim() || '…'

  const shownOf = useShownText()
  const label = shownOf(blockId, crumbLabel({ blockId, rootId, calendarLevel, yearShown, isTag, block, raw }), block?.content)

  if (absent) return <CrumbItem label={label} absent />
  return <CrumbItem label={label} node={blockId} section={blockId === rootId ? anchorSection(rootId) : null} onClick={onClick} />
}

interface BreadcrumbBarProps {
  // Stack of ancestor blockIds (bottom → top of hoist history).
  hoistStack: string[]
  // Where the way you came starts in the stack: crumbs are drawn from here
  // (docs/plans/library-out-of-paths.md, §1).
  pathFrom: number
  // Root block id — label derived from ROOT_LABELS.
  rootId: string
  // The page: its title joins the trail once it scrolls out.
  hoistedBlockId: string
  // Pops back to the ancestor at the given stack index.
  onNavigate: (index: number) => void
  /**
   * The page lists days with no title of its own, the continuous calendar
   * (VZ2): the trail reads its rows from the start, and its first is a day.
   */
  days?: boolean | undefined
  /** On the trail's line, at its right end: the continuous calendar's day controls. */
  trailing?: ReactNode
}

/**
 * The path above a page: the way you came through the outline, Pinned left
 * out (`lib/paths.ts`). It starts with "Library" only for a page walked to
 * from the Library page. A jump (a link, Cmd+F, the graph, a pin) shows none.
 *
 * It is the sticky trail (ST1, docs/plans/sticky-trail.md): scrolled, it
 * holds at the top of the view, in the titlebar's band, and grows by the
 * title, then by each row of the page's outline you scroll into. A section
 * starts it as its icon. In someone else's node, their name stands between
 * Network and the node, and opens the list the node is in.
 */
export function BreadcrumbBar({ hoistStack, pathFrom, rootId, hoistedBlockId, onNavigate, days = false, trailing }: BreadcrumbBarProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const { stuck, titleOut, rows } = useStickyTrail(wrapRef, hoistedBlockId, days)
  // The title says it while it shows (`PublishedMark`).
  const mark = useMarkOnPath(titleOut ? [...hoistStack, hoistedBlockId] : hoistStack)
  // Each crumb keeps its index in the stack, so onNavigate pops the right
  // ancestor.
  const visible = hoistStack
    .map((blockId, index) => ({ blockId, index }))
    .filter((c) => c.index >= pathFrom && !isLeftOutOfPath(c.blockId))

  const { showNetworkList } = useNavigationContext()
  const inNetwork = rootId === SHARED_BLOCK_ID ? (hoistStack[1] ?? hoistedBlockId) : undefined
  const author = useNodeAuthor(inNetwork)
  const authorCrumb =
    author === null || inNetwork === undefined
      ? []
      : [<CrumbItem key="author" label={author} onClick={() => { showNetworkList(isRemoteRowId(inNetwork) ? 'public' : 'shared') }} />]

  // On the calendar's pages a crumb's depth in the stack is its level, so a
  // year, a month and a day read from their headings: the path's, the
  // title's, and the open rows' under it, outermost first.
  const levelAt = (depth: number) => (rootId === DAYS_BLOCK_ID ? calendarLevelAt(depth) : null)
  // A day under its year's crumb names the day alone.
  const yearShown = rootId === DAYS_BLOCK_ID && visible.some((c) => calendarLevelAt(c.index) === 'year')

  const crumb = (blockId: string, depth: number, key: string, onClick: () => void, isTag: boolean) => (
    <Crumb
      key={key}
      blockId={blockId}
      rootId={rootId}
      calendarLevel={levelAt(depth)}
      yearShown={yearShown}
      isTag={isTag}
      onClick={onClick}
    />
  )
  const crumbs = [
    ...visible.flatMap((c) => [
      crumb(c.blockId, c.index, `path-${c.index}`, () => { onNavigate(c.index) }, hoistStack[c.index - 1] === TAGS_BLOCK_ID),
      ...(c.index === 0 ? authorCrumb : []),
    ]),
    ...(titleOut
      ? [
          crumb(hoistedBlockId, hoistStack.length, 'title', () => { scrollToPageTop(wrapRef.current) },
            hoistStack[hoistStack.length - 1] === TAGS_BLOCK_ID),
        ]
      : []),
    ...rows.map((r, i) =>
      days
        // The days' list: its first row is a day, and the rows in it are rows.
        ? <Crumb key={r.rowKey} blockId={r.blockId} rootId={rootId} calendarLevel={i === 0 ? 'day' : null} onClick={() => { scrollToRow(wrapRef.current, r.rowKey) }} />
        : crumb(r.blockId, hoistStack.length + 1 + i, r.rowKey, () => { scrollToRow(wrapRef.current, r.rowKey) }, false),
    ),
  ]
  const shown = crumbs.length > 0 || trailing != null

  return (
    // With no path, the trail takes no room in the page until it holds
    // something, so the page sits as it did.
    <div
      ref={wrapRef}
      className={
        trailing != null ? 'sticky-trail sticky-trail--controls'
          : visible.length > 0 ? 'sticky-trail' : 'sticky-trail sticky-trail--floating'
      }
      data-stuck={stuck && shown ? 'true' : undefined}
    >
      {crumbs.length > 0 && (
        <CrumbPath>{crumbs}</CrumbPath>
      )}
      {crumbs.length > 0 && mark !== null && (mark.says === 'behind' ? <ReleaseButton {...mark} /> : <LinkButton blockId={mark.blockId} />)}
      {trailing != null && <div className="sticky-trail-trailing">{trailing}</div>}
    </div>
  )
}
