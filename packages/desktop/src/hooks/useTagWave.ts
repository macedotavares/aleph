import { useEffect, useRef } from 'react'
import { onTagAdded } from '../services/tag-added-signal.js'
import { playTagWave } from '../lib/tag-wave.js'
import { tagTintVar } from '../lib/tag-tint.js'
import { useTagColors } from './useTagColors.js'

/** A tag made by this very add has no colour in the map until the map's
 *  next fetch, after the write; the wave waits this many frames for it,
 *  then sweeps in the accent. */
const WAIT_FRAMES = 30

/**
 * Plays the tag wave (design-system D41) on `target()` each time a tag is
 * added to `blockId`, in that tag's colour. `target` is read when the wave
 * starts, so a row that swapped its editor for a pill still gets it.
 */
export function useTagWave(blockId: string | null, target: () => HTMLElement | null): void {
  const { byName } = useTagColors()
  const colors = useRef(byName)
  colors.current = byName
  const targetRef = useRef(target)
  targetRef.current = target

  useEffect(() => {
    if (blockId === null) return
    let frame = 0
    const off = onTagAdded(blockId, (tag) => {
      let waited = 0
      const start = () => {
        const name = colors.current.get(tag)
        if (name === undefined && waited++ < WAIT_FRAMES) {
          frame = requestAnimationFrame(start)
          return
        }
        const el = targetRef.current()
        if (el) playTagWave(el, name !== undefined ? tagTintVar(name) : 'var(--accent)')
      }
      frame = requestAnimationFrame(start)
    })
    return () => {
      off()
      cancelAnimationFrame(frame)
    }
  }, [blockId])
}
