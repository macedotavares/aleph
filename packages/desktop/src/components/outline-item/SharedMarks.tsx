// What a row of a node shared with other people shows of them
// (docs/plans/shared-node.md, step 8): decorations on the one row primitive,
// keyed off the row's `shared` decoration (`lib/decoration.ts`, rule 10).
//
//   SharedBulletMarks  on the shared node's own bullet: the other members'
//                      initials, one or two discs and then "+n", each in the
//                      member's colour while they have the node open and in
//                      the muted ink while they don't; beside them, the
//                      "not yet sent" mark once a change has waited 2 s.
//   SharedRowMarks     over a row's text: each other member's caret, a line in
//                      their colour with a flag naming them for 2 s after it
//                      moves and on hover, and their selection as a tint of
//                      their colour behind the text; and each mention of a
//                      node this workspace doesn't hold drawn grey, taking no
//                      click and naming whose node it is.
//
// The motion (design-system, Motion): the discs and the mark fade in and out
// over `quick`; a caret's line moves with no animation (motion rule 1) and
// its flag fades over `quick`; a selection's tint and a private mention
// change at once. The sizes come from the bullet's box and the type scale's
// smallest step (`styles/shared.css`).

import { useHistoryInView } from '../../contexts/HistoryContext.js'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { AnimatePresence, motion, type MotionStyle } from 'motion/react'
import { isRemoteRowId, type SharedMember, type SharedNodeView, type TagColorName } from '@aleph/shared'
import { Icon } from '../Icon.js'
import { MOTION, tween } from '../../lib/motion.js'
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
import type { Decoration, SharedDecoration } from '../../lib/decoration.js'
import { ReleaseMark } from './PublishedMark.js'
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
      <UnsentMark count={view.send.state === 'waiting' ? view.send.count : null} />
    </span>
  )
}

function MemberDisc({ member }: { member: SharedMember }) {
  return (
    <motion.span className="shared-disc" data-here={member.here ? '' : undefined} style={colourStyle(member.colour) as MotionStyle} {...FADE}>
      {member.initials}
    </motion.span>
  )
}

/** The "not yet sent" mark: mounted with the bullet's marks, shown while changes wait (`count`), faded in and out over `quick` by its CSS. */
function UnsentMark({ count }: { count: number | null }) {
  return (
    <span className="shared-unsent" data-shown={count === null ? undefined : ''} title={count === null ? undefined : unsentWords(count)} role="status">
      <Icon name="history" size={16} />
    </span>
  )
}

/** What a node's row says of it when the person can't change it: that it is no longer shared, or that they can only read it. Its own page says so under the title (`SharedPageLine`). */
function SharedChip({ node }: { node: string }) {
  const view = useSharedNode(node)
  if (view === null || view.owner || (!view.ended && view.lock !== 'none')) return null
  return <span className="chip chip--muted row-inline-chip">{view.ended ? 'No longer shared' : 'Can view'}</span>
}

/** `decoration` with the shared node's own chip after the others; every other row's as it came. */
export function withSharedChip(decoration: Decoration): Decoration {
  const { shared, trailingChips } = decoration
  return shared?.root === true
    ? { ...decoration, trailingChips: [...trailingChips, <SharedChip key="shared" node={shared.node} />, <ReleaseMark key="release" blockId={shared.node} />] }
    : decoration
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
  left: number
  top: number
  height: number
  flag: boolean
}

/** The row's editor, found from the marks' own element. */
function editorOf(host: HTMLElement | null, blockId: string): HTMLElement | null {
  return host?.closest('.outline-item-row')?.querySelector<HTMLElement>(`.block-editor-input[data-block-id="${CSS.escape(blockId)}"]`) ?? null
}

/** Where a collapsed range stands on screen; the editor's first line where the range has no box (an empty row). */
function caretBox(range: Range, editor: HTMLElement): { left: number; top: number; height: number } {
  // A document with no layout (a test's) has no boxes for a range.
  const rects = typeof range.getClientRects === 'function' ? range.getClientRects() : []
  const rect = rects.length > 0 ? rects[rects.length - 1] : undefined
  if (rect !== undefined && rect.height > 0) return { left: rect.left, top: rect.top, height: rect.height }
  const box = editor.getBoundingClientRect()
  const style = getComputedStyle(editor)
  const line = Number.parseFloat(style.lineHeight)
  return {
    left: box.left + (Number.parseFloat(style.paddingLeft) || 0),
    top: box.top + (Number.parseFloat(style.paddingTop) || 0),
    height: Number.isFinite(line) ? line : box.height,
  }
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

/** Draws each mention in `editor` of a node this workspace doesn't hold as a private one (D4): grey, no click, and why. */
function markPrivate(editor: HTMLElement, reads: SharedRowReads, words: string): void {
  for (const pill of editor.querySelectorAll<HTMLElement>('.inline-link[data-link-id]')) {
    const id = pill.dataset['linkId'] ?? ''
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

  // What the marks read changes: the copy (a caret, a card, a label), the editor's text, or its width.
  useEffect(() => {
    const again = () => {
      setStir((n) => n + 1)
    }
    const stop = reads.watch(again)
    const editor = editorOf(host.current, blockId)
    const observer = new MutationObserver(again)
    if (editor !== null) observer.observe(editor, { childList: true, characterData: true, subtree: true })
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
    markPrivate(editor, reads, privateNodeWords(othersOf(view)))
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
      const box = caretBox(sharedRange(editor, caret.end, caret.end), editor)
      next.push({
        key,
        name: member.name,
        colour: member.colour,
        left: box.left - origin.left,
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

  return (
    <span ref={host} className="shared-carets" aria-hidden="true">
      {drawn.map((caret) => (
        <span
          key={caret.key}
          className="shared-caret"
          data-flag={caret.flag ? '' : undefined}
          style={{ ...colourStyle(caret.colour), left: caret.left, top: caret.top, height: caret.height }}
        >
          <span className="shared-flag">{caret.name}</span>
        </span>
      ))}
    </span>
  )
}

/** The marks over a row's text, for a row in a shared node; undefined for every other row, another person's public one included, which nobody else is in. */
export function sharedRowMarks(blockId: string, shared: SharedDecoration | undefined) {
  return shared === undefined || isRemoteRowId(shared.node) ? undefined : <SharedRowMarks blockId={blockId} node={shared.node} />
}
