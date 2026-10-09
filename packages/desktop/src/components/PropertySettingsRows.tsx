import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { PROPERTY_TYPE_LABELS } from '../lib/property-type-labels.js'
import type { PrimitiveType, PropertyDefinitionPatch, ValuesMode } from '@aleph/shared'
import { DEFAULT_TODAY, capabilitiesFor, displayTagName, isSystemFieldType } from '@aleph/shared'
import { useResolvedOptions } from '../hooks/useResolvedOptions.js'
import { contentToPlainText } from '../lib/render-links.js'
import { usePropertyDefinitions } from '../hooks/usePropertyDefinitions.js'
import { useSearchTags } from '../hooks/useSearchTags.js'
import { ContextMenu } from './ContextMenu.js'

// A property definition's settings, as rows inside the outline.
//
// This is decision #6 of the tag & property outline program, and the answer
// to the complaint the program opened on: "instead of dropdowns and cryptic
// symbols on the right of the row, I want the user to select those options
// *from within* the outline". Every one of these was a right-aligned chip
// until 2026-09-23.
//
// The rows are SYNTHESISED — there is no block behind them. `:TYPE:`,
// `:MULTI:`, `:VALUES:` and `:SUGGEST:` are drawer keys on the definition,
// which is where the parser, the index, the serializer and the search
// compiler all read them; a real block per setting would mean two sources of
// truth, and the value ("Text") would have nowhere to live because a heading
// cannot hold one.
//
// So they are drawn with their own bullet and muted text, and they are not
// draggable, indentable or deletable. The `Options` container rendered below
// them IS a real block and keeps the ordinary bullet — the difference
// between chrome and content stays visible in one glance.

export interface Choice<T> {
  value: T
  /** What the popover and the row's value show; a node when a mark goes
   *  beside the word (a tag's colour swatch, `TagSettingsRows`). */
  label: ReactNode
  /** The label as text, for the value's accessible name when `label` is a
   *  node. */
  text?: string
}

/** A choice's label as text: `text`, or `label` when that is a string. */
function choiceText<T>(choice: Choice<T> | undefined): string {
  if (choice === undefined) return 'unset'
  if (choice.text !== undefined) return choice.text
  return typeof choice.label === 'string' ? choice.label : String(choice.value)
}

const TYPE_CHOICES: Choice<PrimitiveType>[] = (
  Object.entries(PROPERTY_TYPE_LABELS) as Array<[PrimitiveType, string]>
).map(([value, label]) => ({ value, label }))

const MULTI_CHOICES: Choice<boolean>[] = [
  { value: false, label: 'Single' },
  { value: true, label: 'Multiple' },
]

const VALUES_CHOICES: Choice<ValuesMode>[] = [
  { value: 'freeform', label: 'Freeform' },
  { value: 'fixed', label: 'Fixed options' },
]

const SUGGEST_CHOICES: Choice<boolean>[] = [
  { value: true, label: 'On' },
  { value: false, label: 'Off' },
]

// A Date's "with time" (docs/plans/datetime.md, DT1).
const TIME_CHOICES: Choice<boolean>[] = [
  { value: false, label: 'Day only' },
  { value: true, label: 'With time' },
]

/** The `◦` a synthesised row carries instead of a block bullet. */
export function SettingsBullet() {
  return (
    <span className="settings-row-bullet" aria-hidden="true">
      <svg viewBox="0 0 12 12" width="12" height="12">
        <circle cx="6" cy="6" r="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    </span>
  )
}

/**
 * A setting's value: the word, and the popover it opens. `autoOpen` opens
 * it as it appears, for a choice that asks a question of its own (Search
 * result asks which tag).
 */
export function ChoiceButton<T>({
  label,
  value,
  choices,
  onPick,
  emptyLabel = '—',
  autoOpen = false,
}: {
  label: string
  value: T
  choices: Choice<T>[]
  onPick: (next: T) => void | Promise<void>
  emptyLabel?: string
  autoOpen?: boolean
}) {
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null)
  const current = choices.find(c => c.value === value)
  const triggerRef = useRef<HTMLButtonElement>(null)

  // Anchored under the word rather than at the pointer: the word is what
  // the user aimed at, and the list should line up with it.
  const anchorAt = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect()
    return { x: rect.left, y: rect.bottom + 4 }
  }

  // A second press on the word closes the list.
  const toggle = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    const pos = anchorAt(e.currentTarget)
    setMenuPos(prev => (prev ? null : pos))
  }, [])

  useEffect(() => {
    if (autoOpen && triggerRef.current) setMenuPos(anchorAt(triggerRef.current))
  }, [autoOpen])

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className="settings-row-value"
        onClick={toggle}
        onMouseDown={(e) => e.stopPropagation()}
        aria-haspopup="listbox"
        aria-label={`${label}: ${choiceText(current)}`}
      >
        {current?.label ?? emptyLabel}
      </button>
      {menuPos && (
        <ContextMenu
          x={menuPos.x}
          y={menuPos.y}
          onClose={() => setMenuPos(null)}
          anchorRef={triggerRef}
          className="settings-popover"
        >
          {choices.map(choice => (
            <button
              key={String(choice.value)}
              type="button"
              className={`settings-popover-item${choice.value === value ? ' is-current' : ''}`}
              onClick={async () => {
                setMenuPos(null)
                if (choice.value !== value) await onPick(choice.value)
              }}
            >
              {choice.label}
            </button>
          ))}
        </ContextMenu>
      )}
    </>
  )
}

/**
 * One setting. The VALUE is the affordance — click the word, pick from the
 * popover. Nothing is right-aligned, which is the whole point. `after`
 * follows the value on the same line (a search result's "Any node").
 */
export function SettingRow<T>({
  label,
  value,
  choices,
  onPick,
  after,
}: {
  label: string
  value: T
  choices: Choice<T>[]
  onPick: (next: T) => void | Promise<void>
  after?: ReactNode
}) {
  return (
    <div className="settings-row">
      <SettingsBullet />
      <span className="settings-row-label">{label}</span>
      <span className="settings-row-separator" aria-hidden="true">·</span>
      <ChoiceButton label={label} value={value} choices={choices} onPick={onPick} />
      {after}
    </div>
  )
}

const DATE_DEFAULTS: Choice<string | null>[] = [
  { value: null, label: 'None' },
  { value: DEFAULT_TODAY, label: 'Today' },
]

const BOOLEAN_DEFAULTS: Choice<string | null>[] = [
  { value: null, label: 'None' },
  { value: 'true', label: 'Yes' },
  { value: 'false', label: 'No' },
]

/**
 * A field's default (FD4, docs/plans/fields.md): what a block takes when a
 * tag binding the field is added and it has no value. Today for a Date, Yes
 * or No for a checkbox, one of the options for fixed options, a typed value
 * for text and numbers.
 */
function DefaultRow({
  propertyId,
  type,
  fixed,
  value,
  onSet,
}: {
  propertyId: string
  type: PrimitiveType
  fixed: boolean
  value: string | null
  onSet: (next: string | null) => Promise<void>
}) {
  const { options } = useResolvedOptions(fixed ? propertyId : null, type)
  const [draft, setDraft] = useState(value ?? '')
  useEffect(() => setDraft(value ?? ''), [value])
  const row = (control: ReactNode) => (
    <div className="settings-row">
      <SettingsBullet />
      <span className="settings-row-label">Default</span>
      <span className="settings-row-separator" aria-hidden="true">·</span>
      {control}
    </div>
  )
  if (type === 'date') return row(<ChoiceButton label="Default" value={value} choices={DATE_DEFAULTS} onPick={onSet} />)
  if (type === 'boolean') return row(<ChoiceButton label="Default" value={value} choices={BOOLEAN_DEFAULTS} onPick={onSet} />)
  if (fixed) {
    const choices: Choice<string | null>[] = [
      { value: null, label: 'None' },
      ...options.map((o) => {
        const label = contentToPlainText(o.block.block.content)
        return { value: `[[id:${o.block.block.id}][${label}]]`, label }
      }),
    ]
    // An option renamed since is still the one its link names.
    const id = value === null ? null : /^\[\[id:([^\]]+)\]/.exec(value)?.[1] ?? null
    const current = choices.find((c) => c.value !== null && id !== null && c.value.startsWith(`[[id:${id}]`))?.value ?? value
    return row(<ChoiceButton label="Default" value={current} choices={choices} onPick={onSet} emptyLabel="None" />)
  }
  const commit = () => {
    const next = draft.trim() === '' ? null : draft.trim()
    if (next !== value) void onSet(next)
  }
  return row(
    <input
      className="settings-row-input"
      aria-label="Default"
      placeholder="None"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
          e.currentTarget.blur()
        }
        e.stopPropagation()
      }}
    />,
  )
}

export function PropertySettingsRows({ propertyId }: { propertyId: string }) {
  const { definitions, update } = usePropertyDefinitions()
  const def = definitions.find(d => d.id === propertyId)

  const patch = useCallback(
    async (p: PropertyDefinitionPatch): Promise<void> => {
      await update(propertyId, p)
    },
    [update, propertyId],
  )

  // The workspace's tags, for a search result's source.
  const { tags } = useSearchTags(def?.type === 'search-result' ? '' : null)
  // Choosing Search result asks for a tag at once, the one-step path; after
  // that, the word stays until a source exists and opens only when pressed.
  const [askTag, setAskTag] = useState(false)

  if (!def) return null
  // `Values` and `Suggest saved` only where they bind. A boolean already
  // defines its two values, a date comes from the calendar, and a search
  // result's choices are its search's results — so those definitions show
  // two rows, not four.
  const caps = capabilitiesFor(def.type)

  return (
    <div className="settings-rows">
      <SettingRow
        label="Type"
        value={def.type}
        choices={TYPE_CHOICES}
        onPick={(type) => {
          if (type === 'search-result' && !def.hasSource) setAskTag(true)
          return patch({ type })
        }}
        // With no source search any node is a value; picking a tag writes
        // the search under the definition, and the word goes. The search
        // node is the source from then on (docs/plans/property-types.md).
        after={def.type === 'search-result' && !def.hasSource && (
          <ChoiceButton
            label="Source"
            value={null as string | null}
            choices={tags.map(tag => ({ value: tag as string | null, label: `#${displayTagName(tag)}` }))}
            onPick={(tag) => {
              setAskTag(false)
              return tag === null ? undefined : patch({ sourceTag: tag })
            }}
            emptyLabel="Any node"
            autoOpen={askTag && tags.length > 0}
          />
        )}
      />
      {/* A system field is the block's own time (FD4): one value, read only. */}
      {!isSystemFieldType(def.type) && (
        <SettingRow
          label="Multi"
          value={def.multi}
          choices={MULTI_CHOICES}
          onPick={(multi) => patch({ multi })}
        />
      )}
      {def.type === 'date' && (
        <SettingRow
          label="Time"
          value={def.withTime}
          choices={TIME_CHOICES}
          onPick={(withTime) => patch({ withTime })}
        />
      )}
      {caps.options && (
        <SettingRow
          label="Values"
          value={def.valuesMode}
          choices={VALUES_CHOICES}
          onPick={(valuesMode) => patch({ valuesMode })}
        />
      )}
      {caps.suggestions && (
        <SettingRow
          label="Suggest saved"
          value={def.suggestSaved}
          choices={SUGGEST_CHOICES}
          onPick={(suggestSaved) => patch({ suggestSaved })}
        />
      )}
      {def.type !== 'search-result' && !isSystemFieldType(def.type) && (
        <DefaultRow
          propertyId={propertyId}
          type={def.type}
          fixed={caps.options && def.valuesMode === 'fixed'}
          value={def.defaultValue}
          onSet={(defaultValue) => patch({ defaultValue })}
        />
      )}
    </div>
  )
}
