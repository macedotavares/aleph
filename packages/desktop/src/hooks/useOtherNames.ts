import { useCallback } from 'react'
import { useDataVersion } from '../contexts/DataVersion.js'
import { setEditorContent } from '../lib/editor-dom.js'
import { contentToPlainText } from '../lib/render-links.js'
import { localDataService } from '../services/local-data-service.js'
import { useBlock } from './useBlock.js'

/** A name the names editor changed in place: the labels that said it follow. */
export interface NameRename {
  from: string
  to: string
}

/**
 * A node's other names (docs/plans/other-names.md): what the names editor
 * and the "Also" line show, and the changes the editor makes, each one undo
 * step.
 */
export function useOtherNames(blockId: string) {
  const { block } = useBlock(blockId)
  const { bump } = useDataVersion()
  const main = block ? contentToPlainText(block.content) : ''
  const names = block?.aliases ?? []

  const setNames = useCallback(
    async (next: string[], renamed: NameRename[] = []) => {
      await localDataService.setOtherNames(blockId, next, renamed)
      bump()
    },
    [blockId, bump],
  )

  // The editor lists no names until the node is read, and its field takes
  // typing before then. A name added in that time joins the names the node
  // holds: the editor's own list would replace them with that one name.
  const addName = useCallback(
    async (name: string) => {
      const held = (await localDataService.getBlock(blockId)).aliases ?? []
      await setNames([...held, name])
    },
    [blockId, setNames],
  )

  // The node's text changed with no typing: every editor showing it repaints,
  // as undo repaints one, and the lists that show it read it again.
  const makeMain = useCallback(
    async (name: string) => {
      const after = await localDataService.makeMainName(blockId, name)
      document
        .querySelectorAll<HTMLElement>(
          `.hoist-title[data-block-id="${CSS.escape(blockId)}"], .block-editor-input[data-block-id="${CSS.escape(blockId)}"]`,
        )
        .forEach((el) => { setEditorContent(el, after.content) })
      bump()
    },
    [blockId, bump],
  )

  return { block, main, names, setNames, addName, makeMain }
}
