import { useCallback, useRef } from 'react'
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

/** What the names editor changed, against the names it shows. */
export interface NamesChange {
  renamed: NameRename[]
  removed: string[]
  added: string[]
}

/** The names a node holds with `change` made to them, and the names it renamed among them. */
function changedNames(held: readonly string[], change: NamesChange): { next: string[]; renamed: NameRename[] } {
  const renamed = change.renamed.filter(({ from }) => held.includes(from))
  const next = held.filter((name) => !change.removed.includes(name)).map((name) => renamed.find(({ from }) => from === name)?.to ?? name)
  return { next: [...next, ...change.added], renamed }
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

  // Each change in turn, made to the names the node holds by then. The
  // editor shows what it last read: before the first read that is nothing
  // (backlog #2114), and right after a change it is the list before it
  // (#2130), so a list built there would drop a name.
  const last = useRef<Promise<unknown>>(Promise.resolve())
  const inTurn = useCallback((job: () => Promise<void>): Promise<void> => {
    const done = last.current.then(job)
    last.current = done.catch(() => {
      /* why: whoever asked for that change hears of it; the next one goes on. */
    })
    return done
  }, [])

  const changeNames = useCallback(
    (change: NamesChange) =>
      inTurn(async () => {
        const held = (await localDataService.getBlock(blockId)).aliases ?? []
        const { next, renamed } = changedNames(held, change)
        if (JSON.stringify(next) === JSON.stringify(held)) return
        await localDataService.setOtherNames(blockId, next, renamed)
        bump()
      }),
    [blockId, bump, inTurn],
  )

  // The node's text changed with no typing: every editor showing it repaints,
  // as undo repaints one, and the lists that show it read it again.
  const makeMain = useCallback(
    (name: string) => inTurn(async () => {
      const after = await localDataService.makeMainName(blockId, name)
      document
        .querySelectorAll<HTMLElement>(
          `.hoist-title[data-block-id="${CSS.escape(blockId)}"], .block-editor-input[data-block-id="${CSS.escape(blockId)}"]`,
        )
        .forEach((el) => { setEditorContent(el, after.content) })
      bump()
    }),
    [blockId, bump, inTurn],
  )

  return { block, main, names, changeNames, makeMain }
}
