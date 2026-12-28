// What another person's node brings to a row (docs/plans/n5-remote-nodes.md,
// 4.6, D8, D22 and D23), all of it read only: a decoration of the row
// primitive (rule §10), which `OutlineItem` draws in three places, its lead,
// its extras and what stands under its text, and `useRowChildren` after the
// row's own rows.
//
// Two rows take it. A row of the reader's whose whole text is a reference,
// with no row of theirs under it, is the node in that place: before the pill,
// the node's box, which takes no press, and its icon; after it, the node's
// tags as neutral chips and the mark that says who wrote it; under its text,
// the node's note and, for a state that isn't "shown", the line saying why.
// And a row drawn for one of the rows under such a node, whose id starts with
// `remote:`: its icon and its tags, and the line for a row that can't be
// shown. Every other row returns null at once, after one test of its text's
// first characters, and subscribes to nothing.
//
// Motion (design-system, Motion): the line arrives over `base` and leaves
// over `quick` (rule 4), both `quick` under reduced motion through `tween`;
// a row that mounts with it shows it at once (rule 2). A new copy changes the
// chips, the note and the line in place, with no travel. The mark's ink
// tweens over `quick` (rule 6, `RemoteMark`).

import { createContext, useContext, useEffect, useRef, useSyncExternalStore, type ReactNode, type RefObject } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  NOTE_MOST,
  parseRemoteRowId,
  ROW_TEXT_MOST,
  soleReference,
  type RemoteHead,
  type RemoteReference,
  type RemoteRow,
  type RemoteState,
} from '@aleph/shared'
import { now } from '@aleph/shared/clock'
import { useCollapseContext } from '../../contexts/CollapseContext.js'
import { useReadingOn, useRemoteHead } from '../../hooks/useRemoteNode.js'
import { setEditorContent } from '../../lib/editor-dom.js'
import { MOTION, tween } from '../../lib/motion.js'
import { rowOf, subscribeRemoteNodes } from '../../lib/remote-nodes.js'
import { cutHint, moreTags, stateLine } from '../../lib/remote-words.js'
import { nodeIconMark } from '../NodeIcon.js'
import { RemoteMark } from '../RemoteMark.js'
import { TagChip } from '../TagChip.js'
import { TaskCheckbox } from '../TaskCheckbox.js'
import type { OutlineItemProps } from './row-shared'

/**
 * The node a list of rows drawn for another person's node stands in, given by
 * `RemoteRows` to the rows it draws: the reference whose node they are read
 * in, the level they stand at under it (1 for the rows right under the node,
 * 0 for the node itself in a portal), and the author's ids above them, from
 * the node down to their parent.
 */
export interface RemoteNodeScope {
  reference: RemoteReference
  depth: number
  ancestors: readonly string[]
}

export const RemoteNodeContext = createContext<RemoteNodeScope | null>(null)

/** What another person's node brings to a row, and where the rows under the row are read. */
export interface RowRemote {
  /** Before the row's text, in place of the row's own icon: the node's box and its icon. Null with neither. */
  lead: ReactNode
  /** The hover of the row's own text when it was cut to its limit. */
  textTitle?: string | undefined
  /** At the row's end: the node's tags, and on a row that is the node, its mark. */
  extras: ReactNode
  /** Under the row's text: the node's note and the line for a state that isn't "shown". Null with neither. */
  under: ReactNode
  /** Something is under the node, properties or rows, and this row may open it. */
  holds: boolean
  /** The reference the rows under this row are read in, the node they stand under, and their level under it. */
  reference: RemoteReference
  parentId: string
  depth: number
}

/** The beginning of every row id `remoteRowId` makes. */
const REMOTE_ROW = 'remote:'

/** Whether `id` is a row drawn for another person's node (D22): no block of the reader's has it. */
export const isRemoteRowId = (id: string): boolean => id.startsWith(REMOTE_ROW)

/** A subscription to nothing, for a row that is no row of another person's. */
const NO_SUBSCRIPTION = (): (() => void) => () => undefined

/** A box the reader can't tick: the node's own, as its author left it. */
function noop(): void {
  /* another person's box takes no press */
}

/**
 * What another person's node brings to the row `item`, or null. `own` says
 * whether the reader's row has rows of its own under it and is a task of the
 * reader's: a row with rows of its own mentions the node and isn't it (D8),
 * and a task of the reader's keeps its own box.
 */
export function useRowRemote(item: OutlineItemProps['item'], own: { rows: boolean; task: boolean }): RowRemote | null {
  const id = item.block.id
  const drawn = isRemoteRowId(id)
  const scope = useContext(RemoteNodeContext)
  // A row drawn for another person's node: its facts from the window's store, followed as it changes.
  const row = useSyncExternalStore(drawn ? subscribeRemoteNodes : NO_SUBSCRIPTION, () => (drawn ? rowOf(id) : null))
  // A row of the reader's: the reference its whole text is, tested from its first characters.
  const candidate = drawn || own.rows ? null : soleReference(item.block.content)
  const on = useReadingOn(candidate !== null)
  const reference = on ? candidate : null
  const head = useRemoteHead(reference)
  if (drawn) return scope === null ? null : drawnRow(id, row, scope)
  if (reference === null || head?.state === 'not-allowed') return null
  return referenceRow(reference, head, own.task)
}

/**
 * A row of the reader's that is a node opens the first time the row shows the
 * rows under it (4.6), whether an edit made it or not: a row seeded from the
 * file, from another computer or from Emacs opens as soon as the node is read.
 * A row its open editor has changed, as a paste does, opens when the editor
 * closes. `editingFrom` is the text the row held as its editor opened, null
 * with no editor. What was shown is kept beside the fold state, under a
 * `remoteshown:` key, so a row the reader folds again stays folded.
 */
export function useOpensFirstNode(remote: RowRemote | null, block: { id: string; content: string }, editingFrom: string | null, collapseKey: string): void {
  const { isCollapsed, ensureExpanded } = useCollapseContext()
  const node = remote?.holds === true && !isRemoteRowId(block.id) ? remote.reference.id : null
  const changing = editingFrom !== null && editingFrom !== block.content
  useEffect(() => {
    if (node === null || changing) return
    const shown = `remoteshown:${collapseKey}:${node}`
    if (!isCollapsed(shown)) return
    ensureExpanded(shown)
    ensureExpanded(collapseKey)
  }, [node, changing, collapseKey, isCollapsed, ensureExpanded])
}

/**
 * The text of a row drawn for another person's node, taken in place by its
 * editor at each new copy. An editor takes new text only from the reader's
 * own writes (`useOutsideText`), and no write of the reader's reaches such a
 * row (D22). Any other row is left to its editor.
 */
export function useRemoteRowText(divRef: RefObject<HTMLElement | null>, id: string, content: string): void {
  const drawn = useRef(content)
  useEffect(() => {
    const el = divRef.current
    if (!isRemoteRowId(id) || el === null || drawn.current === content) return
    drawn.current = content
    setEditorContent(el, content)
  }, [divRef, id, content])
}

/** A row drawn for one of the rows under another person's node. */
function drawnRow(id: string, row: RemoteRow | null, scope: RemoteNodeScope): RowRemote | null {
  const at = parseRemoteRowId(id)
  if (at === null) return null
  // A node that is its own ancestor shows nothing under it, and the levels end at `DEPTH_MOST` with a line (`RemoteRows`).
  const holds = row !== null && row.rows + row.fields > 0 && !scope.ancestors.includes(at.id)
  const line = row?.state === undefined ? null : rowLine(scope.reference, row.state)
  return {
    lead: row === null ? null : nodeIconMark(row.icon ?? undefined, 'node-icon--row'),
    textTitle: row?.cut ? cutHint(ROW_TEXT_MOST) : undefined,
    extras: row === null ? null : <RemoteTags row={row} />,
    under: line === null && (row?.note ?? '') === '' ? null : <ReferenceUnder row={row} line={line} />,
    holds,
    reference: scope.reference,
    parentId: at.id,
    depth: scope.depth + 1,
  }
}

/** A row of the reader's that is the node its reference names. */
function referenceRow(reference: RemoteReference, head: RemoteHead | null, ownTask: boolean): RowRemote {
  const row = head?.row ?? null
  const box = row?.task != null && !ownTask ? <TaskCheckbox state={row.task} onToggle={noop} className="is-remote" /> : null
  const icon = row === null ? null : nodeIconMark(row.icon ?? undefined, 'node-icon--row')
  return {
    lead:
      box === null && icon === null ? null : (
        <>
          {box}
          {icon}
        </>
      ),
    extras: (
      <>
        {row !== null && <RemoteTags row={row} />}
        <RemoteMark reference={reference} head={head} />
      </>
    ),
    under: <ReferenceUnder row={row} line={head === null ? null : stateLine(head, now())} />,
    holds: row !== null && row.rows + row.fields > 0,
    reference,
    parentId: reference.id,
    depth: 1,
  }
}

/** The line for a row under a node that can't be shown, such as one too large to keep. */
function rowLine(reference: RemoteReference, state: RemoteState): string | null {
  return stateLine({ reference, state, row: null, name: null, author: null, readAt: null }, now())
}

/** A node's tags, as chips that open nothing and take no remove, and one counting the tags past them. */
function RemoteTags({ row }: { row: RemoteRow }) {
  if (row.tags.length === 0 && row.moreTags === 0) return null
  return (
    <div className="block-tags remote-tags">
      {row.tags.map((tag) => (
        <TagChip key={tag} tag={tag} readOnly neutral />
      ))}
      {row.moreTags > 0 && <span className="block-tag block-tag--readonly remote-tag remote-tag--more">{moreTags(row.moreTags)}</span>}
    </div>
  )
}

/** The node's note under its row, and the line for a state that isn't "shown", which arrives and leaves. */
function ReferenceUnder({ row, line }: { row: RemoteRow | null; line: string | null }) {
  const note = row?.note ?? null
  return (
    <>
      {note !== null && note !== '' && (
        <p className="block-note block-note--row remote-note" title={row?.noteCut ? cutHint(NOTE_MOST) : undefined}>
          {note}
        </p>
      )}
      <AnimatePresence initial={false}>
        {line !== null && (
          <motion.p
            key="line"
            className="remote-note remote-note--state"
            role="status"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: tween(MOTION.base) }}
            exit={{ opacity: 0, transition: tween(MOTION.quick) }}
          >
            {line}
          </motion.p>
        )}
      </AnimatePresence>
    </>
  )
}
