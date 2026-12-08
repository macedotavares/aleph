import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react'
import type { VirtualItem } from '@tanstack/react-virtual'
import { DAYS_BLOCK_ID, MONTH_NAMES, calendarLabel, formatDayLabel, generateKeyBetween, type CalendarDay, present } from '@aleph/shared'
import { listEnd, useChildren } from '../hooks/useChildren.js'
import { useCalendarDays } from '../hooks/useCalendarDays.js'
import { useDayPreload } from '../hooks/useDayPreload.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { VIEW_AGAIN_EVENT, isCalendarDayView, useNavigationContext, type AppView } from '../contexts/NavigationContext.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { useRowList } from '../contexts/RowsModelContext.js'
import { localDataService } from '../services/local-data-service.js'
import { typeHeldKeysInto } from '../lib/held-keys.js'
import { outlineScroller } from '../lib/edge-scroll.js'
import { MOTION } from '../lib/motion.js'
import { RANK } from '../lib/visible-rows.js'
import {
  addDays,
  aheadLabel,
  dateParts,
  dayList,
  entryDate,
  entryIndex,
  initialRange,
  isoOf,
  listCount,
  rangeGrownDown,
  rangeHolding,
  type DayList,
  type DayRange,
} from '../lib/day-stream.js'
import { CalendarDatePicker } from './CalendarDatePicker.js'
import { Icon } from './Icon.js'
import { AddBlockRow } from './AddBlockRow.js'
import { TodayMarker } from './TodayMarker.js'
import { OutlineItem } from './OutlineItem.js'
import { ReferencesSection } from './ReferencesSection.js'
import { RowWindow, type RowWindowHandle } from './outliner/RowWindow.js'
import { Button } from './buttons/Button.js'

// The continuous calendar (VZ2, docs/plans/virtualization.md): every date in
// one list, newest first, today's heading under the trail when it opens.
// Each day is its own row, the one the month's page lists (rule §10),
// dressed as a heading (`dayHeading`) and open, with its + row and its
// References after its rows. A date with no day in the file shows
// as its heading and a + row; writing there makes the day. The list is
// windowed (`RowWindow`): a day mounts, and loads its rows, as it nears the
// screen.

/** A day's height before it is measured: its heading and its + row. */
const DAY_ESTIMATE_PX = 120

/**
 * How far past each edge of the view days mount, in pixels: about a screen.
 * In days, it held screens of rows mounted when days are tall (several
 * levels open, 2026-10-16); in pixels, small days mount several at a time
 * and tall ones one or two.
 */
const DAY_OVERSCAN_PX = 1000

/**
 * Days that mounted stay mounted until the view is this far past them,
 * about two screens, so a scroll back and forth doesn't mount them again.
 */
const DAY_KEEP_PX = 2000

/**
 * Days past each edge of the mounted ones whose rows, fields and References
 * are read before they mount (`useDayPreload`).
 */
const DAY_READ_AHEAD = 4

/** Today (Cmd+Shift+1, the palette) asked while the list shows. */
export const CALENDAR_TODAY_EVENT = 'aleph:calendar-today'

/** What the day controls ask of the list. */
export interface DayStreamHandle {
  /** The date of the day at the trail's line. */
  current: () => string
  /**
   * Bring a date's heading under the trail, gliding when it is near. A
   * date the list doesn't hold, ahead of its week, opens its own page;
   * `step`, Next day from the list's top, grows the list by that day.
   */
  goTo: (iso: string, opts?: { step?: boolean }) => void
  /** A day's path from Calendar, its year and month, for a walk from a row in it. */
  pathTo: (dayId: string) => string[] | null
}

/** Where the view stood: the day at the trail's line, and how far into it. */
interface Anchor {
  iso: string
  /** Pixels from the day's top to the line. */
  offset: number
}

/**
 * The range, the heights measured and the day the view stood on, kept for
 * the next mount: Back and Forward come back to that day, at that depth.
 */
let kept: { range: DayRange; measurements: VirtualItem[]; anchor: Anchor | null } | null = null

/** How long a glide to a near day runs: the motion language's slow step. */
const GLIDE_MS = MOTION.flow * 1000

/** Fast at the start, settling slowly, as `--ease-out` does. */
const easeOut = (t: number) => 1 - (1 - t) ** 4

const reducedMotion =
  typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null

function scrollPadding(scroller: HTMLElement): number {
  return parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0
}

/**
 * The line a day lands on: the sticky trail's bottom edge, where the trail
 * reads which day the view is in; the scroller's padding before the trail
 * holds.
 */
function headingLine(scroller: HTMLElement): number {
  const trail = scroller.querySelector<HTMLElement>('.sticky-trail')
  if (trail !== null && trail.dataset.stuck === 'true') return trail.getBoundingClientRect().bottom
  return scroller.getBoundingClientRect().top + scrollPadding(scroller)
}

/** A heading's line: the day's name, and on today the marker beside it. */
function DayHeadingLine({ today, children }: { today: boolean; children: ReactNode }) {
  if (!today) return <>{children}</>
  return (
    <span className="day-heading-line">
      {children}
      <TodayMarker />
    </span>
  )
}

/** A day's name as its heading shows it, "Friday, 16 October"; today's takes a marker beside it (`DayHeadingLine`). */
function dayName(iso: string, content: string | null): string {
  const [y, m, d] = dateParts(iso)
  return (content === null ? null : calendarLabel('day', content)) ?? formatDayLabel(d, present(MONTH_NAMES[m - 1]), y)
}

interface DayStreamProps {
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
  handle: Ref<DayStreamHandle>
  /**
   * The day the view names: every way to a day lands here in the continuous
   * mode (your word, 2026-10-16: "every path to a day node should display
   * it within the rolling calendar"). Null for the Calendar's own view.
   */
  landingDayId: string | null
}

export function DayStream({ onHoist, onNavigateAbsolute, handle, landingDayId }: DayStreamProps) {
  const { days, refresh } = useCalendarDays()
  const { view, lastMove, crossFade } = useNavigationContext()
  const { containerRef } = useOutlinerContext()
  const windowRef = useRef<RowWindowHandle>(null)
  const today = useMemo(() => isoOf(new Date()), [])

  // The first day of each date: the one a date opens (`getOrCreateDate`).
  const byDate = useMemo(() => {
    const map = new Map<string, CalendarDay>()
    for (const day of days ?? []) if (!map.has(day.iso)) map.set(day.iso, day)
    return map
  }, [days])

  // Each day's date by its block, every copy of a date included.
  const dateOfDay = useMemo(() => new Map((days ?? []).map((d) => [d.blockId, d.iso])), [days])

  const [range, setRange] = useState<DayRange | null>(() => kept?.range ?? null)
  useEffect(() => {
    if (days !== null && range === null) setRange(initialRange(today, days.map((d) => d.iso)))
  }, [days, range, today])

  // Every date from a week ahead down, and above them the days further
  // ahead that exist (your answer, 2026-10-16).
  const list = useMemo<DayList | null>(() => (range === null ? null : dayList(range, [...byDate.keys()])), [range, byDate])
  const keys = useMemo(() => {
    if (list === null) return []
    const out: string[] = []
    const count = listCount(list)
    for (let i = 0; i < count; i++) {
      const iso = entryDate(list, i)
      out.push(byDate.get(iso)?.placementId ?? emptyDayKey(iso))
    }
    return out
  }, [list, byDate])
  const blockIds = useMemo(
    () => (list === null ? [] : keys.map((_, i) => byDate.get(entryDate(list, i))?.blockId ?? null)),
    [list, keys, byDate],
  )
  // The days are the page's top-level rows in the visible-rows model.
  useRowList([RANK.children], keys)

  const scroller = useCallback(
    () => (containerRef.current === null ? null : outlineScroller(containerRef.current)),
    [containerRef],
  )

  const listRef = useRef(list)
  listRef.current = list
  const byDateRef = useRef(byDate)
  byDateRef.current = byDate

  // The days a few past the mounted ones are read ahead, as the span moves
  // and as the view scrolls, so each is fresh when it mounts.
  const preload = useDayPreload()
  const spanRef = useRef<{ first: number; last: number } | null>(null)
  const mountedRef = useRef(new Set<string>())
  const readAhead = useCallback(() => {
    const span = spanRef.current
    const l = listRef.current
    if (span === null || l === null) return
    const count = listCount(l)
    const ahead: CalendarDay[] = []
    const mounted = new Set<string>()
    for (let i = span.first - DAY_READ_AHEAD; i <= span.last + DAY_READ_AHEAD; i++) {
      if (i < 0 || i >= count) continue
      const day = byDateRef.current.get(entryDate(l, i))
      if (day === undefined) continue
      if (i >= span.first && i <= span.last) mounted.add(day.blockId)
      else ahead.push(day)
    }
    const unmounted = [...mountedRef.current].filter((id) => !mounted.has(id))
    mountedRef.current = mounted
    if (ahead.length > 0 || unmounted.length > 0) preload(ahead, unmounted)
  }, [preload])

  /** A date's entry in the list as it is now, or null. */
  const indexOf = useCallback((iso: string): number | null => {
    const l = listRef.current
    return l === null ? null : entryIndex(l, iso)
  }, [])

  /** The mounted entry at an index, if it is mounted. */
  const entryOf = useCallback((index: number): HTMLElement | null => {
    return containerRef.current?.querySelector<HTMLElement>(`.day-stream .outline-window-item[data-index="${index}"]`) ?? null
  }, [containerRef])

  // Where the view stands, read as it scrolls, so a remount can come back.
  const rangeRef = useRef(range)
  rangeRef.current = range
  const anchorRef = useRef<Anchor | null>(null)
  /** Where a jump under way lands, and until when it counts as under way. */
  const aimRef = useRef<{ iso: string; until: number } | null>(null)
  const readAnchor = useCallback((): Anchor | null => {
    const s = scroller()
    const l = listRef.current
    if (s === null || l === null) return null
    const line = headingLine(s)
    const items = containerRef.current?.querySelectorAll<HTMLElement>('.day-stream .outline-window-item:not(.is-pinned-away)') ?? []
    for (const el of items) {
      const box = el.getBoundingClientRect()
      if (box.bottom <= line + 1) continue
      const index = Number(el.dataset.index)
      return Number.isFinite(index) ? { iso: entryDate(l, index), offset: Math.max(0, Math.round(line - box.top)) } : null
    }
    return null
  }, [scroller, containerRef])
  useEffect(() => {
    const s = scroller()
    if (s === null) return
    let frame = 0
    const onScroll = () => {
      if (frame !== 0) return
      frame = requestAnimationFrame(() => {
        frame = 0
        anchorRef.current = readAnchor() ?? anchorRef.current
        readAhead()
      })
    }
    s.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      s.removeEventListener('scroll', onScroll)
      if (frame !== 0) cancelAnimationFrame(frame)
    }
  }, [scroller, readAnchor, readAhead])

  // Kept for the next mount, as the list unmounts.
  useEffect(() => () => {
    const r = rangeRef.current
    if (r !== null) kept = { range: r, measurements: windowRef.current?.snapshot() ?? [], anchor: anchorRef.current }
  }, [])
  const initialMeasurements = useMemo(() => kept?.measurements, [])

  // One movement at a time: a new jump ends the one under way, and so does
  // anything the user does to the view meanwhile (the wheel, a press, a key).
  const motion = useRef(0)
  useEffect(() => {
    const s = scroller()
    if (s === null) return
    const stop = () => { motion.current += 1 }
    s.addEventListener('wheel', stop, { passive: true })
    s.addEventListener('pointerdown', stop)
    window.addEventListener('keydown', stop, true)
    return () => {
      s.removeEventListener('wheel', stop)
      s.removeEventListener('pointerdown', stop)
      window.removeEventListener('keydown', stop, true)
    }
  }, [scroller, range])

  /**
   * Holds the entry `offset` pixels above the line, frame after frame while
   * it mounts and its neighbours are measured: each measurement moves the
   * entries around it, so one placement doesn't land.
   */
  const settle = useCallback((iso: string, offset: number, frames: number, run = motion.current) => {
    const step = (left: number) => {
      if (run !== motion.current) return
      // The date's entry looked up at each frame: days arriving ahead of the
      // week move every index below them.
      const index = indexOf(iso)
      if (index === null) return
      const el = entryOf(index)
      const s = scroller()
      if (el !== null && s !== null) {
        const delta = el.getBoundingClientRect().top - (headingLine(s) - offset)
        if (Math.abs(delta) > 0.5) s.scrollTop += delta
      } else if (s !== null) {
        // Not mounted yet: the window's sums again. A list opened with no
        // fade (from the Graph) placed itself before the window could answer,
        // and stayed at the top of the list (your steps, 2026-10-16).
        const at = windowRef.current?.offsetOf(index)
        if (at != null) s.scrollTop = at - scrollPadding(s) + offset
      }
      if (left > 0) requestAnimationFrame(() => { step(left - 1) })
    }
    requestAnimationFrame(() => { step(frames) })
  }, [entryOf, scroller, indexOf])

  /** An entry's place at once: by its own box when mounted, else by the window's sums. */
  const place = useCallback((iso: string, offset: number) => {
    const s = scroller()
    const index = indexOf(iso)
    if (s === null || index === null) return
    const run = ++motion.current
    const el = entryOf(index)
    if (el !== null) {
      s.scrollTop += el.getBoundingClientRect().top - (headingLine(s) - offset)
    } else {
      const at = windowRef.current?.offsetOf(index)
      if (at != null) s.scrollTop = at - scrollPadding(s) + offset
    }
    settle(iso, offset, 12, run)
  }, [scroller, entryOf, settle, indexOf])

  /**
   * A glide to a mounted entry, aimed again at each frame from the entry's
   * own box, so a height measured on the way moves the aim with it.
   */
  const glide = useCallback((iso: string) => {
    const s = scroller()
    const startIndex = indexOf(iso)
    const first = startIndex === null ? null : entryOf(startIndex)
    if (s === null || first === null) return
    const distance = first.getBoundingClientRect().top - headingLine(s)
    const started = performance.now()
    const run = ++motion.current
    const frame = (now: number) => {
      if (run !== motion.current) return
      const index = indexOf(iso)
      const el = index === null ? null : entryOf(index)
      if (el === null) {
        place(iso, 0)
        return
      }
      const t = Math.min(1, (now - started) / GLIDE_MS)
      const target = s.scrollTop + el.getBoundingClientRect().top - headingLine(s)
      s.scrollTop = target - distance * (1 - easeOut(t))
      if (t < 1) requestAnimationFrame(frame)
      else settle(iso, 0, 2, run)
    }
    requestAnimationFrame(frame)
  }, [scroller, entryOf, place, settle, indexOf])

  const jump = useCallback((index: number, iso: string) => {
    aimRef.current = { iso, until: performance.now() + GLIDE_MS + 200 }
    if (entryOf(index) !== null) {
      if (reducedMotion?.matches === true) place(iso, 0)
      else glide(iso)
      return
    }
    // Far: the view fades over the jump, and the days around it load as it shows.
    crossFade(() => { place(iso, 0) })
  }, [entryOf, place, glide, crossFade])

  // A date beyond the range grows it first, then lands once it renders.
  const pending = useRef<string | null>(null)
  useLayoutEffect(() => {
    const iso = pending.current
    if (iso === null || list === null) return
    pending.current = null
    place(iso, 0)
  }, [list, place])

  // Opened anew, the list shows today's heading under the trail; arrived by
  // Back or Forward, the day the view stood on, as deep in it as it was.
  const placed = useRef(false)
  // The view whose day the list landed on, and the day the days were read
  // again for.
  const handledView = useRef<AppView | null>(null)
  const refreshedFor = useRef<string | null>(null)
  useLayoutEffect(() => {
    // Placed once the days are read: the days ahead of the week come
    // with them, and move every index below them.
    if (range === null || list === null || days === null || placed.current) return
    // A day just made (a date picked far ahead) is read again before landing.
    if (landingDayId !== null && !dateOfDay.has(landingDayId) && refreshedFor.current !== landingDayId) {
      refreshedFor.current = landingDayId
      void refresh()
      return
    }
    placed.current = true
    handledView.current = view
    const anchor = lastMove !== 'push' ? kept?.anchor ?? null : null
    const land = landingDayId !== null && (lastMove === 'push' || anchor === null) ? dateOfDay.get(landingDayId) ?? null : null
    // Asked for further back than the list reaches, the list grows to it first.
    if (land !== null && land < range.bottom) {
      pending.current = land
      setRange(rangeHolding(range, land))
      return
    }
    const wanted = land !== null ? { iso: land, offset: 0 } : anchor ?? { iso: today, offset: 0 }
    // A date the list doesn't hold (ahead, between its days) lands on today.
    const at = entryIndex(list, wanted.iso) !== null ? wanted : { iso: today, offset: 0 }
    // A frame on: the outline's container, which finds the scroller, takes
    // its ref after the effects of the rows inside it.
    requestAnimationFrame(() => { place(at.iso, at.offset) })
  }, [range, list, days, dateOfDay, landingDayId, lastMove, today, place, refresh, view])

  /**
   * The date of the day at the trail's line; while a jump is under way, the
   * day it lands on, so a second press counts on from there.
   */
  const current = useCallback((): string => {
    const aim = aimRef.current
    if (aim !== null && performance.now() < aim.until) return aim.iso
    return readAnchor()?.iso ?? today
  }, [readAnchor, today])

  /**
   * A date ahead of the week the list doesn't hold: its day, made if
   * needed as a step makes one, takes its place among the days ahead.
   */
  const makeDay = useCallback(async (iso: string) => {
    const [y, m, d] = dateParts(iso)
    await localDataService.getOrCreateDate(y, m, d)
    await refresh()
    pending.current = iso
    aimRef.current = { iso, until: performance.now() + GLIDE_MS + 200 }
    setRange((r) => (r === null ? r : { ...r }))
  }, [refresh])

  /** A date's heading under the trail: gliding to a mounted one, a fade to a far one. */
  const goTo = useCallback((iso: string, opts?: { step?: boolean }) => {
    const r = rangeRef.current
    const l = listRef.current
    if (r === null || l === null) return
    const index = entryIndex(l, iso)
    if (index !== null) {
      jump(index, iso)
      return
    }
    // Further back than the list reaches, or Next day from its top: the
    // list grows to it first.
    if (iso < r.bottom || (opts?.step === true && iso === addDays(r.top, 1))) {
      pending.current = iso
      aimRef.current = { iso, until: performance.now() + GLIDE_MS + 200 }
      setRange(rangeHolding(r, iso))
      return
    }
    // Ahead of the week, a date the list doesn't hold: its day joins
    // the days ahead, and the list lands on it.
    void makeDay(iso)
  }, [jump, makeDay])

  // A new view while the list shows: a way to a day (a link, a crumb, the
  // graph) lands on it, and the Calendar's own (the sidebar, Today) on
  // today. Back and Forward keep the offset they give back.
  useEffect(() => {
    if (!placed.current || handledView.current === view) return
    if (lastMove !== 'push') {
      handledView.current = view
      return
    }
    const iso = landingDayId === null ? isoOf(new Date()) : dateOfDay.get(landingDayId)
    if (iso === undefined) {
      if (refreshedFor.current !== landingDayId) {
        refreshedFor.current = landingDayId
        void refresh()
      }
      return
    }
    handledView.current = view
    goTo(iso)
  }, [view, landingDayId, lastMove, dateOfDay, goTo, refresh])


  const daysRef = useRef(days)
  daysRef.current = days
  const pathTo = useCallback((dayId: string): string[] | null => {
    const day = daysRef.current?.find((d) => d.blockId === dayId)
    return day === undefined ? null : [DAYS_BLOCK_ID, day.yearId, day.monthId]
  }, [])

  useImperativeHandle(handle, () => ({ current, goTo, pathTo }), [current, goTo, pathTo])

  // Today, asked from the keyboard or the palette while the list shows.
  useEffect(() => {
    const onToday = () => { goTo(isoOf(new Date())) }
    window.addEventListener(CALENDAR_TODAY_EVENT, onToday)
    return () => { window.removeEventListener(CALENDAR_TODAY_EVENT, onToday) }
  }, [goTo])

  // The day the view names, asked for again after the list moved off it (a
  // link, a pin, a search): the list goes back to it.
  const dateOfDayRef = useRef(dateOfDay)
  dateOfDayRef.current = dateOfDay
  useEffect(() => {
    const onAgain = (e: Event) => {
      const again = (e as CustomEvent<AppView>).detail
      if (again.type !== 'block' || !isCalendarDayView(again)) return
      const iso = dateOfDayRef.current.get(again.blockId)
      if (iso !== undefined) goTo(iso)
    }
    window.addEventListener(VIEW_AGAIN_EVENT, onAgain)
    return () => { window.removeEventListener(VIEW_AGAIN_EVENT, onAgain) }
  }, [goTo])

  // Near the bottom, a year more of the past.
  const onShown = useCallback((first: number, last: number) => {
    spanRef.current = { first, last }
    readAhead()
    const far = listRef.current?.far.length ?? 0
    setRange((r) => (r === null ? r : rangeGrownDown(r, last - far)))
  }, [readAhead])

  const render = useCallback((index: number) => {
    if (list === null) return null
    const iso = entryDate(list, index)
    const day = byDate.get(iso)
    const shown = day === undefined ? (
      <EmptyDay iso={iso} today={iso === today} refresh={refresh} />
    ) : (
      <StreamDay day={day} today={iso === today} onHoist={onHoist} onNavigateAbsolute={onNavigateAbsolute} onOpen={goTo} />
    )
    // A day past the week says how far ahead it is, over its heading.
    return index < list.far.length ? (
      <>
        <div className="day-stream-ahead">{aheadLabel(today, iso)}</div>
        {shown}
      </>
    ) : shown
  }, [list, byDate, today, refresh, onHoist, onNavigateAbsolute, goTo])

  if (range === null || list === null) return null
  return (
    // A day stands at the estimate (`--day-estimate`, outliner.css) only if
    // it is skipped before any layout recorded its height.
    <div className="day-stream" style={{ '--day-estimate': `${DAY_ESTIMATE_PX}px` } as CSSProperties}>
      <LaterDays after={range.top} onPick={goTo} />
      <RowWindow
        keys={keys}
        blockIds={blockIds}
        render={render}
        estimate={DAY_ESTIMATE_PX}
        overscanPx={DAY_OVERSCAN_PX}
        keepPx={DAY_KEEP_PX}
        skipOffscreen
        initialMeasurements={initialMeasurements}
        onShown={onShown}
        handle={windowRef}
      />
    </div>
  )
}

/**
 * The list's top: the days further ahead are the picker's (your answer,
 * 2026-10-16), and a date picked there opens its own page.
 */
function LaterDays({ after, onPick }: { after: string; onPick: (iso: string) => void }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [y, m, d] = dateParts(addDays(after, 1))
  return (
    <div className="day-stream-later">
      <Button
        variant="text"
        ref={buttonRef}
        className="day-stream-later-btn"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          setAnchor((prev) => (prev ? null : rect))
        }}
      >
        <Icon name="calendar_ltr" size={16} />
        Pick a later day…
      </Button>
      {anchor && (
        <CalendarDatePicker
          anchorRect={anchor}
          selected={new Date(y, m - 1, d)}
          onPick={(py, pm, pd) => {
            setAnchor(null)
            onPick(`${String(py).padStart(4, '0')}-${String(pm).padStart(2, '0')}-${String(pd).padStart(2, '0')}`)
          }}
          onClose={() => { setAnchor(null) }}
          triggerRef={buttonRef}
        />
      )}
    </div>
  )
}

/** A date with no day in the file: its key in the list and the model. */
function emptyDayKey(iso: string): string {
  return `stop:day:${iso}`
}

interface StreamDayProps {
  day: CalendarDay
  today: boolean
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
  /** The day's name pressed: its heading under the trail. */
  onOpen: (iso: string) => void
}

/** A day in the list: its row, from its month's children, open as a heading. */
const StreamDay = memo(function StreamDay({ day, today, onHoist, onNavigateAbsolute, onOpen }: StreamDayProps) {
  const { items } = useChildren(day.monthId)
  const index = items.findIndex((i) => i.block.id === day.blockId)
  const item = index < 0 ? undefined : items[index]
  const ancestorIds = useMemo(() => [DAYS_BLOCK_ID, day.yearId, day.monthId], [day.yearId, day.monthId])
  const name = dayName(day.iso, item?.block.content ?? null)
  // A click on the day's name brings its heading under the trail: a day is
  // shown in the list, wherever it is reached from.
  const overrides = useMemo(() => ({
    dayHeading: true,
    structural: false,
    draggable: false,
    pillable: false,
    mentions: false,
    task: false,
    referenceCount: false,
    contentCell: (
      <DayHeadingLine today={today}>
        <button type="button" className="day-heading-label" onClick={() => { onOpen(day.iso) }}>
          {name}
        </button>
      </DayHeadingLine>
    ),
  }), [name, onOpen, day.iso, today])
  const foot = useMemo(
    () => <DayFoot day={day} onHoist={onHoist} onNavigateAbsolute={onNavigateAbsolute} />,
    [day, onHoist, onNavigateAbsolute],
  )
  // Until its month's rows arrive, its name holds its place.
  if (item === undefined) {
    return (
      <div className="day-stream-day is-loading">
        <DayHeadingLine today={today}><div className="day-heading-label">{name}</div></DayHeadingLine>
      </div>
    )
  }
  return (
    <OutlineItem
      item={item}
      parentBlockId={day.monthId}
      grandparentBlockId={day.yearId}
      siblings={items}
      selfIndex={index}
      ancestorIds={ancestorIds}
      onHoist={onHoist}
      parentIsCalendarBlock
      decorationOverrides={overrides}
      belowSlotAppend={foot}
    />
  )
})

/** After a day's rows: its + row and its References, as on its page. */
function DayFoot({ day, onHoist, onNavigateAbsolute }: Omit<StreamDayProps, 'today' | 'onOpen'>) {
  const { items, held } = useChildren(day.blockId)
  const { bump } = useDataVersion()
  const ctx = useOutlinerContext()
  const append = useCallback(async () => {
    // A long day's last row may lie past the rows it shows (EA10).
    const last = await listEnd(day.blockId, held)
    const added = await localDataService.createBlock('', null, day.blockId, generateKeyBetween(last, null))
    bump()
    ctx.requestFocus(added.block.id)
  }, [held, day.blockId, bump, ctx])
  const type = useCallback((char: string) => {
    void typeHeldKeysInto((editor) => editor.dataset.blockId !== undefined && editor.dataset.titleRow === undefined, append, char)
  }, [append])
  // An empty day's + is a stop the arrows reach, as an empty page's is.
  const stopKey = `stop:add:${day.blockId}`
  useRowList([RANK.add], items.length === 0 ? [stopKey] : [])
  return (
    <>
      {items.length === 0
        ? <AddBlockRow onAdd={append} onType={type} arrowStop stopKey={stopKey} makesRow />
        : <AddBlockRow onAdd={append} makesRow />}
      <ReferencesSection
        blockId={day.blockId}
        rank={RANK.referencesAtRoot}
        currentParentId={day.monthId}
        onHoist={onHoist}
        onNavigateAbsolute={onNavigateAbsolute}
      />
    </>
  )
}

interface EmptyDayProps {
  iso: string
  today: boolean
  refresh: () => Promise<void>
}

/**
 * A date the file holds no day for: its heading and a + row. Writing there
 * makes the day and its first row; scrolling past makes nothing.
 */
const EmptyDay = memo(function EmptyDay({ iso, today, refresh }: EmptyDayProps) {
  const { bump } = useDataVersion()
  const ctx = useOutlinerContext()
  const make = useCallback(async () => {
    const [y, m, d] = dateParts(iso)
    const path = await localDataService.getOrCreateDate(y, m, d)
    const added = await localDataService.createBlock('', null, path.dayId, generateKeyBetween(null, null))
    await refresh()
    // The day is new: its list, and its month's, mount in the commit.
    bump([`children:${path.monthId}`, `children:${path.dayId}`])
    ctx.requestFocus(added.block.id)
  }, [iso, refresh, bump, ctx])
  // Making the day takes a few round trips: keys typed meanwhile wait for
  // its first row, after a click as after a keystroke.
  const type = useCallback((char: string) => {
    void typeHeldKeysInto((editor) => editor.dataset.blockId !== undefined && editor.dataset.titleRow === undefined, make, char)
  }, [make])
  const add = useCallback(() => { type('') }, [type])
  return (
    <div className="day-stream-day is-empty">
      <DayHeadingLine today={today}><div className="day-heading-label">{dayName(iso, null)}</div></DayHeadingLine>
      {/* Its click holds the keys already (`add`): no `makesRow`. */}
      <AddBlockRow onAdd={add} onType={type} arrowStop stopKey={emptyDayKey(iso)} />
    </div>
  )
})
