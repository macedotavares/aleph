import React, { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { generateKeyBetween, DAYS_BLOCK_ID } from '@aleph/shared'
import { MOTION } from '../lib/motion.js'
import { useChildren } from '../hooks/useChildren.js'
import { useBlock } from '../hooks/useBlock.js'
import { useBlockDecoration } from '../hooks/useBlockDecoration.js'
import { useSearchQuery } from '../hooks/useSearchQuery.js'
import { useSearchResults } from '../hooks/useSearchResults.js'
import { BlockPropertiesSection } from './BlockPropertiesSection.js'
import { SearchSetupPanel } from './SearchSetupPanel.js'
import type { SearchQuery } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService, rawLocalDataService } from '../services/local-data-service.js'
import { useLinkClickHoist } from '../hooks/useLinkClickHoist.js'
import { useAutoRenamePills } from '../hooks/useAutoRenamePills.js'
import { historyStore, recordRemovePropertyValue, recordRemovePlacement, recordDeletePlacementOrTrash, recordReorderPropertyValues, recordMovePlacement, beginTextEdit, flushTextEdit, updateTextEdit } from '../services/history/index.js'
import { CollapseProvider, useCollapseContext } from '../contexts/CollapseContext.js'
import { PortalProvider } from '../contexts/PortalContext.js'
import { ReferencesProvider } from '../contexts/ReferencesContext.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { OutlineItem } from './OutlineItem.js'
import { AddBlockRow } from './AddBlockRow.js'
import { BlockTitleText } from './BlockTitleText.js'
import { BreadcrumbBar } from './BreadcrumbBar.js'
import { ReferencesSection } from './ReferencesSection.js'
import { OutlinerProvider, useOutlinerContext } from '../contexts/OutlinerContext.js'
import { SelectionProvider, useSelectionContext } from '../contexts/SelectionContext.js'
import { useOutlinerDnD } from './outliner/useOutlinerDnD.js'
import { DnDOverlay } from './outliner/DnDOverlay.js'
import { deleteVisibleRange, getCursorOffset, serializeEditorDOM, setCursorAt, setEditorContent } from '../lib/editor-dom.js'
import { useTags } from '../hooks/useTags.js'
import { useSearchTags } from '../hooks/useSearchTags.js'
import { TagAutocomplete } from './AutocompletePopups.js'
import { CalendarDatePicker } from './CalendarDatePicker.js'
import { formatDayLabel, parseDateFromCalendar, type CalendarMeta } from '../lib/calendar.js'
import '../styles/outliner.css'

export type { CalendarMeta }
export { formatDayLabel }

function HoistTitle({
  blockId,
  ancestorIds,
  morphSourceId,
  onHoist,
}: {
  blockId: string
  // Hoist-stack ancestors of this block, root → parent order. Used to
  // compute the block's role for trailing-chip decoration (e.g. a
  // hoisted property def gets the TypeChip + MultiFlag here, matching
  // how it appears as a row in the Properties anchor outline).
  ancestorIds: string[]
  // Placement id (or any per-rendering id) that was the hoist source. The
  // title uses this as its motion layoutId so the morph connects only to
  // the specific row the user hoisted from — not to other clones / cycle
  // renderings of the same block. `null` when no morph is in flight (e.g.
  // initial workspace render, navigation via URL), which means no
  // animation runs.
  morphSourceId: string | null
  onHoist: (id: string, ancestors: string[], fullPath?: string[]) => void
}) {
  const { block } = useBlock(blockId)
  const ref = useRef<HTMLDivElement>(null)
  const { bump } = useDataVersion()

  // Decoration for the hoisted block — surfaces trailing chips (e.g.
  // TypeChip + MultiFlag for a hoisted property def) in the title row,
  // matching how the same block presents as an OutlineItem elsewhere.
  // Synthetic placement: parentId derived from the hoist stack so role
  // detection (property-definition / calendar-day / anchor) matches
  // the canonical placement's behavior.
  const syntheticPlacement = ancestorIds.length > 0
    ? { parentId: ancestorIds[ancestorIds.length - 1] ?? null }
    : { parentId: null }
  const { decoration } = useBlockDecoration({
    block: block ?? { id: blockId, kind: null, content: '' },
    placement: syntheticPlacement,
    ancestorIds,
  })
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const initialized = useRef(false)

  const { tags, addTag, removeTag } = useTags(blockId)
  const { navigateToTag } = useNavigationContext()

  // # tag autocomplete state — non-null while the user is typing a query.
  const [tagQuery, setTagQuery] = useState<string | null>(null)
  const tagAnchorRef = useRef<number>(-1)
  const { tags: tagResults } = useSearchTags(tagQuery)
  const [selectedTagIndex, setSelectedTagIndex] = useState(-1)
  useEffect(() => { setSelectedTagIndex(tagResults.length > 0 ? 0 : -1) }, [tagResults])

  // Paint initial content exactly once, when the block first loads.
  // After that the DOM owns the content — same pattern as useBlockEditor.
  useEffect(() => {
    if (initialized.current) return
    if (!block || !ref.current) return
    setEditorContent(ref.current, block.content)
    initialized.current = true
  }, [block])

  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [])

  useAutoRenamePills(ref)

  const saveContent = useCallback(
    async (content: string) => {
      // Use raw service so the typing autosave doesn't push a history entry
      // per debounce tick — the coalescer pushes one updateBlock command
      // when the typing run flushes (idle / blur / structural / pre-undo).
      await rawLocalDataService.updateBlock(blockId, content, null)
      bump([`block:${blockId}`])
    },
    [blockId, bump],
  )

  const closeTag = useCallback(() => {
    setTagQuery(null)
    tagAnchorRef.current = -1
  }, [])

  const handleInput = useCallback(() => {
    const el = ref.current
    if (!el) return
    // Detect # query at the caret. Visible text is what the user sees and
    // typed (pills resolve to their labels); offsets line up with the
    // editor-dom helpers used to strip the trigger text on apply.
    const visible = el.textContent ?? ''
    const cursor = getCursorOffset(el)
    const hashIdx = visible.slice(0, cursor).lastIndexOf('#')
    if (hashIdx !== -1) {
      setTagQuery(visible.slice(hashIdx + 1, cursor))
      tagAnchorRef.current = hashIdx
    } else if (tagAnchorRef.current !== -1) {
      closeTag()
    }
    const serialized = serializeEditorDOM(el)
    updateTextEdit(blockId, serialized, null)
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      saveContent(serialized)
    }, 300)
  }, [blockId, saveContent, closeTag])

  const handleFocus = useCallback(() => {
    const el = ref.current
    const before = el ? serializeEditorDOM(el) : ''
    beginTextEdit(blockId, before, null)
  }, [blockId])

  const handleBlur = useCallback(() => {
    const el = ref.current
    if (!el) return
    const content = serializeEditorDOM(el)
    if (saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
      void saveContent(content)
    }
    flushTextEdit()
  }, [saveContent])

  const sanitizeTag = (q: string) =>
    q.trim().toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')

  // Strip the `#query` text from the title and persist + apply the tag.
  const applyTagAndAdd = useCallback(async (tag: string) => {
    const el = ref.current
    if (!el) return
    const anchor = tagAnchorRef.current
    if (anchor === -1) return
    deleteVisibleRange(el, anchor, getCursorOffset(el))
    setCursorAt(el, anchor)
    closeTag()
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
    await saveContent(serializeEditorDOM(el))
    await addTag(tag)
  }, [closeTag, saveContent, addTag])

  const createTagFromQuery = useCallback(() => {
    if (tagQuery === null) return
    const tag = sanitizeTag(tagQuery)
    if (!tag) return
    void applyTagAndAdd(tag)
  }, [tagQuery, applyTagAndAdd])

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    // Tag autocomplete navigation takes priority over default key handling.
    if (tagQuery !== null) {
      if (e.key === 'Escape') {
        e.preventDefault()
        closeTag()
        return
      }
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
    // Titles are single-line; Enter must not insert a line break.
    if (e.key === 'Enter') {
      e.preventDefault()
      return
    }
    // Cmd+Z / Cmd+Shift+Z are owned by the global handler in App.tsx —
    // contentEditable native undo is suppressed there via preventDefault in
    // the capture phase.
  }, [tagQuery, tagResults, selectedTagIndex, createTagFromQuery, applyTagAndAdd, closeTag])

  const handleMouseDown = useLinkClickHoist(
    useCallback((id: string, path: string[]) => onHoist(id, [], path), [onHoist]),
  )

  return (
    <motion.div
      className="hoist-title-wrapper"
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: MOTION.base, ease: MOTION.ease }}
    >
      <BlockTitleText
        morphId={morphSourceId}
        className="hoist-title-morph"
      >
        <div
          ref={ref}
          className="hoist-title"
          contentEditable
          suppressContentEditableWarning
          spellCheck={false}
          onKeyDown={handleKeyDown}
          onInput={handleInput}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onMouseDown={handleMouseDown}
          onPaste={(e) => {
            // Titles are single-line. Strip formatting AND collapse newlines
            // so a multi-line clipboard doesn't sneak past the Enter guard
            // above and inject visible \n into the title.
            const text = e.clipboardData.getData('text/plain')
            if (text == null) return
            e.preventDefault()
            document.execCommand('insertText', false, text.replace(/[\r\n]+/g, ' '))
          }}
        />
      </BlockTitleText>
      {decoration.trailingChips.length > 0 && (
        <div className="block-decoration-chips hoist-title-chips">
          {decoration.trailingChips}
        </div>
      )}
      {tags.length > 0 && (
        <div className="hoist-title-tags">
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
      {tagQuery !== null && (
        <TagAutocomplete
          results={tagResults}
          selectedIndex={selectedTagIndex}
          query={tagQuery}
          onSelect={applyTagAndAdd}
          onCreate={createTagFromQuery}
        />
      )}
    </motion.div>
  )
}

interface OutlinerProps {
  rootId: string
  initialHoistId?: string | undefined
  initialHoistStack?: string[] | undefined
  initialPropertyContext?: string | null | undefined
  title?: string | undefined
}

interface OutlinerInnerProps {
  hoistedBlockId: string
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  calendarMeta: CalendarMeta | null
}

function OutlinerInner({ hoistedBlockId, onHoist, calendarMeta }: OutlinerInnerProps) {
  const { block: hoistedBlock } = useBlock(hoistedBlockId)
  const isSearchKind = hoistedBlock?.kind === 'search'
  const { items: storedItems, loading: storedLoading } = useChildren(hoistedBlockId)
  // For search-kind hoisted blocks, swap stored children for the dynamic
  // search results. The hooks always run (stable hook order); we just pick
  // which list to render. `useSearchQuery` is fed the empty string for
  // non-search nodes so it short-circuits.
  const { query: searchQuery } = useSearchQuery(isSearchKind ? hoistedBlockId : '')
  const safeQuery: SearchQuery | null = isSearchKind ? searchQuery : null
  const { items: searchItems } = useSearchResults(hoistedBlockId, safeQuery)
  const items = isSearchKind ? searchItems : storedItems
  const loading = isSearchKind ? false : storedLoading
  const { bump } = useDataVersion()
  const ctx = useOutlinerContext()

  const handleAppendChild = useCallback(async () => {
    const lastPos = items[items.length - 1]?.placement.position ?? null
    const newItem = await localDataService.createBlock(
      '',
      null,
      hoistedBlockId,
      generateKeyBetween(lastPos, null),
    )
    bump([`children:${hoistedBlockId}`])
    ctx.requestFocus(newItem.block.id)
  }, [hoistedBlockId, items, bump, ctx])

  if (loading && items.length === 0) return null

  // Calendar children (years/months/days) are not user-creatable; suppress
  // the affordance so the user can't manufacture stray calendar entries.
  // Search-kind children are computed from the filter, so the "+" doesn't
  // belong there either — adding rows to a search view would write blocks
  // that the next refilter wouldn't recognize.
  const showAddRow = !calendarMeta && !isSearchKind

  return (
    <>
      {items.map((item, index) => (
        <OutlineItem
          key={item.block.id}
          item={item}
          parentBlockId={hoistedBlockId}
          grandparentBlockId={null}
          siblings={items}
          selfIndex={index}
          ancestorIds={[hoistedBlockId]}
          onHoist={onHoist}
          calendarMeta={calendarMeta}
        />
      ))}
      {showAddRow && <AddBlockRow onAdd={handleAppendChild} />}
    </>
  )
}

/** Compute the calendarMeta for the children of the hoisted block. */
function useCalendarContext(rootId: string, hoistStack: string[], hoistedBlockId: string): CalendarMeta | null {
  const isCalendar = rootId === DAYS_BLOCK_ID

  // Determine how deep in the calendar hierarchy we are.
  // hoistStack contains ancestors from root to just before the hoisted block.
  // For calendar: DAYS_BLOCK_ID > year > month > day
  // calendarDepth: number of calendar levels consumed by the hoist.
  //   0 = hoisted to DAYS_BLOCK_ID (children are years)
  //   1 = hoisted to a year (children are months)
  //   2 = hoisted to a month (children are days)
  //   3 = hoisted to a day (children are normal blocks)
  const calendarDepth = isCalendar
    ? (hoistedBlockId === rootId ? 0 : hoistStack.filter(id => id !== rootId).length + 1)
    : -1

  // Fetch blocks needed for context (year and month content).
  // For depth=1 (hoisted to year): need year block content
  // For depth=2 (hoisted to month): need year and month block content
  const yearBlockId = calendarDepth >= 1
    ? (calendarDepth === 1 ? hoistedBlockId : hoistStack.find((_, i) => i > 0 && hoistStack[i - 1] === rootId) ?? hoistStack[1])
    : null
  const monthBlockId = calendarDepth >= 2
    ? (calendarDepth === 2 ? hoistedBlockId : hoistStack[hoistStack.length - 1])
    : null

  const { block: yearBlock } = useBlock(yearBlockId ?? '')
  const { block: monthBlock } = useBlock(monthBlockId ?? '')

  if (!isCalendar) return null
  if (calendarDepth >= 3) return null // hoisted to a day — children are normal blocks

  const meta: CalendarMeta = {}
  if (yearBlock && yearBlockId) {
    meta.year = parseInt(yearBlock.content, 10)
  }
  if (monthBlock && monthBlockId) {
    meta.monthName = monthBlock.content
  }
  return meta
}

interface CalendarTitleProps {
  hoistedBlockId: string
  hoistStack: string[]
  rootId: string
  onNavigateToDate?: (path: { dayId: string; monthId: string; yearId: string }) => void
}

/** Format the calendar title for the hoisted block. */
function CalendarTitle({ hoistedBlockId, hoistStack, rootId, onNavigateToDate }: CalendarTitleProps) {
  const { block: hoistedBlock } = useBlock(hoistedBlockId)
  // Determine depth in calendar hierarchy
  const calendarDepth = hoistedBlockId === rootId ? 0 : hoistStack.filter(id => id !== rootId).length + 1

  // Fetch year and month blocks from hoistStack for day title formatting
  const yearBlockId = calendarDepth >= 2 ? hoistStack[1] : null
  const monthBlockId = calendarDepth >= 3 ? hoistStack[2] : null
  const { block: yearBlock } = useBlock(yearBlockId ?? '')
  const { block: monthBlock } = useBlock(monthBlockId ?? '')

  const isDay = calendarDepth === 3
  const currentDate = isDay && hoistedBlock ? parseDateFromCalendar(
    yearBlock ? parseInt(yearBlock.content, 10) : new Date().getFullYear(),
    monthBlock?.content ?? '',
    parseInt(hoistedBlock.content, 10),
  ) : null

  const navigateByOffset = useCallback(async (offsetDays: number) => {
    if (!currentDate || !onNavigateToDate) return
    const target = new Date(currentDate)
    target.setDate(target.getDate() + offsetDays)
    const path = await localDataService.getOrCreateDate(
      target.getFullYear(),
      target.getMonth() + 1,
      target.getDate(),
    )
    onNavigateToDate(path)
  }, [currentDate, onNavigateToDate])

  const navigateToToday = useCallback(async () => {
    if (!onNavigateToDate) return
    const path = await localDataService.getOrCreateToday()
    onNavigateToDate(path)
  }, [onNavigateToDate])

  const navigateToDate = useCallback(async (year: number, month: number, day: number) => {
    if (!onNavigateToDate) return
    const path = await localDataService.getOrCreateDate(year, month, day)
    onNavigateToDate(path)
  }, [onNavigateToDate])

  // Anchor + open-state for the date-picker popover. We capture the button's
  // bounding rect at click-time so the picker can position itself relative
  // to it without taking a ref through to the popover.
  const [pickerAnchor, setPickerAnchor] = useState<DOMRect | null>(null)
  const pickerButtonRef = useRef<HTMLButtonElement>(null)
  const handleTogglePicker = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    // Read the rect now — React nulls `currentTarget` once the handler
    // returns, and the functional updater below may run after that.
    const rect = e.currentTarget.getBoundingClientRect()
    setPickerAnchor((prev) => (prev ? null : rect))
  }, [])
  const closePicker = useCallback(() => setPickerAnchor(null), [])

  // Depth 0 (calendar root) needs no hoistedBlock — title is a constant.
  if (calendarDepth !== 0 && !hoistedBlock) return null

  const now = new Date()
  const isViewingToday = calendarDepth === 3
    && !!currentDate
    && currentDate.getFullYear() === now.getFullYear()
    && currentDate.getMonth() === now.getMonth()
    && currentDate.getDate() === now.getDate()

  let titleText: string
  if (calendarDepth === 0) {
    titleText = 'Calendar'
  } else if (calendarDepth === 1) {
    titleText = hoistedBlock!.content
  } else if (calendarDepth === 2) {
    const year = yearBlock?.content ?? ''
    titleText = `${hoistedBlock!.content} ${year}`
  } else if (calendarDepth === 3) {
    const year = yearBlock ? parseInt(yearBlock.content, 10) : new Date().getFullYear()
    const monthName = monthBlock?.content ?? ''
    const dayNum = parseInt(hoistedBlock!.content, 10)
    const formatted = formatDayLabel(dayNum, monthName, year)
    titleText = isViewingToday ? `Today, ${formatted}` : formatted
  } else {
    titleText = 'Calendar'
  }

  // Show navigation at every calendar level. Day view gets prev/next day
  // around the Today button; higher levels (root/year/month) just get Today.
  const showNav = onNavigateToDate && calendarDepth >= 0 && calendarDepth <= 3

  return (
    <div>
      <div className="section-title">{titleText}</div>
      {showNav && (
        <div className="calendar-nav">
          {isDay && (
            <button className="calendar-nav-btn" onClick={() => navigateByOffset(-1)}>Previous day</button>
          )}
          <button
            className="calendar-nav-btn calendar-nav-today"
            onClick={navigateToToday}
            disabled={isViewingToday}
          >
            Today
          </button>
          {isDay && (
            <button className="calendar-nav-btn" onClick={() => navigateByOffset(1)}>Next day</button>
          )}
          <button
            ref={pickerButtonRef}
            className="calendar-nav-btn calendar-nav-pick"
            onClick={handleTogglePicker}
            aria-label="Pick a date"
            title="Pick a date"
          >
            <span className="material-symbols-rounded">calendar_today</span>
          </button>
        </div>
      )}
      {pickerAnchor && (
        <CalendarDatePicker
          anchorRect={pickerAnchor}
          selected={currentDate}
          onPick={(y, m, d) => {
            closePicker()
            void navigateToDate(y, m, d)
          }}
          onClose={closePicker}
          triggerRef={pickerButtonRef}
        />
      )}
    </div>
  )
}

// Marquee (rectangle) selection. Mousedown on outliner whitespace starts a
// drag; rows whose bounding box intersects the rectangle become selected.
// Mousedown on a contentEditable / button / link / pill is left alone so
// native text-selection and clicks still work — and clears any prior marquee
// selection so the visual state matches the user's intent.
interface MarqueeRect { x: number; y: number; w: number; h: number }

interface MarqueeState {
  rect: MarqueeRect | null
  active: boolean
}

export function useMarqueeSelection(containerRef: React.RefObject<HTMLDivElement>): MarqueeState {
  const [rect, setRect] = useState<MarqueeRect | null>(null)
  const [active, setActive] = useState(false)
  const { setSelectedIds, clear } = useSelectionContext()

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let dragStart: { x: number; y: number } | null = null
    let dragging = false
    // When mousedown lands inside a contenteditable, we let native text
    // selection run as long as the cursor stays within that editor — this
    // preserves "drag to select text within a block". The moment the cursor
    // leaves that editor, we promote the gesture to a marquee so the user
    // can extend selection across multiple blocks.
    let originEditor: HTMLElement | null = null
    let inMarqueeMode = false
    const THRESHOLD = 4

    function isClickableTarget(target: EventTarget | null): boolean {
      if (!(target instanceof HTMLElement)) return false
      // [draggable="true"] is here so native HTML5 DnD on any handle
      // takes priority over starting a marquee — without it, the
      // marquee's preventDefault on mousedown cancels the drag init.
      return !!target.closest(
        'button, a, input, textarea, select, label, [role="button"], [draggable="true"], .inline-link, .block-tag, .outline-item-bullet'
      )
    }

    function promoteToMarquee() {
      inMarqueeMode = true
      setActive(true)
      // Wipe whatever text the native selection grabbed before we took over.
      document.getSelection()?.removeAllRanges()
    }

    function handleMouseDown(e: MouseEvent) {
      if (e.button !== 0) return
      if (!(e.target instanceof HTMLElement)) return
      // Sidebar clicks are owned by sidebar handlers — never start a marquee
      // from there.
      if (e.target.closest('.sidebar')) return
      if (isClickableTarget(e.target)) {
        // Buttons / links / pills handle themselves. Drop any prior marquee
        // selection so the click feels clean.
        clear()
        return
      }
      dragStart = { x: e.clientX, y: e.clientY }
      dragging = false
      inMarqueeMode = false
      originEditor = e.target.closest('[contenteditable="true"]') as HTMLElement | null

      if (originEditor) {
        // Started on text. Let the browser run text selection inside this
        // editor. We'll promote to marquee in handleMouseMove if the cursor
        // exits the editor.
        clear()
      } else {
        // Started on whitespace. Start the marquee right away.
        promoteToMarquee()
        e.preventDefault()
      }
      window.addEventListener('mousemove', handleMouseMove)
      window.addEventListener('mouseup', handleMouseUp)
    }

    function handleMouseMove(e: MouseEvent) {
      if (!dragStart) return

      // If we started inside a text editor, decide whether the gesture has
      // become a multi-block drag yet. Once the cursor leaves the origin
      // editor, switch to marquee — the shield mounts on the next render
      // and everything from here on out is the same as a whitespace drag.
      if (!inMarqueeMode) {
        if (originEditor) {
          const under = document.elementFromPoint(e.clientX, e.clientY)
          if (under && originEditor.contains(under)) {
            // Still inside the origin editor — native text selection owns
            // this gesture.
            return
          }
          promoteToMarquee()
        } else {
          // Whitespace gesture — already in marquee mode (set on mousedown).
        }
      }

      const dx = e.clientX - dragStart.x
      const dy = e.clientY - dragStart.y

      if (!dragging) {
        if (Math.hypot(dx, dy) < THRESHOLD) return
        dragging = true
        document.getSelection()?.removeAllRanges()
      }
      e.preventDefault()

      const x = Math.min(e.clientX, dragStart.x)
      const y = Math.min(e.clientY, dragStart.y)
      const w = Math.abs(dx)
      const h = Math.abs(dy)
      setRect({ x, y, w, h })

      const rows = container!.querySelectorAll<HTMLElement>('.outline-item-row[data-row-key]')
      const right = x + w
      const bottom = y + h
      const hits = new Set<string>()
      rows.forEach((row) => {
        const r = row.getBoundingClientRect()
        if (r.right >= x && r.left <= right && r.bottom >= y && r.top <= bottom) {
          const key = row.dataset.rowKey
          if (key) hits.add(key)
        }
      })
      setSelectedIds(hits)
    }

    function handleMouseUp() {
      const wasDragging = dragging
      const wasMarquee = inMarqueeMode
      dragStart = null
      dragging = false
      inMarqueeMode = false
      originEditor = null
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
      if (!wasMarquee) {
        // Gesture stayed inside an editor (or was a plain click on text).
        // Native text selection / focus already happened — leave it alone.
        return
      }
      setRect(null)
      setActive(false)
      if (!wasDragging) {
        // Marquee was armed but the user never crossed the threshold — treat
        // as a plain click on whitespace and clear any prior selection.
        clear()
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') clear()
    }

    // Listen at the document level — drags often start in the empty area to
    // the right of the .outliner column (inside .app-main), and a listener
    // scoped to .outliner would never see those mousedowns.
    document.addEventListener('mousedown', handleMouseDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [containerRef, setSelectedIds, clear])

  return { rect, active }
}

// Keyboard actions on the active marquee selection. Backspace/Delete trash
// every selected block; Cmd/Ctrl+ArrowUp/Down shift the selected placements
// up/down within their parent (each one gets the existing single-block move
// applied, processed in DOM order so a contiguous group migrates as a unit).
export function useSelectionActions(containerRef: React.RefObject<HTMLDivElement>) {
  const { selectedIds, clear } = useSelectionContext()
  const { bump } = useDataVersion()
  const outlinerCtx = useOutlinerContext()
  // Avoid reattaching the keydown listener on every selection change.
  const selectedIdsRef = useRef(selectedIds)
  selectedIdsRef.current = selectedIds
  const outlinerCtxRef = useRef(outlinerCtx)
  outlinerCtxRef.current = outlinerCtx

  useEffect(() => {
    async function deleteSelected() {
      const keys = selectedIdsRef.current
      if (keys.size === 0) return
      const container = containerRef.current
      if (!container) return
      // Resolve each selected row-key to the action it implies:
      // - value rows  → removePropertyValue (trashing the underlying orphan
      //   leaves the value visible on next reload)
      // - clone rows (placementCount > 1) → removePlacement (detach just
      //   this rendering, leave the block and other placements intact)
      // - last-placement rows → recordDeletePlacementOrTrash, which trashes
      //   the block only when nothing else references it; otherwise just
      //   removes the placement and the block survives as a private orphan
      //   (e.g. still bound as a property value on another block).
      const valueIds: string[] = []
      const placementIdsToDetach: string[] = []
      const lastPlacementIds: string[] = []
      const rows = container.querySelectorAll<HTMLElement>('.outline-item-row[data-row-key]')
      rows.forEach((row) => {
        const key = row.dataset.rowKey
        if (!key || !keys.has(key)) return
        const valueId = row.dataset.propertyValueId
        if (valueId) {
          valueIds.push(valueId)
          return
        }
        const blockId = row.dataset.rowBlockId
        const placementId = row.dataset.placementId
        const count = Number(row.dataset.placementCount ?? '1')
        if (count > 1 && placementId) {
          placementIdsToDetach.push(placementId)
        } else if (placementId && blockId) {
          lastPlacementIds.push(placementId)
        }
      })
      // Wrap in blur-suppression so handleBlur on momentarily-blurred editors
      // doesn't auto-trash empty blocks or convert sole-link blocks to clones
      // (which would multiply placements per action). One history batch so
      // the whole multi-row delete reverses in a single Cmd+Z.
      await outlinerCtxRef.current.runWithBlurSuppressed(async () => {
        await historyStore.batch('selection-delete', async () => {
          // Capture pre-state for value rows and clone placements before we
          // delete them — the recorded service can't read these on its own.
          for (const valueId of valueIds) {
            const meta = readValuePreState(container, valueId)
            if (meta) {
              await recordRemovePropertyValue(valueId, meta.propertyId, meta.value, meta.refBlockId)
            } else {
              await rawLocalDataService.removePropertyValue(valueId)
            }
          }
          for (const placementId of placementIdsToDetach) {
            const meta = readPlacementPreState(container, placementId)
            if (meta) {
              await recordRemovePlacement(placementId, meta.blockId, meta.parentId, meta.position)
            } else {
              await rawLocalDataService.removePlacement(placementId)
            }
          }
          for (const placementId of lastPlacementIds) {
            const meta = readPlacementPreState(container, placementId)
            if (meta) {
              await recordDeletePlacementOrTrash(placementId, meta.blockId, meta.parentId, meta.position)
            } else {
              await rawLocalDataService.removePlacement(placementId)
            }
          }
        }, null)
        bump()
        clear()
      })
    }

    async function moveSelected(direction: 'up' | 'down') {
      const container = containerRef.current
      if (!container) return
      const ids = selectedIdsRef.current
      if (ids.size === 0) return

      // DOM order matches visual order; for "up" we process top-to-bottom so
      // a group of contiguous selected siblings migrates upward as a unit.
      // For "down" we reverse so the group migrates downward as a unit.
      const rows = Array.from(
        container.querySelectorAll<HTMLElement>('.outline-item-row[data-row-key]'),
      )
      let selectedRows = rows.filter((r) => {
        const key = r.dataset.rowKey
        return !!key && ids.has(key)
      })
      if (direction === 'down') selectedRows = selectedRows.reverse()

      await outlinerCtxRef.current.runWithBlurSuppressed(async () => {
        await historyStore.batch('selection-move', async () => {
          // Property-value rows reorder via reorderPropertyValues, not
          // movePlacement — they're not in the placements table. Group
          // selected value rows by property, compute the new order in one
          // shot per property, dispatch a single reorder call. The shift
          // rule mirrors the placement loop: each contiguous run of
          // selected siblings migrates by one slot in the chosen direction.
          const valueSelectionByProperty = new Map<string, Set<string>>()
          for (const row of selectedRows) {
            const valueId = row.dataset.propertyValueId
            const propertyId = row.dataset.propertyId
            if (!valueId || !propertyId) continue
            let set = valueSelectionByProperty.get(propertyId)
            if (!set) {
              set = new Set<string>()
              valueSelectionByProperty.set(propertyId, set)
            }
            set.add(valueId)
          }
          for (const [propertyId, selectedSet] of valueSelectionByProperty) {
            const propertyRows = Array.from(
              container.querySelectorAll<HTMLElement>(
                `.outline-item-row[data-property-id="${CSS.escape(propertyId)}"]`,
              ),
            )
            const ordered = propertyRows
              .map((r) => r.dataset.propertyValueId)
              .filter((v): v is string => !!v)
            if (ordered.length < 2) continue
            const before = [...ordered]
            // Single-pass swap: every selected row whose neighbor in the
            // direction is unselected swaps with that neighbor.
            if (direction === 'up') {
              for (let i = 1; i < ordered.length; i++) {
                if (selectedSet.has(ordered[i]!) && !selectedSet.has(ordered[i - 1]!)) {
                  ;[ordered[i - 1], ordered[i]] = [ordered[i]!, ordered[i - 1]!]
                }
              }
            } else {
              for (let i = ordered.length - 2; i >= 0; i--) {
                if (selectedSet.has(ordered[i]!) && !selectedSet.has(ordered[i + 1]!)) {
                  ;[ordered[i], ordered[i + 1]] = [ordered[i + 1]!, ordered[i]!]
                }
              }
            }
            await recordReorderPropertyValues(propertyId, before, ordered)
          }

          for (const row of selectedRows) {
            const placementId = row.dataset.placementId
            const parentBlockId = row.dataset.parentBlockId
            if (!placementId || !parentBlockId) continue

            const siblings = await localDataService.getChildren(parentBlockId)
            const idx = siblings.findIndex((s) => s.placement.id === placementId)
            if (idx === -1) continue

            let newPos: string
            const oldPos = siblings[idx]!.placement.position
            if (direction === 'up') {
              if (idx === 0) continue
              const prev = siblings[idx - 1]!
              const beforePrev = siblings[idx - 2]
              newPos = generateKeyBetween(beforePrev?.placement.position ?? null, prev.placement.position)
            } else {
              if (idx === siblings.length - 1) continue
              const next = siblings[idx + 1]!
              const afterNext = siblings[idx + 2]
              newPos = generateKeyBetween(next.placement.position, afterNext?.placement.position ?? null)
            }

            await recordMovePlacement(placementId, parentBlockId, oldPos, parentBlockId, newPos)
          }
        })
        bump()
      })
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (selectedIdsRef.current.size === 0) return
      // Real form fields keep their keys (tag input, property values). A
      // contentEditable left over from the marquee origin does NOT bail —
      // when there's an active selection the marquee owns the keyboard.
      const active = document.activeElement as HTMLElement | null
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
        return
      }

      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault()
        e.stopPropagation()
        void deleteSelected()
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'ArrowUp') {
        e.preventDefault()
        e.stopPropagation()
        void moveSelected('up')
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'ArrowDown') {
        e.preventDefault()
        e.stopPropagation()
        void moveSelected('down')
      }
    }

    // Capture phase: run before React's synthetic-event dispatch so we can
    // stopPropagation and prevent OutlineItem's per-block onKeyDown from
    // also moving/deleting (which is what was leaking through and only
    // affecting the most recently focused row).
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [containerRef, clear, bump])
}

// Read pre-state for a value row from the DOM. The selection delete path needs
// to know each value's propertyId / value text / refBlockId so the inverse can
// re-add it; we don't have a getValueById API.
function readValuePreState(
  container: HTMLElement,
  valueId: string,
): { propertyId: string; value: string; refBlockId: string | null } | null {
  const row = container.querySelector<HTMLElement>(
    `.outline-item-row[data-property-value-id="${CSS.escape(valueId)}"]`,
  )
  if (!row) return null
  const propertyId = row.dataset.propertyId ?? null
  if (!propertyId) return null
  const refBlockId = row.dataset.rowBlockId ?? null
  const editor = row.querySelector<HTMLElement>('.block-editor-input')
  const value = editor?.textContent ?? ''
  return { propertyId, value, refBlockId }
}

function readPlacementPreState(
  container: HTMLElement,
  placementId: string,
): { blockId: string; parentId: string | null; position: string } | null {
  const row = container.querySelector<HTMLElement>(
    `.outline-item-row[data-placement-id="${CSS.escape(placementId)}"]`,
  )
  if (!row) return null
  const blockId = row.dataset.rowBlockId
  const parentId = row.dataset.parentBlockId ?? null
  // Position isn't surfaced via dataset; fetch lazily through siblings.
  // Best-effort: leave empty string and rely on undo-replay calling
  // `createPlacement` with whatever position we captured. Without a real
  // position, undo will fall through to creating at end of parent — accept
  // this for v1.
  return { blockId: blockId ?? '', parentId, position: '' }
}

// Keyboard shortcuts for the outliner. All operate on currently-rendered
// rows in the active outliner container.
//   Cmd/Ctrl+↓             → expand the focused row
//   Cmd/Ctrl+↑             → collapse the focused row
//   Cmd/Ctrl+→             → progressive expand: open every row at the
//                            deepest currently-rendered level so its
//                            children become visible
//   Cmd/Ctrl+←             → progressive collapse: close every row whose
//                            direct children are visible at the deepest
//                            such level — the visible "horizon" moves up
//                            one level
//   Cmd/Ctrl+.             → hoist into the focused row
//   Cmd/Ctrl+Shift+.       → unhoist (one level up the breadcrumb stack)
function useOutlinerShortcuts(
  containerRef: React.RefObject<HTMLDivElement>,
  onHoistFocused: (blockId: string) => void,
  onUnhoist: () => void,
) {
  const { setManyCollapsed } = useCollapseContext()
  const ctxRef = useRef({ setManyCollapsed, onHoistFocused, onUnhoist })
  ctxRef.current = { setManyCollapsed, onHoistFocused, onUnhoist }

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    function rowsInContainer(): HTMLElement[] {
      return Array.from(
        container!.querySelectorAll<HTMLElement>('.outline-item-row[data-placement-id]'),
      )
    }

    function depthOfRow(row: HTMLElement): number {
      // Walk up to the outliner root, counting the .outline-item-children
      // wrappers. That count equals the row's nesting depth (0 = top level).
      let d = 0
      let n: Element | null = row.parentElement
      while (n && n !== container) {
        if (n.classList.contains('outline-item-children')) d++
        n = n.parentElement
      }
      return d
    }

    function rowHasVisibleChildren(row: HTMLElement): boolean {
      // The OutlineItem renders <.outline-item-row> followed by an
      // <.outline-item-children> sibling when the row is expanded AND has
      // children. We can't tell a leaf from a collapsed-with-children row
      // from the DOM, but we can tell expanded-with-children unambiguously.
      const item = row.parentElement
      if (!item) return false
      return !!item.querySelector(':scope > .outline-item-children')
    }

    function focusedRow(): HTMLElement | null {
      const active = document.activeElement as Element | null
      if (!active || !container!.contains(active)) return null
      return active.closest<HTMLElement>('.outline-item-row[data-placement-id]')
    }

    // When the user invokes a row-targeted shortcut with nothing focused
    // (focus on body or just outside the container), fall back to the
    // topmost row so the shortcut still has a sensible target instead of
    // silently no-op-ing.
    function ensureFocusedRow(): HTMLElement | null {
      const existing = focusedRow()
      if (existing) return existing
      const rows = rowsInContainer()
      const top = rows[0]
      if (!top) return null
      const editor = top.querySelector<HTMLElement>('.block-editor-input')
      if (editor) editor.focus()
      return top
    }

    function setFocusedCollapsed(collapsed: boolean) {
      const row = ensureFocusedRow()
      if (!row) return
      const key = row.dataset.placementId
      if (!key) return
      ctxRef.current.setManyCollapsed([{ key, collapsed }])
    }

    function progressive(direction: 'expand' | 'collapse') {
      const rows = rowsInContainer()
      if (rows.length === 0) return
      const depths = rows.map(r => depthOfRow(r))
      // Compute the depth from rows currently in the user's viewport, not
      // every rendered row — an out-of-view collapsed branch deeper in the
      // document would otherwise pull maxDepth past what the user can see,
      // making the action a visual no-op (it expands rows the user can't
      // observe and skips the visible ones). Falls back to the full set
      // when nothing is in view (rare — empty container or rows clipped).
      const viewport = (() => {
        const main = document.querySelector<HTMLElement>('.app-main')
        if (!main) return { top: 0, bottom: window.innerHeight }
        const r = main.getBoundingClientRect()
        return { top: r.top, bottom: r.bottom }
      })()
      const visibleDepths = rows
        .filter(row => {
          const r = row.getBoundingClientRect()
          return r.bottom > viewport.top && r.top < viewport.bottom
        })
        .map(r => depthOfRow(r))
      const maxDepth = Math.max(...(visibleDepths.length > 0 ? visibleDepths : depths))
      if (direction === 'expand') {
        // Open every row at the deepest currently-rendered level. Their
        // children — depth+1 — become visible. Setting collapsed=false on
        // a leaf is a no-op for visibility; the set entry sits harmlessly.
        const updates: Array<{ key: string; collapsed: boolean }> = []
        rows.forEach((row, i) => {
          if (depths[i] !== maxDepth) return
          const key = row.dataset.placementId
          if (!key) return
          updates.push({ key, collapsed: false })
        })
        if (updates.length > 0) ctxRef.current.setManyCollapsed(updates)
      } else {
        // Close every row whose direct children are currently visible at
        // the deepest such depth — the horizon moves up one level. Walk
        // from the deepest rendered depth toward 0 looking for the first
        // depth that has any expanded-with-children rows.
        let targetDepth = -1
        for (let d = maxDepth; d >= 0; d--) {
          const someExpanded = rows.some(
            (row, i) => depths[i] === d && rowHasVisibleChildren(row),
          )
          if (someExpanded) { targetDepth = d; break }
        }
        if (targetDepth < 0) return
        const updates: Array<{ key: string; collapsed: boolean }> = []
        rows.forEach((row, i) => {
          if (depths[i] !== targetDepth) return
          if (!rowHasVisibleChildren(row)) return
          const key = row.dataset.placementId
          if (!key) return
          updates.push({ key, collapsed: true })
        })
        if (updates.length === 0) return

        // Capture an ancestor placement-id chain of the currently focused
        // editor BEFORE the collapse. If the focused row gets hidden by
        // the rerender, we'll walk this chain after the next frame and
        // refocus the closest still-rendered ancestor — otherwise the
        // user is left with no focus and no way to keep navigating via
        // keyboard.
        const focusedEditor = (() => {
          const a = document.activeElement
          if (!(a instanceof HTMLElement)) return null
          if (!container!.contains(a)) return null
          return a.closest<HTMLElement>('.block-editor-input') ?? null
        })()
        const ancestorChain: string[] = []
        if (focusedEditor) {
          let n: Element | null = focusedEditor
          while (n && n !== container) {
            if (n instanceof HTMLElement
              && n.classList.contains('outline-item-row')
              && n.dataset.placementId) {
              ancestorChain.push(n.dataset.placementId)
            }
            n = n.parentElement
          }
        }

        ctxRef.current.setManyCollapsed(updates)

        if (focusedEditor && ancestorChain.length > 0) {
          requestAnimationFrame(() => {
            if (focusedEditor.isConnected) return
            // ancestorChain[0] is the focused row itself — already gone.
            // Walk outward to find the deepest still-rendered ancestor.
            for (let i = 1; i < ancestorChain.length; i++) {
              const id = ancestorChain[i]!
              const row = container!.querySelector<HTMLElement>(
                `.outline-item-row[data-placement-id="${CSS.escape(id)}"]`,
              )
              if (!row) continue
              const editor = row.querySelector<HTMLElement>('.block-editor-input')
              if (editor) {
                editor.focus()
                return
              }
            }
          })
        }
      }
    }

    function hoistFocused() {
      const row = ensureFocusedRow()
      if (!row) return
      const blockId = row.dataset.rowBlockId
      if (!blockId) return
      ctxRef.current.onHoistFocused(blockId)
    }

    function onKeyDown(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey)) return
      // Don't steal the keystroke if focus moved to a dialog, popover,
      // sidebar, etc. We allow body as a fallback so the user doesn't have
      // to be focused on a row for global gestures (toggle-all, hoist-up).
      const active = document.activeElement as Element | null
      if (active && !container!.contains(active) && active !== document.body) return

      if (e.key === '.') {
        e.preventDefault()
        if (e.shiftKey) ctxRef.current.onUnhoist()
        else hoistFocused()
        return
      }

      // Arrow shortcuts skip when alt/shift is pressed so they don't
      // collide with Cmd+Shift+↑/↓ (move block) or future bindings.
      if (e.shiftKey || e.altKey) return

      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setFocusedCollapsed(false)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setFocusedCollapsed(true)
        return
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        progressive('expand')
        return
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        progressive('collapse')
        return
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [containerRef])
}

interface OutlinerCanvasProps {
  containerRef: React.RefObject<HTMLDivElement>
  hoistedBlockId: string
  onHoistFocused: (blockId: string) => void
  onUnhoist: () => void
  children: React.ReactNode
}

function OutlinerCanvas({ containerRef, hoistedBlockId, onHoistFocused, onUnhoist, children }: OutlinerCanvasProps) {
  const { clear } = useSelectionContext()
  const { rect, active } = useMarqueeSelection(containerRef)
  useSelectionActions(containerRef)
  useOutlinerShortcuts(containerRef, onHoistFocused, onUnhoist)
  const dndOverlay = useOutlinerDnD({ containerRef, hoistedBlockId })

  // A new hoist target makes the previous selection meaningless — those rows
  // are gone from view. Clear so stale entries can't linger across navigation.
  useEffect(() => { clear() }, [hoistedBlockId, clear])

  return (
    <div ref={containerRef} className="outliner">
      {children}
      {/* Transparent full-viewport shield. While active, it sits above all
          content and catches every mousemove, so contentEditable rows never
          see the cursor and WKWebView's selection algorithm has no anchor
          to work with. Window-level mousemove/mouseup still fire because
          events bubble from the shield up to window. */}
      {active && <div className="outliner-marquee-shield" />}
      {rect && (
        <div
          className="outliner-marquee"
          style={{
            left: rect.x,
            top: rect.y,
            width: rect.w,
            height: rect.h,
          }}
        />
      )}
      <DnDOverlay state={dndOverlay} />
    </div>
  )
}

function OutlinerWithHoisting({ rootId, initialHoistId, initialHoistStack, initialPropertyContext, title }: OutlinerProps) {
  const { view, navigateToBlock } = useNavigationContext()
  const { setChildrenOverride } = useDataVersion()
  const [hoistedBlockId, setHoistedBlockId] = useState<string>(initialHoistId ?? rootId)
  const [hoistStack, setHoistStack] = useState<string[]>(
    initialHoistStack ?? (initialHoistId && initialHoistId !== rootId ? [rootId] : [])
  )
  // Property-field suffix shown after the breadcrumbs when the hoisted
  // block has no placement of its own. Cleared whenever a regular hoist
  // happens or the user clicks a breadcrumb.
  const [propertyContext, setPropertyContext] = useState<string | null>(
    initialPropertyContext ?? null,
  )
  // The placement.id of the row the current hoist originated from. Used
  // as motion's layoutId on the title so the morph connects to that
  // specific row only — not to other clones of the same block. `null`
  // outside of an active hoist transition; the title renders without a
  // layoutId, so no animation runs and stale captures from earlier
  // sessions can't interfere with subsequent expand/collapse renders.
  const [morphSourceId, setMorphSourceId] = useState<string | null>(null)
  // Clear `morphSourceId` after the morph window so a later expand /
  // collapse doesn't accidentally re-use a stale layoutId. Tied to
  // `hoistedBlockId` so it resets per navigation.
  useEffect(() => {
    if (morphSourceId === null) return
    const t = window.setTimeout(() => setMorphSourceId(null), 600)
    return () => window.clearTimeout(t)
  }, [morphSourceId, hoistedBlockId])

  const isCalendar = rootId === DAYS_BLOCK_ID
  const calendarMeta = useCalendarContext(rootId, hoistStack, hoistedBlockId)
  // Whether the hoisted block is a search node — drives the swap of the
  // "block properties" sidebar pane for the search setup panel and the
  // child-list source (computed results vs. stored children, handled
  // inside OutlinerInner).
  const { block: hoistedBlock } = useBlock(hoistedBlockId)
  const isSearchKindHoisted = hoistedBlock?.kind === 'search'

  const hoistedRef = useRef(hoistedBlockId)
  hoistedRef.current = hoistedBlockId
  const hoistStackRef = useRef(hoistStack)
  hoistStackRef.current = hoistStack

  // Sync internal hoist state from the navigation view so browser-style
  // back/forward updates the outliner. The outliner key is stable per rootId,
  // so it isn't remounted on in-section hoist changes.
  useEffect(() => {
    if (view.type === 'block' && view.rootId === rootId) {
      if (view.blockId !== hoistedRef.current) {
        setHoistedBlockId(view.blockId)
        setHoistStack(view.hoistStack)
        setPropertyContext(view.propertyContext ?? null)
      }
    } else if (view.type === 'section') {
      const resetId = initialHoistId ?? rootId
      if (resetId !== hoistedRef.current) {
        setHoistedBlockId(resetId)
        setHoistStack(initialHoistStack ?? (initialHoistId && initialHoistId !== rootId ? [rootId] : []))
        setPropertyContext(initialPropertyContext ?? null)
      }
    }
  }, [view, rootId, initialHoistId, initialHoistStack, initialPropertyContext])

  const hoist = useCallback(
    async (blockId: string, ancestorIds: string[], fullPath?: string[]) => {
      if (blockId === hoistedRef.current) return
      const fallbackStack = fullPath ?? [...hoistStackRef.current, ...ancestorIds]
      // Find the source row's placement.id by inspecting the DOM. The
      // bullet click handler doesn't have it directly, but the row's
      // BlockRowShell stamps it onto its `data-placement-id` attribute,
      // so we can recover it here. We use the placement of the FIRST row
      // matching this blockId in the current view; with motion's
      // shared-layout system, that's the source motion will capture from.
      // We DO NOT call setMorphSourceId yet — applying it before the
      // awaits below would land in its own React render, leaving the
      // OLD title and the source row mounted with the SAME layoutId for
      // a frame, and motion would resolve that by treating the OLD
      // title as the morph source (so the new title appears to fly
      // from wherever the old title sat). We hold off and apply it in
      // the same batch as setHoistedBlockId.
      const sourcePlacement = (() => {
        if (typeof document === 'undefined') return null
        const sel = `[data-row-block-id="${CSS.escape(blockId)}"][data-placement-id]`
        const el = document.querySelector<HTMLElement>(sel)
        return el?.dataset.placementId ?? null
      })()
      // Hoisting any clone routes to its canonical (Library) location when
      // one exists. The Rust `get_block_breadcrumbs` already prefers the
      // Library placement, so the returned chain is canonical for clones
      // and identical to the navigation context for non-clones. When the
      // hoisted block is an orphan property value (no placement of its own),
      // the breadcrumbs walk via the property's owner and we surface the
      // property key as a non-clickable suffix.
      let newStack = fallbackStack
      let newCtx: string | null = null
      try {
        const breadcrumbs = await localDataService.getBlockBreadcrumbs(blockId)
        if (breadcrumbs.ancestors.length > 0) newStack = breadcrumbs.ancestors
        newCtx = breadcrumbs.propertyContext
      } catch {
        // Trashed or unknown block — fall back to the supplied stack.
      }
      // Prefetch the new hoisted block's children so useChildren(blockId)
      // applies its update synchronously when hoistedBlockId flips.
      // Without this, the row that's about to morph into the title is
      // still rendered for one frame in the OLD view's children list, and
      // motion sees two `hoist:<id>` layout participants — which it
      // resolves by teleporting one of them, killing the morph.
      try {
        const list = await localDataService.getChildren(blockId)
        setChildrenOverride(blockId, list)
      } catch {
        // Best-effort; if the prefetch fails the morph just falls back
        // to a non-animated swap.
      }
      // Apply morphSourceId in the same batch as setHoistedBlockId so the
      // source row and the destination title share a layoutId for exactly
      // one render commit — the one where the row unmounts and the new
      // title mounts.
      if (sourcePlacement) setMorphSourceId(sourcePlacement)
      setHoistStack(newStack)
      setHoistedBlockId(blockId)
      setPropertyContext(newCtx)
      navigateToBlock(blockId, newStack, newCtx)
    },
    [navigateToBlock, setChildrenOverride],
  )

  const navigateTo = useCallback(async (index: number) => {
    const stack = hoistStackRef.current
    const ancestor = stack[index]
    if (ancestor === undefined) return
    const newStack = stack.slice(0, index)
    // Prefetch the destination view's children so the previously-hoisted
    // block (which is about to become a row inside `ancestor`) lands
    // synchronously alongside the title's unmount. Same reasoning as
    // `hoist`: gives motion both ends of the morph in one commit.
    let destChildren: Awaited<ReturnType<typeof localDataService.getChildren>> | null = null
    try {
      destChildren = await localDataService.getChildren(ancestor)
      setChildrenOverride(ancestor, destChildren)
    } catch {}
    // The morph target on un-hoist is whichever row in the destination
    // view represents the previously-hoisted block. Find its
    // placement.id and feed it to the title so motion's layoutId for the
    // outgoing title matches the incoming row.
    const previousHoistedId = hoistedRef.current
    const destRow = destChildren?.find((c) => c.block.id === previousHoistedId)
    if (destRow) setMorphSourceId(destRow.placement.id)
    setHoistStack(newStack)
    setHoistedBlockId(ancestor)
    // Clicking any breadcrumb returns to a real placement, so the orphan
    // property-field suffix no longer applies.
    setPropertyContext(null)
    navigateToBlock(ancestor, newStack, null)
  }, [navigateToBlock, setChildrenOverride])

  const navigateToDate = useCallback((path: { dayId: string; monthId: string; yearId: string }) => {
    const newStack = [rootId, path.yearId, path.monthId]
    setHoistStack(newStack)
    setHoistedBlockId(path.dayId)
    setPropertyContext(null)
    navigateToBlock(path.dayId, newStack, null)
  }, [rootId, navigateToBlock])

  const navigateAbsolute = useCallback(async (blockId: string, fullPath: string[]) => {
    // Route everything through the app-level navigation so the stack stays
    // consistent across in-section hoists and cross-section jumps. Same
    // canonical-redirect rule as `hoist`: clones route to Library; orphan
    // values are presented under their property owner's path.
    let stack = fullPath
    let ctx: string | null = null
    try {
      const breadcrumbs = await localDataService.getBlockBreadcrumbs(blockId)
      if (breadcrumbs.ancestors.length > 0) stack = breadcrumbs.ancestors
      ctx = breadcrumbs.propertyContext
    } catch { /* fall back */ }
    navigateToBlock(blockId, stack, ctx)
  }, [navigateToBlock])

  const containerRef = useRef<HTMLDivElement>(null)
  // calendarDepth: 0=root, 1=year, 2=month, 3=day, >3=inside a day block
  const calendarDepth = isCalendar
    ? (hoistedBlockId === rootId ? 0 : hoistStack.filter(id => id !== rootId).length + 1)
    : -1
  const showCalendarTitle = isCalendar && calendarDepth >= 0 && calendarDepth <= 3
  const showHoistTitle = hoistedBlockId !== rootId && !showCalendarTitle

  // Wrappers that adapt hoist/unhoist to the keyboard-shortcut shape (no
  // ancestors / fullPath needed — `hoist` resolves the canonical chain via
  // breadcrumbs internally, and unhoist just pops one off the stack).
  const hoistFocusedBlock = useCallback(
    (blockId: string) => { void hoist(blockId, []) },
    [hoist],
  )
  const unhoistOneLevel = useCallback(
    () => {
      const stack = hoistStackRef.current
      if (stack.length === 0) return
      void navigateTo(stack.length - 1)
    },
    [navigateTo],
  )

  return (
    <SelectionProvider>
      <OutlinerProvider containerRef={containerRef}>
        <OutlinerCanvas
          containerRef={containerRef}
          hoistedBlockId={hoistedBlockId}
          onHoistFocused={hoistFocusedBlock}
          onUnhoist={unhoistOneLevel}
        >
          <BreadcrumbBar hoistStack={hoistStack} rootId={rootId} propertyContext={propertyContext} onNavigate={navigateTo} />
          {title && hoistedBlockId === rootId ? (
            <div className="section-title">{title}</div>
          ) : title && hoistedBlockId !== rootId ? (
            <AnimatePresence mode="popLayout" initial={false}>
              <HoistTitle key={hoistedBlockId} blockId={hoistedBlockId} ancestorIds={hoistStack} morphSourceId={morphSourceId} onHoist={hoist} />
            </AnimatePresence>
          ) : showCalendarTitle ? (
            <CalendarTitle hoistedBlockId={hoistedBlockId} hoistStack={hoistStack} rootId={rootId} onNavigateToDate={navigateToDate} />
          ) : showHoistTitle ? (
            <AnimatePresence mode="popLayout" initial={false}>
              <HoistTitle key={hoistedBlockId} blockId={hoistedBlockId} ancestorIds={hoistStack} morphSourceId={morphSourceId} onHoist={hoist} />
            </AnimatePresence>
          ) : null}
          {hoistedBlockId !== rootId && (
            isSearchKindHoisted ? (
              // Search nodes don't carry a properties table — their config
              // lives in the setup panel. Render it where properties would
              // normally sit so the hoisted view exposes the filter UI.
              <SearchSetupPanel blockId={hoistedBlockId} />
            ) : (
              <BlockPropertiesSection
                blockId={hoistedBlockId}
                onHoist={hoist}
                ancestorIds={[hoistedBlockId]}
              />
            )
          )}
          <OutlinerInner
            hoistedBlockId={hoistedBlockId}
            onHoist={hoist}
            calendarMeta={calendarMeta}
          />
          {hoistedBlockId !== rootId && (
            <ReferencesSection
              key={`refs-${hoistedBlockId}`}
              blockId={hoistedBlockId}
              currentParentId={hoistStack[hoistStack.length - 1] ?? null}
              onHoist={hoist}
              onNavigateAbsolute={navigateAbsolute}
            />
          )}
        </OutlinerCanvas>
      </OutlinerProvider>
    </SelectionProvider>
  )
}

export function Outliner({ rootId, initialHoistId, initialHoistStack, initialPropertyContext, title }: OutlinerProps) {
  // Per-view collapse storage. Each section root (calendar/library/properties
  // and any standalone block view) keeps its own expansion state, so a node
  // expanded in one workspace view doesn't appear expanded everywhere.
  // Default is collapsed; the persisted set tracks expanded keys.
  const storageKey = `aleph:outliner-expanded:${rootId}`
  return (
    <CollapseProvider storageKey={storageKey} defaultCollapsed>
      <PortalProvider>
        <ReferencesProvider>
          <OutlinerWithHoisting
            rootId={rootId}
            initialHoistId={initialHoistId}
            initialHoistStack={initialHoistStack}
            initialPropertyContext={initialPropertyContext}
            title={title}
          />
        </ReferencesProvider>
      </PortalProvider>
    </CollapseProvider>
  )
}
