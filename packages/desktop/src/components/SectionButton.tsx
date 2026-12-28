import { useNavigationContext, type Section } from '../contexts/NavigationContext.js'
import { useRequestCount } from '../hooks/useNetwork.js'
import { SECTION_LABELS } from '../lib/sections.js'
import { SectionIcon } from './SectionIcon.js'

/** How many requests wait in Network, beside its name. */
function RequestCount() {
  const count = useRequestCount()
  return count === 0 ? null : <span className="network-count">{count.toLocaleString('en')}</span>
}

/** A section's button in the sidebar. */
export function SectionButton({ section }: { section: Section }) {
  const { activeSection, navigateToSection } = useNavigationContext()
  const active = activeSection === section
  return (
    <button
      className={`sidebar-item${active ? ' sidebar-item--active' : ''}`}
      onClick={() => {
        navigateToSection(section)
      }}
      // A click switches sections without taking focus, so the
      // outline's focus keeper can resume on the next arrow key
      // (docs/plans/keyboard-focus-continuity.md). Tab still
      // reaches the button.
      onMouseDown={(e) => {
        e.preventDefault()
      }}
    >
      <span className="sidebar-item-icon">
        <SectionIcon section={section} active={active} />
      </span>
      <span className="sidebar-item-label">{SECTION_LABELS[section]}</span>
      {section === 'network' && <RequestCount />}
    </button>
  )
}
