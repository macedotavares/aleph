// Making and unmaking a formula row the main process's way (FX2,
// docs/plans/fx2-formula-rows.md 2.5), where the window's rule can't make it
// at the key: the row's kind and its text change as one write, one undo step,
// which replays as the same write backwards.

import { FORMULA_KIND, type BlockKind } from '@aleph/shared'
import { historyStore } from './history/index.js'
import { rawLocalDataService } from './local-data-service.js'

/** The undo steps' names, in words (docs/plans/fx2-formula-rows.md 2.7), at the key and the main process's way alike. */
export const MAKE_FORMULA = 'Make formula'
export const MAKE_PLAIN_TEXT = 'Make plain text'

/** The row's kind and its text written together, and the step that writes them back. */
async function kindWithText(
  label: string,
  blockId: string,
  text: { before: string; after: string },
  kind: { before: BlockKind | null; after: BlockKind | null },
): Promise<void> {
  await rawLocalDataService.applyOutlineEdit({
    ops: [{ kind: 'text', blockId, content: text.after, before: text.before, at: Date.now(), rowKind: kind }],
  })
  historyStore.recordStep(
    label,
    [{ kind: 'updateBlock', blockId, before: text.before, after: text.after, beforeKind: kind.before, afterKind: kind.after }],
    blockId,
  )
}

/** `=` typed alone on an empty plain row: a formula, its text `=`. Its undo leaves the row plain and empty, as the typing before it left it. */
export async function formulaFromPrefix(blockId: string): Promise<void> {
  await kindWithText(MAKE_FORMULA, blockId, { before: '', after: '=' }, { before: null, after: FORMULA_KIND })
}

/** Backspace on a formula's `=` alone: a plain empty row again. */
export async function unmakeFormula(blockId: string): Promise<void> {
  await kindWithText(MAKE_PLAIN_TEXT, blockId, { before: '=', after: '' }, { before: FORMULA_KIND, after: null })
}
