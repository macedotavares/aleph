import { useBlock } from '../hooks/useBlock.js'

interface CrumbProps {
  blockId: string
  rootId: string
  onClick: () => void
}

function Crumb({ blockId, rootId, onClick }: CrumbProps) {
  const { block } = useBlock(blockId)
  const label = blockId === rootId ? 'Home' : (block?.content?.trim() || '…')
  return (
    <button className="breadcrumb-crumb" onClick={onClick} title={label}>
      {label.length > 30 ? label.slice(0, 30) + '…' : label}
    </button>
  )
}

function CrumbLabel({ blockId }: { blockId: string }) {
  const { block } = useBlock(blockId)
  const label = block?.content?.trim() || '…'
  return <span>{label.length > 30 ? label.slice(0, 30) + '…' : label}</span>
}

interface BreadcrumbBarProps {
  // Stack of ancestor blockIds (bottom → top of hoist history).
  hoistStack: string[]
  // Currently hoisted block (shown as the last non-clickable crumb).
  hoistedBlockId: string
  // Root block id — shown as "Home".
  rootId: string
  // Pops back to the ancestor at the given stack index.
  onNavigate: (index: number) => void
}

export function BreadcrumbBar({ hoistStack, hoistedBlockId, rootId, onNavigate }: BreadcrumbBarProps) {
  if (hoistStack.length === 0) return null

  return (
    <nav className="breadcrumb-bar">
      {hoistStack.map((blockId, index) => (
        <span key={blockId} className="breadcrumb-segment">
          <Crumb blockId={blockId} rootId={rootId} onClick={() => onNavigate(index)} />
          <span className="breadcrumb-sep">›</span>
        </span>
      ))}
      <span className="breadcrumb-current">
        <CrumbLabel blockId={hoistedBlockId} />
      </span>
    </nav>
  )
}
