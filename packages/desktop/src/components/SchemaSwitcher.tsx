// The Schema section's chrome: which half of the workspace's configuration
// the outliner below is showing.
//
// It sits on the section title's line, above the outliner and outside it, at
// the section's top level; a tag's or a definition's page names the half in
// its breadcrumbs (2026-10-05). Rendering it inside `Outliner` would remount
// it on every switch, because the outliner is keyed by `rootId` and the two
// segments are two different anchors.

import { useNavigationContext, type SchemaSegment } from '../contexts/NavigationContext.js'
import { SegmentedControl, type Segment } from './buttons/SegmentedControl.js'

const SEGMENTS: ReadonlyArray<Segment<SchemaSegment>> = [
  { id: 'tags', label: 'Tags' },
  { id: 'properties', label: 'Properties' },
]

export function SchemaSwitcher() {
  const { activeSegment, navigateToSchemaSegment } = useNavigationContext()

  return (
    <div className="schema-switcher">
      <SegmentedControl
        segments={SEGMENTS}
        value={activeSegment}
        onChange={navigateToSchemaSegment}
        label="Schema view"
      />
    </div>
  )
}
