// The question that takes down a public node which has no Share window
// (docs/plans/n4-publish.md, 4.12): one in the Trash, gone from the workspace,
// or without its mark, from Settings or from the toast after a delete. It says
// what stops being public, and what another public node keeps public. A node
// in the notes goes back to No one in the Share window instead.

import { useEffect, useState } from 'react'
import { withoutLinksTo, type UnpublishPlan } from '@aleph/shared'
import { useBlock } from '../hooks/useBlock.js'
import { publishedCalls } from '../hooks/usePublished.js'
import { publishingRefusal } from '../hooks/useShareEveryone.js'
import { BUTTONS, EVERYONE, TAKE_DOWN, TOASTS } from '../lib/published-words.js'
import { showToast } from '../lib/toast.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import { RefusalLine, StepFade } from './InstanceSetup.js'

/** The node's title as the notes hold it now, until the plan names it. */
function useTitleNow(blockId: string): string {
  const { block } = useBlock(blockId)
  return block === null ? '' : withoutLinksTo(block.content, () => true)
}

function useTakeDown(blockId: string, onClose: () => void) {
  const [plan, setPlan] = useState<UnpublishPlan | null>(null)
  const [line, setLine] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    void publishedCalls.unpublishPlan(blockId).then(async (read) => {
      if (!live) return
      if (read.ok) setPlan(read.value)
      else setLine(await publishingRefusal(read))
    })
    return () => {
      live = false
    }
  }, [blockId])
  const takeDown = async (title: string) => {
    setBusy(true)
    setLine(null)
    const down = await publishedCalls.unpublish(blockId)
    setBusy(false)
    if (down.ok) {
      onClose()
      showToast(TOASTS.closed(title))
      return
    }
    const told = await publishingRefusal(down)
    if (down.reason === 'cancelled') {
      onClose()
      showToast(told ?? '')
    } else setLine(told)
  }
  return { plan, line, busy, takeDown }
}

export function TakeDownDialog({ blockId, onClose }: { blockId: string; onClose: () => void }) {
  const titleNow = useTitleNow(blockId)
  const { plan, line, busy, takeDown } = useTakeDown(blockId, onClose)
  const title = plan?.title ?? titleNow
  const down = plan?.takenDownBy ?? null
  const kept = plan === null || down !== null ? null : TAKE_DOWN.kept(plan)
  return (
    <ConfirmDialog
      destructive
      title={TAKE_DOWN.title(title)}
      body={
        <StepFade step={plan === null ? 'reading' : 'ready'}>
          {plan === null ? line === null && <p>{EVERYONE.reading}</p> : <p>{down === null ? TAKE_DOWN.body(plan.nodes) : TAKE_DOWN.bodyDown(down)}</p>}
          {kept !== null && <p>{kept}</p>}
          <RefusalLine text={line} />
        </StepFade>
      }
      confirmLabel={BUTTONS.takeDown}
      confirmDisabled={plan === null || busy}
      cancelDisabled={busy}
      onConfirm={() => void takeDown(title)}
      onCancel={() => {
        if (!busy) onClose()
      }}
    />
  )
}
