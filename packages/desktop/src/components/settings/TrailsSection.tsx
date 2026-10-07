import { useEffect, useRef, useState } from 'react'
import { canonicalTagName, displayTagName, type TrailTag } from '@aleph/shared'
import { localDataService } from '../../services/local-data-service.js'
import { chooseTrailTag } from '../../services/trail.js'
import { useTopicVersion } from '../../contexts/DataVersion.js'
import { GRAPH_CHANGED_TOPIC } from '../../services/data-version-bridge.js'
import { PickerPopover, type PickerItem } from '../picker/PickerPopover.js'
import { TagChip } from '../TagChip.js'
import { SegmentedControl } from '../buttons/SegmentedControl.js'

// Settings › Trails (TR1, docs/plans/trails.md): the workspace's trail tag,
// one tag or none, which every trail takes. Your word, 2026-10-07: a
// setting here, not a row in every tag's settings for the one or two that
// will be chosen. The picker lists the tags and makes a new one from what is
// typed. A choice applies at once, as the theme does, and is one undo step
// in the outline (`chooseTrailTag`).
//
// Below it, Record walks (TR2): the walk log's switch, on by default, an
// app preference the main process keeps.

const NONE = 'none'

type Recording = 'on' | 'off'

const RECORDING_SEGMENTS = [
  { id: 'on', label: 'On' },
  { id: 'off', label: 'Off' },
] as const

export function TrailsSection() {
  const [tag, setTag] = useState<TrailTag | null | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [recording, setRecording] = useState<Recording | null>(null)

  useEffect(() => {
    let cancelled = false
    localDataService
      .getRecordWalks()
      .then((on) => { if (!cancelled) setRecording(on ? 'on' : 'off') })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  const record = (next: Recording) => {
    setRecording(next)
    void localDataService.setRecordWalks(next === 'on').catch(() => {})
  }

  // Read again after every main-process write: an undo in the outline, or a
  // rename of the tag, shows here while the pane is open.
  const writes = useTopicVersion(GRAPH_CHANGED_TOPIC)
  useEffect(() => {
    let cancelled = false
    localDataService
      .getTrailTag()
      .then((t) => { if (!cancelled) setTag(t) })
      .catch(() => { if (!cancelled) setTag(null) })
    return () => { cancelled = true }
  }, [writes])

  const load = async (query: string): Promise<PickerItem[]> => {
    const names = await localDataService.searchTags(query.trim())
    const items: PickerItem[] = names.map(n => ({ id: `tag:${n}`, label: `#${displayTagName(n)}` }))
    const typed = canonicalTagName(query)
    if (typed !== '' && !names.includes(typed)) {
      items.push({ id: `create:${typed}`, label: `Create #${displayTagName(typed)}` })
    }
    // None only while nothing is typed, so Enter after a name never clears.
    if (tag && query.trim() === '') items.unshift({ id: NONE, label: 'None' })
    return items
  }

  const pick = async (item: PickerItem) => {
    setOpen(false)
    if (item.id === NONE) {
      await chooseTrailTag(null)
      return
    }
    const name = item.id.slice(item.id.indexOf(':') + 1)
    // Find or make the tag's block: a picked tag has one, a typed one gets it.
    const tagId = await localDataService.getOrCreateTagBlock(name)
    await chooseTrailTag({ tagId, name })
  }

  return (
    <>
      <div className="settings-pane-section-title">Trails</div>

      <div className="settings-field">
        <div className="settings-field-label">Default tag</div>
        <div className="settings-control-row">
          <button
            ref={buttonRef}
            type="button"
            className="btn settings-trail-tag"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-label={`Default tag: ${tag ? `#${displayTagName(tag.name)}` : 'None'}`}
            onClick={() => setOpen(o => !o)}
            disabled={tag === undefined}
          >
            {tag ? <TagChip tag={tag.name} readOnly /> : 'None'}
          </button>
        </div>
        <span className="settings-storage-note">
          Every trail takes this tag: the trails you have when you choose it, and each one you make after.
        </span>
      </div>

      {recording !== null && (
        <div className="settings-field">
          <div className="settings-field-label">Record walks</div>
          <SegmentedControl
            segments={RECORDING_SEGMENTS}
            value={recording}
            onChange={record}
            label="Record walks"
          />
          <span className="settings-storage-note">
            Aleph keeps where you go and what you do there for 14 days, on this computer only. Nothing reaches the workspace file.
          </span>
        </div>
      )}

      {open && (
        <PickerPopover
          anchorEl={buttonRef.current}
          trigger={buttonRef.current}
          load={load}
          isSelected={(item) => tag != null && item.id === `tag:${tag.name}`}
          onPick={(item) => { void pick(item) }}
          onClose={() => setOpen(false)}
          placeholder="search or create a tag"
          emptyText="No tags yet. Type a name to create one."
        />
      )}
    </>
  )
}
