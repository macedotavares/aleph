import { TAG_COLOR_NAMES, type TagColorName } from '@aleph/shared'
import { useTagColors } from '../hooks/useTagColors.js'
import { tagTintVar } from '../lib/tag-tint.js'
import { SettingRow, type Choice } from './PropertySettingsRows.js'

// A tag's settings, as rows inside the outline: one row, Colour
// (docs/plans/tag-colours.md). Synthesised like a definition's rows
// (`PropertySettingsRows`, D13), drawn wherever the tag's row is expanded
// and under its hoisted title. The value is `● teal`, the dot in the tint
// before the word; the popover offers the twelve, each with its dot. Twelve
// is the point, so there is no picker beyond that.

/** The dot in a colour's tint, before its name. */
function Swatch({ color }: { color: TagColorName }) {
  return <span className="settings-swatch" style={{ background: tagTintVar(color) }} aria-hidden="true" />
}

/** The name as shown: the token's word, capitalised like the sibling rows' choices. */
function colorLabel(color: TagColorName): string {
  return color.charAt(0).toUpperCase() + color.slice(1)
}

const COLOR_CHOICES: Choice<TagColorName | null>[] = TAG_COLOR_NAMES.map(color => ({
  value: color,
  label: <><Swatch color={color} />{colorLabel(color)}</>,
  text: colorLabel(color),
}))

export function TagSettingsRows({ tagId }: { tagId: string }) {
  const { byId, byName, setColor } = useTagColors()
  const tag = byId.get(tagId)
  // A tag gets its colour as it comes to exist, so the value is unset only
  // for the moment between a write and the map's refresh.
  const color = tag === undefined ? undefined : byName.get(tag)

  return (
    <div className="settings-rows settings-rows--tag">
      <SettingRow
        label="Colour"
        value={color ?? null}
        choices={COLOR_CHOICES}
        onPick={(next) => (next === null ? undefined : setColor(tagId, next))}
      />
    </div>
  )
}
