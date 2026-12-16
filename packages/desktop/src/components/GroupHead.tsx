import { useRef } from 'react'
import type { BlockWithPlacement, ViewGroup } from '@aleph/shared'
import { useBlock } from '../hooks/useBlock.js'
import { useInlineFormulas } from '../hooks/useInlineFormulas.js'
import { useShownLinks } from '../hooks/useShownText.js'
import { listingRow } from '../lib/decoration.js'
import { renderLinksHTML } from '../lib/render-links.js'
import { OutlineItem } from './OutlineItem.js'
import { useDocumentLayout } from '../contexts/DocumentLayoutContext.js'

// A group's head in a list's view (V1, docs/plans/views.md). A value that is
// a node heads its group as that node's row (rule §10), in a header's
// dress: the caption size, its bullet hidden, its menu kept; a click hoists
// the node along the list's path, as a row's bullet does, so the trail reads
// where you came from. Any other value, and the rows with none, get a plain
// label.

interface GroupHeadProps {
  group: ViewGroup
  /** The list's block: the head's row key is its own, apart from any row of the node. */
  parentBlockId: string
  ancestorIds: string[]
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
}

export function GroupHead({ group, parentBlockId, ancestorIds, onHoist }: GroupHeadProps) {
  // In a document (docs/plans/document-view.md) a group's head reads as a
  // section heading over the rows it heads.
  const inDocument = useDocumentLayout() !== null
  const head =
    group.nodeId === null ? (
      <div className="view-group-label">{group.label}</div>
    ) : (
      <NodeHead nodeId={group.nodeId} label={group.label} parentBlockId={parentBlockId} ancestorIds={ancestorIds} onHoist={onHoist} />
    )
  return inDocument ? <div className="doc-group">{head}</div> : head
}

function NodeHead({
  nodeId,
  label,
  parentBlockId,
  ancestorIds,
  onHoist,
}: {
  nodeId: string
  label: string
  parentBlockId: string
  ancestorIds: string[]
  onHoist: GroupHeadProps['onHoist']
}) {
  const { block } = useBlock(nodeId)
  const shown = block?.content ?? label
  // Its formulas show their values, and its links what their nodes show (#1641), as the row does.
  const headRef = useRef<HTMLButtonElement>(null)
  useInlineFormulas({
    divRef: headRef,
    blockId: nodeId,
    content: shown,
    facts: undefined,
    on: block?.kind !== 'formula' && block?.kind !== 'code',
    editable: false,
    assist: false,
  })
  useShownLinks(headRef, shown)
  // The node's row here is the head, in no place of the tree: its key is
  // the group's, so it never shares a row's selection or motion.
  const item: BlockWithPlacement = {
    block: block ?? { id: nodeId, content: label, type: null, kind: null, createdAt: 0, updatedAt: 0 },
    placement: {
      id: `group:${parentBlockId}:${nodeId}`,
      blockId: nodeId,
      parentId: parentBlockId,
      position: '',
      createdAt: 0,
      isReference: true,
    },
    placementCount: 0,
    referenceCount: 0,
    tags: [],
    ancestors: [],
  }
  return (
    <OutlineItem
      item={item}
      parentBlockId={parentBlockId}
      grandparentBlockId={null}
      siblings={[item]}
      selfIndex={0}
      ancestorIds={ancestorIds}
      onHoist={onHoist}
      disableMorph
      decorationOverrides={{
        ...listingRow({ editors: false }),
        header: true,
        belowSlots: [],
        notes: false,
        referenceCount: false,
        task: false,
        contentCell: (
          <button
            ref={headRef}
            type="button"
            className="view-group-head"
            onClick={() => {
              onHoist(nodeId, ancestorIds)
            }}
            dangerouslySetInnerHTML={{ __html: renderLinksHTML(shown) || '&nbsp;' }}
          />
        ),
      }}
    />
  )
}
