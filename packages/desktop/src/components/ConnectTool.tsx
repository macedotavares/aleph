import { useCallback, useState } from 'react'
import type { TrailPath, TrailRecord } from '@aleph/shared'
import { TOOL_NAMES } from '../contexts/HelperPaneContext.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useBlock } from '../hooks/useBlock.js'
import { useTrailAnswer } from '../hooks/useTrailAnswer.js'
import { useKeptTrails } from '../hooks/useTrails.js'
import { blockTitleText } from '../lib/render-links.js'
import { useShownText } from '../hooks/useShownText.js'
import { showToast } from '../lib/toast.js'
import { bridgeBump } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'
import { HelperPane } from './HelperPane.js'
import { ConnectPicker } from './picker/ConnectPicker.js'
import { TrailAnswerView, stopsKey, type ResultAction } from './TrailAnswerView.js'
import { Button } from './buttons/Button.js'

// Connect… (TQ1, docs/plans/trail-queries.md), a tool of the side pane (TQ5):
// its first line asks the question, "X → Connect to…", the picker under the
// second end offering what X reaches (What Connect… offers). A pick puts Y
// there and the answer under it, each path the rows Keep writes; a press on
// Y opens the picker again for another. Keep keeps a path as a trail on
// today's day and the result reads Kept, which opens the trail in the main
// view (TQ3); a result whose stops a kept trail holds reads Kept whenever it
// shows. Dismiss asks again without that path while the question stands. A
// link in a row opens its node in the main view, and the pane stays.

export function ConnectTool({ from, onClose }: { from: string; onClose: () => void }) {
  const [to, setTo] = useState<string | null>(null)
  const [field, setField] = useState<HTMLButtonElement | null>(null)
  const [picking, setPicking] = useState(true)
  const [dismissed, setDismissed] = useState<ReadonlyArray<readonly string[]>>([])
  const { answer, failed } = useTrailAnswer(from, to ?? '', dismissed, to !== null)
  const kept = useKeptTrails(from, to ?? '')
  const [keeping, setKeeping] = useState<string | null>(null)
  const { jumpToBlock } = useNavigationContext()
  const fromTitle = useTitle(from)
  const toTitle = useTitle(to ?? '')

  // A new Y is a new question: its dismissals start fresh.
  const pick = useCallback((id: string) => {
    setTo(id)
    setDismissed([])
  }, [])
  // The picker closed: the keys go back to the pane, where Escape closes it.
  const closePicker = useCallback(() => {
    setPicking(false)
    field?.focus()
  }, [field])

  const dismiss = useCallback(
    (path: TrailPath) => { setDismissed((d) => [...d, path.stops]) },
    [],
  )

  const keep = useCallback(async (path: TrailPath, key: string) => {
    if (to === null) return
    setKeeping(key)
    try {
      await localDataService.keepTrail({ from, to, path: { stops: path.stops, hops: path.hops } })
      bridgeBump()
      showToast('Kept as a trail on today’s page')
    } catch (err) {
      console.warn('[trails] keep refused:', err)
      showToast('This path wasn’t kept: one of its nodes was deleted.')
    } finally {
      setKeeping(null)
    }
  }, [from, to])

  const actionsFor = useCallback((path: TrailPath): ResultAction[] => {
    const key = stopsKey(path)
    const trail = keptOf(kept, path)
    // A path kept as a trail stays in the answer: Kept opens it.
    if (trail !== null) return [{ label: 'Kept', title: 'Open the trail', run: () => void jumpToBlock(trail.id, 'link') }]
    return [
      {
        label: 'Keep',
        title: 'Keep this path as a trail on today’s page',
        // One Keep at a time: a second press while it runs does nothing.
        run: keeping === null ? () => void keep(path, key) : () => {},
      },
      { label: 'Dismiss', title: 'Ask again without this path', run: () => { dismiss(path) } },
    ]
  }, [kept, keeping, keep, dismiss, jumpToBlock])

  return (
    <HelperPane title={TOOL_NAMES.connect} onClose={onClose}>
      <div className="connect-question">
        <span className="connect-question-from">{fromTitle}</span>
        <span className="connect-question-arrow" aria-hidden> → </span>
        <Button
          ref={setField}
          variant="text"
          className={to === null ? 'connect-question-to connect-question-to--empty' : 'connect-question-to'}
          onClick={() => { setPicking(true) }}
          title={to === null ? 'Choose the node to connect to' : 'Connect to another node'}
        >
          {to === null ? 'Connect to…' : toTitle}
        </Button>
      </div>
      {picking && field !== null && <ConnectPicker anchorEl={field} fromId={from} onPick={pick} onClose={closePicker} />}
      {to !== null && <TrailAnswerView key={to} answer={answer} failed={failed} actionsFor={actionsFor} />}
    </HelperPane>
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
  const shown = useShownText()
  return block ? shown(block.id, blockTitleText(block), block.content).trim() || 'Untitled' : ''
}
