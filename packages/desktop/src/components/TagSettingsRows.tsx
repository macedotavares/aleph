import { useRef, useState } from 'react'
import { TAG_COLOR_NAMES, displayTagName, type TagColorName, type TagTaskInfo, type TagTaskSetting } from '@aleph/shared'
import { useTagColors } from '../hooks/useTagColors.js'
import { useTagExtends } from '../hooks/useTagExtends.js'
import { useTagTask } from '../hooks/useTagTask.js'
import { useTagTrails } from '../hooks/useTagTrails.js'
import { localDataService } from '../services/local-data-service.js'
import { tagTintVar } from '../lib/tag-tint.js'
import { SettingRow, SettingsBullet, type Choice } from './PropertySettingsRows.js'
import { PickerPopover, type PickerItem } from './picker/PickerPopover.js'
import { TagChip } from './TagChip.js'

// A tag's settings, as rows inside the outline: Colour
// (docs/plans/tag-colours.md), Extends (T7,
// docs/plans/t7-tag-inheritance.md), the task rows (T9,
// docs/plans/t9-tag-driven-tasks.md), and New trails (TR1,
// docs/plans/trails.md). Synthesised like a definition's rows
// (`PropertySettingsRows`, D13), drawn wherever the tag's row is expanded
// and under its hoisted title. Colour's value is `● teal`, the dot in the
// tint before the word; the popover offers the twelve, each with its dot.
// Twelve is the point, so there is no picker beyond that.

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

/**
 * The tags this one extends. The value is their chips, or "None", and it
 * opens the shared picker (D21) in toggle mode: a pick adds a parent at the
 * end, a pick on a chosen one takes it off, and the list stays open for the
 * next. A tag below this one is listed muted and refuses the pick: it would
 * close a loop. The tag itself isn't listed.
 */
function ExtendsRow({ tagId, tag }: { tagId: string; tag: string }) {
  const { parents, below, setParents } = useTagExtends(tagId)
  const [open, setOpen] = useState(false)
  const valueRef = useRef<HTMLButtonElement>(null)
  const blocked = new Set(below)

  const load = async (query: string): Promise<PickerItem[]> => {
    const tags = await localDataService.searchTags(query)
    return tags
      .filter(t => t !== tag)
      .map(t => ({
        id: t,
        label: `#${displayTagName(t)}`,
        ...(blocked.has(t)
          ? {
              muted: true,
              title: `#${displayTagName(t)} extends #${displayTagName(tag)}`,
              content: (
                <span className="picker-item-row">
                  <span className="picker-item-label">#{displayTagName(t)}</span>
                  <span className="picker-item-meta">extends this</span>
                </span>
              ),
            }
          : {}),
      }))
  }

  return (
    <div className="settings-row">
      <SettingsBullet />
      <span className="settings-row-label">Extends</span>
      <span className="settings-row-separator" aria-hidden="true">·</span>
      <button
        type="button"
        ref={valueRef}
        className="settings-row-value settings-row-value--tags"
        onClick={(e) => { e.stopPropagation(); setOpen(o => !o) }}
        onMouseDown={(e) => e.stopPropagation()}
        aria-haspopup="listbox"
        aria-label={`Extends: ${parents.length === 0 ? 'None' : parents.map(p => `#${displayTagName(p)}`).join(', ')}`}
      >
        {parents.length === 0 ? 'None' : parents.map(p => <TagChip key={p} tag={p} readOnly />)}
      </button>
      {open && (
        <PickerPopover
          anchorEl={valueRef.current}
          trigger={valueRef.current}
          load={load}
          isSelected={(item) => parents.includes(item.id)}
          onPick={(item) => {
            if (blocked.has(item.id)) return
            void setParents(
              parents.includes(item.id) ? parents.filter(p => p !== item.id) : [...parents, item.id],
            )
          }}
          onClose={() => setOpen(false)}
          placeholder="search tags"
          emptyText="No other tags."
        />
      )}
    </div>
  )
}

/** The setting a row starts from when it makes one: the tag's own, or what it follows. */
function baseOf(info: TagTaskInfo): TagTaskSetting {
  return info.own ?? info.effective ?? { mode: 'on', fieldId: null, doneId: null, todoId: null }
}

/**
 * Whether the tag's blocks are tasks, and what their checkbox sets. A tag
 * with a parent that has a setting follows it until one of these rows is
 * picked (`From #task`), and a pick copies the parent's as its start.
 */
function TaskRows({ tagId }: { tagId: string }) {
  const { info, set } = useTagTask(tagId)
  if (info === null) return null
  const eff = info.effective
  const parent = info.parent
  const follows = info.own === null

  type Mode = 'follow' | 'on' | 'off'
  const modeChoices: Choice<Mode>[] = parent !== null
    ? [
        { value: 'follow', label: `From #${displayTagName(parent.fromTag)} · ${parent.setting.mode === 'on' ? 'On' : 'Off'}` },
        { value: 'on', label: 'On' },
        { value: 'off', label: 'Off' },
      ]
    : [
        { value: 'follow', label: 'Off' },
        { value: 'on', label: 'On' },
      ]
  const mode: Mode = follows ? 'follow' : info.own!.mode

  const on = eff?.mode === 'on'
  const field = on && eff.fieldId !== null ? info.fields.find(f => f.id === eff.fieldId) ?? null : null
  const fieldChoices: Choice<string>[] = [
    { value: '', label: 'Nothing' },
    ...info.fields.map(f => ({ value: f.id, label: f.name })),
  ]
  const options = field?.options ?? []
  const optionChoices: Choice<string>[] = options.map(o => ({ value: o.id, label: o.label }))
  const done = eff?.doneId ?? options[options.length - 1]?.id ?? ''
  const todo = eff?.todoId ?? options[0]?.id ?? ''

  return (
    <>
      <SettingRow
        label="Task"
        value={mode}
        choices={modeChoices}
        onPick={(next) =>
          next === 'follow'
            ? set(null)
            : next === 'off'
              ? set({ mode: 'off', fieldId: null, doneId: null, todoId: null })
              : set({ ...baseOf(info), mode: 'on' })
        }
      />
      {on && (
        <SettingRow
          label="Checkbox sets"
          value={eff.fieldId ?? ''}
          choices={fieldChoices}
          onPick={(id) => set({ ...baseOf(info), mode: 'on', fieldId: id === '' ? null : id, doneId: null, todoId: null })}
        />
      )}
      {field !== null && field.type !== 'boolean' && options.length > 0 && (
        <>
          <SettingRow
            label="Done"
            value={done}
            choices={optionChoices}
            onPick={(id) => set({ ...baseOf(info), mode: 'on', doneId: id })}
          />
          <SettingRow
            label="Not done"
            value={todo}
            choices={optionChoices}
            onPick={(id) => set({ ...baseOf(info), mode: 'on', todoId: id })}
          />
        </>
      )}
    </>
  )
}

const TRAILS_CHOICES: Choice<boolean>[] = [
  { value: false, label: "Don't add" },
  { value: true, label: 'Add' },
]

/**
 * Whether trails take this tag (TR1, docs/plans/trails.md): turned on, every
 * trail there is, and every one made after, by "Turn into trail" or later
 * kept from a walk. Turned off, none loses it. A tag that extends this one
 * doesn't inherit it.
 */
function TrailsRow({ tagId, tag }: { tagId: string; tag: string }) {
  const { on, set } = useTagTrails(tagId, tag)
  return <SettingRow label="New trails" value={on} choices={TRAILS_CHOICES} onPick={(next) => set(next)} />
}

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
      {tag !== undefined && <ExtendsRow tagId={tagId} tag={tag} />}
      {tag !== undefined && <TaskRows tagId={tagId} />}
      {tag !== undefined && <TrailsRow tagId={tagId} tag={tag} />}
    </div>
  )
}
