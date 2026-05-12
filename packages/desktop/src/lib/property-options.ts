import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

// One option resolved from a property def's source list. Carries the
// origin sourceId so the UI can disambiguate when a block reaches
// multiple sources, and so search-result options remain attributable
// to their dynamic source.
export interface ResolvedOption {
  block: BlockWithPlacement
  sourceId: string
}

// Resolve a property def's ordered option-source list to a flat,
// deduped (by block id) list of option blocks. Each source dispatches
// by kind / children:
//   - search-kind block  → its search results
//   - block with children → its direct children (in placement order)
//   - leaf block         → the block itself
// Sources that fail to resolve (trashed, missing, broken search) are
// skipped silently. The caller is responsible for caching — the
// `useResolvedOptions` hook applies coarse invalidation via the global
// data-version topic.
export async function resolveOptions(
  sourceIds: string[],
): Promise<ResolvedOption[]> {
  if (sourceIds.length === 0) return []
  const out: ResolvedOption[] = []
  const seen = new Set<string>()
  for (const sourceId of sourceIds) {
    const opts = await resolveOneSource(sourceId)
    for (const block of opts) {
      if (seen.has(block.block.id)) continue
      seen.add(block.block.id)
      out.push({ block, sourceId })
    }
  }
  return out
}

async function resolveOneSource(
  sourceId: string,
): Promise<BlockWithPlacement[]> {
  let source
  try {
    source = await localDataService.getBlock(sourceId)
  } catch {
    return []
  }
  if (!source) return []

  if (source.kind === 'search') {
    try {
      const query = await localDataService.getSearchQuery(sourceId)
      if (!query) return []
      return await localDataService.executeSearchQuery(sourceId, query)
    } catch {
      return []
    }
  }

  const children = await localDataService.getChildren(sourceId)
  if (children.length > 0) return children

  // Leaf source — wrap as a single-element list. We need a
  // BlockWithPlacement to match the result type, so fetch the canonical
  // placement via the source's ancestor lookup. If the block has no
  // placement (e.g. it's a freshly-orphan property-value block), we
  // synthesise a placeholder placement; the option editor only reads
  // block.id / block.content so this is acceptable.
  return [
    {
      block: source,
      placement: {
        id: '',
        blockId: source.id,
        parentId: null,
        position: '',
        createdAt: source.createdAt,
      },
      placementCount: 1,
      referenceCount: 1,
      tags: [],
    } as BlockWithPlacement,
  ]
}
