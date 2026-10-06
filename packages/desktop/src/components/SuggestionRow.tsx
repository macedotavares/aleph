import type { AncestorEntry } from '@aleph/shared'
import { pathCrumbs } from '../lib/paths.js'
import { TagChip } from './TagChip.js'

function buildBreadcrumb(ancestors: AncestorEntry[]): string {
  // The rule every path follows (`lib/paths.ts`): no Library, no Pinned.
  const labels = pathCrumbs(ancestors).map((c) => c.label)
  if (labels.length === 0) return ''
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
  /** Beside the title in the faint ink: a node's main name, on a row of another of its names. */
  aside?: string | undefined
  tags?: string[] | undefined
  ancestors?: AncestorEntry[] | undefined
}

export function SuggestionRow({ title, aside, tags = [], ancestors = [] }: SuggestionRowProps) {
  const breadcrumb = buildBreadcrumb(ancestors)
  const hasMeta = tags.length > 0 || breadcrumb.length > 0

  return (
    <span className="suggestion-row">
      <span className="suggestion-row-title">
        {title || <em>(empty)</em>}
        {aside !== undefined && <span className="suggestion-row-aside">{aside}</span>}
      </span>
      {hasMeta && (
        <span className="suggestion-row-meta">
          {tags.length > 0 && (
            <span className="suggestion-row-tags">
              {tags.map((tag) => (
                <TagChip key={tag} tag={tag} readOnly />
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
