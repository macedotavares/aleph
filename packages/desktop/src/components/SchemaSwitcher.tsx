// The Schema section's chrome: which half of the workspace's configuration
// the outliner below is showing.
//
// It sits ABOVE the outliner and outside it, at every depth — including when a
// tag or a definition is hoisted. Rendering it inside `Outliner` would remount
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
