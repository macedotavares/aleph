import { PROPERTIES_BLOCK_ID, optionsApply } from '@aleph/shared'
import { useNavigationContext } from '../../contexts/NavigationContext.js'
import { usePropertyDefinitions } from '../../hooks/usePropertyDefinitions.js'
import { useResolvedOptions } from '../../hooks/useResolvedOptions.js'

// Trailing-chip decoration on property-definition rows that shows how
// many options the def currently resolves to.
//
// Shown only while the property declares `fixed`. A freeform property has
// no options however many children it has, so a count there would be the
// old inference wearing a chip.
//
// Reads from `resolveOptions(propertyId)`, which walks the `Options`
// container's children live (no separate storage); the chip updates
// automatically as the user edits them in the hoisted definition outline.
//
// Click hoists into the property def so the user lands on its outline
// and can edit the options directly.
export function OptionsCount({ propertyId }: { propertyId: string }) {
  const { definitions } = usePropertyDefinitions()
  const def = definitions.find(d => d.id === propertyId)
  // Both halves: declared fixed, AND on a type where fixed binds.
  const constrained = def?.valuesMode === 'fixed' && optionsApply(def.type)
  const { options, loading } = useResolvedOptions(constrained ? propertyId : null)
  const { navigateToBlock } = useNavigationContext()

  if (!constrained || loading || options.length === 0) return null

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
