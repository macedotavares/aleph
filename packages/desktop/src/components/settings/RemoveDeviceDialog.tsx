import { useEffect, useState } from 'react'
import type { IdentityDevice, IdentityView, ResignChoice, ResignPlan } from '@aleph/shared'
import { identityCalls } from '../../hooks/useIdentity.js'
import { publishedCalls, usePublishedView } from '../../hooks/usePublished.js'
import { BUTTONS, REMOVE, removeFailureLine } from '../../lib/published-words.js'
import { showToast } from '../../lib/toast.js'
import { ConfirmDialog } from '../ConfirmDialog.js'
import { ProgressBar } from '../ProgressBar.js'
import { SegmentedControl } from '../buttons/SegmentedControl.js'
import { IdentityError } from './PassphraseDialog.js'

// Remove (docs/plans/n1-identity.md, 4.6, and docs/plans/n4-publish.md, 4.9
// and 4.12): N1's dialog, moved out of Settings › Identity, which also signs
// again what the computer published before it is removed. N1's words stay at
// the top, and what publishing adds goes under them, one state at a time:
//
//   reading   "Looking at what Old laptop published…", while the plan is read
//   plan      what matches the notes here, signed again; what changed and what
//             isn't in this workspace, each with its choice; the name's card;
//             an instance that doesn't answer, which makes the button "Remove anyway"
//   signing   "Signing 22 nodes again…" and the bar, both buttons waiting
//
// Where publishing is off, or the plan finds no account, the dialog is N1's
// as it was, and Remove is N1's `identity:remove`. With an account and nothing
// published from the computer, the dialog shows N1's words alone, and Remove
// goes through publishing, which sends the removal to each instance at once.
//
// Motion: the dialog arrives and leaves as every ConfirmDialog does; each state's
// lines fade in over `base` as IdentitySetup's steps do (`.identity-step`). The
// reading line waits `READING_HOLD_MS` before it fades in, so a plan that answers
// at once (the usual case with no account) never flashes it for a frame. A
// refusal's line arrives over `quick` (`.identity-error`); a choice slides its
// mark as the SegmentedControl does; the bar's fill steps to each report.
// Reduced motion shortens the fades to `quick`.

/** What removing a computer does. */
const REMOVE_DEVICE = 'It can no longer publish or share as you, and what it signs is refused. To bring it back later, approve it again.'
/** What removing a key this computer held before its recovery does: the key may still be in use on the computer its data was copied from. */
const REMOVE_EARLIER =
  'This is the key this computer used before its recovery, or the key of the computer its data was copied from. A computer still using it will stop publishing and sharing as you, and what it signs is refused. To bring that computer back later, approve it again.'

/** What removing a computer that holds the key does, and what it can't. */
const removeHolder = (name: string): string =>
  `${name} holds your key, as each of your computers does. Once removed, what it signs with its own key is refused, but Aleph can’t take your key back from it. If you still have that computer, open Aleph on it and choose Forget my key here. If someone else has it and can get into it, they can still act as you.`
/** What removing an earlier key that holds the key does. */
const REMOVE_EARLIER_HOLDER =
  'This is the key this computer used before its recovery, or the key of the computer its data was copied from. A computer still using it will stop publishing and sharing as you, and what it signs is refused. If that computer holds your key, Aleph can’t take the key back from it. To bring that computer back later, approve it again.'

/** N1's body for `device`: by whether it is an earlier key, and whether it holds the key. */
function removeBody(device: IdentityDevice): string {
  if (device.earlier) return device.holdsKey ? REMOVE_EARLIER_HOLDER : REMOVE_EARLIER
  return device.holdsKey ? removeHolder(device.name) : REMOVE_DEVICE
}

/** How long the reading state waits before its line shows. A plan this computer answers by itself comes well within it, so the line shows only while an instance is asked. */
const READING_HOLD_MS = 200

type Stage = { kind: 'reading' } | { kind: 'plain' } | { kind: 'plan'; plan: ResignPlan; error: string | null } | { kind: 'signing'; plan: ResignPlan }

/** Whether `view` lists `device` as removed. */
const removedIn = (view: IdentityView, device: string): boolean =>
  view.available && 'devices' in view && view.devices.some((one) => one.device === device && one.removedAt !== null)

/**
 * The stage the dialog is at, read again from the start by `readAgain`. It opens on N1's dialog where the window's
 * view has publishing off, and moves to reading should the main process answer that it is on.
 */
function useRemoveStage(device: string, on: boolean) {
  const [stage, setStage] = useState<Stage>(on ? { kind: 'reading' } : { kind: 'plain' })
  const [reads, setReads] = useState(0)
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    setSlow(false)
    const held = setTimeout(() => {
      setSlow(true)
    }, READING_HOLD_MS)
    return () => {
      clearTimeout(held)
    }
  }, [reads])
  useEffect(() => {
    let live = true
    const read = async (): Promise<void> => {
      if (!(await publishedCalls.state()).on) {
        if (live) setStage({ kind: 'plain' })
        return
      }
      if (live) setStage({ kind: 'reading' })
      const answer = await publishedCalls.resignPlan(device)
      if (live) setStage(answer.ok ? { kind: 'plan', plan: answer.value, error: null } : { kind: 'plain' })
    }
    void read()
    return () => {
      live = false
    }
  }, [device, reads])
  const readAgain = () => {
    setStage({ kind: 'reading' })
    setReads((n) => n + 1)
  }
  return { stage, setStage, readAgain, slow }
}

/** One group's line and its choice, with a help line under it. */
function Choice<T extends string>(props: {
  line: string
  help?: string
  value: T
  segments: ReadonlyArray<{ id: T; label: string }>
  onChange: (id: T) => void
}) {
  return (
    <div className="identity-field">
      <span className="identity-field-label">{props.line}</span>
      <SegmentedControl segments={props.segments} value={props.value} onChange={props.onChange} label={props.line} />
      {props.help !== undefined && <p className="identity-hint">{props.help}</p>}
    </div>
  )
}

/** What the plan says, under N1's words: nothing when the computer published nothing and no instance is away. */
function PlanLines({ plan, name, choice, onChoice }: { plan: ResignPlan; name: string; choice: ResignChoice; onChoice: (next: ResignChoice) => void }) {
  const { changed, elsewhere } = plan
  return (
    <div className="identity-step">
      {plan.signed > 0 && <p>{REMOVE.published(name, plan.signed, plan.matching)}</p>}
      {(changed.count > 0 || elsewhere > 0) && (
        <div className="identity-fields">
          {changed.count > 0 && (
            <Choice
              line={REMOVE.changed(changed)}
              value={choice.changed}
              segments={[
                { id: 'publish-mine', label: REMOVE.publishMine },
                { id: 'unpublish', label: REMOVE.unpublish },
              ]}
              onChange={(next) => {
                onChoice({ ...choice, changed: next })
              }}
            />
          )}
          {elsewhere > 0 && (
            <Choice
              line={REMOVE.elsewhere(elsewhere)}
              help={REMOVE.elsewhereHelp(elsewhere)}
              value={choice.elsewhere}
              segments={[
                { id: 'leave', label: REMOVE.leave(elsewhere) },
                { id: 'unpublish', label: REMOVE.unpublish },
              ]}
              onChange={(next) => {
                onChoice({ ...choice, elsewhere: next })
              }}
            />
          )}
        </div>
      )}
      {plan.card && <p>{REMOVE.card}</p>}
      {plan.unreachable.length > 0 && <p>{REMOVE.unreachable(plan.unreachable, name)}</p>}
    </div>
  )
}

export function RemoveDeviceDialog({ device, onRemove, onClose }: { device: IdentityDevice; onRemove: () => void; onClose: () => void }) {
  const view = usePublishedView()
  const { stage, setStage, readAgain, slow } = useRemoveStage(device.device, view.on)
  const [choice, setChoice] = useState<ResignChoice>({ changed: 'publish-mine', elsewhere: 'leave' })
  const plan = stage.kind === 'plan' || stage.kind === 'signing' ? stage.plan : null
  const progress = view.progress?.root === device.device ? view.progress : null

  const resign = async (asked: ResignPlan) => {
    setStage({ kind: 'signing', plan: asked })
    const done = await publishedCalls.resign(device.device, choice, asked.unreachable.length > 0)
    const identity = await identityCalls.refresh()
    if (done.ok) {
      onClose()
      return
    }
    const line = removeFailureLine(done)
    // The removal was made, and an instance refused it: the computer is removed here, and the line says why the instance doesn't hold it.
    if (removedIn(identity, device.device)) {
      onClose()
      if (line !== null) showToast(line, [], { failed: true })
    } else if (done.reason === 'unreachable') readAgain()
    else setStage({ kind: 'plan', plan: asked, error: line })
  }

  return (
    <ConfirmDialog
      title={`Remove ${device.name}?`}
      body={
        <>
          <p>{removeBody(device)}</p>
          {stage.kind === 'reading' && slow && view.on && (
            <div className="identity-step">
              <p>{REMOVE.reading(device.name)}</p>
            </div>
          )}
          {stage.kind === 'plan' && <PlanLines plan={stage.plan} name={device.name} choice={choice} onChoice={setChoice} />}
          {stage.kind === 'signing' && stage.plan.matching > 0 && (
            <div className="identity-step">
              <p>{REMOVE.signing(stage.plan.matching)}</p>
              <ProgressBar done={progress?.done ?? 0} total={progress?.total ?? stage.plan.matching} label={REMOVE.signing(stage.plan.matching)} />
            </div>
          )}
          {stage.kind === 'plan' && <IdentityError text={stage.error} />}
        </>
      }
      confirmLabel={plan !== null && plan.unreachable.length > 0 ? BUTTONS.removeAnyway : 'Remove'}
      confirmDisabled={stage.kind === 'reading' || stage.kind === 'signing'}
      destructive
      cancelDisabled={stage.kind === 'signing'}
      onConfirm={() => {
        if (stage.kind === 'plain') onRemove()
        else if (stage.kind === 'plan') void resign(stage.plan)
      }}
      onCancel={() => {
        // While it signs, the call runs to its end: Escape and the backdrop wait as the buttons do.
        if (stage.kind !== 'signing') onClose()
      }}
    />
  )
}
