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
 * step. A dismissed hop asks again without it while the page is open.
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
  const [skip, setSkip] = useState<ReadonlyArray<readonly [string, string]>>([])
  const asks = trail !== null && trail.from !== null && trail.to !== null
  const { answer, failed } = useTrailAnswer(trail?.from ?? '', trail?.to ?? '', skip, open && asks)
  const [replacing, setReplacing] = useState(false)

  const dismiss = useCallback((a: string, b: string) => setSkip((s) => [...s, [a, b]]), [])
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

  const actionFor = useCallback((path: TrailPath): ResultAction | null => {
    if (stopsKey(path) === keptKey) return null
    return {
      label: 'Keep',
      title: 'Keep this path in place of the trail’s',
      run: replacing ? () => {} : () => void replace(path),
    }
  }, [keptKey, replacing, replace])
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
            actionFor={actionFor}
            onDismiss={dismiss}
            onHoist={onHoist}
            onNavigateAbsolute={onNavigateAbsolute}
          />
        </CollapsibleBody>
      </div>
    </div>
  )
}
