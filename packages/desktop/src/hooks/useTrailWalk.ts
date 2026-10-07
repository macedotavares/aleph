import { useEffect, useState } from 'react'
import { TRAIL_KIND } from '@aleph/shared'
import { localDataService } from '../services/local-data-service.js'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { useHoldReveal } from '../contexts/RevealGate.js'
import { blockTitleText } from '../lib/render-links.js'
import { returnStop, trailStep, type TrailStep } from '../lib/trail-walk.js'

/** A page's place on the trail it was opened from (TR1, docs/plans/trails.md). */
export interface TrailWalk {
  trailId: string
  title: string
  step: TrailStep
  /** The page's path: a neighbouring stop opens with the same one. */
  stack: string[]
  /**
   * On a side trail's last stop, the way back to the trail that holds it:
   * the stop it leads to there, and the path that stop opens with.
   */
  back: { title: string; stopId: string; stack: string[] } | null
}

export interface TrailWalkState {
  walk: TrailWalk | null
  /** On a trail's own page, its first stop: Cmd+Opt+↓ opens it. */
  firstStop: string | null
}

const NONE: TrailWalkState = { walk: null, firstStop: null }

async function stopsOf(trailId: string): Promise<string[]> {
  return (await localDataService.getChildren(trailId)).map(c => c.block.id)
}

/**
 * The trail the page at `hoistStack` › `blockId` is a stop on, read from its
 * path (lib/trail-walk.ts), and what previous and next lead to.
 */
export function useTrailWalk(hoistStack: readonly string[], blockId: string): TrailWalkState {
  const parentId = hoistStack[hoistStack.length - 1] ?? null
  const outerId = hoistStack[hoistStack.length - 2] ?? null
  // Asked again when the trail, its stops, the trail around it, or the page's
  // own kind or children change.
  const versions = [
    useTopicVersion(`block:${parentId}`),
    useTopicVersion(`children:${parentId}`),
    useTopicVersion(`children:${outerId}`),
    useTopicVersion(`block:${blockId}`),
    useTopicVersion(`children:${blockId}`),
  ].join('/')
  const stackKey = hoistStack.join('/')
  // What the state was read for: a page opened by a step waits for its bar,
  // as it waits for its rows, so it arrives with the right position.
  const forKey = `${stackKey}>${blockId}`
  const [state, setState] = useState<{ forKey: string | null; value: TrailWalkState }>({ forKey: null, value: NONE })
  const loading = state.forKey !== forKey
  useHoldReveal(loading)

  useEffect(() => {
    let cancelled = false
    const stack = stackKey === '' ? [] : stackKey.split('/')
    void (async () => {
      let walk: TrailWalk | null = null
      if (parentId !== null) {
        const trail = await localDataService.getBlock(parentId).catch(() => null)
        if (trail?.kind === TRAIL_KIND) {
          const step = trailStep(await stopsOf(parentId), blockId)
          if (step !== null) {
            let back: TrailWalk['back'] = null
            if (step.next === null && outerId !== null) {
              const outer = await localDataService.getBlock(outerId).catch(() => null)
              if (outer?.kind === TRAIL_KIND) {
                const stopId = returnStop(await stopsOf(outerId), parentId)
                if (stopId !== null) back = { title: blockTitleText(outer), stopId, stack: stack.slice(0, -1) }
              }
            }
            walk = { trailId: parentId, title: blockTitleText(trail), step, stack, back }
          }
        }
      }
      let firstStop: string | null = null
      const own = await localDataService.getBlock(blockId).catch(() => null)
      if (own?.kind === TRAIL_KIND) firstStop = (await stopsOf(blockId))[0] ?? null
      if (!cancelled) setState({ forKey: `${stackKey}>${blockId}`, value: walk === null && firstStop === null ? NONE : { walk, firstStop } })
    })().catch(() => {
      if (!cancelled) setState({ forKey: `${stackKey}>${blockId}`, value: NONE })
    })
    return () => { cancelled = true }
  }, [stackKey, parentId, outerId, blockId, versions])

  return loading ? NONE : state.value
}
