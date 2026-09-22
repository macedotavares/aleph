import type { ValuesMode } from '@aleph/shared'
import { optionsApply } from '@aleph/shared'
import { usePropertyDefinitions } from '../../hooks/usePropertyDefinitions.js'

const VALUES_MODE_OPTIONS: { value: ValuesMode; label: string }[] = [
  { value: 'freeform', label: 'freeform' },
  { value: 'fixed', label: 'fixed options' },
]

// Decoration chip declaring what a property will accept as a value.
//
// `fixed` is what brings the definition's `Options` container into being,
// and it is the only thing that does — a definition that merely gains a
// child is not constrained by it. Going back to `freeform` leaves the
// container in place, holding whatever the user put there, so choosing
// `fixed` again finds the list intact.
//
// Stage 6 of the tag & property outline program replaces this chip with a
// node-looking row and a popover; the declaration it writes is the same.
export function ValuesModeChip({ propertyId }: { propertyId: string }) {
  const { definitions, update } = usePropertyDefinitions()
  const def = definitions.find((d) => d.id === propertyId)
  if (!def) return null
  // Absent on a type where a user-authored value list means nothing — a
  // boolean already has its two values, a date comes from the calendar, and
  // an image is a payload. The stored declaration is untouched; only the
  // affordance goes, and it returns with the type.
  if (!optionsApply(def.type)) return null

  return (
    <select
      className="property-decoration-chip property-decoration-values"
      value={def.valuesMode}
      onChange={async (e) => {
        const next = e.target.value as ValuesMode
        if (next !== def.valuesMode) await update(def.id, { valuesMode: next })
      }}
      // mousedown stops bullets/marquee/parent click handlers from
      // intercepting the select-open gesture.
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      title="What this property accepts as a value"
      aria-label="Value mode"
    >
      {VALUES_MODE_OPTIONS.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  )
}
