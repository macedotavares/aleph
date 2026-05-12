import type { BlockWithPlacement } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

// One option resolved from one of the property def's child placements.
// Carries the originating sourceBlockId / sourcePlacementId so the UI
// can attribute "this option came from <source>" when needed.
export interface ResolvedOption {
  block: BlockWithPlacement
  sourceBlockId: string
  sourcePlacementId: string
}

// Resolve a property def's options. The def's child placements ARE the
// option sources; each one dispatches by kind/children:
//   - search-kind child   → its search results
//   - child with children → its direct children
//   - leaf child          → the child itself
//
// The data model is just placements — no separate options column, no
// `:OPTIONS:` drawer. Edits to the property def's outline (adding /
// removing / reordering children) are immediately reflected here on
// the next bump because we read from the live placement table.
export async function resolveOptions(
  propertyDefId: string,
): Promise<ResolvedOption[]> {
  const sources = await localDataService.getChildren(propertyDefId)
  if (sources.length === 0) return []
  const out: ResolvedOption[] = []
  const seen = new Set<string>()
  for (const src of sources) {
    const resolved = await resolveOneSource(src)
    for (const block of resolved) {
      if (seen.has(block.block.id)) continue
      seen.add(block.block.id)
      out.push({
        block,
        sourceBlockId: src.block.id,
        sourcePlacementId: src.placement.id,
      })
    }
  }
  return out
}

async function resolveOneSource(src: BlockWithPlacement): Promise<BlockWithPlacement[]> {
  if (src.block.kind === 'search') {
    try {
      const query = await localDataService.getSearchQuery(src.block.id)
      if (!query) return []
      return await localDataService.executeSearchQuery(src.block.id, query)
    } catch { return [] }
  }
  const children = await localDataService.getChildren(src.block.id)
  if (children.length > 0) return children
  return [src]
}
