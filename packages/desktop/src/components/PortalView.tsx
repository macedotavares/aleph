import { useRowList } from '../contexts/RowsModelContext.js'
import { RANK } from '../lib/visible-rows.js'
import { useCallback, useEffect, useRef } from 'react'
import { generateKeyBetween, parseRemoteRowId } from '@aleph/shared'
import { CollapseProvider } from '../contexts/CollapseContext.js'
import { InsidePortal } from '../contexts/PortalContext.js'
import { useHoldReveal } from '../contexts/RevealGate.js'
import { ExpansionDepthBoundary } from '../contexts/ExpansionDepthContext.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { usePortalTarget } from '../hooks/usePortalTarget.js'
import { useChildren } from '../hooks/useChildren.js'
import { localDataService } from '../services/local-data-service.js'
import { OutlineItem } from './OutlineItem.js'
import { AddBlockRow } from './AddBlockRow.js'
import { RemoteRows } from './RemoteRows.js'
import { isRemoteRowId } from './outline-item/useRowRemote.js'
import { CollapsibleBody } from './CollapsibleBody.js'
import { RemoveButton } from './buttons/RemoveButton.js'

interface PortalViewProps {
  // Stable id of the host placement the portal lives under. Used to scope
  // close calls and to derive cycle-guard collapse keys.
  hostPlacementId: string
  // The block being peeked at.
  linkId: string
  // Ancestors of the host (root → host's parent), used to detect cycles
  // when the linked block is up the host's own chain.
  hostAncestorIds: string[]
  // Hoist navigation routed up to the outliner.
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onClose: () => void
}

// In-place editable peek into a linked block. Renders the linked node as a
// regular <OutlineItem> inside an isolated CollapseProvider so collapse
// toggles inside the portal don't leak into the main outliner's persisted
// state — same pattern as ReferencesSection.
//
// It opens as a row's children do: held at no height while its target and
// the target's rows load, then grown on the tween, so it arrives whole and
// the rows below move once. It showed an empty box first, its rows a frame
// later, the rows below dropping twice (your recording, 2026-10-22).
// Closing takes it away at once, as before.
export function PortalView(props: PortalViewProps) {
  return (
    <CollapsibleBody open enters className="portal-view-body">
      {isRemoteRowId(props.linkId) ? <RemotePanel {...props} /> : <PortalPanel {...props} />}
    </CollapsibleBody>
  )
}

/**
 * Another person's node, shown in place by its pill's Show node
 * (docs/plans/n5-remote-nodes.md, 4.6): the node itself as the first row,
 * open on what is under it, read only, under the same header and close
 * button. It asks the index nothing: the rows come from the copy the main
 * process checked.
 */
function RemotePanel({ hostPlacementId, linkId, hostAncestorIds, onHoist, onClose }: PortalViewProps) {
  const reference = parseRemoteRowId(linkId)
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.stopPropagation()
        onClose()
      }
    },
    [onClose],
  )
  if (reference === null) return null
  // The host's block is the last of its path. Its place names the node's rows apart from every other rendering.
  const hostId = hostAncestorIds[hostAncestorIds.length - 1] ?? ''
  return (
    <div className="portal-view" onKeyDown={handleKeyDown}>
      <div className="portal-view-header">
        <RemoveButton onClick={onClose} title="Close portal" />
      </div>
      <RemoteRows
        host={{ blockId: hostId, placementId: hostPlacementId, place: `portal:${hostPlacementId}` }}
        parentBlockId={hostAncestorIds[hostAncestorIds.length - 2] ?? ''}
        ancestorIds={hostAncestorIds.slice(0, -1)}
        tagContext={null}
        onHoist={onHoist}
        reference={reference}
        parentId={reference.id}
        depth={0}
        Row={OutlineItem}
        whole
      />
    </div>
  )
}

function PortalPanel({
  hostPlacementId,
  linkId,
  hostAncestorIds,
  onHoist,
  onClose,
}: PortalViewProps) {
  const state = usePortalTarget(linkId)
  // The body around it grows once the target is here; the target's rows
  // and fields hold it too, as they load (`useChildren`).
  useHoldReveal(state.status === 'loading')
  const { items: linkChildren } = useChildren(linkId)
  const { bump } = useDataVersion()
  const ctx = useOutlinerContext()
  const containerRef = useRef<HTMLDivElement>(null)
  // The target's row, under the host row, for the visible-rows model.
  useRowList([RANK.portal], state.status !== 'loading' && state.status !== 'missing' ? [state.target.item.placement.id] : [])

  // A peek shows a link's target, so opening anything in it is a jump, as
  // the link's own click is: the rows carry the target's home path, which
  // you never walked (docs/plans/library-out-of-paths.md, §1).
  const jump = useCallback((blockId: string) => { onHoist(blockId, []) }, [onHoist])

  // Escape-while-focused closes the portal. Bound via capture so it fires
  // before the editor's keydown handlers (which also use Escape for things
  // like dismissing autocomplete popups, but those don't propagate when
  // they're consuming the key).
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.stopPropagation()
        onClose()
      }
    },
    [onClose],
  )

  // Append a new empty child to the linked block — the portal's primary
  // affordance for "do something with this node I just peeked at". Keeps
  // working for leaf nodes (no children, no properties) which would
  // otherwise present a dead-end title row.
  const handleAddChild = useCallback(async () => {
    const lastPos = linkChildren[linkChildren.length - 1]?.placement.position ?? null
    const newItem = await localDataService.createBlock(
      '',
      null,
      linkId,
      generateKeyBetween(lastPos, null),
    )
    bump()
    ctx.requestFocus(newItem.block.id)
  }, [linkChildren, linkId, bump, ctx])

  useEffect(() => {
    if (state.status !== 'missing') return
    // Self-heal: if the link is dangling, drop the portal rather than
    // leaving an empty panel behind. The pill's trashed marker is set
    // separately by useLinkClickHoist.
    onClose()
  }, [state.status, onClose])

  if (state.status === 'loading') {
    return (
      <div className="portal-view portal-view-loading" ref={containerRef}>
        <div className="portal-view-header">
          <RemoveButton onClick={onClose} title="Close portal" />
        </div>
      </div>
    )
  }

  if (state.status === 'missing') {
    return null
  }

  const { target } = state
  // Cycle guard: if the linked block is itself up the host's ancestor
  // chain, the portal would let the user expand back into a position the
  // host already lives under. Default-collapse the inner subtree (same
  // pattern OutlineItem uses for cycle child renderings).
  const isCycle = hostAncestorIds.includes(linkId)
  const innerCollapseKey = isCycle
    ? `cycle:portal:${hostPlacementId}:${linkId}`
    : `portal:${hostPlacementId}:${target.item.placement.id}`

  return (
    <div
      className="portal-view"
      ref={containerRef}
      onKeyDown={handleKeyDown}
    >
      <div className="portal-view-header">
        <RemoveButton onClick={onClose} title="Close portal" />
      </div>
      {/* Keyed by the target as loaded: an editor seeds its text on mount,
          so the row kept showing the first target's text after an Alt+click
          on another link swapped the portal to it (its children and
          properties followed). A fresh row per target, with its own collapse
          state. Not keyed by `linkId`: the old target stays on screen until
          the new one loads, and a row remounted then seeds the old text. */}
      {/* The node shows its own rows, each closed, as rows on a page start:
          a portal that opened every row under it at every depth hung Aleph
          (2026-11-19, Alt+click on Aleph: 17,746 rows, 46 s). Its Relations
          and References groups start closed too (`InsidePortal`). */}
      <CollapseProvider key={target.item.block.id} storageKey={null} rememberAs={`portal:${target.item.block.id}`} defaultCollapsed>
        <InsidePortal.Provider value>
        <ExpansionDepthBoundary>
        <OutlineItem
          item={target.item}
          parentBlockId={target.parentBlockId}
          // Non-collapsible host: portal acts like the references panel —
          // the row inside it should not try to collapse a wrapper parent
          // (there isn't one here).
          parentPlacementId={null}
          // No outdent target above the portal (the host isn't a true
          // grandparent in the org sense). Shift+Tab from inside the
          // portal becomes a no-op, matching references/search panels.
          grandparentBlockId={null}
          siblings={[target.item]}
          selfIndex={0}
          ancestorIds={target.ancestors}
          onHoist={jump}
          collapseKey={innerCollapseKey}
          // Suppress motion's shared-layoutId morph: the linked block is
          // also rendered at its canonical position elsewhere, and we
          // don't want motion to bridge the two.
          disableMorph
          // Always show an "add child" row at the bottom of the portal —
          // it's the affordance that makes the panel useful for childless,
          // property-less nodes (where it'd otherwise be a no-op view).
          belowSlotAppend={<AddBlockRow onAdd={handleAddChild} makesRow />}
        />
        </ExpansionDepthBoundary>
        </InsidePortal.Provider>
      </CollapseProvider>
    </div>
  )
}
