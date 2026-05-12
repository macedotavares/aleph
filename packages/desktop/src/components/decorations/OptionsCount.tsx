import { PROPERTIES_BLOCK_ID } from '@aleph/shared'
import { useNavigationContext } from '../../contexts/NavigationContext.js'
import { useResolvedOptions } from '../../hooks/useResolvedOptions.js'

// Trailing-chip decoration on property-definition rows that shows how
// many options the def currently resolves to. Hidden when the def has
// no child placements — the chip only carries signal when the property
// is actually constrained.
//
// Reads from `resolveOptions(propertyId)` which walks the def's child
// placements live (no separate storage); the chip updates automatically
// when the user adds / removes children in the hoisted property def
// outline.
//
// Click hoists into the property def so the user lands on its outline
// and can edit the children directly.
export function OptionsCount({ propertyId }: { propertyId: string }) {
  const { options, loading } = useResolvedOptions(propertyId)
  const { navigateToBlock } = useNavigationContext()

  if (loading || options.length === 0) return null

  return (
    <button
      type="button"
      className="property-decoration-chip property-decoration-options"
      onClick={(e) => {
        e.stopPropagation()
        navigateToBlock(propertyId, [PROPERTIES_BLOCK_ID])
      }}
      onMouseDown={(e) => e.stopPropagation()}
      title="Edit options (hoist into property)"
      aria-label="Configure property options"
    >
      · {options.length} option{options.length === 1 ? '' : 's'}
    </button>
  )
}
