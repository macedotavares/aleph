import type { Section } from '../contexts/NavigationContext.js'
import { Icon } from './Icon.js'

const SECTION_ICONS = {
  home: 'notebook',
  calendar: 'calendar_ltr',
  library: 'library',
  tags: 'tag',
  properties: 'text_field',
  graph: 'molecule',
  map: 'map',
  network: 'people',
  trash: 'delete',
} as const satisfies Record<Section, string>

/**
 * Where each icon's outline starts in its box, as a share of the box: its
 * left side bearing on Fluent's 16 grid, read from the outline (the Notebook's
 * starts at x = 2, the Library's at x = 1). A listed entry's path lines its
 * first icon's ink up with its row's first letter by it (`--icon-bearing`,
 * outliner.css): the Library's icon drew 1px left of the letter on the
 * bearing Home's has (2026-11-16).
 */
export const SECTION_ICON_BEARING = {
  home: 2 / 16,
  calendar: 2 / 16,
  library: 1 / 16,
  tags: 2 / 16,
  properties: 1 / 16,
  graph: 2 / 16,
  map: 1 / 16,
  network: 1 / 16,
  trash: 1.5 / 16,
} as const satisfies Record<Section, number>

/**
 * A main section's icon, in the sidebar and at the start of a breadcrumb
 * trail. The sidebar's current section draws it filled, as the macOS sidebar
 * does.
 */
export function SectionIcon({ section, active = false, className }: { section: Section; active?: boolean; className?: string }) {
  return <Icon name={SECTION_ICONS[section]} size={16} filled={active} {...(className ? { className } : {})} />
}
