import { useRef, useState } from 'react'
import { displayTagName } from '@aleph/shared'
import { useTagColorsContext } from '../contexts/TagColorsContext.js'
import { useSetTagIcon } from '../hooks/useSetNodeIcon.js'
import { IconPicker } from './NodeIconPicker.js'
import { SettingsBullet } from './PropertySettingsRows.js'

/**
 * A tag's Icon (docs/plans/tag-icons.md): the emoji every node with the tag
 * and no icon of its own draws before its name. Opens the emoji panel a
 * node's icon uses. A tag with none reads the one it takes from the nearest
 * tag it extends, and from which.
 */
export function TagIconRow({ tagId }: { tagId: string }) {
  const given = useTagColorsContext().icons.get(tagId)
  const own = given !== undefined && given.from === undefined ? given.icon : undefined
  const setIcon = useSetTagIcon()
  const [open, setOpen] = useState(false)
  const value = useRef<HTMLButtonElement>(null)
  const from = given?.from === undefined ? '' : ` from #${displayTagName(given.from)}`
  return (
    <div className="settings-row">
      <SettingsBullet />
      <span className="settings-row-label">Icon</span>
      <span className="settings-row-separator" aria-hidden="true">
        ·
      </span>
      <button
        ref={value}
        type="button"
        className="settings-row-value"
        onClick={(e) => {
          e.stopPropagation()
          setOpen((o) => !o)
        }}
        onMouseDown={(e) => {
          e.stopPropagation()
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Icon: ${given === undefined ? 'None' : given.icon}${from}`}
      >
        {given === undefined ? (
          'None'
        ) : (
          <>
            <span className="node-icon" aria-hidden="true">
              {given.icon}
            </span>
            {from}
          </>
        )}
      </button>
      {open && (
        <IconPicker
          icon={own}
          onSet={(icon) => void setIcon(tagId, own ?? null, icon)}
          anchorEl={value.current}
          trigger={value.current}
          onClose={() => {
            setOpen(false)
          }}
        />
      )}
    </div>
  )
}
