import type { Section } from '../contexts/NavigationContext.js'
import { Icon } from './Icon.js'

const SECTION_ICONS = {
  home: 'home',
  calendar: 'calendar_ltr',
  library: 'library',
  tags: 'tag',
  properties: 'text_field',
  graph: 'molecule',
  trash: 'delete',
} as const satisfies Record<Section, string>

/**
 * A main section's icon, in the sidebar and at the start of a breadcrumb
 * trail. The sidebar's current section draws it filled, as the macOS sidebar
 * does.
 */
export function SectionIcon({ section, active = false, className }: { section: Section; active?: boolean; className?: string }) {
  return <Icon name={SECTION_ICONS[section]} size={16} filled={active} {...(className ? { className } : {})} />
}
