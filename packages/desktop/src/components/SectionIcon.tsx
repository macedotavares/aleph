import type { Section } from '../contexts/NavigationContext.js'

// Beside the element that draws them, so the icon font's collector can read
// the names (`scripts/build-icon-font.mjs` resolves a map in the same file).
const SECTION_ICONS: Record<Section, string> = {
  home: 'home',
  calendar: 'calendar_today',
  library: 'library_books',
  schema: 'schema',
  graph: 'hub',
}

/** A main section's icon, in the sidebar and in the profile menu. */
export function SectionIcon({ section, className }: { section: Section; className?: string }) {
  return (
    <span className={`material-symbols-rounded${className ? ` ${className}` : ''}`} aria-hidden="true">
      {SECTION_ICONS[section]}
    </span>
  )
}
