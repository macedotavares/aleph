// The Library's one control (O7): all of it, or only its orphans — nodes
// with no place outside the Library that nothing links to, left for the
// user to delete or move to Home.

import { SegmentedControl } from './buttons/SegmentedControl.js'

export type LibraryFilterValue = 'all' | 'orphans'

export function LibraryFilter({
  value,
  onChange,
  orphanCount,
}: {
  value: LibraryFilterValue
  onChange: (value: LibraryFilterValue) => void
  orphanCount: number
}) {
  return (
    <div className="library-filter">
      <SegmentedControl
        segments={[
          { id: 'all', label: 'All' },
          { id: 'orphans', label: `Orphans (${orphanCount})` },
        ]}
        value={value}
        onChange={onChange}
        label="Library filter"
      />
    </div>
  )
}
