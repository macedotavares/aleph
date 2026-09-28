import { displayTagName } from '@aleph/shared'

interface TagChipProps {
  tag: string
  onOpen: () => void
  onRemove: () => void
}

/**
 * A tag on a row or a hoisted title. The whole chip opens the tag's page; on
 * hover the remove cross takes the icon's place, outside the chip's fill
 * (design-system D27). The name stays a button, so the keyboard reaches it,
 * and its click bubbles up to the chip.
 */
export function TagChip({ tag, onOpen, onRemove }: TagChipProps) {
  const name = displayTagName(tag)
  return (
    <span
      className="block-tag"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onOpen}
    >
      <span className="material-symbols-rounded block-tag-icon" aria-hidden>sell</span>
      <button
        className="block-tag-remove material-symbols-rounded"
        onClick={(e) => { e.stopPropagation(); onRemove() }}
        aria-label={`Remove tag ${name}`}
      >close</button>
      <button className="block-tag-name">{name}</button>
    </span>
  )
}
