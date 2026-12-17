import { useMemo } from 'react'
import { chooseCover, coverFromFiles, setNodeCover } from '../services/node-looks.js'
import { bridgeBump } from '../services/data-version-bridge.js'
import { showToast } from '../lib/toast.js'

/** A page's cover set from the chooser or a drop, or taken away: each one undo step. */
export interface CoverActions {
  /** Opens the file chooser; the picture chosen becomes the cover. */
  choose: (id: string) => Promise<void>
  /** The first picture among dropped files becomes the cover; with none, a toast says why. */
  drop: (id: string, files: readonly File[]) => Promise<void>
  remove: (id: string) => Promise<void>
}

/**
 * A page's cover (docs/plans/page-icons-and-covers.md): set from the file
 * chooser or a drop, or taken away, shown at once on its page.
 */
export function useCoverActions(): CoverActions {
  return useMemo(() => {
    const shown = (id: string) => {
      bridgeBump([`block:${id}`])
    }
    return {
      choose: async (id) => {
        if (await chooseCover(id)) shown(id)
      },
      drop: async (id, files) => {
        if (await coverFromFiles(id, files)) shown(id)
        else showToast('That file isn’t a picture, so it can’t be a cover.', [], { failed: true })
      },
      remove: async (id) => {
        await setNodeCover(id, null)
        shown(id)
      },
    }
  }, [])
}
