import type { ReactNode } from 'react'
import type { AncestorEntry, ValueHolder } from '@aleph/shared'
import { sharedWordRanges } from '@aleph/shared'
import { pathCrumbs } from '../lib/paths.js'
import { TagChip } from './TagChip.js'

function buildBreadcrumb(ancestors: AncestorEntry[], heldIn: ValueHolder | undefined): string {
  // The rule every path follows (`lib/paths.ts`): no Library, no Pinned. A
  // field's value with no place of its own names its node and its field.
  const labels =
    heldIn === undefined
      ? pathCrumbs(ancestors).map((c) => c.label)
      : [...pathCrumbs(heldIn.path).map((c) => c.label), heldIn.field]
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
  /** A field's value with no place of its own: the node and the field that hold it, its path. */
  heldIn?: ValueHolder | undefined
  /**
   * What was searched for: the title's words it shares, accents, case and a
   * plural aside, are marked (Cmd+F; TASKS.md, Search, your answer of
   * 2026-10-13). A result found by meaning alone holds none.
   */
  highlight?: string | undefined
}

/** `title` with the words it shares with `query` marked. */
function marked(title: string, query: string): ReactNode {
  const ranges = sharedWordRanges(title, query)
  if (ranges.length === 0) return title
  const out: ReactNode[] = []
  let at = 0
  for (const [start, end] of ranges) {
    if (start > at) out.push(title.slice(at, start))
    out.push(<mark key={start} className="suggestion-row-hit">{title.slice(start, end)}</mark>)
    at = end
  }
  if (at < title.length) out.push(title.slice(at))
  return out
}

export function SuggestionRow({ title, aside, tags = [], ancestors = [], heldIn, highlight }: SuggestionRowProps) {
  const breadcrumb = buildBreadcrumb(ancestors, heldIn)
  const hasMeta = tags.length > 0 || breadcrumb.length > 0

  return (
    <span className="suggestion-row">
      <span className="suggestion-row-title">
        {title ? (highlight ? marked(title, highlight) : title) : <em>(empty)</em>}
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
