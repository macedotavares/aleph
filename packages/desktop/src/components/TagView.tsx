import { useCallback, useEffect, useRef, useState } from 'react'
import type { PrimitiveType, PropertyDefinition } from '@aleph/shared'
import { FIELDS_KIND, PROPERTIES_BLOCK_ID, TAGS_BLOCK_ID, TEMPLATE_KIND, generateKeyBetween } from '@aleph/shared'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { useBlocksByTag } from '../hooks/useBlocksByTag.js'
import { useTagProperties } from '../hooks/useTagProperties.js'
import { useChildren } from '../hooks/useChildren.js'
import { listingRow } from '../lib/decoration.js'
import { localDataService } from '../services/local-data-service.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { ListedBlockEntry } from './ListedBlockEntry.js'
import { OutlineItem } from './OutlineItem.js'
import { DisclosureToggle } from './DisclosureToggle.js'
import { OutlinerShell } from './outliner/OutlinerShell.js'
import { AddBlockRow } from './AddBlockRow.js'
import { RemoveButton } from './buttons/RemoveButton.js'
import { RequiredChip } from './decorations/RequiredChip.js'
import { PortaledAutocomplete } from './AutocompletePopups.js'
import { formatPropertyName } from '../lib/property-display.js'

const PROPERTY_TYPE_OPTIONS: { value: PrimitiveType; label: string }[] = [
  { value: 'text', label: 'text' },
  { value: 'number', label: 'number' },
  { value: 'date', label: 'date' },
  { value: 'boolean', label: 'boolean' },
  { value: 'url', label: 'url' },
  { value: 'image', label: 'image' },
  { value: 'file', label: 'file' },
  { value: 'location', label: 'location' },
]

// Canonical property names are lowercase-kebab; the UI displays them in
// title-case spaced form via formatPropertyName. When the user types a
// new property name in the create flow, we sanitize back to canonical
// on commit.
function sanitizePropertyName(display: string): string {
  return display.trim().toLowerCase().replace(/\s+/g, '-')
}

// TagSchemaList — renders the property defs bound to a tag through the
// canonical OutlineItem primitive. Each row's TypeChip + MultiFlag come
// from the property-def decoration default (see useBlockDecoration);
// the schema-context-specific affordance (remove from this tag's
// schema) appends via rowExtrasAppend. Renaming a def goes through the
// standard contentEditable + updateBlock path, which cascades into
// `block_properties.key` and rejects collisions server-side.
//
// A listing surface, so the row does not drag, indent, pillify or host
// its own panels. `chips: true` is the exception that matters: this is
// where a tag's fields are CONFIGURED, so each row carries the type,
// multi, values-mode and suggest editors that name it. That is the
// difference the `informational` boolean could not express — it stripped
// the chips here too, silently contradicting the comment above.
function TagSchemaList({
  tag,
  onHoist,
}: {
  tag: string
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
}) {
  const { propertiesWithDefs, definitions, addProperty, addPropertyByName, removeProperty, moveProperty } = useTagProperties(tag)
  const { items: propertyDefBlocks } = useChildren(PROPERTIES_BLOCK_ID)
  const { bump } = useDataVersion()
  // Local container that captures Cmd+↑/↓ on a focused schema row and
  // routes it to `moveProperty` (which updates tag_properties.position
  // for this tag). Capture phase + stopPropagation prevents the
  // canvas-level reorder hook from also firing — its mover would move
  // the placement under the Properties anchor, not under this tag's
  // schema. Architectural follow-up: see audit R10.
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = listRef.current
    if (!el) return
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey)) return
      if (e.shiftKey || e.altKey) return
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
      const active = document.activeElement as Element | null
      if (!active || !el!.contains(active)) return
      const row = active.closest<HTMLElement>('.outline-item-row[data-row-block-id]')
      if (!row) return
      const blockId = row.dataset.rowBlockId
      if (!blockId) return
      e.preventDefault()
      e.stopPropagation()
      void moveProperty(blockId, e.key === 'ArrowUp' ? 'up' : 'down')
    }
    el.addEventListener('keydown', onKeyDown, true)
    return () => el.removeEventListener('keydown', onKeyDown, true)
  }, [moveProperty])
  // Build a quick lookup from property-def block id → its canonical
  // BlockWithPlacement (the def's row under the Properties anchor).
  const blocksById = new Map(propertyDefBlocks.map((b) => [b.block.id, b]))

  const [inputOpen, setInputOpen] = useState(false)
  const [inputValue, setInputValue] = useState('')
  const [draftType, setDraftType] = useState<PrimitiveType>('text')
  const [draftMulti, setDraftMulti] = useState(false)
  // -1 == "Create" (when shown). 0..suggestions.length-1 == existing.
  // Default to 0 (top existing); when there's no existing match we
  // re-default to -1 below so the create button gets the highlight.
  const [selectedSuggestIndex, setSelectedSuggestIndex] = useState(0)
  const [editorFocused, setEditorFocused] = useState(false)
  const editorRef = useRef<HTMLDivElement>(null)

  // Suggest existing property defs not already bound to this tag,
  // ranked so the exact match (if any) lands at index 0. That way
  // typing the full name of an existing property and pressing Enter
  // binds it instead of creating a new one. Same scoring shape as
  // `usePropertyValueSuggestions` — exact > prefix > substring.
  const boundIds = new Set(propertiesWithDefs.map((p) => p.tagProperty.propertyId))
  const queryLower = inputValue.trim().toLowerCase()
  const suggestions = definitions
    .filter((d) => !boundIds.has(d.id))
    .filter((d) => queryLower === '' || d.name.toLowerCase().includes(queryLower))
    .map((d) => {
      const lname = d.name.toLowerCase()
      const score =
        lname === queryLower ? 0
          : lname.startsWith(queryLower) ? 1
            : 2
      return { d, score }
    })
    .sort((a, b) => a.score - b.score || a.d.name.localeCompare(b.d.name))
    .slice(0, 8)
    .map((x) => x.d)
  const exactMatch = suggestions.some((d) => d.name.toLowerCase() === queryLower)
  const showCreate = queryLower.length > 0 && !exactMatch
  const popupVisible = inputOpen && editorFocused && (suggestions.length > 0 || showCreate)

  // Selection bounds: keep the highlight on a sensible row whenever
  // the suggestion shape changes (typing narrows the list, etc.).
  // Default to "create" (-1) when create is visible AND there are no
  // existing matches; otherwise default to top existing (0).
  useEffect(() => {
    const minIdx = showCreate ? -1 : 0
    const maxIdx = suggestions.length - 1
    setSelectedSuggestIndex((prev) => {
      if (prev > maxIdx) return Math.max(minIdx, maxIdx)
      if (prev < minIdx) return minIdx
      // Default to the top suggestion (index 0) whenever there's at
      // least one — binding an existing property is the common path
      // (typing "cui" → Enter binds "cuisine"). Only fall back to the
      // "+ Create" row (index -1) when no suggestions exist for the
      // typed query. To create a fresh property whose name is a prefix
      // of an existing one, ArrowUp wraps to the Create button.
      if (showCreate && suggestions.length === 0) return -1
      if (!showCreate && prev < 0) return 0
      return prev
    })
  }, [showCreate, suggestions.length])

  // Reset draft state and close the draft. Adding another property
  // requires an explicit + click — chained Enter-Enter authoring is
  // intentionally off here.
  const closeDraft = useCallback(() => {
    setInputValue('')
    setDraftType('text')
    setDraftMulti(false)
    setSelectedSuggestIndex(0)
    setInputOpen(false)
    if (editorRef.current) editorRef.current.textContent = ''
  }, [])

  const commit = useCallback(async () => {
    // -1 (create) or 0..n-1 (existing) drives the branch.
    if (selectedSuggestIndex >= 0 && selectedSuggestIndex < suggestions.length) {
      const picked = suggestions[selectedSuggestIndex]!
      await addProperty(picked.id)
      closeDraft()
      return
    }
    const key = sanitizePropertyName(inputValue)
    if (!key) {
      // Empty Enter / blur — close the draft, like cancel.
      closeDraft()
      return
    }
    await addPropertyByName(key, draftType)
    // `addPropertyByName` always creates the def with `multi: 1` by
    // default (find_or_create_property_definition's hardcoded value).
    // If the user picked single-value in the draft chips, push that
    // through after creation.
    if (!draftMulti) {
      const defs = await localDataService.getPropertyDefinitions()
      const def = defs.find((d) => d.name === key)
      if (def && def.multi !== draftMulti) {
        await localDataService.updatePropertyDefinition(def.id, { multi: draftMulti })
      }
    }
    closeDraft()
  }, [inputValue, draftType, draftMulti, addPropertyByName, addProperty, selectedSuggestIndex, suggestions, closeDraft])

  return (
    <div ref={listRef}>
      {propertiesWithDefs.map((p) => {
        const item = blocksById.get(p.tagProperty.propertyId)
        if (!item) {
          // Children fetch in flight or definition genuinely missing —
          // keep a placeholder row so the schema length doesn't visibly
          // re-flow when defs hydrate.
          return (
            <div key={p.tagProperty.propertyId} className="outline-item">
              <div className="outline-item-row" />
            </div>
          )
        }
        return (
          <OutlineItem
            key={p.tagProperty.propertyId}
            item={item}
            parentBlockId={PROPERTIES_BLOCK_ID}
            grandparentBlockId={null}
            siblings={propertyDefBlocks}
            selfIndex={propertyDefBlocks.findIndex((b) => b.block.id === item.block.id)}
            ancestorIds={[PROPERTIES_BLOCK_ID]}
            onHoist={onHoist}
            calendarMeta={null}
            decorationOverrides={{ ...listingRow(), editors: true }}
            rowExtrasAppend={
              <>
                <RequiredChip
                  required={p.tagProperty.required}
                  onToggle={async () => {
                    await localDataService.updateTagPropertyRequired(
                      tag,
                      p.tagProperty.propertyId,
                      !p.tagProperty.required,
                    )
                    // Global bump so `useTagProperties` (which
                    // subscribes to the global topic) refetches.
                    bump()
                  }}
                />
                <RemoveButton
                  onClick={() => removeProperty(p.tagProperty.propertyId)}
                  title={`Remove ${formatPropertyName(p.definition?.name ?? '')} from tag schema`}
                />
              </>
            }
          />
        )
      })}
      {inputOpen && (
        <DraftPropertyRow
          editorRef={editorRef}
          type={draftType}
          multi={draftMulti}
          onNameChange={setInputValue}
          onTypeChange={setDraftType}
          onMultiToggle={() => setDraftMulti((v) => !v)}
          onCommit={commit}
          onCancel={() => {
            setInputValue('')
            setDraftType('text')
            setDraftMulti(false)
            setInputOpen(false)
            setSelectedSuggestIndex(0)
            if (editorRef.current) editorRef.current.textContent = ''
          }}
          onArrowDown={() =>
            setSelectedSuggestIndex((i) => Math.min(i + 1, suggestions.length - 1))
          }
          onArrowUp={() =>
            setSelectedSuggestIndex((i) => Math.max(i - 1, showCreate ? -1 : 0))
          }
          onFocus={() => setEditorFocused(true)}
          onBlur={() => {
            // Defer so a click on a suggestion (which preventDefault's
            // mousedown to keep focus) still lands before we hide the
            // popup. If focus genuinely moved away, popupVisible will
            // be false on the next paint and the popup unmounts.
            setTimeout(() => setEditorFocused(false), 0)
          }}
          autocomplete={
            popupVisible ? (
              <PropertyNameSuggestAutocomplete
                suggestions={suggestions}
                showCreate={showCreate}
                createLabel={inputValue.trim()}
                selectedIndex={selectedSuggestIndex}
                onSelect={(i) => {
                  setSelectedSuggestIndex(i)
                  void commit()
                }}
              />
            ) : null
          }
        />
      )}
      {/* + visible only when no draft is open. Commit/cancel close the
          draft, so the user has to click + again to add another
          property — chained authoring is intentionally explicit. */}
      {!inputOpen && (
        <AddBlockRow
          onAdd={() => {
            setInputOpen(true)
            setTimeout(() => editorRef.current?.focus(), 0)
          }}
        />
      )}
    </div>
  )
}

// Suggestion popup for the property-name draft. Layout mirrors
// `MentionAutocomplete`: blue "+ Create …" button at the top
// (selectedIndex === -1), border-bottom separator, then the list of
// existing property defs (selectedIndex 0..n-1). Same selection /
// scroll-into-view rhythm as well, so keyboard nav feels identical
// to the @-mention popup the user is already familiar with.
//
// `selectedIndex` semantics:
//   -1            → "Create new" button (only when `showCreate`)
//   0..suggestions.length-1 → existing property def
function PropertyNameSuggestAutocomplete({
  suggestions,
  showCreate,
  createLabel,
  selectedIndex,
  onSelect,
}: {
  suggestions: PropertyDefinition[]
  showCreate: boolean
  createLabel: string
  selectedIndex: number
  onSelect: (index: number) => void
}) {
  const createRef = useRef<HTMLButtonElement | null>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    if (selectedIndex === -1) {
      createRef.current?.scrollIntoView({ block: 'nearest' })
    } else {
      itemRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' })
    }
  }, [selectedIndex])

  return (
    <PortaledAutocomplete>
      {showCreate && (
        <button
          ref={createRef}
          className={`mention-autocomplete-create${selectedIndex === -1 ? ' mention-autocomplete-item--selected' : ''}`}
          onMouseDown={(e) => { e.preventDefault(); onSelect(-1) }}
        >
          + Create “{createLabel}”
        </button>
      )}
      {suggestions.map((d, i) => (
        <button
          key={d.id}
          ref={(el) => { itemRefs.current[i] = el }}
          className={`mention-autocomplete-item property-name-suggestion${i === selectedIndex ? ' mention-autocomplete-item--selected' : ''}`}
          onMouseDown={(e) => { e.preventDefault(); onSelect(i) }}
        >
          <span className="property-name-suggestion-label">{formatPropertyName(d.name)}</span>
          <span className="property-decoration-chip property-decoration-type property-name-suggestion-type">
            {d.type}
          </span>
        </button>
      ))}
    </PortaledAutocomplete>
  )
}

// Inline draft row for "+ new property". Visually mirrors a property-
// definition OutlineItem row: bullet + editable name + type chip +
// multi flag + remove (cancel) button. State is kept entirely on the
// frontend until the user commits — no transient property def in the
// DB, so an abandoned draft leaves no trace and there's no FK cleanup
// to coordinate.
//
// The shape is hand-rolled rather than reusing OutlineItem because
// OutlineItem requires a real `BlockWithPlacement`. Once an
// `<OutlinerShell>`-style decoration contract for "draft block" lands
// (audit V8/R8 follow-on), this should fold into it.
function DraftPropertyRow({
  editorRef,
  type,
  multi,
  onNameChange,
  onTypeChange,
  onMultiToggle,
  onCommit,
  onCancel,
  onArrowDown,
  onArrowUp,
  onFocus,
  onBlur,
  autocomplete,
}: {
  editorRef: React.RefObject<HTMLDivElement>
  type: PrimitiveType
  multi: boolean
  onNameChange: (v: string) => void
  onTypeChange: (v: PrimitiveType) => void
  onMultiToggle: () => void
  onCommit: () => void
  onCancel: () => void
  onArrowDown: () => void
  onArrowUp: () => void
  onFocus: () => void
  onBlur: () => void
  autocomplete?: React.ReactNode
}) {
  return (
    <div className="outline-item">
      <div className="outline-item-row">
        <span className="outline-item-toggle">
          <span className="outline-item-bullet">
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <circle cx="5" cy="5" r="3" fill="currentColor" />
            </svg>
          </span>
        </span>
        <div
          ref={editorRef}
          className="block-editor-input"
          contentEditable
          suppressContentEditableWarning
          spellCheck={false}
          onInput={(e) => onNameChange(e.currentTarget.textContent ?? '')}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); onCommit() }
            else if (e.key === 'Escape') { e.preventDefault(); onCancel() }
            else if (e.key === 'ArrowDown') { e.preventDefault(); onArrowDown() }
            else if (e.key === 'ArrowUp') { e.preventDefault(); onArrowUp() }
          }}
          onFocus={onFocus}
          onBlur={onBlur}
          // No onBlur auto-commit — clicking the type chip / multi
          // toggle would otherwise fire commit before the user finished
          // configuring the chips. Commit is explicit (Enter, or click
          // away from the row entirely is reserved for cancel-on-empty
          // semantics; left out here for safety).
        />
        <div className="block-decoration-chips">
          <select
            className="property-decoration-chip property-decoration-type"
            value={type}
            onChange={(e) => onTypeChange(e.target.value as PrimitiveType)}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            aria-label="Property type"
            title="Property type"
          >
            {PROPERTY_TYPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <button
            type="button"
            className={`property-decoration-chip property-decoration-multi${multi ? ' is-multi' : ''}`}
            onClick={(e) => { e.stopPropagation(); onMultiToggle() }}
            onMouseDown={(e) => e.stopPropagation()}
            title={multi ? 'Multi-valued (click for single)' : 'Single-valued (click for multi)'}
            aria-label={multi ? 'Multi-valued' : 'Single-valued'}
            aria-pressed={multi}
          >
            {multi ? '∗' : '1'}
          </button>
        </div>
        <RemoveButton onClick={onCancel} title="Cancel" />
        {autocomplete}
      </div>
    </div>
  )
}

// Template authoring surface for a tag. The tag's block under the Tags
// anchor is the host: its children form the default-content tree that
// `add_tag` deep-copies onto a freshly-tagged block. Editing this
// outliner edits the template in place — no parallel renderer, the
// outliner *is* the editor.
function TagTemplateOutliner({
  tag,
  onHoist,
}: {
  tag: string
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
}) {
  const [tagBlockId, setTagBlockId] = useState<string | null>(null)
  const ctx = useOutlinerContext()
  const { bump } = useDataVersion()

  // Lazy-resolve the tag block on mount. find_or_create on the Rust
  // side, so navigating to a brand-new tag's view simply springs the
  // block into existence.
  useEffect(() => {
    let cancelled = false
    localDataService.getOrCreateTagBlock(tag).then((id) => {
      if (!cancelled) setTagBlockId(id)
    })
    return () => { cancelled = true }
  }, [tag])

  const { items: rawChildren } = useChildren(tagBlockId)
  // Template content lives in the tag's `Template` container. Its sibling
  // `Fields` holds the bindings, and neither container is content — showing
  // them here would offer the user two rows called "Fields" and "Template"
  // as things the tag seeds onto every block carrying it.
  const templateBlockId =
    rawChildren.find((c) => c.block.kind === TEMPLATE_KIND)?.block.id ?? null
  const { items: templateChildren } = useChildren(templateBlockId)
  // Fallback for a tag the loader has not migrated yet: its loose children
  // are still the template, minus any pre-Stage-2 schema clones that leaked
  // in as sole-link headings.
  const { items: propertyDefBlocks } = useChildren(PROPERTIES_BLOCK_ID)
  const propertyDefIds = new Set(propertyDefBlocks.map((b) => b.block.id))
  const children = templateBlockId
    ? templateChildren
    : rawChildren.filter(
        (c) =>
          !propertyDefIds.has(c.block.id) &&
          c.block.kind !== FIELDS_KIND &&
          c.block.kind !== TEMPLATE_KIND,
      )
  // New content goes INTO the container once it exists. Before that it goes
  // under the tag block, and the next load sweeps it in.
  const addParentId = templateBlockId ?? tagBlockId

  const addChild = useCallback(async () => {
    if (!addParentId) return
    const lastPos = children[children.length - 1]?.placement.position ?? null
    const newItem = await localDataService.createBlock(
      '',
      null,
      addParentId,
      generateKeyBetween(lastPos, null),
    )
    ctx.requestFocus(newItem.block.id)
    bump([`children:${addParentId}`])
  }, [addParentId, children, ctx, bump])

  if (!tagBlockId) return null

  return (
    <div>
      {children.map((child, index) => (
        <OutlineItem
          key={child.placement.id}
          item={child}
          parentBlockId={addParentId ?? tagBlockId}
          grandparentBlockId={templateBlockId ? tagBlockId : TAGS_BLOCK_ID}
          siblings={children}
          selfIndex={index}
          ancestorIds={
            templateBlockId
              ? [TAGS_BLOCK_ID, tagBlockId, templateBlockId]
              : [TAGS_BLOCK_ID, tagBlockId]
          }
          onHoist={onHoist}
          calendarMeta={null}
        />
      ))}
      <AddBlockRow onAdd={addChild} />
    </div>
  )
}

interface TagViewProps {
  tag: string
}

export function TagView({ tag }: TagViewProps) {
  const { navigateToBlock, navigateToTag, navigateToSection } = useNavigationContext()
  const { blocks } = useBlocksByTag(tag)

  const titleRef = useRef<HTMLDivElement>(null)
  const [renameError, setRenameError] = useState<string | null>(null)
  // Each subsection is collapsible — same disclosure-toggle pattern as the
  // inline references panel ("MENTIONED IN", "CLONED IN", etc.).
  const [propsExpanded, setPropsExpanded] = useState(true)
  const [defaultExpanded, setDefaultExpanded] = useState(true)
  const [taggedExpanded, setTaggedExpanded] = useState(true)
  // Reset the title's text whenever the underlying tag changes (navigation,
  // successful rename). Done imperatively so React never re-renders the
  // contenteditable's children mid-edit and clobbers the caret.
  useEffect(() => {
    const el = titleRef.current
    if (el && el.textContent !== tag) el.textContent = tag
  }, [tag])

  // Bullet-click from a tag-view row opens the block in its native section
  // outliner. fullPath is available when useLinkClickHoist resolves it; for
  // direct bullet clicks on top-level listing rows we fetch it on demand.
  const handleHoist = useCallback(async (blockId: string, ancestorIds: string[], fullPath?: string[]) => {
    const path = fullPath ?? ancestorIds
    const resolved = path.length > 0 ? path : await localDataService.getBlockAncestors(blockId)
    navigateToBlock(blockId, resolved)
  }, [navigateToBlock])
  const handleNavigateAbsolute = useCallback((blockId: string, fullPath: string[]) => {
    navigateToBlock(blockId, fullPath)
  }, [navigateToBlock])

  const sanitizeTag = (q: string) =>
    q.trim().toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')

  const commitRename = useCallback(async () => {
    const el = titleRef.current
    const raw = el?.textContent ?? ''
    const next = sanitizeTag(raw)
    if (!next || next === tag) {
      // Empty or unchanged → silently revert visible text. Empty is the same
      // outcome as Escape: don't show a banner for what was likely a stray
      // click-into-blur.
      if (el) el.textContent = tag
      setRenameError(null)
      return
    }
    try {
      await localDataService.renameTag(tag, next)
      setRenameError(null)
      navigateToTag(next)
    } catch (e) {
      // Revert visible text so the surface stays consistent with state.
      if (el) el.textContent = tag
      const msg = e instanceof Error ? e.message : String(e)
      setRenameError(msg)
    }
  }, [tag, navigateToTag])

  const handleTitleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        titleRef.current?.blur()
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        if (titleRef.current) titleRef.current.textContent = tag
        setRenameError(null)
        titleRef.current?.blur()
      }
    },
    [tag],
  )

  return (
    <OutlinerShell collapseStorageKey={`aleph:tag-view-expanded:${tag}`} defaultCollapsed>
            <nav className="breadcrumb-bar">
              <span className="breadcrumb-segment">
                <button className="breadcrumb-crumb" onClick={() => navigateToSection('tags', { resetToRoot: true })}>
                  Tags
                </button>
                <span className="breadcrumb-sep">›</span>
              </span>
            </nav>

            <div
              ref={titleRef}
              className="hoist-title"
              contentEditable
              suppressContentEditableWarning
              spellCheck={false}
              onKeyDown={handleTitleKeyDown}
              onBlur={commitRename}
              onPaste={(e) => {
                // Single-line title — strip newlines from pasted clipboard.
                const text = e.clipboardData.getData('text/plain')
                if (text == null) return
                e.preventDefault()
                document.execCommand('insertText', false, text.replace(/[\r\n]+/g, ' '))
              }}
            />
            {renameError && <div className="tag-view-rename-error">{renameError}</div>}

            <div className="references-subsection">
              <DisclosureToggle
                expanded={propsExpanded}
                onToggle={() => setPropsExpanded((v) => !v)}
                label="Properties"
              />
              {propsExpanded && (
                <div className="references-subsection-body">
                  <TagSchemaList tag={tag} onHoist={handleHoist} />
                </div>
              )}
            </div>

            <div className="references-subsection">
              <DisclosureToggle
                expanded={defaultExpanded}
                onToggle={() => setDefaultExpanded((v) => !v)}
                label="Default content"
              />
              {defaultExpanded && (
                <div className="references-subsection-body">
                  <TagTemplateOutliner tag={tag} onHoist={handleHoist} />
                </div>
              )}
            </div>

            <div className="references-subsection">
              <DisclosureToggle
                expanded={taggedExpanded}
                onToggle={() => setTaggedExpanded((v) => !v)}
                label="Tagged blocks"
                count={blocks.length}
              />
              {taggedExpanded && (
                <div className="references-subsection-body">
                  {blocks.map((entry, index) => (
                    <ListedBlockEntry
                      key={`${entry.block.id}-${entry.placement.id}`}
                      entry={entry}
                      siblings={blocks}
                      selfIndex={index}
                      onHoist={handleHoist}
                      onNavigateAbsolute={handleNavigateAbsolute}
                    />
                  ))}
                  {blocks.length === 0 && (
                    <div className="outliner-empty">
                      No blocks tagged {tag} yet.
                    </div>
                  )}
                </div>
              )}
            </div>
    </OutlinerShell>
  )
}
