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

// Resolve a property def's options from its `Options` container — the
// `:KIND: options` child that exists only once the property is declared
// `fixed`. Each of the container's children is an option SOURCE, and
// dispatches by kind/children:
//   - search-kind child   → its search results
//   - child with children → its direct children
//   - leaf child          → the child itself
//
// The container is the whole point. Options used to be the definition's
// own children, which meant a definition that happened to gain a child
// silently became a constrained picker with no way to say otherwise. A
// definition's other children are ordinary content and contribute
// nothing here.
//
// The data model is still just placements — no options column, no
// `:OPTIONS:` drawer. Edits inside the container are reflected on the
// next data-version bump because this reads the live placement table.
export async function resolveOptions(
  propertyDefId: string,
): Promise<ResolvedOption[]> {
  const containerId = await localDataService.getOptionsContainer(propertyDefId)
  if (containerId === null) return []
  const sources = await localDataService.getChildren(containerId)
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
