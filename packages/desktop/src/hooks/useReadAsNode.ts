// "Read as a node" on a web link's toolbar and menu (docs/plans/n5-remote-nodes.md,
// 4.1): the way to make a page address into a reference after a paste made
// while its instance didn't answer, and to say yes to the instance of a
// reference that was never read. It reads the node as a paste does and
// rewrites the link as the paste does, one undo step of the row.
import { useCallback } from 'react'
import type { RefObject } from 'react'
import { parsePageAddress, parseReferenceAddress } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { flushTextEdit } from '../services/history/index.js'
import { localDataService } from '../services/local-data-service.js'
import { publishedDataService } from '../services/published-data-service.js'
import { serializeEditorDOM, setEditorContent } from '../lib/editor-dom.js'
import { withResolvedText } from '../lib/remote-paste.js'
import { resolveFailure } from '../lib/remote-words.js'
import { showToast } from '../lib/toast.js'
import { useReadingOn, useRemoteHead } from './useRemoteNode.js'

/**
 * Whether a web link to `url` offers "Read as a node": with reading on, a page
 * address, or a reference's address whose instance has no yes yet. Null, or
 * any other address, offers nothing.
 */
export function useReadsAsNode(url: string | null): boolean {
  const reading = useReadingOn()
  const reference = url === null ? null : parseReferenceAddress(url)
  const head = useRemoteHead(reference)
  if (!reading || url === null) return false
  return parsePageAddress(url) !== null || head?.state === 'not-allowed'
}

/**
 * Reads the node a web link of the row `blockId` names, then points every link
 * of the row to that address at the reference, named with the node's name when
 * its label was the address. A failure says why in a toast and leaves the link;
 * so does a row whose text changed while the node was read.
 */
export function useReadAsNode(divRef: RefObject<HTMLElement | null>, blockId: string): (url: string) => Promise<void> {
  const { bump } = useDataVersion()
  return useCallback(
    async (url: string) => {
      const before = divRef.current === null ? null : serializeEditorDOM(divRef.current)
      let resolved
      try {
        resolved = await publishedDataService.resolveRemote(url)
      } catch {
        // why: a window with no reading bridge leaves the link as it is.
        return
      }
      if (!resolved.ok) {
        showToast(resolveFailure(resolved), [], { failed: true })
        return
      }
      const editor = divRef.current
      if (editor === null || before === null || serializeEditorDOM(editor) !== before) return
      const next = withResolvedText(before, url, resolved)
      if (next === before) return
      // Typing still being coalesced is its own undo step, as Edit link's.
      flushTextEdit()
      setEditorContent(editor, next)
      await localDataService.updateBlock(blockId, next, null)
      bump()
    },
    [divRef, blockId, bump],
  )
}
