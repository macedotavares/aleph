import { useCallback, useEffect, useRef, useState } from 'react'
import type { PropertyValue, PrimitiveType } from '@aleph/shared'
import { LIBRARY_BLOCK_ID, generateKeyBetween } from '@aleph/shared'
import { useBlock } from '../hooks/useBlock.js'
import { useBlockEditor } from '../hooks/useBlockEditor.js'
import { useChildren } from '../hooks/useChildren.js'
import { useTags } from '../hooks/useTags.js'
import { useSearchBlocks } from '../hooks/useSearchBlocks.js'
import { useSearchTags } from '../hooks/useSearchTags.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { useCollapseContext } from '../contexts/CollapseContext.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { localDataService } from '../services/local-data-service.js'
import { hasLinks, renderLinksHTML } from '../lib/render-links.js'
import { MentionAutocomplete, TagAutocomplete } from './AutocompletePopups.js'
import { OutlineItem } from './OutlineItem.js'

interface PropertyValueOutlineItemProps {
  value: PropertyValue
  propertyId: string
  propertyType?: PrimitiveType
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

  // Don't render until block is loaded — useBlockEditor sets initialContent on mount only
  if (!block) return null

  return <PropertyValueOutlineItemInner {...props} blockContent={block.content} />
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

  if (propertyType === 'date') {
    return (
      <input
        type="date"
        className="typed-editor typed-editor-date"
        value={value}
        onChange={e => handleChange(e.target.value)}
      />
    )
  }
  if (propertyType === 'number') {
    return (
      <input
        type="number"
        className="typed-editor typed-editor-number"
        value={value}
        onChange={e => handleChange(e.target.value)}
      />
    )
  }
  if (propertyType === 'url') {
    return (
      <div className="typed-editor-url-wrap">
        <input
          type="url"
          className="typed-editor typed-editor-url"
          value={value}
          placeholder="https://…"
          onChange={e => handleChange(e.target.value)}
        />
        {value && (
          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer"
            className="typed-editor-url-link"
            onMouseDown={e => e.stopPropagation()}
          >
            ↗
          </a>
        )}
      </div>
    )
  }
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
  // text, image, location, file — fall through to regular contentEditable
  return null
}

function PropertyValueOutlineItemInner({
  value,
  propertyId,
  propertyType,
  siblingValues,
  selfIndex,
  onAddValue,
  onRemoveValue,
  onReorderValues,
  onHoist,
  ancestorIds,
  blockContent,
}: PropertyValueOutlineItemProps & { blockContent: string }) {
  const blockId = value.refBlockId!
  const divRef = useRef<HTMLDivElement>(null)
  const isProcessing = useRef(false)
  const ctx = useOutlinerContext()
  const { bump } = useDataVersion()
  const { tags, addTag, removeTag } = useTags(blockId)
  const { navigateToTag } = useNavigationContext()
  const { items: children } = useChildren(blockId)
  const hasChildren = children.length > 0
  const { isCollapsed, toggleCollapsed } = useCollapseContext()
  const collapsed = isCollapsed(blockId)
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Enter: split — save head to current block, create new block under Library,
  // add as property value after this one, focus the new value.
  const handleEnter = useCallback(
    async (head: string, tail: string) => {
      if (isProcessing.current) return
      isProcessing.current = true
      try {
        // Save head to current block
        await localDataService.updateBlock(blockId, head, null)

        // Create new block under Library for the tail
        const newBlock = await localDataService.createBlock(
          tail,
          null,
          LIBRARY_BLOCK_ID,
          generateKeyBetween(null, null),
        )

        // Add as property value
        const newVal = await onAddValue(propertyId, tail, newBlock.block.id)

        // Reorder: insert the new value after this one
        const newOrder = [...siblingValues.map(v => v.id)]
        const insertIdx = selfIndex + 1
        newOrder.splice(insertIdx, 0, newVal.id)
        onReorderValues(propertyId, newOrder)

        ctx.requestFocus(newBlock.block.id)
        bump()
      } finally {
        isProcessing.current = false
      }
    },
    [blockId, propertyId, siblingValues, selfIndex, onAddValue, onReorderValues, ctx, bump],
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
      if (prevInfo) requestAnimationFrame(() => prevInfo.el.focus())
    } finally {
      requestAnimationFrame(() => { isProcessing.current = false })
    }
  }, [blockId, value.id, propertyId, onRemoveValue, ctx, bump])

  // No-ops for property values
  const noop = useCallback(() => {}, [])

  const { handleKeyDown, handleInput, handleFocus, handleEditorBlur, mentionQuery, insertMention, tagQuery, applyTag } = useBlockEditor({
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
    onMoveUp: noop,
    onMoveDown: noop,
  })

  const mentionResults = useSearchBlocks(mentionQuery)
  const [selectedMentionIndex, setSelectedMentionIndex] = useState(0)
  useEffect(() => { setSelectedMentionIndex(mentionResults.length > 0 ? 0 : -1) }, [mentionResults])

  const { tags: tagResults } = useSearchTags(tagQuery)
  const [selectedTagIndex, setSelectedTagIndex] = useState(-1)
  useEffect(() => { setSelectedTagIndex(tagResults.length > 0 ? 0 : -1) }, [tagResults])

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
      handleKeyDown(e)
    },
    [tagQuery, tagResults, selectedTagIndex, applyTagAndAdd, createTagFromQuery, mentionQuery, mentionResults, selectedMentionIndex, handleKeyDown, insertMention, createAndMentionBlock],
  )

  // Render inline links on mount
  useEffect(() => {
    const el = divRef.current
    if (!el || !hasLinks(blockContent)) return
    el.dataset.rawContent = blockContent
    el.innerHTML = renderLinksHTML(blockContent)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleFocusWrapped = useCallback(() => {
    const el = divRef.current
    if (el && el.dataset.rawContent !== undefined) {
      el.textContent = el.dataset.rawContent
      delete el.dataset.rawContent
    }
    handleFocus()
  }, [divRef, handleFocus])

  // No auto-trash on blur for property values
  const handleBlur = useCallback(() => {
    handleEditorBlur()
    const el = divRef.current
    const content = el?.textContent ?? ''
    if (el && hasLinks(content)) {
      el.dataset.rawContent = content
      el.innerHTML = renderLinksHTML(content)
    }
  }, [handleEditorBlur, divRef])

  const handleDivMouseDown = useCallback(
    async (e: React.MouseEvent<HTMLDivElement>) => {
      const target = (e.target as HTMLElement).closest('.inline-link') as HTMLElement | null
      if (!target) return
      const linkId = target.dataset.linkId
      if (!linkId) return
      e.preventDefault()
      e.stopPropagation()
      const fullPath = await localDataService.getBlockAncestors(linkId)
      onHoist(linkId, [], fullPath)
    },
    [onHoist],
  )

  const handleBulletMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (clickTimerRef.current) {
        clearTimeout(clickTimerRef.current)
        clickTimerRef.current = null
        onHoist(blockId, ancestorIds)
      } else {
        clickTimerRef.current = setTimeout(() => {
          clickTimerRef.current = null
          if (hasChildren) toggleCollapsed(blockId)
        }, 250)
      }
    },
    [hasChildren, blockId, ancestorIds, onHoist],
  )

  return (
    <div className="outline-item">
      <div className="outline-item-row">
        <span className="outline-item-toggle">
          <span
            className="outline-item-bullet"
            onMouseDown={handleBulletMouseDown}
          >
            {hasChildren && collapsed ? (
              <svg width="14" height="14" viewBox="0 0 14 14">
                <circle cx="7" cy="7" r="6" fill="none" stroke="currentColor" strokeWidth="1.5"/>
                <circle cx="7" cy="7" r="3" fill="currentColor"/>
              </svg>
            ) : (
              <svg width="10" height="10" viewBox="0 0 10 10">
                <circle cx="5" cy="5" r="4" fill="currentColor"/>
              </svg>
            )}
          </span>
        </span>
        {propertyType && propertyType !== 'text' && propertyType !== 'image' && propertyType !== 'location' && propertyType !== 'file' ? (
          <>
            <TypedValueEditor
              blockId={blockId}
              propertyType={propertyType}
              initialValue={blockContent}
            />
            {/* Hidden div to keep useBlockEditor hooks working */}
            <div ref={divRef} data-block-id={blockId} style={{ display: 'none' }} />
          </>
        ) : (
          <div
            ref={divRef}
            data-block-id={blockId}
            className="block-editor-input"
            contentEditable
            suppressContentEditableWarning
            onKeyDown={handleKeyDownWithMention}
            onInput={handleInput}
            onFocus={handleFocusWrapped}
            onBlur={handleBlur}
            onMouseDown={handleDivMouseDown}
          />
        )}
        {tags.length > 0 && (
          <div className="block-tags">
            {tags.map((tag) => (
              <span key={tag} className="block-tag">
                <button
                  className="block-tag-name"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => navigateToTag(tag)}
                >
                  {tag}
                </button>
                <button
                  className="block-tag-remove"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => { e.stopPropagation(); removeTag(tag) }}
                  aria-label={`Remove tag ${tag}`}
                >x</button>
              </span>
            ))}
          </div>
        )}
        {tagQuery !== null && (
          <TagAutocomplete
            results={tagResults}
            selectedIndex={selectedTagIndex}
            query={tagQuery}
            onSelect={applyTagAndAdd}
            onCreate={createTagFromQuery}
          />
        )}
        {mentionQuery !== null && (
          <MentionAutocomplete
            results={mentionResults}
            selectedIndex={selectedMentionIndex}
            query={mentionQuery}
            onSelect={insertMention}
            onCreateBlock={createAndMentionBlock}
          />
        )}
      </div>
      {!collapsed && hasChildren && (
        <div className="outline-item-children">
          {children.map((child, index) => (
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
            />
          ))}
        </div>
      )}
    </div>
  )
}
