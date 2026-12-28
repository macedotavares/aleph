// Following's View options (docs/plans/network.md, rule 23): Aleph's own
// panel (`ViewPanel`) over the fields a public node has. Following is no
// block, so its view is kept by `lib/following-view.ts` and this draws the
// controls that apply to it: Sort, Group, and one person alone.

import { useId } from 'react'
import type { NetworkPerson } from '@aleph/shared'
import { isResting, RESTING, type FollowingSort, type FollowingView } from '../lib/following-view.js'
import { personName } from '../lib/network-words.js'
import { Button } from './buttons/Button.js'
import { SegmentedControl } from './buttons/SegmentedControl.js'
import { Select } from './buttons/Select.js'

const DIRECTIONS = [
  { id: 'asc', label: 'Ascending' },
  { id: 'desc', label: 'Descending' },
] as const

export function FollowingOptions({ view, people, save }: { view: FollowingView; people: readonly NetworkPerson[]; save: (view: FollowingView) => void }) {
  const id = useId()
  return (
    <div className="view-panel view-panel--inline">
      <div className="view-panel-body" role="group" aria-label="View">
        <div className="view-panel-line">
          <div className="view-panel-field">
            <label className="view-panel-label" htmlFor={`${id}-sort`}>
              Sort
            </label>
            <div className="view-panel-control">
              <Select
                id={`${id}-sort`}
                value={view.sort}
                onChange={(e) => {
                  save({ ...view, sort: e.target.value as FollowingSort, desc: e.target.value === 'released' })
                }}
              >
                <option value="released">Released</option>
                <option value="text">Text</option>
                <option value="person">Person</option>
              </Select>
              <SegmentedControl
                segments={DIRECTIONS}
                value={view.desc ? 'desc' : 'asc'}
                onChange={(direction) => {
                  save({ ...view, desc: direction === 'desc' })
                }}
                label="Sort direction"
              />
            </div>
          </div>
          <div className="view-panel-field">
            <label className="view-panel-label" htmlFor={`${id}-group`}>
              Group
            </label>
            <Select
              id={`${id}-group`}
              value={view.group}
              onChange={(e) => {
                save({ ...view, group: e.target.value === 'person' ? 'person' : 'none' })
              }}
            >
              <option value="none">None</option>
              <option value="person">Person</option>
            </Select>
          </div>
          <div className="view-panel-field">
            <label className="view-panel-label" htmlFor={`${id}-only`}>
              Person
            </label>
            <Select
              id={`${id}-only`}
              value={view.only ?? ''}
              onChange={(e) => {
                save({ ...view, only: e.target.value === '' ? null : e.target.value })
              }}
            >
              <option value="">Everyone</option>
              {people.map((person) => (
                <option key={person.person} value={person.person}>
                  {personName(person)}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {!isResting(view) && (
          <div className="view-panel-footer">
            <Button
              variant="ghost"
              onClick={() => {
                save(RESTING)
              }}
            >
              Clear
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
