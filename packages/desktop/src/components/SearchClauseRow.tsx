import { useEffect, useRef, useState } from 'react'
import type { PrimitiveType, PropertyDefinition, PropertyOp, TagOp, TypedValue } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { CalendarDatePicker } from './CalendarDatePicker.js'
import { ChipPicker } from './picker/ChipPicker.js'
import type { PickerItem } from './picker/PickerPopover.js'
import { RemoveButton } from './buttons/RemoveButton.js'
import { formatIsoDateLabel, isoDateString, parseIsoDate } from '../lib/calendar.js'
import type { ClauseDraft } from './SearchSetupPanel.js'

// Op options per property type. Each option's label is self-contained
// (it includes any negation directly: "is not", "is empty"), so the
// property clause editor needs no separate verb toggle — the op chip
// reads as the predicate verb. Tag clauses work the same way (O2, [190]):
// see TAG_CHOICES.
//
// Type-specific filtering keeps nonsensical ops out of the picker
// (a text property like Author shouldn't offer `<`). When the user
// switches a clause's property to a different type and the current op
// isn't valid for the new type, the editor falls back to a sane
// default (the first option for that type).
type OpOption = { value: PropertyOp; label: string }

const COMPARABLE_OPS: OpOption[] = [
  { value: 'eq', label: 'is' },
  { value: 'neq', label: 'is not' },
  { value: 'lt', label: '<' },
  { value: 'lte', label: '≤' },
  { value: 'gt', label: '>' },
  { value: 'gte', label: '≥' },
  { value: 'exists', label: 'is set' },
  { value: 'not-exists', label: 'is empty' },
]

const STRINGY_OPS: OpOption[] = [
  { value: 'eq', label: 'is' },
  { value: 'neq', label: 'is not' },
  { value: 'has-any', label: 'is any of' },
  { value: 'exists', label: 'is set' },
  { value: 'not-exists', label: 'is empty' },
]

const BOOLEAN_OPS: OpOption[] = [
  { value: 'eq', label: 'is' },
  { value: 'exists', label: 'is set' },
  { value: 'not-exists', label: 'is empty' },
]

function opOptionsForType(propType: PrimitiveType): OpOption[] {
  switch (propType) {
    case 'number':
    case 'date':
      return COMPARABLE_OPS
    case 'boolean':
      return BOOLEAN_OPS
    case 'text':
    case 'url':
    case 'image':
    case 'file':
    case 'location':
    default:
      return STRINGY_OPS
  }
}

// Comparison ops take exactly one value — chip multiplicity collapses on
// switch from has-any.
const SINGLE_VALUE_OPS: ReadonlySet<PropertyOp> = new Set([
  'eq', 'neq', 'lt', 'lte', 'gt', 'gte',
])

const VALUELESS_OPS: ReadonlySet<PropertyOp> = new Set(['exists', 'not-exists'])

// What a tag clause can say. The select shows one entry per (op, not) pair
// so the negation reads as part of the verb, as it does for properties.
// "is none of" is the old `is not` toggle, widened to a list.
type TagChoice = { key: string; label: string; op: TagOp; not: boolean }

const TAG_CHOICES: TagChoice[] = [
  { key: 'one-of', label: 'is one of', op: 'has-any', not: false },
  { key: 'all-of', label: 'is all of', op: 'has-all', not: false },
  { key: 'none-of', label: 'is none of', op: 'has-any', not: true },
  { key: 'set', label: 'has a tag', op: 'exists', not: false },
  { key: 'not-set', label: 'has no tag', op: 'not-exists', not: false },
]

// A stored pair the list doesn't name (a hand-written `not` + `has-all`,
// say) gets an entry of its own, so it is displayed and kept, never
// silently rewritten into a neighbour.
function tagChoicesFor(op: TagOp, not: boolean): { choices: TagChoice[]; current: TagChoice } {
  const found = TAG_CHOICES.find((c) => c.op === op && c.not === not)
  if (found) return { choices: TAG_CHOICES, current: found }
  const labels: Record<TagOp, string> = {
    'has-any': 'is one of',
    'has-all': 'is all of',
    exists: 'has a tag',
    'not-exists': 'has no tag',
  }
  const extra: TagChoice = { key: 'stored', label: `not: ${labels[op]}`, op, not }
  return { choices: [...TAG_CHOICES, extra], current: extra }
}

interface SearchClauseRowProps {
  clause: ClauseDraft
  propertyById: Map<string, PropertyDefinition>
  definitions: PropertyDefinition[]
  allowedTags?: Set<string> | null
  onChange: (patch: Partial<ClauseDraft>) => void
  onRemove: () => void
  onValidateTags?: (op: TagOp, tags: string[]) => Promise<string | null>
  formatPropertyName: (name: string) => string
  // Drag-reorder: HTML5 DnD with continuous-reorder model. The grip
  // is the only `draggable` element so the row body can still receive
  // text-select gestures. On dragstart we set the entire row as the
  // drag preview via `setDragImage`. The row reports cursor crossings
  // via `onDragOverPosition`; the panel reorders in real time.
  //
  // `is-dragging` applies `opacity: 0` to the source row — fully
  // invisible but still rendered (visibility:hidden cancels the
  // active drag in WKWebView).
  isDragging?: boolean
  onDragStart?: () => void
  onDragEnd?: () => void
  onDragOverPosition?: (position: 'above' | 'below') => void
}

export function SearchClauseRow({
  clause,
  propertyById,
  definitions,
  allowedTags,
  onChange,
  onRemove,
  onValidateTags,
  formatPropertyName,
  isDragging = false,
  onDragStart,
  onDragEnd,
  onDragOverPosition,
}: SearchClauseRowProps) {
  const rowRef = useRef<HTMLDivElement>(null)

  const handleDragStart = (e: React.DragEvent<HTMLSpanElement>) => {
    e.dataTransfer.setData('text/plain', clause.id)
    e.dataTransfer.effectAllowed = 'move'
    // The default `setDragImage(liveElement, ...)` uses a live reference
    // in WKWebView, so when the source row goes `opacity: 0` (via the
    // `is-dragging` class) the floating preview also vanishes. Cloning
    // the row at dragstart, parking it offscreen, and using the clone
    // as the drag image gives a stable, opaque preview that's
    // independent of the source's runtime styling.
    if (rowRef.current) {
      const rect = rowRef.current.getBoundingClientRect()
      const clone = rowRef.current.cloneNode(true) as HTMLElement
      clone.style.position = 'absolute'
      clone.style.top = '-9999px'
      clone.style.left = '-9999px'
      clone.style.width = `${rect.width}px`
      clone.style.opacity = '1'
      clone.style.pointerEvents = 'none'
      // Strip is-dragging in case it ever lands on the source before
      // the snapshot — the clone shouldn't be transparent.
      clone.classList.remove('is-dragging')
      document.body.appendChild(clone)
      e.dataTransfer.setDragImage(
        clone,
        e.clientX - rect.left,
        e.clientY - rect.top,
      )
      // Browser captures the bitmap synchronously during dragstart.
      // Remove the offscreen clone on the next tick to keep the DOM
      // tidy — the floating preview retains the captured image.
      setTimeout(() => clone.remove(), 0)
    }
    onDragStart?.()
  }

  // dragenter + dragover both call preventDefault and pin
  // dropEffect='move' so the OS shows the move cursor (no green "+"
  // copy indicator).
  const setMoveEffect = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
  }

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    setMoveEffect(e)
    if (!onDragOverPosition) return
    const rect = e.currentTarget.getBoundingClientRect()
    const midpoint = rect.top + rect.height / 2
    onDragOverPosition(e.clientY < midpoint ? 'above' : 'below')
  }
  return (
    <div
      ref={rowRef}
      className={`search-setup-row search-clause-row${isDragging ? ' is-dragging' : ''}`}
      data-clause-id={clause.id}
      onDragEnter={setMoveEffect}
      onDragOver={handleDragOver}
      onDrop={setMoveEffect}
    >
      <span
        className="search-clause-drag-handle"
        draggable
        onDragStart={handleDragStart}
        onDragEnd={onDragEnd}
        title="Drag to reorder"
        aria-label="Drag to reorder"
      >
        <span className="material-symbols-rounded">drag_indicator</span>
      </span>
      {clause.kind === 'tag' ? (
        <TagClauseEditor
          clause={clause}
          allowedTags={allowedTags ?? null}
          onChange={onChange}
          onValidate={onValidateTags}
        />
      ) : (
        <PropertyClauseEditor
          clause={clause}
          definitions={definitions}
          propertyById={propertyById}
          onChange={onChange}
          formatPropertyName={formatPropertyName}
        />
      )}
      <RemoveButton onClick={onRemove} title="Remove clause" />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tag clause: an op select and the shared chip picker over every tag.
// ---------------------------------------------------------------------------

function TagClauseEditor({
  clause,
  allowedTags,
  onChange,
  onValidate,
}: {
  clause: Extract<ClauseDraft, { kind: 'tag' }>
  allowedTags: Set<string> | null
  onChange: (patch: Partial<ClauseDraft>) => void
  onValidate?: ((op: TagOp, tags: string[]) => Promise<string | null>) | undefined
}) {
  const [error, setError] = useState<string | null>(null)
  const { choices, current } = tagChoicesFor(clause.op, clause.not)
  const takesTags = clause.op === 'has-any' || clause.op === 'has-all'

  // Validate before propagating: a positive tag can rule out a property
  // clause beside it (see the panel's `validateTagChange`). A refused
  // change is shown and not applied.
  const tryChange = async (op: TagOp, not: boolean, tags: string[]) => {
    if (onValidate && !not) {
      const err = await onValidate(op, tags)
      if (err) {
        setError(err)
        return
      }
    }
    setError(null)
    onChange({ op, not, tags })
  }

  const load = async (query: string): Promise<PickerItem[]> => {
    const tags = await localDataService.searchTags(query)
    const shown = allowedTags ? tags.filter((t) => allowedTags.has(t) || clause.tags.includes(t)) : tags
    return shown.map((t) => ({ id: t, label: t }))
  }

  return (
    <div className="search-clause-tag">
      <span className="search-clause-subject">Tag</span>
      <select
        className="search-clause-op-select"
        value={current.key}
        onChange={(e) => {
          const next = choices.find((c) => c.key === e.target.value)
          if (!next) return
          // A presence op ignores the list; keep it anyway, so switching
          // back to "is one of" restores what was there.
          void tryChange(next.op, next.not, clause.tags)
        }}
      >
        {choices.map((c) => (
          <option key={c.key} value={c.key}>
            {c.label}
          </option>
        ))}
      </select>
      {takesTags && (
        <ChipPicker
          noun="tag"
          placeholder="search tags"
          emptyText="No tags."
          selected={clause.tags.map((t) => ({ id: t, label: t }))}
          load={load}
          onPick={(item) => void tryChange(clause.op, clause.not, [...clause.tags, item.id])}
          onRemove={(item) => {
            setError(null)
            onChange({ tags: clause.tags.filter((t) => t !== item.id) })
          }}
        />
      )}
      {error && <div className="search-clause-error">{error}</div>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Property clause: property picker + multi-select value chips.
// ---------------------------------------------------------------------------

function PropertyClauseEditor({
  clause,
  definitions,
  propertyById,
  onChange,
  formatPropertyName,
}: {
  clause: Extract<ClauseDraft, { kind: 'property' }>
  definitions: PropertyDefinition[]
  propertyById: Map<string, PropertyDefinition>
  onChange: (patch: Partial<ClauseDraft>) => void
  formatPropertyName: (name: string) => string
}) {
  const def = propertyById.get(clause.propertyId)
  const propType: PrimitiveType = def?.type ?? 'text'
  const opOptions = opOptionsForType(propType)
  // If the clause's current op isn't valid for this property's type
  // (e.g. user switched from a number prop to a text prop while op
  // was `<`), fall back to the first option for the new type.
  const opIsValid = opOptions.some((o) => o.value === clause.op)
  const effectiveOp: PropertyOp = opIsValid ? clause.op : (opOptions[0]?.value ?? 'eq')
  const isSingle = SINGLE_VALUE_OPS.has(effectiveOp)
  const isValueless = VALUELESS_OPS.has(effectiveOp)

  // Switching op may invalidate the current values shape — collapse to
  // one value when moving from has-any to a comparison op, clear when
  // moving to exists / not-exists. Keep the existing single value when
  // going the other way (has-any can carry one chip just fine).
  const handleOpChange = (next: PropertyOp) => {
    if (VALUELESS_OPS.has(next)) {
      onChange({ op: next, values: [] })
      return
    }
    if (SINGLE_VALUE_OPS.has(next) && clause.values.length > 1) {
      onChange({ op: next, values: clause.values.slice(0, 1) })
      return
    }
    onChange({ op: next })
  }

  // Switching property may put the current op out of range for the new
  // type. Detect the mismatch in an effect and silently rewrite the op
  // to the first valid one for the new type, also clearing values
  // (different type → existing values were typed for the old shape).
  useEffect(() => {
    if (!def) return
    if (!opOptions.some((o) => o.value === clause.op)) {
      onChange({ op: opOptions[0]?.value ?? 'eq', values: [] })
    }
    // We intentionally depend on def.type, not the full def, so an
    // unrelated def edit (e.g. rename) doesn't re-fire this.
  }, [def?.type, clause.op, onChange]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="search-clause-property">
      <select
        className="search-clause-property-select"
        value={clause.propertyId}
        onChange={(e) =>
          onChange({ propertyId: e.target.value, values: [] })
        }
      >
        {definitions.length === 0 && (
          <option value="" disabled>
            no properties yet
          </option>
        )}
        {definitions.map((d) => (
          <option key={d.id} value={d.id}>
            {formatPropertyName(d.name)}
          </option>
        ))}
      </select>
      <select
        className="search-clause-op-select"
        value={effectiveOp}
        onChange={(e) => handleOpChange(e.target.value as PropertyOp)}
      >
        {opOptions.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {!isValueless && (
        isSingle ? (
          <SingleValueEditor
            propType={propType}
            value={clause.values[0] ?? null}
            onChange={(v) => onChange({ values: v ? [v] : [] })}
          />
        ) : (
          <MultiValuePicker
            propertyId={clause.propertyId}
            propType={propType}
            values={clause.values}
            onChange={(values) => onChange({ values })}
          />
        )
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Multi-value picker (used for has-any / has-all): the shared chip picker
// over the values this property has.
// ---------------------------------------------------------------------------

function MultiValuePicker({
  propertyId,
  propType,
  values,
  onChange,
}: {
  propertyId: string
  propType: PrimitiveType
  values: TypedValue[]
  onChange: (values: TypedValue[]) => void
}) {
  const valueKey = (v: TypedValue) => v.refBlockId ?? v.raw
  const load = async (query: string): Promise<PickerItem[]> => {
    if (!propertyId) return []
    const blocks = await localDataService.getPropertyValueSuggestions(propertyId, query, null)
    return blocks.map((b) => ({ id: b.id, label: b.content }))
  }
  return (
    <ChipPicker
      noun="value"
      placeholder="search values"
      emptyText="No values yet."
      selected={values.map((v) => ({ id: valueKey(v), label: v.raw }))}
      load={load}
      onPick={(item) =>
        onChange([...values, { type: propType, raw: item.label, refBlockId: item.id }])
      }
      onRemove={(item) => onChange(values.filter((v) => valueKey(v) !== item.id))}
    />
  )
}

// ---------------------------------------------------------------------------
// Single-value editor (used for eq, neq, lt, lte, gt, gte). Renders a typed
// input matching the property type. Date types also offer Today/Now quick
// picks that resolve to a `dateConstant` rather than a literal date — saved
// searches stay live as time advances.
// ---------------------------------------------------------------------------

function SingleValueEditor({
  propType,
  value,
  onChange,
}: {
  propType: PrimitiveType
  value: TypedValue | null
  onChange: (v: TypedValue | null) => void
}) {
  const display =
    value?.dateConstant === 'today'
      ? 'today'
      : value?.dateConstant === 'now'
        ? 'now'
        : value?.raw ?? ''

  const setRaw = (raw: string) => {
    if (raw === '') onChange(null)
    else onChange({ type: propType, raw })
  }

  const setDateConstant = (c: 'today' | 'now') => {
    onChange({ type: propType, raw: '', dateConstant: c })
  }

  if (propType === 'date') {
    return (
      <DateClauseValue
        value={value}
        onChange={onChange}
        onSetConstant={setDateConstant}
      />
    )
  }
  if (propType === 'number') {
    return (
      <input
        type="number"
        className="search-clause-input search-clause-input-number"
        value={value?.raw ?? ''}
        placeholder="0"
        onChange={(e) => setRaw(e.target.value)}
      />
    )
  }
  if (propType === 'boolean') {
    return (
      <select
        className="search-clause-op-select"
        value={value?.raw ?? ''}
        onChange={(e) => setRaw(e.target.value)}
      >
        <option value="">—</option>
        <option value="true">true</option>
        <option value="false">false</option>
      </select>
    )
  }
  // text, url, image, location, file — plain text input.
  return (
    <input
      type="text"
      className="search-clause-input"
      value={value?.raw ?? ''}
      placeholder="value"
      onChange={(e) => setRaw(e.target.value)}
    />
  )
}

// Date clause editor: pill-style trigger + the same calendar picker used
// in the daily nav and in date property cells. The clause's `raw` field
// stores ISO `YYYY-MM-DD` so the SQL compiler's string compare against
// `bpv.value` keeps working as-is. The visible label uses
// `formatIsoDateLabel`, matching how dates render everywhere else.
function DateClauseValue({
  value,
  onChange,
  onSetConstant,
}: {
  value: TypedValue | null
  onChange: (v: TypedValue | null) => void
  onSetConstant: (c: 'today' | 'now') => void
}) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [pickerAnchor, setPickerAnchor] = useState<DOMRect | null>(null)
  const isConstant = value?.dateConstant != null

  const openPicker = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setPickerAnchor((prev) => (prev ? null : rect))
  }
  const closePicker = () => setPickerAnchor(null)

  const handlePick = (year: number, month: number, day: number) => {
    closePicker()
    onChange({ type: 'date', raw: isoDateString(year, month, day) })
  }

  const triggerLabel = isConstant
    ? value?.dateConstant
    : value?.raw
      ? formatIsoDateLabel(value.raw)
      : 'Pick a date'

  return (
    <div className="search-clause-single-value date-property-row">
      {isConstant ? (
        <span className="search-clause-chip search-clause-chip-constant">
          {triggerLabel}
          <button
            className="search-clause-chip-remove"
            onClick={() => onChange(null)}
          >
            ×
          </button>
        </span>
      ) : value?.raw ? (
        // Search-clause date values don't reference a real day block
        // (they're a comparison threshold, not a clone), so no
        // navigate-on-click. Visually still the inline-link pill so
        // dates look the same here as in property cells.
        <span className="inline-link" aria-readonly="true">
          {triggerLabel}
        </span>
      ) : (
        <span className="date-property-empty">{triggerLabel}</span>
      )}
      <button
        ref={triggerRef}
        type="button"
        className="date-property-trigger"
        onClick={openPicker}
        title="Pick a date"
        aria-label="Pick a date"
      >
        <span className="material-symbols-rounded">calendar_today</span>
      </button>
      <button
        type="button"
        className="search-clause-quick-chip"
        onClick={() => onSetConstant('today')}
        disabled={value?.dateConstant === 'today'}
      >
        today
      </button>
      <button
        type="button"
        className="search-clause-quick-chip"
        onClick={() => onSetConstant('now')}
        disabled={value?.dateConstant === 'now'}
      >
        now
      </button>
      {pickerAnchor && (
        <CalendarDatePicker
          anchorRect={pickerAnchor}
          selected={value?.raw ? parseIsoDate(value.raw) : null}
          onPick={handlePick}
          onClose={closePicker}
          triggerRef={triggerRef}
        />
      )}
    </div>
  )
}
