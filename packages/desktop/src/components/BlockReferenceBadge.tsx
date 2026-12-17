import { useReferencesContext } from '../contexts/ReferencesContext.js'
import { referenceCountLabel } from '../lib/reference-count-label.js'
import { useReferenceParts } from '../hooks/useReferenceParts.js'

interface BlockReferenceBadgeProps {
  // The host row's placement id. Drives the inline references panel
  // toggle state — clones / repeated renderings of the same block
  // each get their own panel state, keyed off this id.
  placementId: string
  // The row's node, whose count it is.
  blockId: string
  // Total references to the block. The badge shows `referenceCount - 1`
  // (excludes the current rendering); caller is expected to gate on
  // `referenceCount > 1` if they want to hide the badge for unique blocks.
  referenceCount: number
}

// Small "N" badge after a row's content. Clicking toggles the inline
// references panel under the row (rendered by OutlineItem in the
// `below` slot, same pattern as the link portal and the properties
// table).
export function BlockReferenceBadge({ placementId, blockId, referenceCount }: BlockReferenceBadgeProps) {
  const references = useReferencesContext()
  const open = references.isOpen(placementId)
  const otherCount = referenceCount - 1
  const { parts, read: readParts } = useReferenceParts(blockId)
  const label = open ? 'Hide references' : referenceCountLabel(otherCount, parts)
  return (
    <button
      type="button"
      className={open ? 'block-reference-count is-active' : 'block-reference-count'}
      title={label}
      aria-label={label}
      aria-expanded={open}
      onPointerEnter={readParts}
      onFocus={readParts}
      onMouseDown={(e) => {
        // preventDefault: keep focus where it is.
        // stopPropagation: keep document-level mousedown listeners
        // (marquee, DnD, autocomplete dismissers) from interpreting
        // the click as a stray event.
        e.preventDefault()
        e.stopPropagation()
      }}
      onClick={(e) => {
        e.stopPropagation()
        references.toggle(placementId)
      }}
    >
      {otherCount}
    </button>
  )
}
