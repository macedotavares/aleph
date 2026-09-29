import type { AncestorEntry } from '@aleph/shared'
import { ANCHOR_LABELS,
  DAYS_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  TAGS_BLOCK_ID,
  displayTagName,
} from '@aleph/shared'
import { contentToPlainText } from '../lib/render-links.js'
import { TagIcon } from './BulletShape.js'

// The anchors' names, one map for the app (`@aleph/shared`).
const ROOT_LABELS = ANCHOR_LABELS

function ancestorLabel(entry: AncestorEntry): string {
  const label = ROOT_LABELS[entry.blockId]
  if (label) return label
  return contentToPlainText(entry.content || '').trim() || '…'
}

function buildBreadcrumb(ancestors: AncestorEntry[]): string {
  if (ancestors.length === 0) return ''
  const labels = ancestors.map(ancestorLabel)
  const joined = labels.join(' › ')
  if (joined.length <= 60) return joined
  // Drop middle crumbs first — the rightmost (immediate parent) is the
  // most disambiguating signal and the leftmost gives the root context.
  if (labels.length >= 3) {
    const compact = `${labels[0]} › … › ${labels[labels.length - 1]}`
    if (compact.length <= 60) return compact
  }
  return joined.slice(0, 60) + '…'
}

interface SuggestionRowProps {
  title: string
  tags?: string[] | undefined
  ancestors?: AncestorEntry[] | undefined
}

export function SuggestionRow({ title, tags = [], ancestors = [] }: SuggestionRowProps) {
  const breadcrumb = buildBreadcrumb(ancestors)
  const hasMeta = tags.length > 0 || breadcrumb.length > 0

  return (
    <span className="suggestion-row">
      <span className="suggestion-row-title">
        {title || <em>(empty)</em>}
      </span>
      {hasMeta && (
        <span className="suggestion-row-meta">
          {tags.length > 0 && (
            <span className="suggestion-row-tags">
              {tags.map((tag) => (
                <span key={tag} className="block-tag block-tag--readonly">
                  <TagIcon className="block-tag-icon" />
                  <span className="block-tag-name">{displayTagName(tag)}</span>
                </span>
              ))}
            </span>
          )}
          {breadcrumb && (
            <span className="suggestion-row-crumbs" title={breadcrumb}>
              {breadcrumb}
            </span>
          )}
        </span>
      )}
    </span>
  )
}
