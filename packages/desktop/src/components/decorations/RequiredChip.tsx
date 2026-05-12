// Stage 6: per-tag required toggle on a property def row inside
// `TagSchemaList`. Unlike TypeChip / MultiFlag, this lives outside the
// global `useBlockDecoration` registry — required is a *per-tag*
// attribute on `tag_properties` (the same def can be required on one
// tag and optional on another), so the chip only makes sense inside a
// tag-scoped surface that knows which tag we're configuring.
//
// Caller wires it via the schema row's `rowExtrasAppend` slot.

interface RequiredChipProps {
  required: boolean
  onToggle: () => void
}

export function RequiredChip({ required, onToggle }: RequiredChipProps) {
  return (
    <button
      type="button"
      className={`property-decoration-chip property-decoration-required${required ? ' is-required' : ''}`}
      onClick={(e) => { e.stopPropagation(); onToggle() }}
      onMouseDown={(e) => e.stopPropagation()}
      title={required ? 'Required for this tag (click to make optional)' : 'Optional (click to make required)'}
      aria-label={required ? 'Required' : 'Optional'}
      aria-pressed={required}
    >
      {required ? '!' : '∘'}
    </button>
  )
}
