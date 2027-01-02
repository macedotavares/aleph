// What a row of a node shared with other people shows of them
// (docs/plans/shared-node.md, step 8): decorations on the one row primitive,
// keyed off the row's `shared` decoration (`lib/decoration.ts`, rule 10).
//
//   SharedBulletMarks  on the shared node's own bullet: the other members'
//                      initials, one or two discs and then "+n", each in the
//                      member's colour while they have the node open and in
//                      the muted ink while they don't; beside them, the
//                      "not yet sent" mark once a change has waited 2 s.
//   SharedRowMarks     over a row's text: each other member's caret, the
//                      user's own in their colour, with a flag naming them
//                      for 2 s after it moves and on hover, and their selection as a tint of
//                      their colour behind the text; and each mention of a
//                      node this workspace doesn't hold drawn grey, taking no
//                      click and naming whose node it is.
//
// The motion (design-system, Motion): the discs and the mark fade in and out
// over `quick`; a caret's line moves with no animation (motion rule 1),
// is solid for a moment and then breathes, as the user's own does, and its flag fades over `quick`; a selection's tint and a private mention
// change at once. The sizes come from the bullet's box and the type scale's
// smallest step (`styles/shared.css`).

import { useHistoryInView } from '../../contexts/HistoryContext.js'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { AnimatePresence, motion, type MotionStyle } from 'motion/react'
import { dateOfId, nowDate, type MemberRole, type SharedMember, type SharedNodeView, type TagColorName } from '@aleph/shared'
import { Icon } from '../Icon.js'
import { MOTION, tween } from '../../lib/motion.js'
import { CARET_HOLD_MS, chooseCaretBox, editorPlaces, type CaretBox } from '../../lib/drawn-caret.js'
import { sharedRange } from '../../lib/shared-offsets.js'
import { tagTintVar } from '../../lib/tag-tint.js'
import {
  othersOf,
  privateNodeWords,
  sharedWithWords,
  unsentWords,
  useSharedNode,
  useSharedRow,
  type SharedCaret,
  type SharedNodesStore,
  type SharedReplica,
  type SharedRowReads,
} from '../../hooks/useSharedNode.js'
import type { SharedDecoration } from '../../lib/decoration.js'
import '../../styles/shared.css'

/** How long a caret's flag shows after it moves, in milliseconds (step 8's table). */
export const FLAG_SHOWS_MS = 2000
/** As many members' discs as the bullet shows; the rest are counted. */
const DISCS = 2

const FADE = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: tween(MOTION.quick) }

/** The member's colour, for a rule that reads `--shared-colour`. */
const colourStyle = (colour: TagColorName): CSSProperties => ({ '--shared-colour': tagTintVar(colour) }) as CSSProperties

interface Sources {
  replica?: SharedReplica | undefined
  store?: SharedNodesStore | undefined
}

/** The marks on the shared node `node`'s bullet; nothing for a node that isn't shared. */
export function SharedBulletMarks({ node, replica, store }: { node: string } & Sources) {
  const view = useSharedNode(node, replica, store)
  if (view === null) return null
  const others = othersOf(view)
  const more = others.length - DISCS
  return (
    <span className="shared-marks" data-shared-marks="">
      {others.length > 0 && (
        <span className="shared-discs" title={sharedWithWords(others)}>
          <AnimatePresence initial={false}>
            {others.slice(0, DISCS).map((member) => (
              <MemberDisc key={member.person} member={member} />
            ))}
          </AnimatePresence>
          {more > 0 && <span className="shared-more">+{more.toLocaleString('en')}</span>}
        </span>
      )}
      <UnsentMark count={view.send.state === 'waiting' ? view.send.count : null} role={view.role} />
    </span>
  )
}

function MemberDisc({ member }: { member: SharedMember }) {
  return (
    <motion.span className="person-disc shared-disc" data-here={member.here ? '' : undefined} style={colourStyle(member.colour) as MotionStyle} {...FADE}>
      {member.initials}
    </motion.span>
  )
}

/** The "not yet sent" mark: mounted with the bullet's marks, shown while changes wait (`count`), faded in and out over `quick` by its CSS. */
function UnsentMark({ count, role }: { count: number | null; role: MemberRole }) {
  return (
    <span className="shared-unsent" data-shown={count === null ? undefined : ''} title={count === null ? undefined : unsentWords(count, role)} role="status">
      <Icon name="history" size={16} />
    </span>
  )
}

/** The bullet's marks for a row whose decoration says it is a shared node itself; undefined for every other row. */
export function sharedBulletMarks(shared: SharedDecoration | undefined) {
  return shared?.root === true ? <SharedBulletMarks node={shared.node} /> : undefined
}

/** Another member's caret as it is drawn: where, in whose colour, and whether its flag shows. */
interface DrawnCaret {
  key: string
  name: string
  colour: TagColorName
  /** The selection it stands for: a new one is a move, which holds the line solid. */
  at: string
  x: number
  top: number
  height: number
  flag: boolean
}

/** The row's editor, found from the marks' own element. */
function editorOf(host: HTMLElement | null, blockId: string): HTMLElement | null {
  return host?.closest('.outline-item-row')?.querySelector<HTMLElement>(`.block-editor-input[data-block-id="${CSS.escape(blockId)}"]`) ?? null
}

/** Where a caret at `offset` stands on screen: measured as the user's own is, on its line and as tall as the selection's band. */
function caretBox(editor: HTMLElement, offset: number): CaretBox {
  const range = sharedRange(editor, offset, offset)
  // A document with no layout (a test's) has no boxes for a range.
  const box =
    typeof range.getClientRects === 'function' ? chooseCaretBox(editorPlaces(editor, range.startContainer, range.startOffset), { kind: 'none' }) : null
  return box ?? { x: 0, top: 0, height: 0 }
}

/** `px` on a whole device pixel, as the user's own caret is placed. */
const onPixel = (px: string): string => `round(${px}, ${String(1 / (window.devicePixelRatio || 1))}px)`

/** How far to a caret's side the pointer still asks for its name, in pixels. */
const POINTER_REACH = 5

/**
 * The key of the caret the pointer is on or beside, or null. The carets take
 * no pointer themselves, so a press beside one lands in the text; the row
 * hears the pointer move, and only while it draws a caret.
 */
function useCaretUnderPointer(host: RefObject<HTMLElement | null>, drawn: readonly DrawnCaret[]): string | null {
  const [near, setNear] = useState<string | null>(null)
  const pointer = useRef<{ clientX: number; clientY: number } | null>(null)
  useEffect(() => {
    const row = host.current?.closest<HTMLElement>('.outline-item-row')
    const look = () => {
      const origin = host.current?.getBoundingClientRect()
      if (origin === undefined || pointer.current === null) {
        setNear(null)
        return
      }
      const [x, y] = [pointer.current.clientX - origin.left, pointer.current.clientY - origin.top]
      const under = drawn.find((caret) => Math.abs(x - caret.x) <= POINTER_REACH && y >= caret.top && y <= caret.top + caret.height)
      setNear(under?.key ?? null)
    }
    const move = ({ clientX, clientY }: PointerEvent) => {
      pointer.current = { clientX, clientY }
      look()
    }
    const leave = () => {
      pointer.current = null
      look()
    }
    // With no caret left to name, the row stops hearing the pointer, and where it was is forgotten.
    if (row == null || drawn.length === 0) {
      leave()
      return
    }
    // A caret that moved may have come to the pointer, or left it.
    look()
    row.addEventListener('pointermove', move, { passive: true })
    row.addEventListener('pointerleave', leave)
    return () => {
      row.removeEventListener('pointermove', move)
      row.removeEventListener('pointerleave', leave)
    }
  }, [host, drawn])
  return near
}

/** The member a caret belongs to, from the node's roster. */
const memberOf = (view: SharedNodeView, caret: SharedCaret): SharedMember | undefined => view.members.find((member) => member.person === caret.person)

/**
 * The selections drawn as tints, one highlight per colour across the window
 * (`::highlight(shared-<colour>)` in `styles/shared.css`): the tint sits
 * behind the text, as the system's own selection does. Each row keeps its
 * own ranges in it.
 */
const tints = new Map<TagColorName, Map<object, Range[]>>()

function setTints(owner: object, ranges: ReadonlyMap<TagColorName, Range[]>): void {
  const registry = typeof CSS !== 'undefined' && 'highlights' in CSS ? CSS.highlights : null
  for (const colour of new Set([...tints.keys(), ...ranges.keys()])) {
    const byOwner = tints.get(colour) ?? new Map<object, Range[]>()
    const mine = ranges.get(colour)
    if (mine === undefined || mine.length === 0) byOwner.delete(owner)
    else byOwner.set(owner, mine)
    if (byOwner.size === 0) tints.delete(colour)
    else tints.set(colour, byOwner)
    if (registry === null) continue
    const all = [...byOwner.values()].flat()
    if (all.length === 0) registry.delete(`shared-${colour}`)
    else registry.set(`shared-${colour}`, new Highlight(...all))
  }
}

/**
 * Draws each mention in `editor` of a node this workspace doesn't hold as a private one (D4): grey, no click, and why.
 * A mention of a day of another year says the year after it, as a day the Calendar holds has it (`lib/day-years.ts`).
 */
function markMentions(editor: HTMLElement, reads: SharedRowReads, words: string): void {
  for (const pill of editor.querySelectorAll<HTMLElement>('.inline-link[data-link-id]')) {
    const id = pill.dataset['linkId'] ?? ''
    const date = dateOfId(id)
    if (date !== null && date.d !== null && date.y !== nowDate().getFullYear()) pill.dataset['year'] = String(date.y)
    if (reads.isPrivate(id)) {
      pill.dataset['private'] = ''
      // The tooltip layer moves a title it shows to `data-tip`: written once, it is left alone.
      if (pill.dataset['tip'] === undefined) pill.title = words
    } else if (pill.dataset['private'] !== undefined) {
      delete pill.dataset['private']
      pill.removeAttribute('title')
    }
  }
}

/** What a formula in a sentence shows by an attribute, with no change to the text: its value, and whether it is open. */
const SHOWN_BY = ['data-formula-value', 'class']

/** The marks over the text of row `blockId`, in the shared node `node`: on the live page alone, since nobody types in a past version. */
export function SharedRowMarks(props: { blockId: string; node: string } & Sources) {
  return useHistoryInView() ? null : <RowCarets {...props} />
}

function RowCarets({ blockId, node, replica, store }: { blockId: string; node: string } & Sources) {
  const view = useSharedNode(node, replica, store)
  const reads = useSharedRow(blockId, replica)
  const host = useRef<HTMLSpanElement>(null)
  const [drawn, setDrawn] = useState<DrawnCaret[]>([])
  const [stir, setStir] = useState(0)
  const moved = useRef(new Map<string, { at: string; until: number }>())

  // What the marks read changes: the copy (a caret, a card, a label), the editor's text, what a formula in it shows, or its width.
  useEffect(() => {
    const again = () => {
      setStir((n) => n + 1)
    }
    const stop = reads.watch(again)
    const editor = editorOf(host.current, blockId)
    const observer = new MutationObserver(again)
    if (editor !== null) observer.observe(editor, { childList: true, characterData: true, subtree: true, attributeFilter: SHOWN_BY })
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(again)
    if (editor !== null) resized?.observe(editor)
    return () => {
      stop()
      observer.disconnect()
      resized?.disconnect()
    }
  }, [reads, blockId])

  useLayoutEffect(() => {
    const editor = editorOf(host.current, blockId)
    const origin = host.current?.getBoundingClientRect()
    if (editor === null || origin === undefined || view === null) return
    markMentions(editor, reads, privateNodeWords(othersOf(view)))
    const now = Date.now()
    const next: DrawnCaret[] = []
    const ranges = new Map<TagColorName, Range[]>()
    for (const caret of reads.carets()) {
      const member = memberOf(view, caret)
      if (member === undefined) continue
      const key = `${caret.person}:${caret.device}`
      const at = `${String(caret.start)}-${String(caret.end)}`
      const was = moved.current.get(key)
      const until = was?.at === at ? was.until : now + FLAG_SHOWS_MS
      moved.current.set(key, { at, until })
      const box = caretBox(editor, caret.end)
      next.push({
        key,
        name: member.name,
        colour: member.colour,
        at,
        x: box.x - origin.left,
        top: box.top - origin.top,
        height: box.height,
        flag: until > now,
      })
      if (caret.end > caret.start) ranges.set(member.colour, [...(ranges.get(member.colour) ?? []), sharedRange(editor, caret.start, caret.end)])
    }
    for (const key of [...moved.current.keys()]) if (!next.some((caret) => caret.key === key)) moved.current.delete(key)
    setTints(host, ranges)
    setDrawn((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next))
  }, [stir, view, reads, blockId])

  // A flag goes when its time is up.
  const nextFlagEnd = Math.min(...[...moved.current.values()].map((m) => m.until).filter((until) => until > Date.now()))
  useEffect(() => {
    if (!Number.isFinite(nextFlagEnd)) return
    const timer = setTimeout(
      () => {
        setStir((n) => n + 1)
      },
      Math.max(0, nextFlagEnd - Date.now()),
    )
    return () => {
      clearTimeout(timer)
    }
  }, [nextFlagEnd])

  useEffect(
    () => () => {
      setTints(host, new Map())
    },
    [],
  )

  const near = useCaretUnderPointer(host, drawn)
  return (
    <span ref={host} className="shared-carets" aria-hidden="true">
      {drawn.map((caret) => (
        <MemberCaret key={caret.key} caret={caret} flag={caret.flag || caret.key === near} />
      ))}
    </span>
  )
}

/** Another member's caret: the user's own in their colour, with their name above it while `flag`. */
function MemberCaret({ caret, flag }: { caret: DrawnCaret; flag: boolean }) {
  return (
    <span
      className="shared-caret"
      data-flag={flag ? '' : undefined}
      style={{
        ...colourStyle(caret.colour),
        left: onPixel(`${String(caret.x)}px - var(--caret-width) / 2`),
        top: onPixel(`${String(caret.top)}px`),
        height: caret.height,
      }}
    >
      {/* A move makes a new line, so its breath starts again after the hold. */}
      <span key={caret.at} className="shared-caret-line" style={{ animationDelay: `${String(CARET_HOLD_MS)}ms` }} />
      <span className="shared-flag">{caret.name}</span>
    </span>
  )
}

/** The marks over a row's text, for a row in a shared node; undefined for every other row. */
export function sharedRowMarks(blockId: string, shared: SharedDecoration | undefined) {
  return shared === undefined ? undefined : <SharedRowMarks blockId={blockId} node={shared.node} />
}
