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
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'
import { useLinkClickHoist } from '../hooks/useLinkClickHoist.js'
import { BlockBulletSmart } from './BlockBulletSmart.js'
import { BlockRowShell } from './BlockRowShell.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { localDataService } from '../services/local-data-service.js'
import { serializeEditorDOM } from '../lib/editor-dom.js'
import { useAutoRenamePills } from '../hooks/useAutoRenamePills.js'
import { MentionAutocomplete, TagAutocomplete } from './AutocompletePopups.js'
import { OutlineItem } from './OutlineItem.js'

interface PropertyValueOutlineItemProps {
  value: PropertyValue
  propertyId: string
  propertyType?: PrimitiveType
  propertyMulti: boolean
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
  // text, number, image, location, file — fall through to regular contentEditable
  return null
}

function PropertyValueOutlineItemInner({
  value,
  propertyId,
  propertyType,
  propertyMulti,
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
  const { collapsed } = useBlockCollapse(blockId)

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
          const newBlock = await localDataService.createBlock(
            '',
            null,
            LIBRARY_BLOCK_ID,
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
          LIBRARY_BLOCK_ID,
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
      if (prevInfo) requestAnimationFrame(() => prevInfo.el.focus())
    } finally {
      requestAnimationFrame(() => { isProcessing.current = false })
    }
  }, [blockId, value.id, propertyId, onRemoveValue, ctx, bump])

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
    onMoveUp: handleMoveUp,
    onMoveDown: handleMoveDown,
  })

  useAutoRenamePills(divRef)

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

  // No auto-trash on blur for property values. Pills are set up by
  // useBlockEditor on mount and stay in place across focus/blur, so
  // nothing needs re-rendering here.
  const handleBlur = useCallback(() => {
    handleEditorBlur()
  }, [handleEditorBlur])

  const handleDivMouseDown = useLinkClickHoist(
    useCallback((id: string, path: string[]) => onHoist(id, [], path), [onHoist]),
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

  const useTypedEditor =
    propertyType && propertyType !== 'text' && propertyType !== 'number' && propertyType !== 'image' && propertyType !== 'location' && propertyType !== 'file'

  return (
    <BlockRowShell
      bullet={
        <BlockBulletSmart
          blockId={blockId}
          ancestorIds={ancestorIds}
          hasHiddenContent={hasChildren}
          // Property-value rendering is by definition a duplicate display:
          // the block's home is its canonical placement (typically Library)
          // and we're showing it here via ref_block_id. Always show the
          // clone bullet — placementCount alone misses this case because
          // property-value references aren't separate placements.
          isClone={true}
          onHoist={handleBulletHoist}
          tinted={tags.length > 0}
        />
      }
      content={
        useTypedEditor ? (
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
            onFocus={handleFocus}
            onBlur={handleBlur}
            onMouseDown={handleDivMouseDown}
          />
        )
      }
      rowExtras={
        <>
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
        </>
      }
      collapsed={collapsed}
      below={hasChildren ? children.map((child, index) => (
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
      )) : null}
    />
  )
}
