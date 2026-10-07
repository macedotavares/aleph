import { useEffect, useRef } from 'react'
import { isModKey } from '../lib/keys.js'
import type { TrailWalkState } from './useTrailWalk.js'

/**
 * Cmd+Opt+↑ and ↓ step along the trail the page is on (TR1,
 * docs/plans/trails.md): previous and next stop, and on a side trail's last
 * stop, back to the trail that holds it. On a trail's own page, ↓ opens its
 * first stop. Held down, they step as fast as the pages arrive (Bush's
 * lever, "rapidly or slowly"): one step at a time, the next once the last
 * has opened. Arrows, so the same keys on every keyboard layout.
 */
export function useTrailKeys(
  state: TrailWalkState,
  hoistStack: readonly string[],
  hoistedBlockId: string,
  openStop: (stopId: string, stack: string[]) => Promise<void>,
): void {
  const ref = useRef({ state, hoistStack, hoistedBlockId, openStop })
  ref.current = { state, hoistStack, hoistedBlockId, openStop }
  const stepping = useRef(false)

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!isModKey(e) || !e.altKey || e.shiftKey) return
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
      // A menu, a picker or a dialog keeps its keys.
      const active = document.activeElement
      if (active instanceof HTMLElement && active.closest('[role="dialog"], [role="menu"], [role="listbox"], .overlay-surface')) return
      const { state: s, hoistStack: stack, hoistedBlockId: page, openStop: open } = ref.current
      const up = e.key === 'ArrowUp'
      let target: { stopId: string; stack: string[] } | null = null
      if (s.walk !== null) {
        const { step, back } = s.walk
        if (up && step.prev !== null) target = { stopId: step.prev, stack: s.walk.stack }
        else if (!up && step.next !== null) target = { stopId: step.next, stack: s.walk.stack }
        else if (!up && back !== null) target = { stopId: back.stopId, stack: back.stack }
      } else if (!up && s.firstStop !== null) {
        target = { stopId: s.firstStop, stack: [...stack, page] }
      }
      if (target === null && s.walk === null && s.firstStop === null) return
      // On a trail, the keys are the trail's, at its ends too.
      e.preventDefault()
      e.stopPropagation()
      if (target === null || stepping.current) return
      stepping.current = true
      void open(target.stopId, target.stack).finally(() => { stepping.current = false })
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])
}
