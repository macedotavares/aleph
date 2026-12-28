import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { DEPTH_MOST, ROWS_FIRST, ROWS_MORE, remoteRowId, type BlockWithPlacement, type RemoteReference, type RemoteRow, type RemoteUnder } from '@aleph/shared'
import { useCollapseContext, useCollapsed, CollapseProvider } from '../contexts/CollapseContext.js'
import { ExpansionDepthBoundary } from '../contexts/ExpansionDepthContext.js'
import { ReadOnlyRows } from '../contexts/OutlinerContext.js'
import { useHoldReveal } from '../contexts/RevealGate.js'
import { HiddenRows, RowList } from '../contexts/RowsModelContext.js'
import { useRemoteHead, useRemoteUnder } from '../hooks/useRemoteNode.js'
import { remoteRow } from '../lib/decoration.js'
import { freezeOutline } from '../lib/freeze-outline.js'
import { GROUPS, OVER } from '../lib/remote-words.js'
import { RANK } from '../lib/visible-rows.js'
import { RemoteFieldRows } from './RemoteFieldRows.js'
import { ShowMoreRows } from './ShowMoreRows.js'
import { RemoteNodeContext, type RemoteNodeScope } from './outline-item/useRowRemote.js'
import type { OutlineItemProps } from './outline-item/row-shared'

// The rows under another person's node (docs/plans/n5-remote-nodes.md, 4.6,
// 4.10, D22 and D23): a decoration of the row that is the node, or of a row
// under it (rule §10), drawn after its own rows as a formula's list is
// (`FormulaListRows`). Each row is the row primitive, drawn from no block:
// an item whose id starts with `remote:` and carries its facts, so it reads
// nothing as it mounts, with the decoration `remoteRow()`, in a read-only
// outline that no selection and no arrow stops in. Typing, Enter, Tab, cut,
// paste, a drag and the row's menu are stopped before they reach a row
// (`freezeOutline`); the text can be selected and copied.
//
// Its limits are the reader's own (4.10): a list draws its first 50 rows and
// 200 more at each press, the levels end at 50 with a line, a node that is
// its own ancestor shows nothing under it (`useRowRemote`), and each row
// starts folded.
//
// Motion: the rows arrive as a row's children do, the body held shut until
// they are read (`RevealGate`, then the row's `CollapsibleBody` over `slow`).
// A new copy changes them in place and no row travels (motion rule 2); a row
// the author took away leaves at once.

interface RemoteRowsProps {
  /**
   * The row the list stands under (the reader's row that is the node, a row
   * under it, or the portal's host): its block, its placement, and the place
   * the places of the rows under it start from, so every rendering of a node
   * is told apart.
   */
  host: { blockId: string; placementId: string | undefined; place: string }
  /** The block that row sits under, and the path down to it, itself left out. */
  parentBlockId: string
  ancestorIds: string[]
  tagContext: string | null
  onHoist: OutlineItemProps['onHoist']
  /** The reference the rows are read in, the node whose rows these are, and the level they stand at under the reference. */
  reference: RemoteReference
  parentId: string
  depth: number
  /** The row primitive, handed down by the row that draws this list: imported here, it would close a cycle of imports. */
  Row: ComponentType<OutlineItemProps>
  /** Draws the node itself as the first row, open, for the portal a link's Show node opens. */
  whole?: boolean
  /** With `whole`: the node stands folded, as a row of a list does, and `onOpened` hears it open. */
  folded?: boolean
  onOpened?: () => void
  /** The list's own menu, at the point pressed. Without one the rows have none. */
  onMenu?: (at: { x: number; y: number }) => void
}

const REMOTE_ROW = remoteRow()

/** A row as the row primitive takes it: no block of the reader's, its text and facts the copy's (D22). */
function remoteItem(row: RemoteRow, reference: RemoteReference, parent: { place: string; rowId: string }, place: string, index: number): BlockWithPlacement {
  const id = remoteRowId({ ...reference, id: row.id })
  return {
    block: { id, content: row.content, type: null, kind: null, createdAt: 0, updatedAt: 0, ...(row.task === null ? {} : { task: row.task }) },
    placement: { id: place, blockId: id, parentId: parent.rowId, position: String(index).padStart(6, '0'), createdAt: 0 },
    placementCount: 1,
    referenceCount: 0,
    tags: [],
    isClone: false,
    facts: { places: 1, children: 0, tasks: { done: 0, total: 0 }, fields: 'none', links: {} },
  }
}

/**
 * The items for `rows`, each with a place of its own: the place of the row it
 * stands under and its node's id, so every rendering of a node is told apart
 * and a different node at the same index mounts a row of its own.
 */
function remoteItems(rows: readonly RemoteRow[], reference: RemoteReference, parent: { place: string; rowId: string }): BlockWithPlacement[] {
  const seen = new Map<string, number>()
  return rows.map((row, index) => {
    const times = (seen.get(row.id) ?? 0) + 1
    seen.set(row.id, times)
    const place = `${parent.place}/${row.id}${times === 1 ? '' : `#${times}`}`
    return remoteItem(row, reference, parent, place, index)
  })
}

/** Inside the rows' region, and no Show more press: what `freezeOutline` stops. */
function frozenIn(region: HTMLElement | null, target: EventTarget | null): boolean {
  if (region === null || !(target instanceof Node) || !region.contains(target)) return false
  return !(target instanceof Element && target.closest('.outline-show-more') !== null)
}

export function RemoteRows(props: RemoteRowsProps) {
  const outer = useContext(RemoteNodeContext)
  // A list inside another takes the outline its first one set up.
  if (outer !== null) return <RemoteList {...props} />
  return <RemoteOutline {...props} />
}

/** The first list under a reference: a read-only outline of its own, its rows folded at first and frozen. */
function RemoteOutline(props: RemoteRowsProps) {
  const region = useRef<HTMLDivElement>(null)
  useEffect(() => freezeOutline((target) => frozenIn(region.current, target), { contextMenu: true }), [])
  const { onMenu } = props
  useEffect(() => {
    if (onMenu === undefined) return
    // On the window, which hears the press before the document stops it.
    const open = (e: MouseEvent): void => {
      if (frozenIn(region.current, e.target)) onMenu({ x: e.clientX, y: e.clientY })
    }
    window.addEventListener('contextmenu', open, true)
    return () => {
      window.removeEventListener('contextmenu', open, true)
    }
  }, [onMenu])
  return (
    <div ref={region} className="remote-rows">
      <ReadOnlyRows>
        <CollapseProvider storageKey={null} defaultCollapsed>
          <ExpansionDepthBoundary>
            <RemoteList {...props} />
          </ExpansionDepthBoundary>
        </CollapseProvider>
      </ReadOnlyRows>
    </div>
  )
}

/** One list: the node itself for the portal, or the node's properties and the rows under it, which end at `DEPTH_MOST` levels with a line. */
function RemoteList(props: RemoteRowsProps) {
  if (props.whole === true) return <WholeNode {...props} />
  if (props.depth > DEPTH_MOST) return <p className="remote-note remote-note--over">{OVER.depth}</p>
  return <UnderList {...props} />
}

/** The node itself, as the first row of a portal, open on what is under it. */
function WholeNode(props: RemoteRowsProps) {
  const head = useRemoteHead(props.reference)
  useHoldReveal(head === null)
  const scope = useMemo<RemoteNodeScope>(() => ({ reference: props.reference, depth: 0, ancestors: [] }), [props.reference])
  const rows = head?.row == null ? NO_ROWS : [head.row]
  return (
    <RemoteNodeContext.Provider value={scope}>
      <RowsOf {...props} rows={rows} total={rows.length} more={null} over="none" />
    </RemoteNodeContext.Provider>
  )
}

const NO_ROWS: readonly RemoteRow[] = []

/** The properties and the rows under one node, with the line that sends the reader to the public page for what Aleph didn't read or keep. */
function UnderList(props: RemoteRowsProps) {
  const { reference, parentId, depth } = props
  const outer = useContext(RemoteNodeContext)
  const view = useRemoteUnder(reference, parentId)
  const under = view?.under ?? null
  // The body opening around the list grows once the rows are read.
  useHoldReveal(view !== null && under === null)
  const scope = useMemo<RemoteNodeScope>(() => ({ reference, depth, ancestors: [...(outer?.ancestors ?? []), parentId] }), [reference, depth, outer, parentId])
  if (under === null) return null
  return (
    <RemoteNodeContext.Provider value={scope}>
      <RemoteFieldRows fields={under.fields} />
      <RowsOf {...props} rows={under.rows} total={under.total} more={view?.more ?? null} over={under.over} />
    </RemoteNodeContext.Provider>
  )
}

/** The rows of a list, its first 50 and 200 more at each press, each the row primitive, and the line for what Aleph didn't read or keep. */
function RowsOf({
  host,
  parentBlockId,
  ancestorIds,
  tagContext,
  onHoist,
  reference,
  parentId,
  Row,
  whole = false,
  folded = false,
  onOpened,
  rows,
  total,
  more,
  over,
}: RemoteRowsProps & { rows: readonly RemoteRow[]; total: number; more: (() => void) | null; over: RemoteUnder['over'] }) {
  const [shown, setShown] = useState(ROWS_FIRST)
  const place = host.place
  const parent = useMemo(() => ({ place, rowId: remoteRowId({ ...reference, id: parentId }) }), [place, reference, parentId])
  const items = useMemo(() => remoteItems(rows, reference, parent), [rows, reference, parent])
  // A press asks for the next page once the rows drawn pass the rows held.
  useEffect(() => {
    if (shown > rows.length && rows.length < total) more?.()
  }, [shown, rows.length, total, more])
  const drawn = items.slice(0, shown)
  const left = Math.max(0, total - drawn.length)
  const moreKey = `stop:more-remote:${parent.place}`
  const under = [...ancestorIds, host.blockId]
  return (
    <div className="remote-list" role={whole ? undefined : 'group'} aria-label={whole ? undefined : GROUPS.nodes}>
      <RowList rank={[RANK.remote]} keys={[...drawn.map((row) => row.placement.id), ...(left > 0 ? [moreKey] : [])]} />
      <HiddenRows>
        {drawn.map((row, index) => (
          <OpenFirst key={row.placement.id} open={whole && !folded} onOpened={whole ? onOpened : undefined} collapseKey={row.placement.id}>
            <Row
              item={row}
              decorationOverrides={REMOTE_ROW}
              parentBlockId={host.blockId}
              tagContext={tagContext}
              parentPlacementId={host.placementId}
              grandparentBlockId={parentBlockId}
              siblings={drawn}
              selfIndex={index}
              ancestorIds={under}
              onHoist={onHoist}
              // A copy of the author's node: no morph with anything on the page.
              disableMorph
            />
          </OpenFirst>
        ))}
      </HiddenRows>
      {left > 0 && (
        <ShowMoreRows
          stopKey={moreKey}
          count={Math.min(left, ROWS_MORE)}
          onShow={() => {
            setShown((n) => n + ROWS_MORE)
          }}
        />
      )}
      {/* Once every row is drawn, what Aleph didn't read or keep is on the author's public page. */}
      {left === 0 && over !== 'none' && <p className="remote-note remote-note--over">{OVER[over]}</p>}
    </div>
  )
}

/** A row opened before its first paint: the node itself in a portal, which shows what is under it. Any other row is left as it is. */
function OpenFirst({ open, onOpened, collapseKey, children }: { open: boolean; onOpened: (() => void) | undefined; collapseKey: string; children: ReactNode }) {
  const { ensureExpanded } = useCollapseContext()
  const collapsed = useCollapsed(collapseKey)
  useLayoutEffect(() => {
    if (open) ensureExpanded(collapseKey)
  }, [open, collapseKey, ensureExpanded])
  const told = useRef(onOpened)
  useLayoutEffect(() => {
    told.current = onOpened
  })
  useEffect(() => {
    if (!collapsed) told.current?.()
  }, [collapsed])
  return children
}
