import { useCallback, useEffect, useRef, useState } from 'react'
import { LIBRARY_BLOCK_ID, DAYS_BLOCK_ID, ROOT_BLOCK_ID, generateKeyBetween } from '@aleph/shared'
import type { CalendarMeta } from './Outliner.js'
import { formatDayLabel } from './Outliner.js'
import { BlockPropertiesTable } from './BlockPropertiesTable.js'
import type { BlockWithPlacement } from '@aleph/shared'
import { useBlockEditor } from '../hooks/useBlockEditor.js'
import { useChildren } from '../hooks/useChildren.js'
import { useBlockProperties } from '../hooks/useBlockProperties.js'
import { useTags } from '../hooks/useTags.js'
import { useSearchBlocks } from '../hooks/useSearchBlocks.js'
import { useSearchTags } from '../hooks/useSearchTags.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { useCollapseContext } from '../contexts/CollapseContext.js'
import { useHistoryContext } from '../contexts/HistoryContext.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { localDataService } from '../services/local-data-service.js'
import { setCursorAt } from '../lib/cursor.js'
import { hasLinks, renderLinksHTML, parseSoleLink } from '../lib/render-links.js'
import { MentionAutocomplete, TagAutocomplete } from './AutocompletePopups.js'

const PROTECTED_IDS = new Set([ROOT_BLOCK_ID, LIBRARY_BLOCK_ID, DAYS_BLOCK_ID])

interface BlockContextMenuProps {
  onClose: () => void
  onAddTag: () => void
  onDelete: () => void
}

function BlockContextMenu({ onClose, onAddTag, onDelete }: BlockContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleMouseDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose()
      }
    }
    document.addEventListener('mousedown', handleMouseDown)
    return () => document.removeEventListener('mousedown', handleMouseDown)
  }, [onClose])

  return (
    <div ref={ref} className="block-context-menu">
      <button
        className="block-context-menu-item"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => { onAddTag(); onClose() }}
      >
        <span className="block-context-menu-label">Add tag</span>
      </button>
      <div className="block-context-menu-divider" />
      {(['Turn into…', 'Complete', 'Duplicate'] as const).map((label) => (
        <button
          key={label}
          className="block-context-menu-item"
          disabled
          onMouseDown={(e) => e.preventDefault()}
        >
          <span className="block-context-menu-label">{label}</span>
        </button>
      ))}
      <div className="block-context-menu-divider" />
      <button
        className="block-context-menu-item destructive"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => { onDelete(); onClose() }}
      >
        <span className="block-context-menu-label">Delete block</span>
      </button>
    </div>
  )
}

interface OutlineItemProps {
  item: BlockWithPlacement
  parentBlockId: string
  // Parent's parent blockId — where this block moves to on Shift+Tab.
  grandparentBlockId: string | null
  siblings: BlockWithPlacement[]
  selfIndex: number
  // ancestorIds: all block IDs from the current hoisted root down to (and including)
  // this block's parent. Passed through the tree so hoisting captures the full path.
  ancestorIds: string[]
  onHoist: (blockId: string, ancestorIds: string[]) => void
  calendarMeta: CalendarMeta | null
  parentIsCalendarBlock?: boolean
}

export function OutlineItem({
  item,
  parentBlockId,
  grandparentBlockId,
  siblings,
  selfIndex,
  ancestorIds,
  onHoist,
  calendarMeta,
  parentIsCalendarBlock,
}: OutlineItemProps) {
  const { isCollapsed, toggleCollapsed } = useCollapseContext()
  const collapsed = isCollapsed(item.block.id)
  const [menuOpen, setMenuOpen] = useState(false)
  const [tagInputOpen, setTagInputOpen] = useState(false)
  const [tagInputValue, setTagInputValue] = useState('')
  const tagInputRef = useRef<HTMLInputElement>(null)
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // divRef is created here so merge handlers can reference it before useBlockEditor is called.
  const divRef = useRef<HTMLDivElement>(null)

  const { tags, tagsLoaded, addTag, removeTag } = useTags(item.block.id)
  const { navigateToTag } = useNavigationContext()

  useEffect(() => {
    if (tagInputOpen) tagInputRef.current?.focus()
  }, [tagInputOpen])
  // Prevents concurrent keyboard operations on the same block (e.g. rapid Enter
  // presses that would otherwise each call createBlock with the same position).
  const isProcessing = useRef(false)
  const ctx = useOutlinerContext()
  const historyCtx = useHistoryContext()
  const { bump } = useDataVersion()
  const { items: children } = useChildren(item.block.id)
  const hasChildren = children.length > 0
  const { properties } = useBlockProperties(item.block.id)
  const hasProperties = properties.filter(p => p.source === 'tag' || p.values.length > 0).length > 0
  const hasHiddenContent = hasChildren || hasProperties

  // Calendar block detection — determine role and format label.
  // calendarMeta has no year/month → this is a year block
  // calendarMeta has year but no month → this is a month block
  // calendarMeta has year and month → this is a day block
  const isCalendarBlock = calendarMeta !== null
  const calendarRole: 'year' | 'month' | 'day' | null = calendarMeta
    ? (calendarMeta.year == null ? 'year'
      : calendarMeta.monthName == null ? 'month'
      : 'day')
    : null

  // Compute the formatted label for calendar day blocks.
  const calendarLabel = calendarRole === 'day' && calendarMeta?.year && calendarMeta?.monthName
    ? formatDayLabel(parseInt(item.block.content, 10), calendarMeta.monthName, calendarMeta.year)
    : null

  // Compute calendarMeta for this block's children.
  let childCalendarMeta: CalendarMeta | null = null
  if (calendarRole === 'year') {
    childCalendarMeta = { year: parseInt(item.block.content, 10) }
  } else if (calendarRole === 'month' && calendarMeta?.year != null) {
    childCalendarMeta = { year: calendarMeta.year, monthName: item.block.content }
  }
  // day blocks' children are normal blocks → childCalendarMeta stays null

  // A1 + normal Enter: create sibling above (cursor at start) or split block.
  const handleEnter = useCallback(
    async (head: string, tail: string) => {
      if (isProcessing.current) return
      isProcessing.current = true
      try {
        // A1: cursor was at position 0 — create empty sibling above; cursor stays here.
        if (head === '') {
          const prevSibling = siblings[selfIndex - 1]
          const newItem = await localDataService.createBlock(
            '',
            null,
            parentBlockId,
            generateKeyBetween(prevSibling?.placement.position ?? null, item.placement.position),
          )
          historyCtx.push([{ type: 'create', blockId: newItem.block.id }])
          bump([`children:${parentBlockId}`])
          // Do NOT move focus — cursor stays in the original block.
          return
        }

        // Save head to current block (DOM was already updated by useBlockEditor).
        if (head !== item.block.content) {
          await localDataService.updateBlock(item.block.id, head, null)
        }

        let newItem
        if (hasChildren && !collapsed) {
          // Block has visible children. Insert as the new first child so the
          // cursor lands on the row immediately below the current block.
          const firstChildPos = children[0]?.placement.position ?? null
          newItem = await localDataService.createBlock(
            tail,
            null,
            item.block.id,
            generateKeyBetween(null, firstChildPos),
          )
        } else {
          // No visible children — create as sibling after this block.
          const nextSibling = siblings[selfIndex + 1]
          newItem = await localDataService.createBlock(
            tail,
            null,
            parentBlockId,
            generateKeyBetween(
              item.placement.position,
              nextSibling?.placement.position ?? null,
            ),
          )
        }
        historyCtx.push([{ type: 'create', blockId: newItem.block.id }])
        ctx.requestFocus(newItem.block.id)
        bump(hasChildren && !collapsed
          ? [`children:${item.block.id}`]
          : [`children:${parentBlockId}`]
        )
      } finally {
        isProcessing.current = false
      }
    },
    [
      hasChildren,
      collapsed,
      children,
      item.block.id,
      item.block.content,
      item.placement.position,
      parentBlockId,
      ctx,
      historyCtx,
      bump,
      siblings,
      selfIndex,
    ],
  )

  // Stable ref so handleEnterEmpty can call the latest handleShiftTab without
  // a forward-reference / stale-closure problem.
  const shiftTabRef = useRef<() => void>(() => {})

  // A2: Enter on empty block → outdent (or no-op at root).
  const handleEnterEmpty = useCallback(() => {
    if (grandparentBlockId !== null) shiftTabRef.current()
    // else: at root depth, no-op
  }, [grandparentBlockId])

  // A3: Shift+Enter → create first child.
  const handleShiftEnter = useCallback(async () => {
    if (isProcessing.current) return
    isProcessing.current = true
    try {
      const firstChildPos = children[0]?.placement.position ?? null
      const newItem = await localDataService.createBlock(
        '',
        null,
        item.block.id,
        generateKeyBetween(null, firstChildPos),
      )
      historyCtx.push([{ type: 'create', blockId: newItem.block.id }])
      ctx.requestFocus(newItem.block.id)
      bump([`children:${item.block.id}`])
    } finally {
      isProcessing.current = false
    }
  }, [children, item.block.id, ctx, historyCtx, bump])

  const handleBackspaceEmpty = useCallback(async () => {
    if (PROTECTED_IDS.has(item.block.id)) return
    if (isProcessing.current) return
    isProcessing.current = true
    try {
      const prevInfo = ctx.getPrevEditorInfo(item.block.id)
      historyCtx.push([{ type: 'trash', blockId: item.block.id }])
      await localDataService.trashBlock(item.block.id)
      bump([`children:${parentBlockId}`])
      if (prevInfo) requestAnimationFrame(() => prevInfo.el.focus())
    } finally {
      isProcessing.current = false
    }
  }, [item.block.id, parentBlockId, ctx, historyCtx, bump])

  // Phase B: merge transfers children to the surviving block.
  const handleMergeWithPrev = useCallback(
    async (currentContent: string) => {
      if (PROTECTED_IDS.has(item.block.id)) return
      if (isProcessing.current) return
      const prevInfo = ctx.getPrevEditorInfo(item.block.id)
      if (!prevInfo) return
      isProcessing.current = true
      try {
        const prevContent = prevInfo.el.textContent ?? ''
        const mergedContent = prevContent + currentContent
        const joinOffset = prevContent.length

        // Update prev block DOM immediately for instant feedback.
        prevInfo.el.textContent = mergedContent
        prevInfo.el.dispatchEvent(new Event('input', { bubbles: true }))
        prevInfo.el.focus()

        // Place cursor at the join point.
        setCursorAt(prevInfo.el, joinOffset)

        // Persist: update prev block, remove current block.
        await localDataService.updateBlock(prevInfo.blockId, mergedContent, null)
        await localDataService.trashBlock(item.block.id)

        // Transfer this block's children to the prev block (appended after existing children).
        if (hasChildren) {
          const prevExistingChildren = await localDataService.getChildren(prevInfo.blockId)
          let lastPos =
            prevExistingChildren[prevExistingChildren.length - 1]?.placement.position ?? null
          for (const child of children) {
            const newPos = generateKeyBetween(lastPos, null)
            await localDataService.movePlacement(child.placement.id, prevInfo.blockId, newPos)
            lastPos = newPos
          }
        }

        historyCtx.push([
          { type: 'content', blockId: prevInfo.blockId, before: prevContent, after: mergedContent },
          { type: 'trash', blockId: item.block.id },
        ])
        bump()
      } finally {
        isProcessing.current = false
      }
    },
    [item.block.id, hasChildren, children, ctx, historyCtx, bump],
  )

  const handleMergeWithNext = useCallback(async () => {
    if (isProcessing.current) return
    const nextInfo = ctx.getNextEditorInfo(item.block.id)
    if (!nextInfo) return
    if (PROTECTED_IDS.has(nextInfo.blockId)) return
    isProcessing.current = true
    try {
      const nextChildren = await localDataService.getChildren(nextInfo.blockId)
      const currentContent = divRef.current?.textContent ?? ''
      const nextContent = nextInfo.el.textContent ?? ''
      const mergedContent = currentContent + nextContent
      const cursorOffset = currentContent.length

      // Update this block's DOM immediately.
      if (divRef.current) {
        divRef.current.textContent = mergedContent
        divRef.current.dispatchEvent(new Event('input', { bubbles: true }))
        divRef.current.focus()
        setCursorAt(divRef.current, cursorOffset)
      }

      // Persist: update this block, remove next block.
      await localDataService.updateBlock(item.block.id, mergedContent, null)
      await localDataService.trashBlock(nextInfo.blockId)

      // Transfer next block's children to this block (appended after existing children).
      if (nextChildren.length > 0) {
        const currentExistingChildren = await localDataService.getChildren(item.block.id)
        let lastPos =
          currentExistingChildren[currentExistingChildren.length - 1]?.placement.position ?? null
        for (const child of nextChildren) {
          const newPos = generateKeyBetween(lastPos, null)
          await localDataService.movePlacement(child.placement.id, item.block.id, newPos)
          lastPos = newPos
        }
      }

      historyCtx.push([
        { type: 'content', blockId: item.block.id, before: currentContent, after: mergedContent },
        { type: 'trash', blockId: nextInfo.blockId },
      ])
      bump()
    } finally {
      isProcessing.current = false
    }
  }, [item.block.id, ctx, historyCtx, bump, divRef])

  const handleTab = useCallback(async () => {
    if (isProcessing.current) return
    isProcessing.current = true  // set before early returns so blur can't auto-trash
    try {
      if (selfIndex === 0) return // first sibling — nowhere to indent into
      const prevSibling = siblings[selfIndex - 1]
      if (!prevSibling) return
      const prevChildren = await localDataService.getChildren(prevSibling.block.id)
      const lastPrevChild = prevChildren[prevChildren.length - 1]
      const newPosition = generateKeyBetween(lastPrevChild?.placement.position ?? null, null)
      historyCtx.push([
        {
          type: 'move',
          placementId: item.placement.id,
          oldParentId: parentBlockId,
          oldPos: item.placement.position,
          newParentId: prevSibling.block.id,
          newPos: newPosition,
        },
      ])
      await localDataService.movePlacement(item.placement.id, prevSibling.block.id, newPosition)
      // forcePendingFocus, not requestFocus: the block unmounts from this parent and
      // remounts under prevSibling, so the focusMap entry for this block is stale.
      ctx.forcePendingFocus(item.block.id)
      bump([`children:${parentBlockId}`, `children:${prevSibling.block.id}`])
    } finally {
      // Defer reset: bump() schedules a re-render that unmounts this element and
      // fires blur. The reset must happen AFTER blur so the isProcessing guard in
      // handleBlur fires correctly and doesn't auto-trash the empty block.
      requestAnimationFrame(() => { isProcessing.current = false })
    }
  }, [item.placement.id, item.placement.position, item.block.id, siblings, selfIndex, parentBlockId, ctx, historyCtx, bump])

  const handleShiftTab = useCallback(async () => {
    if (isProcessing.current) return
    isProcessing.current = true  // set before early returns so blur can't auto-trash
    try {
      if (grandparentBlockId === null) return // root level — can't dedent further
      if (parentIsCalendarBlock) return // can't escape a calendar block
      // Find where the current parent sits in the grandparent's children list
      // so we can insert this block immediately after it.
      const grandparentChildren = await localDataService.getChildren(grandparentBlockId)
      const parentIdx = grandparentChildren.findIndex((c) => c.block.id === parentBlockId)
      const parentEntry = grandparentChildren[parentIdx]
      const nextAfterParent = grandparentChildren[parentIdx + 1]
      const newPosition = generateKeyBetween(
        parentEntry?.placement.position ?? null,
        nextAfterParent?.placement.position ?? null,
      )
      historyCtx.push([
        {
          type: 'move',
          placementId: item.placement.id,
          oldParentId: parentBlockId,
          oldPos: item.placement.position,
          newParentId: grandparentBlockId,
          newPos: newPosition,
        },
      ])
      await localDataService.movePlacement(item.placement.id, grandparentBlockId, newPosition)
      // Same reasoning as handleTab: block remounts under new parent.
      ctx.forcePendingFocus(item.block.id)
      bump([`children:${parentBlockId}`, `children:${grandparentBlockId}`])
    } finally {
      // Same deferred reset as handleTab — see comment there.
      requestAnimationFrame(() => { isProcessing.current = false })
    }
  }, [item.placement.id, item.placement.position, item.block.id, grandparentBlockId, parentBlockId, parentIsCalendarBlock, ctx, historyCtx, bump])

  // Keep the ref in sync so handleEnterEmpty always calls the latest handleShiftTab.
  shiftTabRef.current = handleShiftTab

  // A4: Cmd/Ctrl+↑ — move block up one sibling slot, or escape parent if first child.
  const handleMoveUp = useCallback(async () => {
    if (isProcessing.current) return
    isProcessing.current = true
    let crossParent = false
    try {
      if (selfIndex > 0) {
        // Normal case: swap with previous sibling (same parent).
        const target = siblings[selfIndex - 1]
        const before = siblings[selfIndex - 2]
        const newPos = generateKeyBetween(
          before?.placement.position ?? null,
          target?.placement.position ?? null,
        )
        historyCtx.push([
          {
            type: 'move',
            placementId: item.placement.id,
            oldParentId: parentBlockId,
            oldPos: item.placement.position,
            newParentId: parentBlockId,
            newPos,
          },
        ])
        await localDataService.movePlacement(item.placement.id, parentBlockId, newPos)
        ctx.forcePendingFocus(item.block.id)
        bump([`children:${parentBlockId}`])
      } else if (grandparentBlockId !== null && !parentIsCalendarBlock) {
        // At first sibling: escape parent — become sibling just before the parent.
        const grandparentChildren = await localDataService.getChildren(grandparentBlockId)
        const parentIdx = grandparentChildren.findIndex((c) => c.block.id === parentBlockId)
        const parentEntry = grandparentChildren[parentIdx]
        const beforeParent = grandparentChildren[parentIdx - 1]
        const newPos = generateKeyBetween(
          beforeParent?.placement.position ?? null,
          parentEntry?.placement.position ?? null,
        )
        historyCtx.push([
          {
            type: 'move',
            placementId: item.placement.id,
            oldParentId: parentBlockId,
            oldPos: item.placement.position,
            newParentId: grandparentBlockId,
            newPos,
          },
        ])
        await localDataService.movePlacement(item.placement.id, grandparentBlockId, newPos)
        ctx.forcePendingFocus(item.block.id)
        bump([`children:${parentBlockId}`, `children:${grandparentBlockId}`])
        crossParent = true
      }
      // else: root-level first sibling — no-op
    } finally {
      // Cross-parent moves unmount this element and fire blur — defer the reset
      // so the isProcessing guard in handleBlur stays active until after blur.
      // Same-parent swaps don't unmount, so reset synchronously to avoid a
      // window where the stale mounted instance can re-trigger the escape branch.
      if (crossParent) {
        requestAnimationFrame(() => { isProcessing.current = false })
      } else {
        isProcessing.current = false
      }
    }
  }, [selfIndex, siblings, item.placement.id, item.placement.position, item.block.id, parentBlockId, grandparentBlockId, parentIsCalendarBlock, ctx, historyCtx, bump])

  // A4: Cmd/Ctrl+↓ — move block down one sibling slot, or escape parent if last child.
  const handleMoveDown = useCallback(async () => {
    if (isProcessing.current) return
    isProcessing.current = true
    let crossParent = false
    try {
      if (selfIndex < siblings.length - 1) {
        // Normal case: swap with next sibling (same parent).
        const target = siblings[selfIndex + 1]
        const after = siblings[selfIndex + 2]
        const newPos = generateKeyBetween(
          target?.placement.position ?? null,
          after?.placement.position ?? null,
        )
        historyCtx.push([
          {
            type: 'move',
            placementId: item.placement.id,
            oldParentId: parentBlockId,
            oldPos: item.placement.position,
            newParentId: parentBlockId,
            newPos,
          },
        ])
        await localDataService.movePlacement(item.placement.id, parentBlockId, newPos)
        ctx.forcePendingFocus(item.block.id)
        bump([`children:${parentBlockId}`])
      } else if (grandparentBlockId !== null && !parentIsCalendarBlock) {
        // At last sibling: escape parent — become sibling just after the parent.
        const grandparentChildren = await localDataService.getChildren(grandparentBlockId)
        const parentIdx = grandparentChildren.findIndex((c) => c.block.id === parentBlockId)
        const parentEntry = grandparentChildren[parentIdx]
        const afterParent = grandparentChildren[parentIdx + 1]
        const newPos = generateKeyBetween(
          parentEntry?.placement.position ?? null,
          afterParent?.placement.position ?? null,
        )
        historyCtx.push([
          {
            type: 'move',
            placementId: item.placement.id,
            oldParentId: parentBlockId,
            oldPos: item.placement.position,
            newParentId: grandparentBlockId,
            newPos,
          },
        ])
        await localDataService.movePlacement(item.placement.id, grandparentBlockId, newPos)
        ctx.forcePendingFocus(item.block.id)
        bump([`children:${parentBlockId}`, `children:${grandparentBlockId}`])
        crossParent = true
      }
      // else: root-level last sibling — no-op
    } finally {
      // See handleMoveUp for the reasoning behind crossParent vs sync reset.
      if (crossParent) {
        requestAnimationFrame(() => { isProcessing.current = false })
      } else {
        isProcessing.current = false
      }
    }
  }, [selfIndex, siblings, item.placement.id, item.placement.position, item.block.id, parentBlockId, grandparentBlockId, parentIsCalendarBlock, ctx, historyCtx, bump])

  const handleDeleteBlock = useCallback(async () => {
    if (PROTECTED_IDS.has(item.block.id)) return
    if (isProcessing.current) return
    isProcessing.current = true
    try {
      const prevInfo = ctx.getPrevEditorInfo(item.block.id)
      historyCtx.push([{ type: 'trash', blockId: item.block.id }])
      await localDataService.trashBlock(item.block.id)
      bump([`children:${parentBlockId}`])
      if (prevInfo) requestAnimationFrame(() => prevInfo.el.focus())
    } finally {
      isProcessing.current = false
    }
  }, [item.block.id, parentBlockId, ctx, historyCtx, bump])

  const handleBulletMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (clickTimerRef.current) {
        // Second click within 250ms → double-click → hoist
        clearTimeout(clickTimerRef.current)
        clickTimerRef.current = null
        onHoist(item.block.id, ancestorIds)
      } else {
        clickTimerRef.current = setTimeout(() => {
          clickTimerRef.current = null
          if (hasHiddenContent) toggleCollapsed(item.block.id)
        }, 250)
      }
    },
    [hasHiddenContent, item.block.id, ancestorIds, onHoist, toggleCollapsed],
  )

  const { handleKeyDown, handleInput, handleFocus, handleEditorBlur, mentionQuery, insertMention, tagQuery, applyTag } = useBlockEditor({
    blockId: item.block.id,
    initialContent: item.block.content,
    divRef,
    onEnter: handleEnter,
    onEnterEmpty: handleEnterEmpty,
    onShiftEnter: handleShiftEnter,
    onBackspaceEmpty: handleBackspaceEmpty,
    onMergeWithPrev: handleMergeWithPrev,
    onMergeWithNext: handleMergeWithNext,
    onTab: handleTab,
    onShiftTab: handleShiftTab,
    onMoveUp: handleMoveUp,
    onMoveDown: handleMoveDown,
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
        // Let Escape bubble to handleKeyDown which calls closeTag.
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

  // Render inline links on mount (after useBlockEditor's textContent-setting effect).
  useEffect(() => {
    const el = divRef.current
    if (!el || !hasLinks(item.block.content)) return
    el.dataset.rawContent = item.block.content
    el.innerHTML = renderLinksHTML(item.block.content)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Phase C: empty block auto-trash on blur + render inline links.
  const handleBlur = useCallback(async () => {
    handleEditorBlur()
    if (isProcessing.current) return  // guard: don't auto-trash during structural ops
    if (ctx.isBlockMoving(item.block.id)) return  // guard: block is mid-move (context-level, survives remount)
    if (PROTECTED_IDS.has(item.block.id)) return
    if (!tagsLoaded) return  // guard: tags still loading after remount — don't auto-trash
    const el = divRef.current
    const content = el?.textContent ?? ''
    if (content.length === 0 && tags.length === 0) {
      historyCtx.push([{ type: 'trash', blockId: item.block.id }])
      await localDataService.trashBlock(item.block.id)
      bump([`children:${parentBlockId}`])
      return
    }
    // Clone detection: if sole content is a block reference and no children, convert to clone.
    if (!hasChildren) {
      const soleLink = parseSoleLink(content)
      if (soleLink && soleLink.id !== item.block.id) {
        try {
          const libPosition = generateKeyBetween(null, null)
          await localDataService.convertToClone(item.placement.id, soleLink.id, libPosition)
          bump([`children:${parentBlockId}`])
          return
        } catch {
          // Referenced block may not exist or is trashed — skip conversion silently.
        }
      }
    }
    // Swap raw text → rendered HTML so links show as styled spans while unfocused.
    if (el && hasLinks(content)) {
      el.dataset.rawContent = content
      el.innerHTML = renderLinksHTML(content)
    }
  }, [handleEditorBlur, item.block.id, item.placement.id, divRef, historyCtx, bump, tags, tagsLoaded, ctx, hasChildren])

  // MouseDown on a rendered inline-link span → hoist to that block.
  // Must be mousedown (not click) so we can preventDefault before onFocus fires
  // and restores raw text, which would destroy the span before click fires.
  const handleDivMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = (e.target as HTMLElement).closest('.inline-link') as HTMLElement | null
      if (!target) return
      const linkId = target.dataset.linkId
      if (!linkId) return
      e.preventDefault()
      e.stopPropagation()
      // Push just the current hoisted root (ancestorIds[0]) so the breadcrumb
      // trail shows where we navigated from and the user can go back.
      onHoist(linkId, [ancestorIds[0]!])
    },
    [onHoist, ancestorIds],
  )

  // Restore raw text before editor hook snapshots it for history / saving.
  const handleFocusWrapped = useCallback(() => {
    const el = divRef.current
    if (el && el.dataset.rawContent !== undefined) {
      el.textContent = el.dataset.rawContent
      delete el.dataset.rawContent
    }
    handleFocus()
  }, [divRef, handleFocus])

  // Calendar blocks get a simplified, non-editable render.
  if (isCalendarBlock) {
    const displayLabel = calendarLabel ?? item.block.content
    return (
      <div className="outline-item">
        <div className="outline-item-row">
          <span className="outline-item-toggle">
            <span
              className="outline-item-bullet"
              onMouseDown={handleBulletMouseDown}
            >
              {hasHiddenContent && collapsed ? (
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
          <div className="block-editor-input calendar-label">
            {displayLabel}
          </div>
        </div>
        {!collapsed && hasChildren && (
          <div className="outline-item-children">
            {children.map((child, index) => (
              <OutlineItem
                key={child.block.id}
                item={child}
                parentBlockId={item.block.id}
                grandparentBlockId={parentBlockId}
                siblings={children}
                selfIndex={index}
                ancestorIds={[...ancestorIds, item.block.id]}
                onHoist={onHoist}
                calendarMeta={childCalendarMeta}
                parentIsCalendarBlock
              />
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="outline-item">
      <div className="outline-item-row">
        <div className="outline-item-actions">
          <button
            className="outline-item-menu-btn"
            onMouseDown={(e) => { e.preventDefault(); e.stopPropagation() }}
            onClick={(e) => { e.stopPropagation(); setMenuOpen((o) => !o) }}
            aria-label="Block options"
          >
            <svg width="14" height="4" viewBox="0 0 14 4">
              <circle cx="2" cy="2" r="1.5" fill="currentColor"/>
              <circle cx="7" cy="2" r="1.5" fill="currentColor"/>
              <circle cx="12" cy="2" r="1.5" fill="currentColor"/>
            </svg>
          </button>
          {menuOpen && (
            <BlockContextMenu
              onClose={() => setMenuOpen(false)}
              onAddTag={() => { setTagInputOpen(true); setTagInputValue('') }}
              onDelete={handleDeleteBlock}
            />
          )}
        </div>
        <span className="outline-item-toggle">
          <span
            className="outline-item-bullet"
            onMouseDown={handleBulletMouseDown}
          >
            {hasHiddenContent && collapsed ? (
              <svg width="14" height="14" viewBox="0 0 14 14">
                <circle cx="7" cy="7" r="6" fill="none" stroke="currentColor" strokeWidth="1.5"/>
                <circle cx="7" cy="7" r="3" fill="currentColor"/>
              </svg>
            ) : item.placementCount > 1 ? (
              <svg width="10" height="10" viewBox="0 0 10 10">
                <rect x="2" y="2" width="6" height="6" fill="currentColor" transform="rotate(45 5 5)"/>
              </svg>
            ) : (
              <svg width="10" height="10" viewBox="0 0 10 10">
                <circle cx="5" cy="5" r="4" fill="currentColor"/>
              </svg>
            )}
          </span>
        </span>
        <div
          ref={divRef}
          data-block-id={item.block.id}
          className="block-editor-input"
          contentEditable
          suppressContentEditableWarning
          onKeyDown={handleKeyDownWithMention}
          onInput={handleInput}
          onFocus={handleFocusWrapped}
          onBlur={handleBlur}
          onMouseDown={handleDivMouseDown}
        />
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
                >×</button>
              </span>
            ))}
          </div>
        )}
        {tagInputOpen && (
          <input
            ref={tagInputRef}
            className="block-tag-input"
            value={tagInputValue}
            placeholder="tag name…"
            onChange={(e) => setTagInputValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addTag(tagInputValue)
                setTagInputValue('')
                setTagInputOpen(false)
              }
              if (e.key === 'Escape') {
                setTagInputOpen(false)
              }
            }}
            onBlur={() => setTagInputOpen(false)}
          />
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
      {(!collapsed && (hasProperties || hasChildren)) && (
        <div className="outline-item-children">
          {hasProperties && (
            <BlockPropertiesTable
              blockId={item.block.id}
              onHoist={onHoist}
              ancestorIds={[...ancestorIds, item.block.id]}
            />
          )}
          {hasChildren && children.map((child, index) => (
            <OutlineItem
              key={child.block.id}
              item={child}
              parentBlockId={item.block.id}
              grandparentBlockId={parentBlockId}
              siblings={children}
              selfIndex={index}
              ancestorIds={[...ancestorIds, item.block.id]}
              onHoist={onHoist}
              calendarMeta={childCalendarMeta}
            />
          ))}
        </div>
      )}
    </div>
  )
}
