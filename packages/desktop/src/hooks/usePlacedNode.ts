// A row of the reader's that is someone's node (docs/plans/network-2-links.md,
// section 8) reads as a clone's row does, through the same `PillWidget`: the
// node's own text, no link's ink or line, with the caret beside it and never
// in it. The reader can't change the node, so a double press opens no editor.
// Text typed beside it makes the row one of the reader's own that mentions the
// node, and there the node is a link (D8 of docs/plans/n5-remote-nodes.md).
// While the row's editor is open, as a paste leaves it, the editor stays.

import { useCallback, useEffect, useRef } from 'react'
import type { Block } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useOutlinerContext } from '../contexts/OutlinerContext.js'
import { typeHeldKeysInto } from '../lib/held-keys.js'
import { reifiedPillContent } from '../lib/render-links.js'
import { localDataService } from '../services/local-data-service.js'

/** The node's text while the row shows it in place of its editor, else null; and what a key typed beside it does. */
export function usePlacedNode(
  block: Block,
  text: string | null,
): { placedText: string | null; typeBesideNode: (char: string, side: 'left' | 'right') => Promise<void> } {
  const { bump } = useDataVersion()
  const { requestFocus } = useOutlinerContext()
  // Where the caret goes in the editor that takes the node's place: after the character typed.
  const caret = useRef<{ at: number | undefined } | null>(null)
  const { id, content } = block
  useEffect(() => {
    if (text !== null || caret.current === null) return
    requestFocus(id, caret.current.at)
    caret.current = null
  }, [text, id, requestFocus])
  const typeBesideNode = useCallback(
    async (char: string, side: 'left' | 'right') => {
      // A second key before the editor stands is held for it.
      if (caret.current !== null) return
      caret.current = { at: side === 'left' ? 1 : undefined }
      await typeHeldKeysInto(
        (editor) => editor.dataset['blockId'] === id,
        async () => {
          await localDataService.updateBlock(id, reifiedPillContent(char, content, side), null)
          bump()
        },
      )
    },
    [id, content, bump],
  )
  return { placedText: text, typeBesideNode }
}
