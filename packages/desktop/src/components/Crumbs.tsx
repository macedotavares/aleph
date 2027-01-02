import { Children, isValidElement, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import type { AncestorEntry } from '@aleph/shared'
import { crumbsToFold, foldedOverflows } from '../lib/crumb-fold.js'
import { pathCrumbs } from '../lib/paths.js'
import { useShownText } from '../hooks/useShownText.js'
import { ContextMenu } from './ContextMenu.js'
import { Icon } from './Icon.js'
import { nodeIconMark } from './NodeIcon.js'
import { useNameId, useNodeIcon } from '../contexts/NodeIconsContext.js'
import { SECTION_ICON_BEARING, SectionIcon } from './SectionIcon.js'
import { anchorSection } from '../lib/sections.js'
import type { Section } from '../contexts/NavigationContext.js'

// The one breadcrumb primitive (architecture audit V5): the path above a
// page and each References entry's path. What a path names is
// `lib/paths.ts`'s rule.

/**
 * A path's frame: full above a page, where it is the page's path
 * (`.breadcrumb-bar`), or compact above a References entry.
 *
 * It stays on one line. When the crumbs don't fit, the ones after the first
 * fold into a `…` that lists them in a popover, and as many of the last as
 * fit stay (`lib/crumb-fold.ts`). A folded crumb stays in the row, out of
 * its flow and unseen, so its width is read as the others' are, whatever
 * is folded: the fold never chases its own tail. A change of room or of a
 * crumb's label (each loads its own) folds again before the frame paints.
 *
 * When even the first, the `…` and the last don't fit, the last ends in its
 * own `…` (`data-tight`), taken off while the widths are read.
 *
 * `end` stands right after the last crumb, whole at every width: the globe of
 * a node on the path whose readers are behind.
 */
export function CrumbPath({ compact = false, end = null, children }: { compact?: boolean; end?: ReactNode; children: ReactNode }) {
  const items = Children.toArray(children)
  const navRef = useRef<HTMLElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const [folded, setFolded] = useState(0)
  const [menu, setMenu] = useState(false)

  const fit = () => {
    const nav = navRef.current
    if (!nav) return
    const slots = [...nav.querySelectorAll<HTMLElement>(':scope > .crumb-slot')]
    const more = nav.querySelector<HTMLElement>(':scope > .crumb-more-slot')
    const gap = parseFloat(getComputedStyle(nav).columnGap) || 0
    delete nav.dataset['tight']
    const widths = slots.map(s => s.getBoundingClientRect().width)
    const moreWidth = more?.getBoundingClientRect().width ?? 0
    const after = nav.querySelector<HTMLElement>(':scope > .crumb-end')
    const room = nav.clientWidth - (after === null ? 0 : after.getBoundingClientRect().width + gap)
    const fold = crumbsToFold(widths, moreWidth, gap, room)
    if (foldedOverflows(widths, fold, moreWidth, gap, room)) nav.dataset['tight'] = ''
    setFolded(fold)
  }
  const fitRef = useRef(fit)
  fitRef.current = fit

  // When the crumbs change, and whenever the room or a crumb's width
  // changes. Each measure is a layout of the page, so a render that keeps
  // the crumbs asks for none (the continuous calendar's trail renders as
  // each row passes under its line, 2026-10-16).
  const crumbKeys = items.map(i => (isValidElement(i) ? String(i.key) : '')).join('\u0000')
  const ends = end !== null
  useLayoutEffect(() => { fitRef.current() }, [crumbKeys, compact, ends])
  const observer = useRef<ResizeObserver | null>(null)
  useLayoutEffect(() => {
    const nav = navRef.current
    if (!nav) return
    observer.current ??= new ResizeObserver(() => { flushSync(() => { fitRef.current() }) })
    const ro = observer.current
    ro.disconnect()
    ro.observe(nav)
    for (const slot of nav.querySelectorAll(':scope > .crumb-slot')) ro.observe(slot)
  }, [crumbKeys])
  useLayoutEffect(() => () => observer.current?.disconnect(), [])

  const hidden = (i: number) => i >= 1 && i <= folded

  // The `…` sits after the first crumb, measured even while nothing folds.
  const more = (
    <span key="crumb-more" className={folded > 0 ? 'crumb-more-slot' : 'crumb-more-slot crumb-slot--folded'} aria-hidden={folded === 0 || undefined}>
      <span className="crumb-segment">
        <button
          ref={moreRef}
          type="button"
          className="crumb-more"
          aria-haspopup="menu"
          aria-expanded={menu}
          aria-label={`${folded} more`}
          onClick={() => { setMenu(m => !m) }}
        >
          <Icon name="more_horizontal" size={16} />
        </button>
        <span className="crumb-sep"><Icon name="chevron_right" size={12} /></span>
      </span>
    </span>
  )
  const row: ReactNode[] = []
  items.forEach((item, i) => {
    row.push(
      <span
        key={isValidElement(item) && item.key !== null ? item.key : i}
        className={hidden(i) ? 'crumb-slot crumb-slot--folded' : 'crumb-slot'}
        aria-hidden={hidden(i) || undefined}
      >
        {item}
      </span>,
    )
    if (i === 0) row.push(more)
  })

  return (
    <nav ref={navRef} className={compact ? 'crumbs crumbs--compact' : 'crumbs breadcrumb-bar'}>
      {row}
      {ends && <span className="crumb-end">{end}</span>}
      {menu && folded > 0 && (
        <ContextMenu onClose={() => { setMenu(false) }} anchorRef={moreRef} className="app-menu crumb-menu">
          {/* A pick closes the list once it has opened the place: on the way
              up, since a close on the way down unmounts the crumb before its
              own click runs. */}
          <div role="menu" onClick={() => { setMenu(false) }}>
            {items.slice(1, folded + 1)}
          </div>
        </ContextMenu>
      )}
    </nav>
  )
}

/**
 * One crumb and the chevron after it. With no `onClick` it names a place it
 * can't open. A section's crumb shows the section's icon in place of its
 * name (ST1), the name kept for the tooltip and screen readers; `named`
 * shows the name beside the icon, for a path that is the section alone.
 * A path draws no chevron after its last crumb (CSS). Any other crumb
 * draws its node's icon before its name (`node`).
 */
export function CrumbItem({ label, onClick, section, node, absent = false, named = false }: { label: string; onClick?: () => void; section?: Section | null; node?: string; absent?: boolean; named?: boolean }) {
  const own = section ? undefined : node
  const icon = useNodeIcon(own)
  const nameId = useNameId(own)
  const shown = section
    ? named
      ? <><SectionIcon section={section} /><span className="crumb-name">{label}</span></>
      : <><SectionIcon section={section} /><span className="crumb-label-hidden">{label}</span></>
    : <>{nodeIconMark(icon, 'node-icon--crumb')}{label.length > 30 ? label.slice(0, 30) + '…' : label}</>
  const modifiers = section ? (named ? ' crumb--icon crumb--named' : ' crumb--icon') : ''
  // Where the icon's outline starts in its box, for the path that lines it
  // up with its row's first letter (outliner.css).
  const style = section ? ({ '--icon-bearing': SECTION_ICON_BEARING[section] } as CSSProperties) : undefined
  return (
    <span className="crumb-segment" data-name-id={nameId}>
      {onClick ? (
        <button className={`crumb${modifiers}`} style={style} onClick={onClick} title={label}>{shown}</button>
      ) : (
        <span
          className={`crumb${modifiers} crumb--static${absent ? ' crumb--absent' : ''}`}
          style={style}
          title={absent ? `${label}: not in this version` : label}
        >
          {shown}
        </span>
      )}
      <span className="crumb-sep"><Icon name="chevron_right" size={12} /></span>
    </span>
  )
}

/**
 * The path above a listed entry, from the index's ancestors. `onNavigate`
 * gets the crumb's index in the full path. Draws nothing when the path names
 * no place (a node in the Library alone). A path that is a section alone
 * names it beside its icon ("Home"; your answer of 2026-11-13).
 *
 * The Trash's value entry decorates it (docs/plans/restore-puts-links-back.md):
 * `field` is one more crumb, the field's name, which opens what the path's
 * last crumb opens; `closedFrom` draws the crumbs from that index on, and the
 * field's, as places that open nothing (a row in the Trash too).
 */
export function EntryPath({
  ancestors,
  onNavigate,
  libraryAlone = false,
  field,
  closedFrom,
}: {
  ancestors: AncestorEntry[]
  onNavigate: (index: number) => void
  /** The Trash names the Library when it was the entry's only place. */
  libraryAlone?: boolean
  /** A last crumb after the path: the field a value's entry came from. */
  field?: string | undefined
  /** The index in the full path from which crumbs open nothing. */
  closedFrom?: number | undefined
}) {
  const shown = useShownText()
  const crumbs = pathCrumbs(ancestors, { libraryAlone, shown })
  if (crumbs.length === 0 && field === undefined) return null
  const closed = (index: number) => closedFrom !== undefined && index >= closedFrom
  const last = ancestors.length - 1
  return (
    <CrumbPath compact>
      {crumbs.map((c) => (
        <CrumbItem
          key={c.blockId}
          label={c.label}
          node={c.blockId}
          section={anchorSection(c.blockId)}
          named={crumbs.length === 1 && field === undefined}
          {...(closed(c.index) ? {} : { onClick: () => { onNavigate(c.index) } })}
        />
      ))}
      {field !== undefined && (
        <CrumbItem key={`field:${field}`} label={field} {...(closed(last) || last < 0 ? {} : { onClick: () => { onNavigate(last) } })} />
      )}
    </CrumbPath>
  )
}
