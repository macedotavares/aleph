import { useCallback, useState } from 'react'
import type { TrailPath, TrailRecord } from '@aleph/shared'
import { seenPathFrom, useNavigationContext } from '../contexts/NavigationContext.js'
import { useBlock } from '../hooks/useBlock.js'
import { useTrailAnswer } from '../hooks/useTrailAnswer.js'
import { useKeptTrails } from '../hooks/useTrails.js'
import { blockTitleText } from '../lib/render-links.js'
import { showToast } from '../lib/toast.js'
import { RANK } from '../lib/visible-rows.js'
import { bridgeBump } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'
import { TrailAnswerView, stopsKey, type ResultAction } from './TrailAnswerView.js'

// The answer to "connect X to Y" (TQ1, docs/plans/trail-queries.md, The
// answer page): its two ends as the title, then the answer
// (`TrailAnswerView`). Keep on a result keeps it as a trail on today's day
// and the page stays, the result's button reading "Kept", which opens the
// trail (TQ3, your answers of 2026-10-20); a result whose stops a kept
// trail holds reads Kept whenever the page opens. Dismiss, beside Keep,
// asks again without that path, for as long as the page is open (TQ3,
// revised 2026-10-20: both act on the whole path, so the line offers them
// together, once).

type Hoist = (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
type NavigateAbsolute = (blockId: string, fullPath: string[]) => void

export function ConnectPage({ from, to }: { from: string; to: string }) {
  const [dismissed, setDismissed] = useState<ReadonlyArray<readonly string[]>>([])
  const { answer, failed } = useTrailAnswer(from, to, dismissed)
  const kept = useKeptTrails(from, to)
  const [keeping, setKeeping] = useState<string | null>(null)
  const { navigateToBlock, jumpToBlock } = useNavigationContext()
  const fromTitle = useTitle(from)
  const toTitle = useTitle(to)

  // A stop opens where its path says it is, as a References entry does.
  const navigateAbsolute = useCallback<NavigateAbsolute>((blockId, fullPath) => {
    if (fullPath.length === 0) void jumpToBlock(blockId, 'link')
    else navigateToBlock(blockId, fullPath, seenPathFrom(fullPath), 'reference')
  }, [navigateToBlock, jumpToBlock])
  const hoist = useCallback<Hoist>((blockId, ancestorIds, fullPath) => {
    navigateAbsolute(blockId, fullPath ?? ancestorIds)
  }, [navigateAbsolute])

  const dismiss = useCallback(
    (path: TrailPath) => setDismissed((d) => [...d, path.stops.map((s) => s.block.id)]),
    [],
  )

  const keep = useCallback(async (path: TrailPath, key: string) => {
    setKeeping(key)
    try {
      await localDataService.keepTrail({
        from,
        to,
        path: { stops: path.stops.map((s) => s.block.id), hops: path.hops },
      })
      bridgeBump()
      showToast('Kept on today’s day')
    } catch (err) {
      console.warn('[trails] keep refused:', err)
      showToast('This path couldn’t be kept: a stop of it is gone.')
    } finally {
      setKeeping(null)
    }
  }, [from, to])

  const actionsFor = useCallback((path: TrailPath): ResultAction[] => {
    const key = stopsKey(path)
    const trail = keptOf(kept, path)
    // A path kept as a trail stays on the page: Kept opens it.
    if (trail !== null) return [{ label: 'Kept', title: 'Open the trail', run: () => void jumpToBlock(trail.id, 'link') }]
    return [
      {
        label: 'Keep',
        title: 'Keep this path as a trail on today’s day',
        // One Keep at a time: a second press while it runs does nothing.
        run: keeping === null ? () => void keep(path, key) : () => {},
      },
      { label: 'Dismiss', title: 'Ask again without this path', run: () => dismiss(path) },
    ]
  }, [kept, keeping, keep, dismiss, jumpToBlock])

  return (
    <div className="connect-view">
      <div className="section-title connect-title">
        {fromTitle}
        <span className="connect-title-arrow" aria-label="to"> → </span>
        {toTitle}
      </div>
      <TrailAnswerView
        standalone
        rank={RANK.children}
        answer={answer}
        failed={failed}
        actionsFor={actionsFor}
        onHoist={hoist}
        onNavigateAbsolute={navigateAbsolute}
      />
    </div>
  )
}

/** The newest trail whose path is this one's, or null. */
function keptOf(trails: TrailRecord[], path: TrailPath): TrailRecord | null {
  const key = stopsKey(path)
  return trails.find((t) => t.stops.join(' ') === key) ?? null
}

/** A block's title, as its page's reads. */
function useTitle(blockId: string): string {
  const { block } = useBlock(blockId)
  return block ? blockTitleText(block).trim() || 'Untitled' : ''
}
