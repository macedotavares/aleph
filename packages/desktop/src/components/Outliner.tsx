import React, { useCallback, useEffect, useRef, useState } from 'react'
import { generateKeyBetween, DAYS_BLOCK_ID } from '@aleph/shared'
import { useChildren } from '../hooks/useChildren.js'
import { useBlock } from '../hooks/useBlock.js'
import { BlockPropertiesSection } from './BlockPropertiesSection.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { useLinkClickHoist } from '../hooks/useLinkClickHoist.js'
import { useAutoRenamePills } from '../hooks/useAutoRenamePills.js'
import { HistoryProvider, useHistoryContext } from '../contexts/HistoryContext.js'
import { CollapseProvider } from '../contexts/CollapseContext.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { OutlineItem } from './OutlineItem.js'
import { BreadcrumbBar } from './BreadcrumbBar.js'
import { ReferencesSection } from './ReferencesSection.js'
import { OutlinerProvider, useOutlinerContext } from '../contexts/OutlinerContext.js'
import { deleteVisibleRange, getCursorOffset, serializeEditorDOM, setCursorAt, setEditorContent } from '../lib/editor-dom.js'
import { useTags } from '../hooks/useTags.js'
import { useSearchTags } from '../hooks/useSearchTags.js'
import { TagAutocomplete } from './AutocompletePopups.js'
import '../styles/outliner.css'

// Calendar formatting utilities
export interface CalendarMeta {
  year?: number
  monthName?: string
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export function formatDayLabel(dayNum: number, monthName: string, year: number): string {
  const monthIndex = MONTH_NAMES.indexOf(monthName)
  if (monthIndex === -1) return String(dayNum)
  const date = new Date(year, monthIndex, dayNum)
  const weekday = DAY_NAMES[date.getDay()]
  return `${weekday}, ${dayNum} ${monthName}`
}

function HoistTitle({ blockId, onHoist }: { blockId: string; onHoist: (id: string, ancestors: string[], fullPath?: string[]) => void }) {
  const { block } = useBlock(blockId)
  const ref = useRef<HTMLDivElement>(null)
  const historyCtx = useHistoryContext()
  const { bump } = useDataVersion()
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const focusSnapshot = useRef('')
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
      await localDataService.updateBlock(blockId, content, null)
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
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      saveContent(serializeEditorDOM(el))
    }, 300)
  }, [saveContent, closeTag])

  const handleFocus = useCallback(() => {
    const el = ref.current
    focusSnapshot.current = el ? serializeEditorDOM(el) : ''
  }, [])

  const handleBlur = useCallback(() => {
    const el = ref.current
    if (!el) return
    const content = serializeEditorDOM(el)
    const before = focusSnapshot.current
    if (saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
      void saveContent(content)
    }
    if (content !== before) {
      historyCtx.push([{ type: 'content', blockId, before, after: content }])
    }
  }, [blockId, historyCtx, saveContent])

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
    // Intercept undo/redo so the browser's native contenteditable undo
    // doesn't fight our history stack.
    if (e.key === 'z' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      if (e.shiftKey) void historyCtx.redo()
      else void historyCtx.undo()
    }
  }, [historyCtx, tagQuery, tagResults, selectedTagIndex, createTagFromQuery, applyTagAndAdd, closeTag])

  const handleMouseDown = useLinkClickHoist(
    useCallback((id: string, path: string[]) => onHoist(id, [], path), [onHoist]),
  )

  return (
    <div className="hoist-title-wrapper">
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
      />
      {tags.length > 0 && (
        <div className="hoist-title-tags">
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
      {tagQuery !== null && (
        <TagAutocomplete
          results={tagResults}
          selectedIndex={selectedTagIndex}
          query={tagQuery}
          onSelect={applyTagAndAdd}
          onCreate={createTagFromQuery}
        />
      )}
    </div>
  )
}

interface OutlinerProps {
  rootId: string
  initialHoistId?: string | undefined
  initialHoistStack?: string[] | undefined
  title?: string | undefined
}

interface OutlinerInnerProps {
  hoistedBlockId: string
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  calendarMeta: CalendarMeta | null
}

function OutlinerInner({ hoistedBlockId, onHoist, calendarMeta }: OutlinerInnerProps) {
  const { items, loading } = useChildren(hoistedBlockId)
  const { bump } = useDataVersion()
  const ctx = useOutlinerContext()

  const handleCreateFirst = useCallback(async () => {
    const newItem = await localDataService.createBlock('', null, hoistedBlockId, generateKeyBetween(null, null))
    bump()
    ctx.requestFocus(newItem.block.id)
  }, [hoistedBlockId, bump, ctx])

  if (loading && items.length === 0) return null

  if (items.length === 0) {
    return (
      <div onClick={handleCreateFirst} className="outliner-empty">
        Click to start writing…
      </div>
    )
  }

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

  if (!hoistedBlock) return null

  let titleText: string
  if (calendarDepth === 1) {
    titleText = hoistedBlock.content
  } else if (calendarDepth === 2) {
    const year = yearBlock?.content ?? ''
    titleText = `${hoistedBlock.content} ${year}`
  } else if (calendarDepth === 3) {
    const year = yearBlock ? parseInt(yearBlock.content, 10) : new Date().getFullYear()
    const monthName = monthBlock?.content ?? ''
    const dayNum = parseInt(hoistedBlock.content, 10)
    titleText = formatDayLabel(dayNum, monthName, year)
  } else {
    titleText = 'Calendar'
  }

  return (
    <div>
      <div className="section-title">{titleText}</div>
      {isDay && (
        <div className="calendar-nav">
          <button className="calendar-nav-btn" onClick={() => navigateByOffset(-1)}>Previous day</button>
          <button className="calendar-nav-btn calendar-nav-today" onClick={navigateToToday}>Today</button>
          <button className="calendar-nav-btn" onClick={() => navigateByOffset(1)}>Next day</button>
        </div>
      )}
    </div>
  )
}

function parseDateFromCalendar(year: number, monthName: string, day: number): Date | null {
  const monthIndex = MONTH_NAMES.indexOf(monthName)
  if (monthIndex === -1) return null
  return new Date(year, monthIndex, day)
}

function OutlinerWithHoisting({ rootId, initialHoistId, initialHoistStack, title }: OutlinerProps) {
  const { view, navigateToBlock } = useNavigationContext()
  const [hoistedBlockId, setHoistedBlockId] = useState<string>(initialHoistId ?? rootId)
  const [hoistStack, setHoistStack] = useState<string[]>(
    initialHoistStack ?? (initialHoistId && initialHoistId !== rootId ? [rootId] : [])
  )

  const isCalendar = rootId === DAYS_BLOCK_ID
  const calendarMeta = useCalendarContext(rootId, hoistStack, hoistedBlockId)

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
      }
    } else if (view.type === 'section') {
      const resetId = initialHoistId ?? rootId
      if (resetId !== hoistedRef.current) {
        setHoistedBlockId(resetId)
        setHoistStack(initialHoistStack ?? (initialHoistId && initialHoistId !== rootId ? [rootId] : []))
      }
    }
  }, [view, rootId, initialHoistId, initialHoistStack])

  const hoist = useCallback(
    (blockId: string, ancestorIds: string[], fullPath?: string[]) => {
      if (blockId === hoistedRef.current) return
      const newStack = fullPath ?? [...hoistStackRef.current, ...ancestorIds]
      // Update internal state synchronously to avoid a one-frame flicker,
      // then push to nav so back/forward work.
      setHoistStack(newStack)
      setHoistedBlockId(blockId)
      navigateToBlock(blockId, newStack)
    },
    [navigateToBlock],
  )

  const navigateTo = useCallback((index: number) => {
    const stack = hoistStackRef.current
    const ancestor = stack[index]
    if (ancestor === undefined) return
    const newStack = stack.slice(0, index)
    setHoistStack(newStack)
    setHoistedBlockId(ancestor)
    navigateToBlock(ancestor, newStack)
  }, [navigateToBlock])

  const navigateToDate = useCallback((path: { dayId: string; monthId: string; yearId: string }) => {
    const newStack = [rootId, path.yearId, path.monthId]
    setHoistStack(newStack)
    setHoistedBlockId(path.dayId)
    navigateToBlock(path.dayId, newStack)
  }, [rootId, navigateToBlock])

  const navigateAbsolute = useCallback((blockId: string, fullPath: string[]) => {
    // Route everything through the app-level navigation so the stack
    // stays consistent across in-section hoists and cross-section jumps.
    navigateToBlock(blockId, fullPath)
  }, [navigateToBlock])

  const containerRef = useRef<HTMLDivElement>(null)
  // calendarDepth: 0=root, 1=year, 2=month, 3=day, >3=inside a day block
  const calendarDepth = isCalendar
    ? (hoistedBlockId === rootId ? 0 : hoistStack.filter(id => id !== rootId).length + 1)
    : -1
  const showCalendarTitle = isCalendar && calendarDepth >= 1 && calendarDepth <= 3
  const showHoistTitle = hoistedBlockId !== rootId && !showCalendarTitle

  return (
    <OutlinerProvider containerRef={containerRef}>
      <div ref={containerRef} className="outliner">
        <BreadcrumbBar hoistStack={hoistStack} rootId={rootId} onNavigate={navigateTo} />
        {title && hoistedBlockId === rootId
          ? <div className="section-title">{title}</div>
          : title && hoistedBlockId !== rootId
          ? <HoistTitle key={hoistedBlockId} blockId={hoistedBlockId} onHoist={hoist} />
          : isCalendar && hoistedBlockId === rootId
          ? <div className="section-title">Calendar</div>
          : showCalendarTitle
          ? <CalendarTitle hoistedBlockId={hoistedBlockId} hoistStack={hoistStack} rootId={rootId} onNavigateToDate={navigateToDate} />
          : showHoistTitle
          ? <HoistTitle key={hoistedBlockId} blockId={hoistedBlockId} onHoist={hoist} />
          : null
        }
        {hoistedBlockId !== rootId && (
          <BlockPropertiesSection
            blockId={hoistedBlockId}
            onHoist={hoist}
            ancestorIds={[hoistedBlockId]}
          />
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
      </div>
    </OutlinerProvider>
  )
}

export function Outliner({ rootId, initialHoistId, initialHoistStack, title }: OutlinerProps) {
  return (
    <CollapseProvider>
      <HistoryProvider>
        <OutlinerWithHoisting rootId={rootId} initialHoistId={initialHoistId} initialHoistStack={initialHoistStack} title={title} />
      </HistoryProvider>
    </CollapseProvider>
  )
}
