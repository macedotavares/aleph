import { displayTagName } from '@aleph/shared'
import { TagIcon } from './BulletShape.js'

/**
 * A tag's name as Aleph writes it for you to read: the tag icon, then the
 * name (your Inbox of 2026-11-13: # is only the key that starts a tag; the
 * tag icon stands for a tag everywhere else). The one piece every picker,
 * menu and dialog draws a tag's name with (design-system D119). Text read
 * aloud, a native tooltip or a toast keeps the words alone.
 */
export function TagName({ tag }: { tag: string }) {
  return (
    <span className="tag-name">
      <TagIcon className="tag-name-icon" />
      {displayTagName(tag)}
    </span>
  )
}
