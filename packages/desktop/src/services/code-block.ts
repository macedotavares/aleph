// Making and unmaking code blocks (C3, docs/plans/code-and-type.md), each
// one undo step. Every surface goes through here: the ``` typed on a row,
// the menu's entries, Backspace in an empty block, the language picker.

import { CODE_KIND, generateNKeysBetween, withHeaderLanguage, type Placement, present } from '@aleph/shared'
import { contentToPlainText } from '../lib/render-links.js'
import { historyStore } from './history/index.js'
import { localDataService } from './local-data-service.js'

/** Asks a row's editor to save what it holds now (`useBlockEditor`). */
export const FLUSH_EDIT_EVENT = 'aleph:flush-edit'

/** The row's pending save goes now, so what follows reads the row as typed. */
export function flushEdit(editor: HTMLElement | null | undefined): void {
  editor?.dispatchEvent(new CustomEvent(FLUSH_EDIT_EVENT))
}

/** A row becomes a code block, its text the code: a link reads as its label. */
export async function turnIntoCode(blockId: string, content: string): Promise<void> {
  const code = contentToPlainText(content)
  await historyStore.batch('turn-into-code', async () => {
    if (code !== content) await localDataService.updateBlock(blockId, code, null)
    await localDataService.setBlockKind(blockId, CODE_KIND)
  }, blockId)
}

/**
 * "```" typed alone on a plain row: an empty code block. The backticks left
 * the editor already; the store may still hold some of them.
 */
export async function codeFromPrefix(blockId: string): Promise<void> {
  await historyStore.batch('code-prefix', async () => {
    await localDataService.setBlockKind(blockId, CODE_KIND)
    await localDataService.updateBlock(blockId, '', null)
  }, blockId)
}

/** An empty code block becomes a plain row again (Backspace). */
export async function unmakeEmptyCode(blockId: string): Promise<void> {
  await historyStore.batch('code-to-plain', () => localDataService.setBlockKind(blockId, null), blockId)
}

/**
 * A code block becomes rows: its first line with text stays in the block,
 * now a plain row, and each further line with text is a row after it. The
 * text is set while the block is still code, so undo brings the code back
 * whole.
 */
export async function turnIntoText(blockId: string, code: string, placement: Placement): Promise<void> {
  const lines = code.split('\n').map(l => l.trim()).filter(l => l !== '')
  const [first = '', ...rest] = lines
  const siblings = rest.length > 0 && placement.parentId !== null ? await localDataService.getChildren(placement.parentId) : []
  const next = siblings.find(s => s.placement.position > placement.position)?.placement.position ?? null
  await historyStore.batch('code-to-text', async () => {
    if (first !== code) await localDataService.updateBlock(blockId, first, null)
    await localDataService.setBlockKind(blockId, null)
    if (placement.parentId === null || rest.length === 0) return
    const keys = generateNKeysBetween(placement.position, next, rest.length)
    for (const [i, line] of rest.entries()) {
      await localDataService.createBlock(line, null, placement.parentId, present(keys[i]))
    }
  }, blockId)
}

/** Name the block's language (an Org name), or none, keeping the rest of its header. */
export async function setCodeLanguage(blockId: string, header: string | null, org: string | null): Promise<void> {
  await localDataService.setCodeHeader(blockId, withHeaderLanguage(header, org))
}
