import type { JSONContent } from '@tiptap/react'
import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

async function buildSubtree(
  parentBlockId: string,
  items: BlockWithPlacement[],
): Promise<JSONContent[]> {
  return Promise.all(
    items.map(async (item) => {
      const children = await localDataService.getChildren(item.block.id)
      const childNodes = await buildSubtree(item.block.id, children)
      return {
        type: 'outlineItem',
        attrs: {
          blockId: item.block.id,
          placementId: item.placement.id,
          parentBlockId,
          position: item.placement.position,
        },
        content: [
          {
            type: 'paragraph',
            content: item.block.content
              ? [{ type: 'text', text: item.block.content }]
              : [],
          },
          ...childNodes,
        ],
      }
    }),
  )
}

export async function loadOutlinerDoc(rootId: string): Promise<JSONContent | null> {
  const items = await localDataService.getChildren(rootId)
  if (items.length === 0) return null
  const children = await buildSubtree(rootId, items)
  return { type: 'doc', content: children }
}
