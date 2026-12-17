import { useCallback, useEffect, useState } from 'react'
import { getCoverPosition, setCoverPosition } from '../services/node-looks.js'
import { showToast } from '../lib/toast.js'

/** A cover's kept place, and its Save position. */
export interface CoverPosition {
  /** From 0 to 100; null for the centre; undefined until read. */
  y: number | null | undefined
  /** Keeps `y` for this picture; the place shown is `y` at once. */
  save: (y: number) => Promise<void>
}

/**
 * The place a page's cover shows (docs/plans/page-icons-and-covers.md, 3b),
 * read for each picture it holds and kept by Save position. Read once per
 * picture, as an image's width is.
 */
export function useCoverPosition(blockId: string, path: string | null): CoverPosition {
  const [read, setRead] = useState<{ path: string; y: number | null } | null>(null)
  useEffect(() => {
    if (path === null) return
    let cancelled = false
    getCoverPosition(blockId, path)
      .then((y) => {
        if (!cancelled) setRead({ path, y })
      })
      // why: an index that can't answer shows the picture at its centre, where a new cover starts.
      .catch(() => {
        if (!cancelled) setRead({ path, y: null })
      })
    return () => {
      cancelled = true
    }
  }, [blockId, path])
  const save = useCallback(
    async (y: number) => {
      if (path === null) return
      const was = read?.path === path ? read.y : null
      setRead({ path, y })
      try {
        await setCoverPosition(blockId, path, y)
      } catch {
        // why: the place goes back to what the index keeps, and the toast says the save failed.
        setRead({ path, y: was })
        showToast('The cover’s position couldn’t be saved.', [], { failed: true })
      }
    },
    [blockId, path, read],
  )
  return { y: read !== null && read.path === path ? read.y : undefined, save }
}
