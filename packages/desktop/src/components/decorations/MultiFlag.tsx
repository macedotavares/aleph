import { usePropertyDefinitions } from '../../hooks/usePropertyDefinitions.js'

// Decoration chip for toggling a property definition's `multi` flag.
// `multi: true` = a property can hold multiple values per block
// (typical for e.g. "tags", "attendees"); `multi: false` = single
// value (typical for "due-date", "priority"). Today the schema
// panel had no UI for this — this component introduces it as a
// trailing chip on every property-def row.
//
// Reads/writes via usePropertyDefinitions; the hook bumps the
// global data version on update so other chips for the same def
// re-render in step.
export function MultiFlag({ propertyId }: { propertyId: string }) {
  const { definitions, update } = usePropertyDefinitions()
  const def = definitions.find((d) => d.id === propertyId)
  if (!def) return null

  const next = !def.multi
  return (
    <button
      type="button"
      className={`property-decoration-chip property-decoration-multi${def.multi ? ' is-multi' : ''}`}
      onClick={async (e) => {
        e.stopPropagation()
        await update(def.id, def.name, def.type, next)
      }}
      onMouseDown={(e) => e.stopPropagation()}
      title={def.multi ? 'Multi-valued (click for single)' : 'Single-valued (click for multi)'}
      aria-label={def.multi ? 'Multi-valued' : 'Single-valued'}
    >
      {def.multi ? '∗' : '1'}
    </button>
  )
}
