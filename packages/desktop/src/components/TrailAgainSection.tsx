import { useCallback, useState } from 'react'
import type { TrailPath } from '@aleph/shared'
import { useTrailAnswer } from '../hooks/useTrailAnswer.js'
import { useTrail } from '../hooks/useTrails.js'
import { showToast } from '../lib/toast.js'
import { RANK } from '../lib/visible-rows.js'
import { recordReplaceTrailPath } from '../services/history/record.js'
import { CollapsibleBody } from './CollapsibleBody.js'
import { DisclosureToggle } from './DisclosureToggle.js'
import { TrailAnswerView, stopsKey, type ResultAction } from './TrailAnswerView.js'

/**
 * Answer again (TQ3, docs/plans/trail-queries.md): under a trail's rows,
 * its question asked live, folded until you open it. Its results are the
 * answer page's (`TrailAnswerView`): the kept path's line reads "· kept",
 * and each other's Keep replaces the trail's rows with that path, one undo
 * step; its Dismiss asks again without that path while the page is open.
 */
export function TrailAgainSection({
  trailId,
  onHoist,
  onNavigateAbsolute,
}: {
  trailId: string
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void
}) {
  const trail = useTrail(trailId)
  const [open, setOpen] = useState(false)
  const [dismissed, setDismissed] = useState<ReadonlyArray<readonly string[]>>([])
  const asks = trail !== null && trail.from !== null && trail.to !== null
  const { answer, failed } = useTrailAnswer(trail?.from ?? '', trail?.to ?? '', dismissed, open && asks)
  const [replacing, setReplacing] = useState(false)

  const dismiss = useCallback(
    (path: TrailPath) => setDismissed((d) => [...d, path.stops.map((s) => s.block.id)]),
    [],
  )
  const keptKey = trail?.stops.join(' ') ?? ''

  const replace = useCallback(async (path: TrailPath) => {
    setReplacing(true)
    try {
      await recordReplaceTrailPath({
        trailId,
        path: { stops: path.stops.map((s) => s.block.id), hops: path.hops },
      })
    } catch (err) {
      console.warn('[trails] replace refused:', err)
      showToast('This path couldn’t be kept: a stop of it is gone.')
    } finally {
      setReplacing(false)
    }
  }, [trailId])

  const actionsFor = useCallback((path: TrailPath): ResultAction[] => {
    // The kept path is the trail's own rows, above.
    if (stopsKey(path) === keptKey) return []
    return [
      {
        label: 'Keep',
        title: 'Keep this path in place of the trail’s',
        run: replacing ? () => {} : () => void replace(path),
      },
      { label: 'Dismiss', title: 'Ask again without this path', run: () => dismiss(path) },
    ]
  }, [keptKey, replacing, replace, dismiss])
  const labelSuffix = useCallback((path: TrailPath) => (stopsKey(path) === keptKey ? ' · kept' : ''), [keptKey])

  if (!asks) return null
  const keptListed = answer?.paths.some((p) => stopsKey(p) === keptKey) ?? true
  return (
    <div className="references-section trail-again-section">
      <div className="references-subsection">
        <DisclosureToggle expanded={open} onToggle={() => setOpen((o) => !o)} label="Answer again" />
        <CollapsibleBody open={open} className="references-subsection-body">
          <TrailAnswerView
            standalone={false}
            rank={RANK.answerAgain}
            answer={answer}
            failed={failed}
            note={keptListed ? null : 'The kept path is no longer among the answers.'}
            labelSuffix={labelSuffix}
            actionsFor={actionsFor}
            onHoist={onHoist}
            onNavigateAbsolute={onNavigateAbsolute}
          />
        </CollapsibleBody>
      </div>
    </div>
  )
}
