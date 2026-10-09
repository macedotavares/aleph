import type { BlockWithPlacement, ViewGroup } from '@aleph/shared'
import { useBlock } from '../hooks/useBlock.js'
import { listingRow } from '../lib/decoration.js'
import { renderLinksHTML } from '../lib/render-links.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { OutlineItem } from './OutlineItem.js'

// A group's head in a list's view (V1, docs/plans/views.md). A value that is
// a node heads its group as that node's row (rule §10), in a header's
// dress: the caption size, its bullet hidden, its menu kept; a click opens
// the node. Any other value, and the rows with none, get a plain label.

interface GroupHeadProps {
  group: ViewGroup
  /** The list's block: the head's row key is its own, apart from any row of the node. */
  parentBlockId: string
  ancestorIds: string[]
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
}

export function GroupHead({ group, parentBlockId, ancestorIds, onHoist }: GroupHeadProps) {
  if (group.nodeId === null) {
    return <div className="view-group-label">{group.label}</div>
  }
  return <NodeHead nodeId={group.nodeId} label={group.label} parentBlockId={parentBlockId} ancestorIds={ancestorIds} onHoist={onHoist} />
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
  const { jumpToBlock } = useNavigationContext()
  const shown = block?.content ?? label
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
      calendarMeta={null}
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
            type="button"
            className="view-group-head"
            onClick={() => void jumpToBlock(nodeId, 'link')}
            dangerouslySetInnerHTML={{ __html: renderLinksHTML(shown) || '&nbsp;' }}
          />
        ),
      }}
    />
  )
}
