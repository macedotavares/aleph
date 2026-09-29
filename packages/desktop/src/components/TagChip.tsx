import { displayTagName } from '@aleph/shared'
import { Icon } from './Icon.js'
import { TagIcon } from './BulletShape.js'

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
      <TagIcon className="block-tag-icon" />
      <button
        className="block-tag-remove"
        onClick={(e) => { e.stopPropagation(); onRemove() }}
        aria-label={`Remove tag ${name}`}
      ><Icon name="dismiss" size={12} /></button>
      <button className="block-tag-name">{name}</button>
    </span>
  )
}
