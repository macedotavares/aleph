import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import type { Block, PropertyValue, PrimitiveType, ValuesMode } from '@aleph/shared'
import { LIBRARY_BLOCK_ID, generateKeyBetween, optionsApply, suggestionsApply } from '@aleph/shared'
import { useBlock } from '../hooks/useBlock.js'
import { useBlockEditor } from '../hooks/useBlockEditor.js'
import { useChildren } from '../hooks/useChildren.js'
import { useTags } from '../hooks/useTags.js'
import { useSearchBlocks } from '../hooks/useSearchBlocks.js'
import { useSearchTags } from '../hooks/useSearchTags.js'
import { useBlockMenuActions } from '../hooks/useBlockMenuActions.js'
import { usePropertyValueSuggestions } from '../hooks/usePropertyValueSuggestions.js'
import { useResolvedOptions } from '../hooks/useResolvedOptions.js'
import { useDataVersion, useTopicVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'
import { useLinkClickHoist } from '../hooks/useLinkClickHoist.js'
import { useAutoLinkClick } from '../hooks/useAutoLinkClick.js'
import { BlockBulletSmart } from './BlockBulletSmart.js'
import { BlockRowShell } from './BlockRowShell.js'
import { BlockContextMenu } from './BlockContextMenu.js'
import { BlockReferenceBadge } from './BlockReferenceBadge.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useReferencesContext } from '../contexts/ReferencesContext.js'
import { ReferencesSection } from './ReferencesSection.js'
import { useSelectionContext } from '../contexts/SelectionContext.js'
import { localDataService } from '../services/local-data-service.js'
import { historyStore, recordRebindPropertyValueRef } from '../services/history/index.js'
import { serializeEditorDOM, setCursorAt, setCursorAtEnd, renderEditorHtml } from '../lib/editor-dom.js'
import { contentToPlainText, parseSoleLink } from '../lib/render-links.js'
import { useAutoRenamePills } from '../hooks/useAutoRenamePills.js'
import { usePillModeEditor } from '../hooks/usePillModeEditor.js'
import { MentionAutocomplete, PropertyValueSuggestAutocomplete, SelectionMentionAutocomplete, TagAutocomplete } from './AutocompletePopups.js'
import { OutlineItem } from './OutlineItem.js'
import { DatePropertyValue } from './DatePropertyValue.js'
import { PillWidget } from './PillWidget.js'

interface PropertyValueOutlineItemProps {
  value: PropertyValue
  propertyId: string
  propertyDefId: string
  propertyType?: PrimitiveType
  propertyMulti: boolean
  /** What the definition accepts as a value. Absent means freeform. */
  propertyValuesMode?: ValuesMode
  /** Whether to offer values already used for this property. Absent means yes. */
  propertySuggestSaved?: boolean
  siblingValues: PropertyValue[]
  selfIndex: number
  onAddValue: (propertyId: string, value: string, refBlockId: string | null) => Promise<PropertyValue>
  onRemoveValue: (valueId: string, propertyId: string) => void
  onReorderValues: (propertyId: string, valueIds: string[]) => void
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  ancestorIds: string[]
}

export function PropertyValueOutlineItem(props: PropertyValueOutlineItemProps) {
  const blockId = props.value.refBlockId!
  const { block } = useBlock(blockId)

  // Don't render the editor until the block is loaded — useBlockEditor
  // seeds initialContent on mount only. But returning null collapses the
  // value cell to its min-height for one frame, which reads as a visible
  // jerk in the property table when a value is added or its refBlockId
  // is retargeted (suggestion pick, sole-link → clone). Render an empty
  // placeholder row instead so the cell keeps its height.
  if (!block) {
    return (
      <div className="outline-item" aria-hidden="true">
        <div className="outline-item-row" />
      </div>
    )
  }

  return (
    <PropertyValueOutlineItemInner
      {...props}
      blockContent={block.content}
      blockKind={block.kind ?? null}
    />
  )
}

function TypedValueEditor({
  blockId,
  propertyType,
  initialValue,
}: {
  blockId: string
  propertyType: PrimitiveType
  initialValue: string
}) {
  const [value, setValue] = useState(initialValue)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const save = useCallback((v: string) => {
    localDataService.updateBlock(blockId, v, null)
  }, [blockId])

  const handleChange = useCallback((v: string) => {
    setValue(v)
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => save(v), 300)
  }, [save])

  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current) }, [])

  // URL: routes to the standard contentEditable path (no special
  // input/launch-button wrapper). Per design, URLs should be
  // auto-detected anywhere a user types them, not boxed into a
  // dedicated editor — see `docs/design-system.md` follow-up
  // ("auto-detect URLs in block content"). Until that lands, URL-
  // typed properties at minimum stop showing the clunky bespoke UI.
  if (propertyType === 'boolean') {
    return (
      <label className="typed-editor typed-editor-boolean">
        <input
          type="checkbox"
          checked={value === 'true'}
          onChange={e => handleChange(e.target.checked ? 'true' : 'false')}
        />
      </label>
    )
  }
  // number / text / url / image / location / file — fall through to
  // the regular contentEditable path so the user can type anything
  // (or link a block via @-mention). Type-mismatch warning is
  // surfaced as a chip on the row, not as a gating input. See
  // `useTypeMismatchWarning` below.
  return null
}

// Stage 6 / "everything is a node" follow-up: instead of forcing
// typed input via specialised editors, accept any value and surface
// a warning chip when the entered value doesn't parse as the
// declared property type.
//
// `parseUrl` tries to build a URL from raw text, prepending https://
// if no protocol was supplied so "example.com" is treated as a URL
// the same way most browsers' address bars do. Used both by the
// mismatch check and by the open-link affordance below.
function parseUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return null
  const withScheme = /^[a-z][\w+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    const u = new URL(withScheme)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    return u.toString()
  } catch {
    return null
  }
}

function typeMismatchLabel(propertyType: PrimitiveType | undefined, content: string): string | null {
  if (!propertyType) return null
  const trimmed = content.trim()
  if (trimmed.length === 0) return null
  switch (propertyType) {
    case 'number':
      // Number() coerces empty strings to 0 — guard above. Anything
      // Number() can parse to a finite value counts as a number;
      // locale separators ("1,5") still register as NaN here, which
      // is fine because the search compiler also casts via SQLite
      // CAST(value AS REAL) — same parser semantics.
      return Number.isFinite(Number(trimmed)) ? null : 'not a number'
    case 'url':
      return parseUrl(trimmed) !== null ? null : 'not a url'
    case 'boolean':
      return trimmed === 'true' || trimmed === 'false' ? null : 'not a boolean'
    case 'date':
    case 'text':
    case 'image':
    case 'location':
    case 'file':
      return null
  }
}

function PropertyValueOutlineItemInner({
  value,
  propertyId,
  propertyDefId,
  propertyType,
  propertyMulti,
  propertyValuesMode,
  propertySuggestSaved,
  siblingValues,
  selfIndex,
  onAddValue,
  onRemoveValue,
  onReorderValues,
  onHoist,
  ancestorIds,
  blockContent,
  blockKind,
}: PropertyValueOutlineItemProps & { blockContent: string; blockKind: string | null }) {
  const blockId = value.refBlockId!
  const divRef = useRef<HTMLDivElement>(null)
  const isProcessing = useRef(false)
  const ctx = useOutlinerContext()
  const { bump } = useDataVersion()
  const { tags, addTag, removeTag } = useTags(blockId)
  const { navigateToTag, navigateToBlock } = useNavigationContext()
  // Property-value rows use a synthetic key so the references-open
  // state lives in the same Set as outliner-row entries without
  // colliding with placement ids — value rows are orphan blocks
  // and have no real placement.id.
  const referencesKey = `value:${value.id}`
  const references = useReferencesContext()
  const referencesOpen = references.isOpen(referencesKey)
  const { items: children } = useChildren(blockId)
  const hasChildren = children.length > 0
  // Scope collapse state to *this* property-value rendering rather than
  // the bare block id, so expanding Lardo (say) inside Rafael's `company`
  // field doesn't also expand Lardo wherever else it appears, and so the
  // referenced subtree starts collapsed by convention. The `propvalue:`
  // prefix flips CollapseContext's default for this key.
  const { collapsed } = useBlockCollapse(`propvalue:${value.id}`)
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null)
  // Inline tag input opened from the context menu. The value-row's row-key
  // in marquee selection is `value:<valueId>`; if that row is part of an
  // active multi-selection, the menu retitles to "Add tag to N blocks"
  // and the input applies the tag across every selected row's underlying
  // block id (same scan as OutlineItem).
  const [tagInputOpen, setTagInputOpen] = useState(false)
  const [tagInputValue, setTagInputValue] = useState('')
  const [tagInputTargetIds, setTagInputTargetIds] = useState<string[] | null>(null)
  const tagInputRef = useRef<HTMLInputElement>(null)
  const [menuMultiTagIds, setMenuMultiTagIds] = useState<string[] | null>(null)
  const { selectedIds } = useSelectionContext()
  useEffect(() => {
    if (tagInputOpen) tagInputRef.current?.focus()
  }, [tagInputOpen])
  const handleRowContextMenu = useCallback((e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    setMenuPos({ x: e.clientX, y: e.clientY })
    const rowKey = `value:${value.id}`
    if (selectedIds.size > 1 && selectedIds.has(rowKey)) {
      const ids = new Set<string>()
      document
        .querySelectorAll<HTMLElement>('.outline-item-row[data-row-key]')
        .forEach((row) => {
          const key = row.dataset.rowKey
          if (!key || !selectedIds.has(key)) return
          const refBlockId = row.dataset.rowBlockId
          if (refBlockId) ids.add(refBlockId)
        })
      setMenuMultiTagIds(ids.size > 1 ? Array.from(ids) : null)
    } else {
      setMenuMultiTagIds(null)
    }
  }, [value.id, selectedIds])
  const closeMenu = useCallback(() => setMenuPos(null), [])
  const menuActions = useBlockMenuActions(blockId, blockKind, blockContent)
  const handleDeleteValue = useCallback(() => {
    onRemoveValue(value.id, propertyId)
  }, [onRemoveValue, value.id, propertyId])

  // Enter: mirror OutlineItem.handleEnter semantics, scoped to the property.
  //  • head === ''  → if multi, create empty sibling value above; else no-op
  //  • hasChildren && !collapsed → save head; tail becomes first child of refBlock
  //  • no visible children → if multi, new sibling value after (new refBlock in Library);
  //                          else tail becomes first child of refBlock (keeps it inside the property)
  const handleEnter = useCallback(
    async (head: string, tail: string) => {
      if (isProcessing.current) return
      isProcessing.current = true
      try {
        // Cursor at start — create empty sibling value above (multi only).
        if (head === '') {
          if (!propertyMulti) return
          // Orphan block — see PropertyField for the rationale.
          const newBlock = await localDataService.createBlock(
            '',
            null,
            null,
            generateKeyBetween(null, null),
          )
          const newVal = await onAddValue(propertyId, '', newBlock.block.id)
          const newOrder = [...siblingValues.map(v => v.id)]
          newOrder.splice(selfIndex, 0, newVal.id)
          onReorderValues(propertyId, newOrder)
          bump()
          // Cursor stays in the current value; don't refocus.
          return
        }

        // Visible children → save head; tail becomes first child of refBlock.
        if (hasChildren && !collapsed) {
          if (head !== blockContent) {
            await localDataService.updateBlock(blockId, head, null)
            bump([`block:${blockId}`])
          }
          const firstChildPos = children[0]?.placement.position ?? null
          const newItem = await localDataService.createBlock(
            tail,
            null,
            blockId,
            generateKeyBetween(null, firstChildPos),
          )
          ctx.requestFocus(newItem.block.id)
          bump([`children:${blockId}`])
          return
        }

        // Non-multi, no visible children → no-op. Nowhere sensible to create
        // either a child (would surprise) or a sibling value (not permitted).
        if (!propertyMulti) return

        // Multi property, no visible children → new sibling value after this one.
        if (head !== blockContent) {
          await localDataService.updateBlock(blockId, head, null)
          bump([`block:${blockId}`])
        }
        const newBlock = await localDataService.createBlock(
          tail,
          null,
          null,
          generateKeyBetween(null, null),
        )
        const newVal = await onAddValue(propertyId, tail, newBlock.block.id)
        const newOrder = [...siblingValues.map(v => v.id)]
        newOrder.splice(selfIndex + 1, 0, newVal.id)
        onReorderValues(propertyId, newOrder)
        ctx.requestFocus(newBlock.block.id)
        bump()
      } finally {
        isProcessing.current = false
      }
    },
    [
      blockId,
      blockContent,
      propertyId,
      propertyMulti,
      siblingValues,
      selfIndex,
      hasChildren,
      collapsed,
      children,
      onAddValue,
      onReorderValues,
      ctx,
      bump,
    ],
  )

  // Enter on empty → remove this property value
  const handleEnterEmpty = useCallback(() => {
    if (isProcessing.current) return
    isProcessing.current = true
    try {
      const prevInfo = ctx.getPrevEditorInfo(blockId)
      onRemoveValue(value.id, propertyId)
      bump()
      if (prevInfo) requestAnimationFrame(() => prevInfo.el.focus())
    } finally {
      requestAnimationFrame(() => { isProcessing.current = false })
    }
  }, [blockId, value.id, propertyId, onRemoveValue, ctx, bump])

  // Shift+Enter → create first child under refBlockId
  const handleShiftEnter = useCallback(async () => {
    if (isProcessing.current) return
    isProcessing.current = true
    try {
      const firstChildPos = children[0]?.placement.position ?? null
      const newItem = await localDataService.createBlock(
        '',
        null,
        blockId,
        generateKeyBetween(null, firstChildPos),
      )
      ctx.requestFocus(newItem.block.id)
      bump()
    } finally {
      isProcessing.current = false
    }
  }, [children, blockId, ctx, bump])

  // Backspace on empty → remove value, focus previous
  const handleBackspaceEmpty = useCallback(() => {
    if (isProcessing.current) return
    isProcessing.current = true
    try {
      const prevInfo = ctx.getPrevEditorInfo(blockId)
      onRemoveValue(value.id, propertyId)
      bump()
      if (prevInfo) {
        requestAnimationFrame(() => {
          prevInfo.el.focus()
          setCursorAtEnd(prevInfo.el)
        })
      }
    } finally {
      requestAnimationFrame(() => { isProcessing.current = false })
    }
  }, [blockId, value.id, propertyId, onRemoveValue, ctx, bump])

  // Cmd/Ctrl+Backspace anywhere in the value editor → remove this value
  // entry. Without this intercept, the browser's native line-delete clears
  // the backing block's content. For a ref-valued property pointing to a
  // block with other renderings (e.g. Album.artist → [[Bowie]]), that
  // erasure would propagate to every rendering of Bowie. This collapses
  // any cursor position to the same "remove the value" outcome as Backspace
  // on an empty value, which is the correct intent.
  const handleDeleteInstance = handleBackspaceEmpty

  // No-ops for property values
  const noop = useCallback(() => {}, [])

  // Cmd/Ctrl+↑ — swap this value with the previous one (same property).
  const handleMoveUp = useCallback(() => {
    if (selfIndex <= 0) return
    const ids = siblingValues.map(v => v.id)
    ;[ids[selfIndex - 1], ids[selfIndex]] = [ids[selfIndex]!, ids[selfIndex - 1]!]
    onReorderValues(propertyId, ids)
  }, [selfIndex, siblingValues, propertyId, onReorderValues])

  // Cmd/Ctrl+↓ — swap this value with the next one (same property).
  const handleMoveDown = useCallback(() => {
    if (selfIndex >= siblingValues.length - 1) return
    const ids = siblingValues.map(v => v.id)
    ;[ids[selfIndex], ids[selfIndex + 1]] = [ids[selfIndex + 1]!, ids[selfIndex]!]
    onReorderValues(propertyId, ids)
  }, [selfIndex, siblingValues, propertyId, onReorderValues])

  const {
    handleKeyDown,
    handleInput,
    handleBeforeInput,
    handleFocus,
    handleEditorBlur,
    mentionQuery,
    mentionAnchor,
    insertMention,
    tagQuery,
    tagAnchor,
    applyTag,
    selectionMention,
    insertSelectionMention,
    closeSelectionMention,
  } = useBlockEditor({
    blockId,
    initialContent: blockContent,
    divRef,
    onEnter: handleEnter,
    onEnterEmpty: handleEnterEmpty,
    onShiftEnter: handleShiftEnter,
    onBackspaceEmpty: handleBackspaceEmpty,
    onMergeWithPrev: noop,
    onMergeWithNext: noop,
    onTab: noop,
    onShiftTab: noop,
    onMoveUp: handleMoveUp,
    onMoveDown: handleMoveDown,
    onDeleteInstance: handleDeleteInstance,
  })

  useAutoRenamePills(divRef, blockId)

  // Drive the bullet from the unified rendering count (placements +
  // property-value references). The bullet is a diamond when this value
  // is one of multiple renderings of the underlying block — i.e. another
  // outline placement OR another property-value field references the
  // same block. A target with a single rendering (this property field
  // alone) stays round.
  // referenceCount adds inline mentions on top of renderings so the
  // badge matches the references section (renderings + mentions).
  const dataVersion = useDataVersion()
  // Re-run renderingCount / referenceCount when the value's target block
  // gets a new placement or a new mention elsewhere — those bumps are
  // topic-scoped (`block:<id>`), not global, so `dataVersion.version`
  // alone doesn't catch them. Without this, writing a bare-text value
  // first and @-mentioning it elsewhere later wouldn't promote the value
  // cell to a pill until the next view change.
  const blockTopicVersion = useTopicVersion(`block:${blockId}`)
  const [renderingCount, setRenderingCount] = useState(0)
  const [referenceCount, setReferenceCount] = useState(0)
  useEffect(() => {
    let cancelled = false
    Promise.all([
      localDataService.getRenderingCount(blockId),
      localDataService.getReferenceCount(blockId),
    ])
      .then(([rendering, refs]) => {
        if (cancelled) return
        setRenderingCount(rendering)
        setReferenceCount(refs)
      })
      .catch(() => {
        if (cancelled) return
        setRenderingCount(0)
        setReferenceCount(0)
      })
    return () => { cancelled = true }
  }, [blockId, dataVersion.version, blockTopicVersion])

  const mentionResults = useSearchBlocks(mentionQuery)
  const [selectedMentionIndex, setSelectedMentionIndex] = useState(0)
  useEffect(() => { setSelectedMentionIndex(mentionResults.length > 0 ? 0 : -1) }, [mentionResults])

  // Selection-mention popup state — same pattern as OutlineItem.
  const [selectionSearchQuery, setSelectionSearchQuery] = useState('')
  const [selectedSelectionMentionIndex, setSelectedSelectionMentionIndex] = useState(0)
  useEffect(() => {
    if (selectionMention === null) {
      setSelectionSearchQuery('')
      setSelectedSelectionMentionIndex(0)
    }
  }, [selectionMention])
  const selectionEffectiveQuery =
    selectionMention === null
      ? null
      : (selectionSearchQuery.trim() || selectionMention.label)
  const selectionMentionResults = useSearchBlocks(selectionEffectiveQuery)
  useEffect(() => {
    setSelectedSelectionMentionIndex(selectionMentionResults.length > 0 ? 0 : -1)
  }, [selectionMentionResults])

  const createAndSelectionMention = useCallback(async () => {
    if (selectionMention === null) return
    const label = selectionMention.label
    const newBlock = await localDataService.createBlock(
      label,
      null,
      LIBRARY_BLOCK_ID,
      generateKeyBetween(null, null),
    )
    insertSelectionMention(newBlock.block.id, label)
  }, [selectionMention, insertSelectionMention])

  const onSelectSelectionMention = useCallback(
    (id: string) => {
      if (selectionMention === null) return
      insertSelectionMention(id, selectionMention.label)
    },
    [selectionMention, insertSelectionMention],
  )

  const { tags: tagResults } = useSearchTags(tagQuery)
  const [selectedTagIndex, setSelectedTagIndex] = useState(-1)
  useEffect(() => { setSelectedTagIndex(tagResults.length > 0 ? 0 : -1) }, [tagResults])

  // Suggestion popup: surfaces blocks already used as values for the same
  // property definition anywhere in the workspace. Selecting one rebinds
  // this value's ref to the chosen block (clone semantics) — see the
  // sole-link → clone behavior in handleBlur for the analog path.
  //
  // Two independent declarations on the property definition drive the
  // candidate list, and all four combinations are meaningful:
  //
  //   values=freeform, suggest=off  → nothing; plain text entry
  //   values=freeform, suggest=on   → values already used for this property
  //   values=fixed,    suggest=off  → the Options container, only
  //   values=fixed,    suggest=on   → the Options container, then the rest
  //
  // The constraint is DECLARED. It used to be derived as
  // `resolvedOptions.length > 0`, so a definition that happened to gain a
  // child silently became a picker with no way to say otherwise.
  const [isFocused, setIsFocused] = useState(false)
  const [currentText, setCurrentText] = useState(blockContent)
  const suggestActive =
    isFocused
    && mentionQuery === null
    && tagQuery === null
    && parseSoleLink(currentText) === null
  // Both arrive as props, resolved alongside propertyType / propertyMulti.
  // Reading them from `usePropertyDefinitions` here would fetch every
  // definition in the workspace once per value row, and again on every
  // data-version bump. The absent-prop defaults are the pre-declaration
  // behaviour: accept anything, offer what has been used before.
  //
  // Both are then gated on the TYPE. A declaration that does not bind is
  // still stored — retyping a fixed property to `date` keeps `:VALUES:
  // fixed` and keeps its Options container — it simply stops being
  // enforced here, and comes back the moment the type does.
  const optionsConstrained = propertyValuesMode === 'fixed' && optionsApply(propertyType)
  const suggestSaved = (propertySuggestSaved ?? true) && suggestionsApply(propertyType)
  const { options: resolvedOptions } = useResolvedOptions(
    suggestActive && optionsConstrained ? propertyDefId : null,
  )
  const ambientSuggestResults = usePropertyValueSuggestions(
    propertyDefId,
    suggestActive && suggestSaved ? currentText : '',
    blockId,
    suggestActive && suggestSaved,
  )
  const suggestResults = useMemo(() => {
    const q = currentText.trim().toLowerCase()
    const matches = (b: Block): boolean =>
      b.id !== blockId && (q.length === 0 || (b.content ?? '').toLowerCase().includes(q))
    if (!optionsConstrained) return ambientSuggestResults
    const options = resolvedOptions.map(ro => ro.block.block).filter(matches)
    if (!suggestSaved) return options
    // Options first, then saved values that are not already among them.
    // Picking one of those does NOT append it to Options: a "fixed"
    // property that grows its own option list is the inference trap
    // coming back through the value editor.
    const seen = new Set(options.map(b => b.id))
    return [...options, ...ambientSuggestResults.filter(b => !seen.has(b.id))]
  }, [optionsConstrained, suggestSaved, ambientSuggestResults, resolvedOptions, currentText, blockId])
  const [selectedSuggestIndex, setSelectedSuggestIndex] = useState(0)
  // The suggestion popup only captures Enter once the user has explicitly
  // moved into the list with ArrowDown/Up. Without this gate, focusing an
  // already-bound value (where the popup shows the value's own block as a
  // match) would let Enter rebind the value instead of falling through to
  // handleEnter — which on a multi-value property is the only way to grow
  // a sibling. Resets whenever the result set changes so the user has to
  // re-engage with each fresh popup.
  const [suggestNavigated, setSuggestNavigated] = useState(false)
  useEffect(() => {
    setSelectedSuggestIndex(0)
    setSuggestNavigated(false)
  }, [suggestResults])

  const applySuggestion = useCallback(async (block: Block) => {
    isProcessing.current = true
    try {
      await localDataService.rebindPropertyValueRef(value.id, block.id, block.content)
      bump()
    } finally {
      requestAnimationFrame(() => { isProcessing.current = false })
    }
  }, [value.id, bump])

  const sanitizeTagQuery = (q: string) =>
    q.trim().toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')

  const applyTagAndAdd = useCallback(async (tag: string) => {
    isProcessing.current = true
    try {
      applyTag(tag)
      await addTag(tag)
    } finally {
      requestAnimationFrame(() => { isProcessing.current = false })
    }
  }, [applyTag, addTag])

  const createTagFromQuery = useCallback(() => {
    if (tagQuery === null) return
    const tag = sanitizeTagQuery(tagQuery)
    if (!tag) return
    void applyTagAndAdd(tag)
  }, [tagQuery, applyTagAndAdd])

  const createAndMentionBlock = useCallback(async () => {
    if (mentionQuery === null) return
    const label = mentionQuery || 'Untitled'
    const newBlock = await localDataService.createBlock(
      label,
      null,
      LIBRARY_BLOCK_ID,
      generateKeyBetween(null, null),
    )
    insertMention(newBlock.block.id, label)
  }, [mentionQuery, insertMention])

  const handleKeyDownWithMention = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (tagQuery !== null) {
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setSelectedTagIndex(i => Math.min(i + 1, tagResults.length - 1))
          return
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setSelectedTagIndex(i => Math.max(i - 1, -1))
          return
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          if (selectedTagIndex === -1 || tagResults.length === 0) {
            createTagFromQuery()
          } else {
            const tag = tagResults[selectedTagIndex]
            if (tag) void applyTagAndAdd(tag)
          }
          return
        }
      }
      if (mentionQuery !== null) {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault()
          createAndMentionBlock()
          return
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setSelectedMentionIndex(i => Math.min(i + 1, mentionResults.length - 1))
          return
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setSelectedMentionIndex(i => Math.max(i - 1, -1))
          return
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          if (selectedMentionIndex === -1) {
            createAndMentionBlock()
          } else {
            const r = mentionResults[selectedMentionIndex]
            if (r) insertMention(r.block.id, r.block.content || r.block.id.slice(0, 8))
          }
          return
        }
      }
      // Suggestion popup gets keyboard focus only when there are results AND
      // the user actually moved into the list (Enter alone falls through so
      // an empty field with stale suggestions doesn't trap the cursor).
      if (suggestActive && suggestResults.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setSuggestNavigated(true)
          setSelectedSuggestIndex(i => Math.min(i + 1, suggestResults.length - 1))
          return
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setSuggestNavigated(true)
          setSelectedSuggestIndex(i => Math.max(i - 1, 0))
          return
        }
        // Enter applies the highlighted suggestion only after the user has
        // engaged with the popup (Arrow keys). Otherwise it falls through
        // to handleEnter so multi-value fields can grow a sibling without
        // the popup hijacking the keystroke — which it would otherwise do
        // whenever the value's own bound block matches its own text (the
        // resting state for any already-filled value).
        if (e.key === 'Enter' && suggestNavigated) {
          const block = suggestResults[selectedSuggestIndex]
          if (block) {
            e.preventDefault()
            void applySuggestion(block)
            return
          }
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          setIsFocused(false)
          return
        }
      }
      handleKeyDown(e)
    },
    [tagQuery, tagResults, selectedTagIndex, applyTagAndAdd, createTagFromQuery, mentionQuery, mentionResults, selectedMentionIndex, handleKeyDown, insertMention, createAndMentionBlock, suggestActive, suggestResults, selectedSuggestIndex, suggestNavigated, applySuggestion],
  )

  // Pill mode applies only to the regular contentEditable path
  // (`!isDate && !useTypedEditor`). Computed here so the pill hook
  // and the JSX-side branching agree on the gate.
  const isDate = propertyType === 'date'
  const useTypedEditor = propertyType === 'boolean'
  // Pill mode for value fields whose backing block has multiple
  // renderings (e.g. `Album.artist → [[Bowie]]` where Bowie is also
  // placed in Library). Editing the value's text would mutate Bowie's
  // content workspace-wide; the pill makes that explicit (double-click
  // to enter edit mode). Pill mode doesn't apply to the typed-editor
  // path (date picker, boolean toggle) — those aren't text inputs.
  const isPill = renderingCount > 1 && !isDate && !useTypedEditor

  // Property-value analog of OutlineItem's reify-on-type. The reify
  // gesture here is "rebind to a new wrapper" rather than "retarget
  // the placement": we create a Library-placed wrapper block W whose
  // content is `<char> [[id:X][label]]` (or `[[id:X][label]] <char>`),
  // then point the property value at W instead of the canonical X.
  // Single history batch — undo reverses both the create AND the
  // rebind, so Cmd+Z after "type a char on a clone-value" feels like
  // one operation.
  const handleReifyOnType = useCallback(
    async (char: string, side: 'left' | 'right') => {
      await historyStore.batch('reify-property-value-on-type', async () => {
        const label = contentToPlainText(blockContent)
        const link = `[[id:${blockId}][${label}]]`
        // Auto-space mirrors the outline-row path so the typed char
        // visually detaches from the pill on the side it landed on.
        // The user can delete the space manually in the rare cases
        // it isn't wanted.
        const wrapperContent = side === 'left' ? `${char} ${link}` : `${link} ${char}`
        const libPosition = generateKeyBetween(null, null)
        // Library-placed wrapper so the block survives blur (handleBlur's
        // sole-link → clone collapse only fires when content is just a
        // sole link; this content has the typed char so it won't
        // collapse, but the Library placement also makes it discoverable
        // workspace-wide, matching the canonical model).
        const wrapper = await localDataService.createBlock(
          wrapperContent,
          null,
          LIBRARY_BLOCK_ID,
          libPosition,
        )
        const wrapperLabel = contentToPlainText(wrapperContent)
        await recordRebindPropertyValueRef(
          value.id,
          blockId,           // old ref — the canonical
          label,             // old visible label
          wrapper.block.id,  // new ref — the wrapper
          wrapperLabel,      // new visible label (includes the typed char)
        )
        bump([
          `block:${wrapper.block.id}`,
          `block-property-values:${propertyId}`,
        ])
        // Focus the new wrapper row. Append: caret at end (default).
        // Prepend: caret at offset 1, right after the typed char. The
        // col is folded into the registered focusFn at mount time, so
        // the caret lands atomically with focus — no rAF retry.
        ctx.requestFocus(wrapper.block.id, side === 'left' ? 1 : undefined)
      }, value.id)
    },
    [value.id, blockId, blockContent, propertyId, bump, ctx],
  )

  // Virtual pill: same idea as in OutlineItem — when the value cell's
  // content is a sole link to another block, treat the row as a pill
  // visually even though data-wise the underlying block has only one
  // rendering. Data migration to a real clone happens on blur via
  // `handleBlur`'s existing sole-link → `rebindPropertyValueRef` path.
  const [isVirtualPill, setIsVirtualPill] = useState(() => {
    if (isDate || useTypedEditor) return false
    const link = parseSoleLink(blockContent)
    return link != null && link.id !== blockId
  })
  useEffect(() => {
    if (isDate || useTypedEditor || hasChildren) {
      setIsVirtualPill(false)
      return
    }
    const link = parseSoleLink(blockContent)
    setIsVirtualPill(link != null && link.id !== blockId)
  }, [blockContent, isDate, useTypedEditor, hasChildren, blockId])
  const refreshVirtualPill = useCallback(() => {
    if (isDate || useTypedEditor || hasChildren) {
      setIsVirtualPill(false)
      return
    }
    const el = divRef.current
    if (!el) return
    const live = serializeEditorDOM(el)
    const link = parseSoleLink(live)
    setIsVirtualPill(link != null && link.id !== blockId)
  }, [isDate, useTypedEditor, hasChildren, blockId])

  // Delegated to the shared hook so this surface gets the same full
  // contract as OutlineItem rows: atomic `.clone-pill` span (caret
  // can't enter), two-step Backspace/Delete (first press selects,
  // second detaches via `handleDeleteInstance`), arrow-key pill
  // selection, reify-on-type via `handleReifyOnType`, "editing in N
  // places" badge, canonical-content sync, plus virtual-pill visuals
  // when the value's content is a sole link.
  const {
    pillModeActive,
    isEditingPill,
    initialEditorHtml,
    handlePillKeyDown,
    handlePillDoubleClick,
    armCloneWarning,
    tickCloneWarning,
    showCloneEditWarning,
    resetOnBlur: resetPillOnBlur,
  } = usePillModeEditor({
    divRef,
    isPill,
    isVirtualPill,
    blockContent,
    warningCount: renderingCount,
    onDetach: handleDeleteInstance,
    onReifyOnType: handleReifyOnType,
    onEnter: handleEnter,
    delegateKeyDown: handleKeyDownWithMention,
  })

  // Sole-link → clone conversion (the value-field analog of the same
  // behavior in OutlineItem.handleBlur). When the user types or pastes
  // content that reduces to a single `[[id:UUID][label]]` and the value
  // block has no children, repoint the property value at the linked
  // block instead of leaving an orphan whose content happens to be a
  // pill. The orphan is trashed if nothing else references it.
  const handleBlur = useCallback(async () => {
    // Exit pill edit-mode + selection on blur. handleEditorBlur below
    // still commits any pending text edits via the existing debounced
    // save path.
    resetPillOnBlur()
    handleEditorBlur()
    setIsFocused(false)
    if (isProcessing.current) return
    if (hasChildren) return
    const el = divRef.current
    const content = el ? serializeEditorDOM(el) : ''
    // Empty value cell → remove. Mirrors the auto-trash on blur that
    // OutlineItem performs for empty regular blocks; without it, an
    // emptied value lingers and the property table grows phantom rows.
    // Tag-bearing values aren't auto-removed (a tag is meaningful state
    // worth preserving even with no text).
    if (content.length === 0 && tags.length === 0) {
      isProcessing.current = true
      try {
        onRemoveValue(value.id, propertyId)
        bump()
      } finally {
        requestAnimationFrame(() => { isProcessing.current = false })
      }
      return
    }
    const soleLink = parseSoleLink(content)
    if (soleLink && soleLink.id !== blockId) {
      try {
        await localDataService.rebindPropertyValueRef(value.id, soleLink.id, soleLink.label)
        bump()
      } catch {
        // Target may be missing or trashed — leave the value as-is.
      }
    }
  }, [handleEditorBlur, resetPillOnBlur, hasChildren, tags.length, blockId, value.id, propertyId, onRemoveValue, bump])

  const handleFocusWithSuggest = useCallback(() => {
    armCloneWarning()
    handleFocus()
    setIsFocused(true)
    const el = divRef.current
    setCurrentText(el ? serializeEditorDOM(el) : blockContent)
  }, [armCloneWarning, handleFocus, blockContent])

  const handleInputWithSuggest = useCallback(() => {
    tickCloneWarning()
    handleInput()
    refreshVirtualPill()
    const el = divRef.current
    if (el) setCurrentText(serializeEditorDOM(el))
  }, [tickCloneWarning, handleInput, refreshVirtualPill])

  const handleLinkHoist = useLinkClickHoist(
    useCallback((id: string, path: string[]) => onHoist(id, [], path), [onHoist]),
  )
  const handleAutoLinkClick = useAutoLinkClick()
  const handleDivMouseDown = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      handleAutoLinkClick(e)
      if (e.defaultPrevented) return
      // Virtual pills represent the value cell itself — the row's content
      // is a sole link to another block. Clicks should land the caret
      // around the atomic pill, NOT hoist into the link target (same
      // policy as `OutlineItem`). The bullet still navigates as usual.
      if (isVirtualPill) return
      void handleLinkHoist(e)
    },
    [handleAutoLinkClick, handleLinkHoist, isVirtualPill],
  )

  // Bullet click on a property-value block must hoist via the *canonical*
  // path (Library), not the current view's ancestorIds (which would route
  // through the property-holding block and yield a misleading breadcrumb
  // like "Library > Invisible Cities >" for an author's name).
  // `onHoist` already accepts an absolute fullPath in its third arg.
  const handleBulletHoist = useCallback(
    async (id: string, _ancestors: string[]) => {
      const fullPath = await localDataService.getBlockAncestors(id)
      onHoist(id, [], fullPath)
    },
    [onHoist],
  )

  // Date cells route to a dedicated picker → day-block-clone path (see
  // DatePropertyValue). Boolean still uses an inline checkbox. Other
  // primitive types (number / url / text / image / location / file)
  // fall through to the regular contentEditable path so the user can
  // freely type or @-mention; a type-mismatch warning is surfaced via
  // a row chip when the entered value doesn't parse as the declared
  // type. The previous specialised number input gated input (rejecting
  // anything non-numeric in the field), which fought the rule §10
  // intent that value fields behave like normal outline content.
  const mismatchLabel = typeMismatchLabel(propertyType, blockContent)
  // URL opening is handled by the inline auto-link mechanism (Cmd-click on
  // any http(s) URL in any block's content — see useAutoLinkClick). No
  // URL-specific row button here; the mismatch chip still flags malformed
  // values via `parseUrl`.

  return (
    <>
    <BlockRowShell
      blockId={blockId}
      propertyValueId={value.id}
      propertyId={propertyId}
      pillMode={isPill || isVirtualPill}
      {...(isVirtualPill ? { rowClassName: 'is-virtual-pill' } : {})}
      onRowContextMenu={handleRowContextMenu}
      bullet={
        <BlockBulletSmart
          blockId={blockId}
          ancestorIds={ancestorIds}
          hasHiddenContent={hasChildren}
          // Diamond when the target block has more than one rendering
          // (another outline placement or another property-value field
          // anywhere in the workspace). A single rendering — only this
          // property field — stays round.
          isClone={renderingCount > 1}
          onHoist={handleBulletHoist}
          tinted={tags.length > 0}
          collapseKey={`propvalue:${value.id}`}
        />
      }
      content={
        isDate ? (
          <>
            <DatePropertyValue
              valueId={value.id}
              isoValue={value.value}
              refBlockId={value.refBlockId}
              onNavigate={(id) => { void handleBulletHoist(id, []) }}
            />
            {/* Hidden div to keep useBlockEditor hooks working */}
            <div ref={divRef} data-block-id={blockId} style={{ display: 'none' }} />
          </>
        ) : useTypedEditor ? (
          <>
            <TypedValueEditor
              blockId={blockId}
              propertyType={propertyType}
              initialValue={blockContent}
            />
            {/* Hidden div to keep useBlockEditor hooks working */}
            <div ref={divRef} data-block-id={blockId} style={{ display: 'none' }} />
          </>
        ) : isPill && !isEditingPill ? (
          <PillWidget
            content={blockContent}
            blockId={blockId}
            onAddText={handleReifyOnType}
            onEditCanonical={handlePillDoubleClick}
            onDetach={handleDeleteValue}
            onEnterSibling={(side) =>
              side === 'left' ? handleEnter('', blockContent) : handleEnter(blockContent, '')
            }
            onIndent={() => {}}
            onLinkMouseDown={handleLinkHoist}
          />
        ) : (
          <div
            ref={divRef}
            data-block-id={blockId}
            className="block-editor-input"
            // Always editable: when the row is in pill mode the inner
            // `.clone-pill` span is the atomic, contentEditable=false
            // element — the outer div needs to stay editable so the
            // caret can anchor in the flanking ZWSPs and so pill
            // keystrokes (Backspace/Delete, arrow-key selection) fire.
            contentEditable
            suppressContentEditableWarning
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            onKeyDown={pillModeActive ? handlePillKeyDown : handleKeyDownWithMention}
            onBeforeInput={handleBeforeInput}
            onInput={handleInputWithSuggest}
            onFocus={handleFocusWithSuggest}
            onBlur={handleBlur}
            onMouseDown={handleDivMouseDown}
            onDoubleClick={handlePillDoubleClick}
            onPaste={(e) => {
              // Property values are single-cell — strip formatting AND
              // collapse newlines so a multi-line paste lands as one value.
              const text = e.clipboardData.getData('text/plain')
              if (text == null) return
              e.preventDefault()
              document.execCommand('insertText', false, text.replace(/[\r\n]+/g, ' '))
            }}
            // Seed the editable's DOM during render so text + pills paint
            // in the first frame. useBlockEditor's mount effect skips its
            // own write when the DOM is already populated.
            dangerouslySetInnerHTML={initialEditorHtml}
          />
        )
      }
      rowExtras={
        <>
          {showCloneEditWarning && renderingCount > 1 && (
            <div className="clone-edit-warning" aria-hidden>
              editing in {renderingCount} places
            </div>
          )}
          {mismatchLabel && (
            <span
              className="property-value-type-mismatch row-inline-chip"
              title={`Value doesn't match property type "${propertyType}"`}
            >
              {mismatchLabel}
            </span>
          )}
          {tags.length > 0 && (
            <div className="block-tags">
              {tags.map((tag) => (
                <span key={tag} className="block-tag">
                  <span className="material-symbols-rounded block-tag-icon" aria-hidden>sell</span>
                  <button
                    className="block-tag-remove material-symbols-rounded"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => { e.stopPropagation(); removeTag(tag) }}
                    aria-label={`Remove tag ${tag}`}
                  >close</button>
                  <button
                    className="block-tag-name"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => navigateToTag(tag)}
                  >
                    {tag}
                  </button>
                </span>
              ))}
            </div>
          )}
          {tagInputOpen && (
            <input
              ref={tagInputRef}
              className="block-tag-input"
              value={tagInputValue}
              placeholder={
                tagInputTargetIds
                  ? `tag ${tagInputTargetIds.length} blocks…`
                  : 'tag name…'
              }
              onChange={(e) => setTagInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  const raw = tagInputValue
                  const targets = tagInputTargetIds
                  if (targets && targets.length > 1) {
                    const tag = sanitizeTagQuery(raw)
                    if (tag) {
                      void historyStore
                        .batch('multi-add-tag', async () => {
                          for (const id of targets) {
                            await localDataService.addTag(id, tag)
                          }
                        }, targets[0] ?? null)
                        .then(() => {
                          for (const id of targets) {
                            bump([`tags:${id}`, `properties:${id}`])
                          }
                        })
                    }
                  } else {
                    addTag(raw)
                  }
                  setTagInputValue('')
                  setTagInputOpen(false)
                  setTagInputTargetIds(null)
                }
                if (e.key === 'Escape') {
                  setTagInputOpen(false)
                  setTagInputTargetIds(null)
                }
              }}
              onBlur={() => {
                setTagInputOpen(false)
                setTagInputTargetIds(null)
              }}
            />
          )}
          {tagQuery !== null && (
            <TagAutocomplete
              results={tagResults}
              selectedIndex={selectedTagIndex}
              query={tagQuery}
              onSelect={applyTagAndAdd}
              onCreate={createTagFromQuery}
              anchorOffset={tagAnchor}
            />
          )}
          {mentionQuery !== null && (
            <MentionAutocomplete
              results={mentionResults}
              selectedIndex={selectedMentionIndex}
              query={mentionQuery}
              onSelect={insertMention}
              onCreateBlock={createAndMentionBlock}
              anchorOffset={mentionAnchor}
            />
          )}
          {selectionMention !== null && (
            <SelectionMentionAutocomplete
              label={selectionMention.label}
              searchQuery={selectionSearchQuery}
              setSearchQuery={setSelectionSearchQuery}
              results={selectionMentionResults}
              selectedIndex={selectedSelectionMentionIndex}
              setSelectedIndex={setSelectedSelectionMentionIndex}
              onSelect={onSelectSelectionMention}
              onCreate={createAndSelectionMention}
              onClose={closeSelectionMention}
            />
          )}
          {suggestActive && suggestResults.length > 0 && (
            <PropertyValueSuggestAutocomplete
              results={suggestResults}
              selectedIndex={selectedSuggestIndex}
              onSelect={applySuggestion}
            />
          )}
          {referenceCount > 1 && (
            <BlockReferenceBadge
              placementId={referencesKey}
              referenceCount={referenceCount}
            />
          )}
        </>
      }
      collapsed={referencesOpen ? false : collapsed}
      asyncBelow={referencesOpen}
      below={(referencesOpen || hasChildren) ? (
        <>
          {referencesOpen && (
            <ReferencesSection
              blockId={blockId}
              currentParentId={null}
              onHoist={onHoist}
              onNavigateAbsolute={(targetId, fullPath) => navigateToBlock(targetId, fullPath)}
            />
          )}
          {hasChildren && !collapsed && children.map((child, index) => {
            const isCycle =
              child.block.id === blockId ||
              ancestorIds.includes(child.block.id)
            const childCollapseKey = isCycle ? `cycle:${child.placement.id}` : undefined
            return (
              <OutlineItem
                key={child.block.id}
                item={child}
                parentBlockId={blockId}
                grandparentBlockId={null}
                siblings={children}
                selfIndex={index}
                ancestorIds={[...ancestorIds, blockId]}
                onHoist={onHoist}
                calendarMeta={null}
                collapseKey={childCollapseKey}
              />
            )
          })}
        </>
      ) : null}
    />
    {menuPos && (
      <BlockContextMenu
        x={menuPos.x}
        y={menuPos.y}
        onClose={closeMenu}
        onAddTag={() => {
          setTagInputOpen(true)
          setTagInputValue('')
          setTagInputTargetIds(menuMultiTagIds)
        }}
        addTagMultiCount={menuMultiTagIds?.length}
        canDelete
        // The one entry a value cell genuinely redefines: delete removes the
        // VALUE, leaving the block it points at. Everything else comes from
        // the block, so "Turn into search node", pin and "Show in graph"
        // appear here without this surface listing them — which is §10a
        // case B, and the reason they were missing for as long as they were.
        onDelete={handleDeleteValue}
        {...menuActions}
      />
    )}
    </>
  )
}
