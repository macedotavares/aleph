// What another person's node brings to a row (docs/plans/n5-remote-nodes.md,
// 4.6, D8, D22 and D23), all of it read only: a decoration of the row
// primitive (rule §10), which `OutlineItem` draws before the row's text, after
// its last word, at its end and under it, and `useRowChildren` after the row's
// own rows.
//
// The row that takes it is one of the reader's whose whole text is a
// reference, with no row of theirs under it: it is the node in that place, and
// its text is the node's (`usePlacedNode`). Before the text, the node's box,
// which takes no press, and its icon; after it, the node's tags as neutral
// chips; at the end, the mark that says who wrote it; under it, the node's
// note and, for a state that isn't "shown", the line saying why. The rows under the node are the node's own
// (`RemoteRows`). Every other row returns null at once, after one test of its
// text's first characters, and subscribes to nothing.
//
// Motion (design-system, Motion): the line arrives over `base` and leaves
// over `quick` (rule 4), both `quick` under reduced motion through `tween`;
// a row that mounts with it shows it at once (rule 2). A new copy changes the
// chips, the note and the line in place, with no travel. The mark's ink
// tweens over `quick` (rule 6, `RemoteMark`).

import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { isRemoteRowId, NOTE_MOST, parseRemoteRowId, remoteRowId, soleReference, type RemoteHead, type RemoteReference, type RemoteRow } from '@aleph/shared'
import { now } from '@aleph/shared/clock'
import { useCollapseContext } from '../../contexts/CollapseContext.js'
import { rowsRead, useReadingOn, useRemoteHead } from '../../hooks/useRemoteNode.js'
import { setEditorContent } from '../../lib/editor-dom.js'
import { MOTION, tween } from '../../lib/motion.js'
import { cutHint, stateLine } from '../../lib/remote-words.js'
import { contentToPlainText } from '../../lib/render-links.js'
import { nodeIconMark } from '../NodeIcon.js'
import { RemoteMark } from '../RemoteMark.js'
import { TaskCheckbox } from '../TaskCheckbox.js'
import type { OutlineItemProps } from './row-shared'

/** What another person's node brings to a row, and where the rows under the row are read. */
export interface RowRemote {
  /** The node's own text, or the name the row holds while the node is first read; null while nothing of the node can be shown, and the row is the link it holds. */
  text: string | null
  /** Before the row's text, in place of the row's own icon: the node's box and its icon. Null with neither. */
  lead: ReactNode
  /** The node's tags, after the text's last word as any row's are (`RowTagChips`). */
  tags: readonly string[]
  /** At the row's end: whose node it is. */
  mark: ReactNode
  /** Under the row's text: the node's note and the line for a state that isn't "shown". Null with neither. */
  under: ReactNode
  /** Something is under the node, properties or rows, and this row may open it. */
  holds: boolean
  /** The node this row is. */
  reference: RemoteReference
}

const NO_TAGS: readonly string[] = []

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
  // The reference the row's whole text is, tested from its first characters.
  const candidate = own.rows || isRemoteRowId(item.block.id) ? null : soleReference(item.block.content)
  const on = useReadingOn(candidate !== null)
  const reference = on ? candidate : null
  const head = useRemoteHead(reference)
  if (reference === null || head?.state === 'not-allowed') return null
  return referenceRow(reference, head, item.block.content, own.task)
}

/**
 * A row of the reader's that is a node opens the first time the row shows the
 * rows under it (4.6), whether an edit made it or not: a row seeded from the
 * file, from another computer or from Emacs opens as soon as the node is read.
 * A row its open editor has changed, as a paste does, opens when the editor
 * closes. The rows are read first, for however long their instance takes: a
 * body opened before them stood empty, and they came in one frame.
 * `editingFrom` is the text the row held as its editor opened, null with no
 * editor. What was shown is kept beside the fold state, under a `remoteshown:`
 * key, so a row the reader folds again stays folded.
 */
export function useOpensFirstNode(remote: RowRemote | null, block: { id: string; content: string }, editingFrom: string | null, collapseKey: string): void {
  const { isCollapsed, ensureExpanded } = useCollapseContext()
  const node = remote?.holds === true && !isRemoteRowId(block.id) ? remoteRowId(remote.reference) : null
  const changing = editingFrom !== null && editingFrom !== block.content
  useEffect(() => {
    if (node === null || changing) return
    const shown = `remoteshown:${collapseKey}:${parseRemoteRowId(node)?.id ?? node}`
    if (!isCollapsed(shown)) return
    let current = true
    void rowsRead(node).then(() => {
      if (!current) return
      ensureExpanded(shown)
      ensureExpanded(collapseKey)
    })
    return () => {
      current = false
    }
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

/** A row of the reader's that is the node its reference names. */
function referenceRow(reference: RemoteReference, head: RemoteHead | null, content: string, ownTask: boolean): RowRemote {
  const row = head?.row ?? null
  const reading = head === null || head.state === 'reading'
  const box = row?.task != null && !ownTask ? <TaskCheckbox state={row.task} onToggle={noop} className="is-remote" /> : null
  const icon = row === null ? null : nodeIconMark(row.icon ?? undefined, 'node-icon--row')
  return {
    text: row?.content ?? (reading ? contentToPlainText(content) : null),
    lead:
      box === null && icon === null ? null : (
        <>
          {box}
          {icon}
        </>
      ),
    tags: row?.tags ?? NO_TAGS,
    mark: <RemoteMark reference={reference} head={head} />,
    under: <ReferenceUnder row={row} line={head === null ? null : stateLine(head, now())} />,
    holds: row !== null && row.rows + row.fields > 0,
    reference,
  }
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
