interface DisclosureToggleProps {
  expanded: boolean
  onToggle: () => void
  label: string
  count?: number | undefined
}

export function DisclosureToggle({ expanded, onToggle, label, count }: DisclosureToggleProps) {
  return (
    <button className="disclosure-toggle" onClick={onToggle}>
      <span className="disclosure-toggle-icon">{expanded ? '▼' : '▶'}</span>
      <span className="disclosure-toggle-label">{label}</span>
      {count !== undefined && (
        <span className="disclosure-toggle-count">({count})</span>
      )}
    </button>
  )
}
