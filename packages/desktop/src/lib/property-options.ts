import { picksNodes, type BlockWithPlacement, type PrimitiveType, type ValuesMode } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'

// One option resolved from one of the property def's child placements.
// Carries the originating sourceBlockId / sourcePlacementId so the UI
// can attribute "this option came from <source>" when needed.
export interface ResolvedOption {
  block: BlockWithPlacement
  sourceBlockId: string
  sourcePlacementId: string
}

// Resolve a property def's options.
//
// Those of a field whose values are nodes (Values · nodes,
// docs/plans/one-field-type-for-writing.md) are the results of its source
// searches, the definition's own search-node children. With none, any node
// is a value, found as the user types; this returns nothing for it.
//
// Any other field's come from its `Options` container — the `:KIND: options`
// child that exists only once the property is declared `fixed`. Options hold
// values of the property's own type, and each child dispatches:
//   - child with children → its direct children
//   - leaf child          → the child itself
//   - search-kind child   → nothing: a search there would make the values
//                           nodes, which is Nodes' job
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
  type: PrimitiveType | undefined,
  mode: ValuesMode | undefined,
): Promise<ResolvedOption[]> {
  const nodes = picksNodes(type, mode)
  let sources: BlockWithPlacement[]
  if (nodes) {
    sources = (await localDataService.getChildren(propertyDefId)).filter((c) => c.block.kind === 'search')
  } else {
    const containerId = await localDataService.getOptionsContainer(propertyDefId)
    if (containerId === null) return []
    sources = await localDataService.getChildren(containerId)
  }
  if (sources.length === 0) return []
  const out: ResolvedOption[] = []
  const seen = new Set<string>()
  for (const src of sources) {
    const resolved = nodes ? await searchResults(src) : await optionsOf(src)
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

async function searchResults(src: BlockWithPlacement): Promise<BlockWithPlacement[]> {
  try {
    const query = await localDataService.getSearchQuery(src.block.id)
    if (!query) return []
    return await localDataService.executeSearchQuery(src.block.id, query)
  } catch { /* why: a search that can't run offers no options. */ return [] }
}

async function optionsOf(src: BlockWithPlacement): Promise<BlockWithPlacement[]> {
  if (src.block.kind === 'search') return []
  const children = await localDataService.getChildren(src.block.id)
  if (children.length > 0) return children
  return [src]
}
