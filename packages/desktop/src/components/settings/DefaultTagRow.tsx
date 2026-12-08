import { useEffect, useRef, useState } from 'react'
import { canonicalTagName, displayTagName, type NamedTag } from '@aleph/shared'
import { TagName } from '../TagName.js'
import { localDataService } from '../../services/local-data-service.js'
import { useTopicVersion } from '../../contexts/DataVersion.js'
import { TAG_SETTINGS_TOPIC } from '../../services/data-version-bridge.js'
import { PickerPopover, type PickerItem } from '../picker/PickerPopover.js'
import { TagChip } from '../TagChip.js'
import { SettingsRow } from './SettingsLayout.js'
import { Button } from '../buttons/Button.js'

// A tag a kind of block takes as it's made, chosen in Settings: the
// clippings' (Settings › PDFs). One tag or none; the picker lists the tags
// and makes a new one from what is typed. A choice applies at once, as the
// theme does, and is one undo step in the outline (`choose`).

const NONE = 'none'

export function DefaultTagRow({
  label,
  description,
  read,
  choose,
  setting,
}: {
  /** Its id in `lib/settings-catalog.ts`. */
  setting?: string | undefined
  label: string
  description: string
  /** The tag chosen now, or null. */
  read: () => Promise<NamedTag | null>
  /** Choose a tag, or none. */
  choose: (tag: NamedTag | null) => Promise<void>
}) {
  const [tag, setTag] = useState<NamedTag | null | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)

  // Read again after every main-process write: an undo in the outline, or a
  // rename of the tag, shows here while the pane is open.
  const writes = useTopicVersion(TAG_SETTINGS_TOPIC)
  useEffect(() => {
    let cancelled = false
    read()
      .then((t) => { if (!cancelled) setTag(t) })
      .catch(() => { if (!cancelled) setTag(null) })
    return () => { cancelled = true }
  }, [writes, read])

  const load = async (query: string): Promise<PickerItem[]> => {
    const names = await localDataService.searchTags(query.trim())
    const items: PickerItem[] = names.map(n => ({ id: `tag:${n}`, label: displayTagName(n), content: <TagName tag={n} /> }))
    const typed = canonicalTagName(query)
    if (typed !== '' && !names.includes(typed)) {
      items.push({ id: `create:${typed}`, label: `Create ${displayTagName(typed)}`, content: <>Create <TagName tag={typed} /></> })
    }
    // None only while nothing is typed, so Enter after a name never clears.
    if (tag && query.trim() === '') items.unshift({ id: NONE, label: 'None' })
    return items
  }

  const pick = async (item: PickerItem) => {
    setOpen(false)
    if (item.id === NONE) {
      await choose(null)
      return
    }
    const name = item.id.slice(item.id.indexOf(':') + 1)
    // Find or make the tag's block: a picked tag has one, a typed one gets it.
    const tagId = await localDataService.getOrCreateTagBlock(name)
    await choose({ tagId, name })
  }

  return (
    <>
      <SettingsRow label={label} description={description} setting={setting}>
        <Button
          ref={buttonRef}
          className="settings-default-tag"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`${label}: ${tag ? `#${displayTagName(tag.name)}` : 'None'}`}
          onClick={() => { setOpen(o => !o) }}
          disabled={tag === undefined}
        >
          {tag ? <TagChip tag={tag.name} readOnly /> : 'None'}
        </Button>
      </SettingsRow>
      {open && (
        <PickerPopover
          anchorEl={buttonRef.current}
          trigger={buttonRef.current}
          load={load}
          isSelected={(item) => tag != null && item.id === `tag:${tag.name}`}
          onPick={(item) => { void pick(item) }}
          onClose={() => { setOpen(false) }}
          placeholder="Search or create a tag…"
          emptyText="No tags yet. Type a name to create one."
        />
      )}
    </>
  )
}
