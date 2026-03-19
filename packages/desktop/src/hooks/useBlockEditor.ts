import { useCallback, useEffect, useRef, useState } from 'react'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { useHistoryContext } from '../contexts/HistoryContext.js'
import { localDataService } from '../services/local-data-service.js'
import { setCursorAt } from '../lib/cursor.js'

interface UseBlockEditorProps {
  blockId: string
  initialContent: string
  divRef: React.RefObject<HTMLDivElement | null>
  onEnter: (head: string, tail: string) => void
  // Called when Enter is pressed on an empty block. OutlineItem provides outdent
  // at depth > 0, no-op at root.
  onEnterEmpty: () => void
  // Shift+Enter → create first child.
  onShiftEnter: () => void
  onBackspaceEmpty: () => void
  onMergeWithPrev: (currentContent: string) => void
  onMergeWithNext: () => void
  onTab: () => void
  onShiftTab: () => void
  // Cmd/Ctrl+↑/↓ — move block among siblings.
  onMoveUp: () => void
  onMoveDown: () => void
}

// Measures the character offset of the selection start from the beginning of el.
function getCursorOffset(el: HTMLDivElement): number {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return el.textContent?.length ?? 0
  const range = sel.getRangeAt(0)
  const preRange = document.createRange()
  preRange.selectNodeContents(el)
  preRange.setEnd(range.startContainer, range.startOffset)
  return preRange.toString().length
}

export function useBlockEditor({
  blockId,
  initialContent,
  divRef,
  onEnter,
  onEnterEmpty,
  onShiftEnter,
  onBackspaceEmpty,
  onMergeWithPrev,
  onMergeWithNext,
  onTab,
  onShiftTab,
  onMoveUp,
  onMoveDown,
}: UseBlockEditorProps) {
  const ctx = useOutlinerContext()
  const historyCtx = useHistoryContext()
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Snapshot of content at focus time — used to build the content history entry on blur.
  const focusSnapshot = useRef('')

  // Mention state: non-null while the user is typing an @mention query.
  const [mentionQuery, setMentionQuery] = useState<string | null>(null)
  // Character offset of the `@` that triggered mention mode.
  const mentionAnchorRef = useRef<number>(-1)
  // Synchronous ref so handleKeyDown can check without depending on state.
  const isMentionOpenRef = useRef(false)
  useEffect(() => { isMentionOpenRef.current = mentionQuery !== null }, [mentionQuery])

  // Tag autocomplete state: non-null while the user is typing a #tag query.
  const [tagQuery, setTagQuery] = useState<string | null>(null)
  const tagAnchorRef = useRef<number>(-1)
  const isTagOpenRef = useRef(false)
  useEffect(() => { isTagOpenRef.current = tagQuery !== null }, [tagQuery])

  // Stable ref so keydown handler never needs to be recreated when callbacks change.
  const handlersRef = useRef({
    onEnter,
    onEnterEmpty,
    onShiftEnter,
    onBackspaceEmpty,
    onMergeWithPrev,
    onMergeWithNext,
    onTab,
    onShiftTab,
    onMoveUp,
    onMoveDown,
  })
  useEffect(() => {
    handlersRef.current = {
      onEnter,
      onEnterEmpty,
      onShiftEnter,
      onBackspaceEmpty,
      onMergeWithPrev,
      onMergeWithNext,
      onTab,
      onShiftTab,
      onMoveUp,
      onMoveDown,
    }
  })

  // Set initial content on mount only — content is then owned by the DOM.
  useEffect(() => {
    if (divRef.current) divRef.current.textContent = initialContent
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Register with OutlinerContext so requestFocus / forcePendingFocus work.
  useEffect(() => {
    const focusFn = () => {
      const el = divRef.current
      if (!el) return
      el.focus()
      // Place cursor at end.
      const range = document.createRange()
      const sel = window.getSelection()
      range.selectNodeContents(el)
      range.collapse(false)
      sel?.removeAllRanges()
      sel?.addRange(range)
    }
    ctx.registerBlock(blockId, focusFn)
    return () => ctx.unregisterBlock(blockId)
  }, [blockId, ctx, divRef])

  // Cancel pending save on unmount.
  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [])

  const closeMention = useCallback(() => {
    setMentionQuery(null)
    mentionAnchorRef.current = -1
  }, [])

  const closeTag = useCallback(() => {
    setTagQuery(null)
    tagAnchorRef.current = -1
  }, [])

  // Strips the `#query` text from content, saves, and closes the tag popup.
  // The caller is responsible for calling addTag with the selected tag name.
  const applyTag = useCallback(
    (tag: string) => {
      void tag // tag is used by caller; we only strip the trigger text here
      const el = divRef.current
      if (!el) return
      const text = el.textContent ?? ''
      const anchor = tagAnchorRef.current
      if (anchor === -1) return
      const cursorOffset = getCursorOffset(el)
      const newText = text.slice(0, anchor) + text.slice(cursorOffset)
      el.textContent = newText
      setCursorAt(el, anchor)
      closeTag()
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
      localDataService.updateBlock(blockId, newText, null)
    },
    [blockId, divRef, closeTag],
  )

  const insertMention = useCallback(
    (id: string, label: string) => {
      const el = divRef.current
      if (!el) return
      const text = el.textContent ?? ''
      const anchor = mentionAnchorRef.current
      if (anchor === -1) return
      const cursorOffset = getCursorOffset(el)
      const linkText = `[[id:${id}][${label}]]`
      const newText = text.slice(0, anchor) + linkText + text.slice(cursorOffset)
      el.textContent = newText
      setCursorAt(el, anchor + linkText.length)
      closeMention()
      // Cancel any pending debounced save and write immediately.
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
      localDataService.updateBlock(blockId, newText, null)
    },
    [blockId, divRef, closeMention],
  )

  // Snapshot content when the block gains focus, for the history entry on blur.
  const handleFocus = useCallback(() => {
    focusSnapshot.current = divRef.current?.textContent ?? ''
  }, [divRef])

  // On blur: flush pending save and push a content history entry if content changed.
  const handleEditorBlur = useCallback(() => {
    const el = divRef.current
    if (!el) return
    const content = el.textContent ?? ''
    const before = focusSnapshot.current
    if (saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
      localDataService.updateBlock(blockId, content, null)
    }
    // Only push a history entry for non-empty content that actually changed.
    if (content.length > 0 && content !== before) {
      historyCtx.push([{ type: 'content', blockId, before, after: content }])
    }
  }, [blockId, divRef, historyCtx])

  const handleKeyDown = useCallback(
    async (e: React.KeyboardEvent<HTMLDivElement>) => {
      const el = divRef.current
      if (!el) return

      // Close autocomplete popups on Escape.
      if (e.key === 'Escape' && (isMentionOpenRef.current || isTagOpenRef.current)) {
        e.preventDefault()
        closeMention()
        closeTag()
        return
      }

      // Undo / Redo — intercept before browser's native contenteditable undo.
      if (e.key === 'z' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        if (e.shiftKey) {
          await historyCtx.redo()
        } else {
          await historyCtx.undo()
        }
        return
      }

      if (e.key === 'Enter') {
        e.preventDefault()

        // Shift+Enter → create first child.
        if (e.shiftKey) {
          handlersRef.current.onShiftEnter()
          return
        }

        const content = el.textContent ?? ''

        // Empty block + Enter → outdent (or no-op at root).
        if (content.length === 0) {
          handlersRef.current.onEnterEmpty()
          return
        }

        const offset = getCursorOffset(el)
        const head = content.slice(0, offset)
        const tail = content.slice(offset)

        if (offset === 0) {
          // Enter at position 0 — create sibling above without modifying this block's DOM.
          // OutlineItem.handleEnter detects head==='' && tail===content and handles this.
          handlersRef.current.onEnter(head, tail)
          return
        }

        // Normal split — update DOM immediately so the current block shows `head`.
        el.textContent = head
        handlersRef.current.onEnter(head, tail)
        return
      }

      if (e.key === 'Backspace') {
        const content = el.textContent ?? ''
        if (content.length === 0) {
          e.preventDefault()
          handlersRef.current.onBackspaceEmpty()
          return
        }
        const sel = window.getSelection()
        if (sel?.isCollapsed && getCursorOffset(el) === 0) {
          e.preventDefault()
          handlersRef.current.onMergeWithPrev(content)
          return
        }
        return
      }

      if (e.key === 'Delete') {
        const content = el.textContent ?? ''
        const sel = window.getSelection()
        if (sel?.isCollapsed && getCursorOffset(el) === content.length) {
          e.preventDefault()
          handlersRef.current.onMergeWithNext()
          return
        }
        // Let the browser handle normal forward-delete within the block.
        return
      }

      if (e.key === 'Tab') {
        e.preventDefault()
        // Flush any pending debounced save before the structural move.
        if (saveTimer.current) {
          clearTimeout(saveTimer.current)
          saveTimer.current = null
          await localDataService.updateBlock(blockId, el.textContent ?? '', null)
        }
        if (e.shiftKey) handlersRef.current.onShiftTab()
        else handlersRef.current.onTab()
        return
      }

      // Cmd/Ctrl+↑/↓ — move block among siblings.
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        if (e.key === 'ArrowUp') handlersRef.current.onMoveUp()
        else handlersRef.current.onMoveDown()
        return
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault()
        const col = getCursorOffset(el)
        ctx.focusPrev(col)
        return
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault()
        const col = getCursorOffset(el)
        ctx.focusNext(col)
        return
      }
    },
    [ctx, blockId, divRef, historyCtx, closeMention, closeTag],
  )

  const handleInput = useCallback(() => {
    const el = divRef.current
    if (!el) return
    const text = el.textContent ?? ''

    // Detect @mention / #tag triggers — whichever occurs later (closer to cursor) wins.
    const cursorOffset = getCursorOffset(el)
    const beforeCursor = text.slice(0, cursorOffset)
    const atIdx = beforeCursor.lastIndexOf('@')
    const hashIdx = beforeCursor.lastIndexOf('#')
    if (hashIdx !== -1 && hashIdx > atIdx) {
      setTagQuery(beforeCursor.slice(hashIdx + 1))
      tagAnchorRef.current = hashIdx
      if (isMentionOpenRef.current) closeMention()
    } else if (atIdx !== -1) {
      setMentionQuery(beforeCursor.slice(atIdx + 1))
      mentionAnchorRef.current = atIdx
      if (isTagOpenRef.current) closeTag()
    } else {
      if (isMentionOpenRef.current) closeMention()
      if (isTagOpenRef.current) closeTag()
    }

    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      localDataService.updateBlock(blockId, text, null)
    }, 300)
  }, [blockId, divRef, closeMention, closeTag])

  return { handleKeyDown, handleInput, handleFocus, handleEditorBlur, mentionQuery, insertMention, closeMention, tagQuery, applyTag, closeTag }
}
