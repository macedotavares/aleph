import type { PrimitiveType } from '@aleph/shared'
import { usePropertyDefinitions } from '../../hooks/usePropertyDefinitions.js'

const PROPERTY_TYPE_OPTIONS: { value: PrimitiveType; label: string }[] = [
  { value: 'text', label: 'text' },
  { value: 'number', label: 'number' },
  { value: 'date', label: 'date' },
  { value: 'boolean', label: 'boolean' },
  { value: 'url', label: 'url' },
  { value: 'image', label: 'image' },
  { value: 'file', label: 'file' },
  { value: 'location', label: 'location' },
]

// Standalone chip that displays the type of a property definition and
// lets the user change it. Decoration component — surfaces wherever a
// property-definition row is rendered (TagView's schema panel,
// Properties anchor, references, hoisted view, search results) via
// `useBlockDecoration`'s trailingChips.
export function TypeChip({ propertyId }: { propertyId: string }) {
  const { definitions, update } = usePropertyDefinitions()
  const def = definitions.find((d) => d.id === propertyId)
  if (!def) return null

  return (
    <select
      className="property-decoration-chip property-decoration-type"
      value={def.type}
      onChange={async (e) => {
        const next = e.target.value as PrimitiveType
        if (next !== def.type) {
          await update(def.id, def.name, next, def.multi)
        }
      }}
      // mousedown stops bullets/marquee/parent click handlers from
      // intercepting the select-open gesture.
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      title="Property type"
      aria-label="Property type"
    >
      {PROPERTY_TYPE_OPTIONS.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  )
}
