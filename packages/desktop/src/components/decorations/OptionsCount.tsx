import { PROPERTIES_BLOCK_ID } from '@aleph/shared'
import { useNavigationContext } from '../../contexts/NavigationContext.js'
import { useResolvedOptions } from '../../hooks/useResolvedOptions.js'
import { usePropertyDefinitions } from '../../hooks/usePropertyDefinitions.js'

// Trailing-chip decoration on property-definition rows that shows how
// many options the def currently resolves to. Click hoists into the
// def so the user can configure the source list (Stage 3,
// options-as-nodes). Hidden when no sources are configured — the chip
// only carries signal when the property is actually constrained.
//
// Pairs with TypeChip / MultiFlag on the same row; placed last so the
// rightmost chip is the most "advanced" property metadata.
export function OptionsCount({ propertyId }: { propertyId: string }) {
  const { definitions } = usePropertyDefinitions()
  const def = definitions.find(d => d.id === propertyId)
  const sources = def?.optionSourceIds ?? []
  const { options, loading } = useResolvedOptions(sources.length > 0 ? sources : null)
  const { navigateToBlock } = useNavigationContext()

  if (!def || sources.length === 0) return null

  const label = loading
    ? '…'
    : `· ${options.length} option${options.length === 1 ? '' : 's'}`

  return (
    <button
      type="button"
      className="property-decoration-chip property-decoration-options"
      onClick={(e) => {
        e.stopPropagation()
        // Hoist into the property def so its options panel surfaces.
        // Properties anchor lives at the top of the workspace; pass it
        // as the only ancestor so the breadcrumb reads
        // "Properties > <def name>".
        navigateToBlock(def.id, [PROPERTIES_BLOCK_ID])
      }}
      onMouseDown={(e) => e.stopPropagation()}
      title="Configure options"
      aria-label="Configure property options"
    >
      {label}
    </button>
  )
}
