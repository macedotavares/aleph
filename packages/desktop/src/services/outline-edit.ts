// A row's gesture at its key (P4, docs/plans/p4-instant-row-move.md): the
// window lands the edit in the lists it shows (`DataVersion`'s `landEdit`),
// records its undo step, and sends the edit to the main process, which
// applies it in one transaction. A refusal reads the lists again, so the
// rows go back where the main process keeps them, and the step goes.

import { CODE_KIND, codeTitle, formatOrgLink, type BlockWithPlacement, type OutlineEdit, type OutlineOp, type WrapperMade } from '@aleph/shared'
import { flattenOrgLabel, parseSolePlacementHeading } from '@aleph/org'
import type { EditLanding } from '../contexts/DataVersion.js'
import { bridgeLandEdit, bridgeSettleEdit } from './data-version-bridge.js'
import { historyStore } from './history/history-store.js'
import type { Command } from './history/types.js'
import { rawLocalDataService } from './local-data-service.js'

export interface AtKey extends EditLanding {
  /** The undo step's label. */
  label: string
  edit: OutlineEdit
  /** Lists the gesture holds off screen: a closed row's rows, read ahead. */
  lists?: ReadonlyMap<string, readonly BlockWithPlacement[]>
  /** The row the caret is in: an undo puts the caret back there. */
  primaryBlockId: string
  /** The main process refused the edit, and its rows have gone back. */
  onRefused?: () => void
}

/**
 * Make a gesture at its key. False when no list on screen shows what it
 * changes: the caller goes the main process's way.
 */
export function editAtKey(made: AtKey): boolean {
  const { edit } = made
  const seq = bridgeLandEdit(edit.ops, made.lists, made)
  if (seq === null) return false
  const step = historyStore.recordStep(made.label, edit.ops.map(commandOf), made.primaryBlockId)
  rawLocalDataService.applyOutlineEdit(edit).then(
    () => bridgeSettleEdit(seq, true),
    (err: unknown) => {
      console.warn('[edit] refused by the main process', err)
      bridgeSettleEdit(seq, false)
      if (step !== null) historyStore.dropStep(step)
      made.onRefused?.()
    },
  )
  return true
}

/** An op as the undo step's command, which undo replays backwards. */
function commandOf(op: OutlineOp): Command {
  switch (op.kind) {
    case 'move':
      return {
        kind: 'movePlacement',
        placementId: op.placementId,
        oldParentId: op.from.parentId,
        oldPos: op.from.position,
        newParentId: op.to.parentId,
        newPos: op.to.position,
      }
    case 'reify':
      return {
        kind: 'reifyPlacementToWrapper',
        placementId: op.placementId,
        canonicalBlockId: op.canonicalId,
        wrapperBlockId: op.wrapperId,
        wasReference: op.wasReference,
      }
  }
}

/**
 * The wrapper a clone becomes under a Tab (the clone rule), as
 * `reifyPlacementToWrapper` makes it: a new block whose text is one link to
 * the node, labelled with its text flattened (a code block's title), with an
 * id and a time made here. A node that is one link already is a wrapper as
 * it is: `'as-is'`.
 */
export function wrapperFor(clone: BlockWithPlacement): WrapperMade | 'as-is' {
  const isCode = clone.block.kind === CODE_KIND
  if (!isCode && clone.block.content !== '' && parseSolePlacementHeading(clone.block.content) !== null) return 'as-is'
  const label = isCode ? codeTitle(clone.block.content) : flattenOrgLabel(clone.block.content)
  return { id: crypto.randomUUID(), content: formatOrgLink(clone.block.id, label), at: Date.now() }
}
