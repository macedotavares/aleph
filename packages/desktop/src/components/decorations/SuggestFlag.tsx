import { suggestionsApply } from '@aleph/shared'
import { usePropertyDefinitions } from '../../hooks/usePropertyDefinitions.js'

// Decoration chip toggling whether the value editor offers blocks already
// used as values for this property.
//
// Independent of the value mode on purpose: a property declared `fixed`
// can still want to surface values it held before the option list existed,
// which an exclusive freeform/suggest/fixed mode would make unreachable.
// On is the default, and is what every property did before the flag.
export function SuggestFlag({ propertyId }: { propertyId: string }) {
  const { definitions, update } = usePropertyDefinitions()
  const def = definitions.find((d) => d.id === propertyId)
  if (!def) return null
  // Same gate as the value-mode chip: a checkbox needs no popup of prior
  // `true`s, and a date cell has the calendar.
  if (!suggestionsApply(def.type)) return null

  return (
    <button
      type="button"
      className={`property-decoration-chip property-decoration-suggest${def.suggestSaved ? ' is-on' : ''}`}
      onClick={async (e) => {
        e.stopPropagation()
        await update(def.id, { suggestSaved: !def.suggestSaved })
      }}
      onMouseDown={(e) => e.stopPropagation()}
      title={
        def.suggestSaved
          ? 'Suggesting saved values (click to stop)'
          : 'Not suggesting saved values (click to start)'
      }
      aria-label={def.suggestSaved ? 'Suggesting saved values' : 'Not suggesting saved values'}
    >
      ⌄
    </button>
  )
}
