import { LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, PROPERTIES_BLOCK_ID, ROOT_BLOCK_ID } from '@aleph/shared'
import { useBlock } from '../hooks/useBlock.js'
import { contentToPlainText } from '../lib/render-links.js'

const ROOT_LABELS: Record<string, string> = {
  [DAYS_BLOCK_ID]: 'Calendar',
  [LIBRARY_BLOCK_ID]: 'Library',
  [PROPERTIES_BLOCK_ID]: 'Properties',
}

interface CrumbProps {
  blockId: string
  rootId: string
  onClick: () => void
}

function Crumb({ blockId, rootId, onClick }: CrumbProps) {
  const { block } = useBlock(blockId)
  const raw = block?.content?.trim() || '…'
  const label = blockId === rootId ? (ROOT_LABELS[rootId] ?? 'Home') : contentToPlainText(raw)
  return (
    <button className="breadcrumb-crumb" onClick={onClick} title={label}>
      {label.length > 30 ? label.slice(0, 30) + '…' : label}
    </button>
  )
}

interface BreadcrumbBarProps {
  // Stack of ancestor blockIds (bottom → top of hoist history).
  hoistStack: string[]
  // Root block id — label derived from ROOT_LABELS.
  rootId: string
  // Pops back to the ancestor at the given stack index.
  onNavigate: (index: number) => void
}

export function BreadcrumbBar({ hoistStack, rootId, onNavigate }: BreadcrumbBarProps) {
  // ROOT is an internal anchor, never user-visible. Filter it out
  // defensively in case it leaks through the navigation stack — but
  // preserve the original index so onNavigate still pops the correct
  // ancestor from `hoistStack`.
  const visible = hoistStack
    .map((blockId, index) => ({ blockId, index }))
    .filter((c) => c.blockId !== ROOT_BLOCK_ID)
  if (visible.length === 0) return null

  return (
    <nav className="breadcrumb-bar">
      {visible.map((c) => (
        <span key={c.index} className="breadcrumb-segment">
          <Crumb blockId={c.blockId} rootId={rootId} onClick={() => onNavigate(c.index)} />
          <span className="breadcrumb-sep">›</span>
        </span>
      ))}
    </nav>
  )
}
