import { useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { now, withoutLinksTo, type PublishedView, type PublishingResult, type PublishPlan, type UnpublishPlan } from '@aleph/shared'
import { useBlock } from '../hooks/useBlock.js'
import { publishedCalls, usePublishedView } from '../hooks/usePublished.js'
import { BUTTONS, DIALOG, PARTIAL_LINE, TOASTS, UNPUBLISH, failureLine } from '../lib/published-words.js'
import { showToast } from '../lib/toast.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import { CopyButton, RefusalLine, StepFade } from './InstanceSetup.js'
import { ProgressBar } from './ProgressBar.js'
import { Button } from './buttons/Button.js'

// The Publish dialog and the Unpublish question (docs/plans/n4-publish.md,
// 4.12), on ConfirmDialog. The dialog reads what a publish would send (the
// plan), then shows it by the node's state:
//
//   reading   "Reading the node…", with the bar past 500 nodes
//   new       what becomes public, where, and who signs it
//   changed   what publishing the changes would do; "Unpublish…" at the left,
//             and "Publish quietly" beside Publish changes
//   in step   the address and the day, Copy link and Open in browser; "Unpublish…" at the left
//   unknown   in step, with the line that it may be out of date
//   sending   "Publishing 1,200 of 3,400 nodes…" and the bar; Stop
//   failed    the state it failed from, and the refusal's line under it
//
// A state cross-fades as the set-up's steps do (`StepFade`); the refusal's
// line arrives over `base`. A refusal with no line of its own (no account on
// the instance) hands the flow back to the host, which opens the set-up.

type DialogProps = ComponentProps<typeof ConfirmDialog>

/** Where the dialog stands. A failure keeps the plan it failed from, when it had one, and whether the publish was a quiet one, which Try again repeats. */
type Phase =
  | { at: 'reading' }
  | { at: 'ready'; plan: PublishPlan }
  | { at: 'sending'; plan: PublishPlan }
  | { at: 'failed'; plan: PublishPlan | null; line: string; quiet: boolean }

type Refusal = Extract<PublishingResult<unknown>, { ok: false }>

/** The node's title as the notes hold it now, for the title of a dialog that is still reading. */
function useTitleNow(blockId: string): string {
  const { block } = useBlock(blockId)
  return block === null ? '' : withoutLinksTo(block.content, () => true)
}

/** The refusal's line: the stopped-part-way line where the instance kept part of it, and the instance's own limits for `over-quota`. */
async function lineOf(refused: Refusal): Promise<string | null> {
  if (refused.partial === true) return PARTIAL_LINE
  if (refused.reason !== 'over-quota' || refused.domain === undefined) return failureLine(refused)
  const seen = await publishedCalls.look(refused.domain)
  return failureLine(refused, seen.ok ? seen.value.limits : undefined)
}

/** The node's address to the clipboard, from a toast's action. */
const copy = (address: string) => () => {
  void navigator.clipboard.writeText(address)
}

function usePublishFlow(blockId: string, onNeedsSetup: (domain: string | undefined) => void, onClose: () => void) {
  const [phase, setPhase] = useState<Phase>({ at: 'reading' })
  // The host passes a new function each render; the plan is read once a node, all the same.
  const needsSetup = useRef(onNeedsSetup)
  needsSetup.current = onNeedsSetup
  const read = useCallback(async () => {
    setPhase({ at: 'reading' })
    const plan = await publishedCalls.plan(blockId)
    if (plan.ok) {
      setPhase({ at: 'ready', plan: plan.value })
      return
    }
    const line = await lineOf(plan)
    if (line === null) needsSetup.current(plan.domain)
    else setPhase({ at: 'failed', plan: null, line, quiet: false })
  }, [blockId])
  useEffect(() => {
    void read()
  }, [read])
  const send = async (plan: PublishPlan, quiet: boolean) => {
    setPhase({ at: 'sending', plan })
    const sent = await publishedCalls.send(blockId, quiet)
    if (sent.ok) {
      onClose()
      const told = plan.state === 'new' ? TOASTS.published : quiet ? TOASTS.publishedQuietly : TOASTS.publishedChanges
      showToast(told(plan.title), [{ label: BUTTONS.copyLink, run: copy(sent.value.address) }])
      return
    }
    const line = await lineOf(sent)
    if (sent.reason === 'cancelled') {
      onClose()
      showToast(line ?? '')
    } else if (line === null) onNeedsSetup(sent.domain ?? plan.account?.domain)
    else setPhase({ at: 'failed', plan, line, quiet })
  }
  return { phase, read, send }
}

/** The sentences a publish of `plan` shows: what it does, where, who signs it, what stays private, and what already holds it. */
function planBody(plan: PublishPlan, view: PublishedView): ReactNode {
  const { account } = plan
  const lines =
    plan.state === 'changed'
      ? [DIALOG.changes(plan)]
      : [
          `${DIALOG.becomesPublic(plan.nodes)}${plan.address === null ? '' : ` ${DIALOG.readAt(plan.nodes, plan.address)}`}`,
          DIALOG.parts,
          account === null ? null : DIALOG.signedBy(view.name, account.handle, account.domain),
        ]
  lines.push(DIALOG.apart(plan.apart), DIALOG.mentions(plan.mentions), DIALOG.files(plan.files), plan.within === null ? null : DIALOG.within(plan.within.title))
  // Last, next to its button.
  if (plan.state === 'changed') lines.push(DIALOG.quietly)
  return lines.map((line) => line !== null && <p key={line}>{line}</p>)
}

/** The published node's address and day, with its two text buttons. */
function inStepBody(plan: PublishPlan): ReactNode {
  return (
    <>
      {plan.address !== null && <p className="publish-address">{plan.address}</p>}
      {plan.publishedAt !== null && <p>{DIALOG.publishedOn(plan.publishedAt, now())}</p>}
      {plan.address !== null && (
        <div className="publish-links">
          <CopyButton variant="text" text={plan.address} label={BUTTONS.copyLink} />
          <Button
            variant="text"
            onClick={() => {
              if (plan.address !== null) void publishedCalls.openInBrowser(plan.address)
            }}
          >
            {BUTTONS.openInBrowser}
          </Button>
        </div>
      )}
    </>
  )
}

const isPublished = (plan: PublishPlan): boolean => plan.state === 'in-step' || plan.state === 'unknown'

/** The dialog's title for `plan`: the question for a new node and for changes, a statement for one in step. */
function titleOf(plan: PublishPlan): string {
  if (plan.state === 'new') return DIALOG.title(plan.title)
  return plan.state === 'changed' ? DIALOG.changesTitle(plan.title) : DIALOG.publishedTitle(plan.title)
}

/** The body of `plan`'s state, with the out-of-date line when the instance didn't answer. */
function stateBody(plan: PublishPlan, view: PublishedView): ReactNode {
  return (
    <>
      {isPublished(plan) ? inStepBody(plan) : planBody(plan, view)}
      {!plan.reachable && plan.account !== null && <p>{DIALOG.outOfDate(plan.account.domain)}</p>}
      {!plan.reachable && plan.account === null && <p>{DIALOG.outOfDate(view.accounts[0]?.domain ?? view.defaultInstance)}</p>}
    </>
  )
}

interface Shown {
  blockId: string
  phase: Phase
  view: PublishedView
  titleNow: string
  send: (plan: PublishPlan, quiet: boolean) => void
  read: () => void
  onUnpublish: () => void
  onClose: () => void
}

/** The bar under a status line, for this node's call alone. */
function progressOf(blockId: string, view: PublishedView): PublishedView['progress'] {
  return view.progress?.root === blockId ? view.progress : null
}

function readingDialog({ blockId, view, titleNow }: Shown): DialogProps {
  const progress = progressOf(blockId, view)
  return {
    title: <StepFade step="reading">{DIALOG.title(titleNow)}</StepFade>,
    body: (
      <StepFade step="reading">
        <p>{DIALOG.reading}</p>
        {progress !== null && progress.phase === 'reading' && progress.total > 500 && (
          <ProgressBar done={progress.done} total={progress.total} label={DIALOG.reading} />
        )}
      </StepFade>
    ),
    confirmLabel: BUTTONS.publish,
    confirmDisabled: true,
    onConfirm: () => undefined,
    onCancel: () => undefined,
  }
}

function sendingDialog({ blockId, view }: Shown, plan: PublishPlan): DialogProps {
  const progress = progressOf(blockId, view)
  const planned = plan.state === 'new' ? plan.nodes : plan.changed + plan.fresh + plan.gone
  const total = progress?.phase === 'sending' ? progress.total : planned
  const done = progress?.phase === 'sending' ? progress.done : 0
  const status = DIALOG.sending(done, total)
  return {
    title: <StepFade step="sending">{titleOf(plan)}</StepFade>,
    body: (
      <StepFade step="sending">
        <p>{status}</p>
        <ProgressBar done={done} total={total} label={status} />
      </StepFade>
    ),
    confirmLabel: plan.state === 'changed' ? BUTTONS.publishChanges : BUTTONS.publish,
    confirmDisabled: true,
    cancelLabel: BUTTONS.stop,
    onConfirm: () => undefined,
    onCancel: () => void publishedCalls.cancel(),
  }
}

function readyDialog(shown: Shown, plan: PublishPlan, failed: { line: string; quiet: boolean } | null): DialogProps {
  const line = failed?.line ?? null
  const { view, send, onUnpublish, onClose } = shown
  const step = line === null ? plan.state : `${plan.state}-failed`
  const unpublish = plan.state === 'new' ? undefined : <Button onClick={onUnpublish}>{BUTTONS.unpublishAsk}</Button>
  const sends = !isPublished(plan)
  return {
    title: <StepFade step={plan.state}>{titleOf(plan)}</StepFade>,
    body: (
      <StepFade step={step}>
        {stateBody(plan, view)}
        <RefusalLine text={line} />
      </StepFade>
    ),
    other: unpublish,
    beside: plan.state === 'changed' && failed === null && (
      <Button
        onClick={() => {
          send(plan, true)
        }}
      >
        {BUTTONS.publishQuietly}
      </Button>
    ),
    confirmLabel: line !== null ? BUTTONS.tryAgain : !sends ? BUTTONS.done : plan.state === 'changed' ? BUTTONS.publishChanges : BUTTONS.publish,
    cancelLabel: line !== null ? BUTTONS.close : sends ? BUTTONS.cancel : null,
    onConfirm: () => {
      if (sends) send(plan, failed?.quiet === true)
      else onClose()
    },
    onCancel: onClose,
  }
}

/** A failure before any plan was read: the node's title and the line, with Try again reading it again. */
function unreadDialog({ titleNow, read, onClose }: Shown, line: string): DialogProps {
  return {
    title: <StepFade step="reading">{DIALOG.title(titleNow)}</StepFade>,
    body: (
      <StepFade step="unread-failed">
        <RefusalLine text={line} />
      </StepFade>
    ),
    confirmLabel: BUTTONS.tryAgain,
    cancelLabel: BUTTONS.close,
    onConfirm: read,
    onCancel: onClose,
  }
}

function dialogOf(shown: Shown): DialogProps {
  const { phase } = shown
  if (phase.at === 'reading') return { ...readingDialog(shown), onCancel: shown.onClose }
  if (phase.at === 'sending') return sendingDialog(shown, phase.plan)
  if (phase.at === 'ready') return readyDialog(shown, phase.plan, null)
  return phase.plan === null ? unreadDialog(shown, phase.line) : readyDialog(shown, phase.plan, phase)
}

export function PublishDialog({
  blockId,
  onNeedsSetup,
  onUnpublish,
  onClose,
}: {
  blockId: string
  /** The instance holds no account of this person's: the host opens the set-up on `domain`. */
  onNeedsSetup: (domain: string | undefined) => void
  /** "Unpublish…": the host asks the Unpublish question. */
  onUnpublish: () => void
  onClose: () => void
}) {
  const view = usePublishedView()
  const titleNow = useTitleNow(blockId)
  const { phase, read, send } = usePublishFlow(blockId, onNeedsSetup, onClose)
  const shown: Shown = {
    blockId,
    phase,
    view,
    titleNow,
    send: (plan, quiet) => void send(plan, quiet),
    read: () => void read(),
    onUnpublish,
    onClose,
  }
  return <ConfirmDialog wide {...dialogOf(shown)} />
}

function useUnpublishFlow(blockId: string, onClose: () => void) {
  const [plan, setPlan] = useState<UnpublishPlan | null>(null)
  const [line, setLine] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    void publishedCalls.unpublishPlan(blockId).then(async (read) => {
      if (!live) return
      if (read.ok) setPlan(read.value)
      else setLine(await lineOf(read))
    })
    return () => {
      live = false
    }
  }, [blockId])
  const unpublish = async (title: string) => {
    setBusy(true)
    setLine(null)
    const down = await publishedCalls.unpublish(blockId)
    setBusy(false)
    if (down.ok) {
      onClose()
      showToast(TOASTS.unpublished(title))
      return
    }
    const told = await lineOf(down)
    if (down.reason === 'cancelled') {
      onClose()
      showToast(told ?? '')
    } else setLine(told)
  }
  return { plan, line, busy, unpublish }
}

/** The Unpublish question: what stops being public, and what another published node keeps public. */
export function UnpublishDialog({ blockId, onClose }: { blockId: string; onClose: () => void }) {
  const titleNow = useTitleNow(blockId)
  const { plan, line, busy, unpublish } = useUnpublishFlow(blockId, onClose)
  const title = plan?.title ?? titleNow
  const kept = plan === null ? null : UNPUBLISH.kept(plan)
  return (
    <ConfirmDialog
      destructive
      title={UNPUBLISH.title(title)}
      body={
        <StepFade step={plan === null ? 'reading' : 'ready'}>
          {plan === null ? line === null && <p>{DIALOG.reading}</p> : <p>{UNPUBLISH.body(plan.nodes)}</p>}
          {kept !== null && <p>{kept}</p>}
          <RefusalLine text={line} />
        </StepFade>
      }
      confirmLabel={BUTTONS.unpublish}
      confirmDisabled={plan === null || busy}
      cancelDisabled={busy}
      onConfirm={() => void unpublish(title)}
      onCancel={() => {
        if (!busy) onClose()
      }}
    />
  )
}
