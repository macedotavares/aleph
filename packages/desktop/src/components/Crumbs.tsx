import type { ReactNode } from 'react'
import type { AncestorEntry } from '@aleph/shared'
import { pathCrumbs } from '../lib/paths.js'
import { Icon } from './Icon.js'

// The one breadcrumb primitive (architecture audit V5): the trail above a
// page and each References entry's path. What a path names is
// `lib/paths.ts`'s rule.

/**
 * A path's frame: full above a page, where it is the page's trail
 * (`.breadcrumb-bar`), or compact above a References entry.
 */
export function CrumbTrail({ compact = false, children }: { compact?: boolean; children: ReactNode }) {
  return <nav className={compact ? 'crumbs crumbs--compact' : 'crumbs breadcrumb-bar'}>{children}</nav>
}

/** One crumb and the chevron after it. With no `onClick` it names a place it can't open. */
export function CrumbItem({ label, onClick }: { label: string; onClick?: () => void }) {
  const shown = label.length > 30 ? label.slice(0, 30) + '…' : label
  return (
    <span className="crumb-segment">
      {onClick ? (
        <button className="crumb" onClick={onClick} title={label}>{shown}</button>
      ) : (
        <span className="crumb crumb--static" title={label}>{shown}</span>
      )}
      <span className="crumb-sep"><Icon name="chevron_right" size={12} /></span>
    </span>
  )
}

/**
 * The path above a listed entry, from the index's ancestors. `onNavigate`
 * gets the crumb's index in the full path. Draws nothing when the path names
 * no place (a node in the Library alone).
 */
export function EntryPath({ ancestors, onNavigate }: { ancestors: AncestorEntry[]; onNavigate: (index: number) => void }) {
  const crumbs = pathCrumbs(ancestors)
  if (crumbs.length === 0) return null
  return (
    <CrumbTrail compact>
      {crumbs.map((c) => (
        <CrumbItem key={c.blockId} label={c.label} onClick={() => onNavigate(c.index)} />
      ))}
    </CrumbTrail>
  )
}
