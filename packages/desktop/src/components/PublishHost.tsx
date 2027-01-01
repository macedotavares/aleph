import { useCallback, useEffect, useRef, useState } from 'react'
import { identityAvailable, identityCalls, useIdentity } from '../hooks/useIdentity.js'
import { publishedCalls, usePublishedView } from '../hooks/usePublished.js'
import { SHEET_ASK, SHEET_WARNING, failureLine as identityFailureLine } from '../lib/identity-words.js'
import { openSettingsAt } from '../lib/open-settings.js'
import { nextStep } from '../lib/publish-checks.js'
import { onPublishOpen, openPublish, type PublishOpen } from '../lib/publish-open.js'
import { BUTTONS, TOASTS, failureLine } from '../lib/published-words.js'
import { showShare } from '../lib/sharing-dialogs.js'
import { showToast } from '../lib/toast.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import { IdentitySetup, type SetupStart } from './IdentitySetup.js'
import { InstanceSetup } from './InstanceSetup.js'
import { PassphraseDialog } from './settings/PassphraseDialog.js'
import { TakeDownDialog } from './TakeDownDialog.js'

// The host of the set-up that stands before sharing (docs/plans/n4-publish.md,
// 4.7 and step 12; docs/plans/network.md, rule 26), mounted once at the app's
// root beside the toast layer. It hears `openPublish` (Share…, the mark,
// Settings) and runs the five checks in their order, each time: N1's set-up
// when there is no identity, N1's passphrase dialog when the key is locked, the
// line for a removed computer, N1's warning while the sheet is unchecked,
// `InstanceSetup` when no account is held, then the Share window, drawn by
// `SharingDialogs`. The order lives in `publish-checks.ts`; this file opens
// each step and asks again when one ends. A step the person backs out of ends
// the flow, and nothing is shared.
//
// It also holds the question that takes down a public node no longer in the
// notes, which has no Share window, and says in a toast that a public node
// this window moved to the Trash is still public (4.11).

type Stage =
  | { at: 'idle' }
  | { at: 'set-up'; start: SetupStart }
  | { at: 'unlock' }
  | { at: 'sheet' }
  | { at: 'instance'; domain: string }
  | { at: 'share' }
  | { at: 'take-down' }

const IDLE: Stage = { at: 'idle' }

/** A refusal that ends the flow, said in a toast. */
const tellFailed = (line: string | null) => {
  if (line !== null) showToast(line, [], { failed: true })
}

/** Where the flow stands once `to` is reached: its end is the Share window, drawn by `SharingDialogs`. */
function landed(to: Stage, on: PublishOpen): Stage {
  if (to.at !== 'share') return to
  showShare(on.blockId)
  return IDLE
}

/** The flow for the node it was last opened on: its stage, and the step that runs next. */
function usePublishFlow() {
  const [open, setOpen] = useState<PublishOpen | null>(null)
  const [stage, setStage] = useState<Stage>(IDLE)
  // A newer open, or a step's end, makes an older check's answer moot.
  const turn = useRef(0)
  const end = useCallback(() => {
    turn.current += 1
    setStage(IDLE)
  }, [])
  const advance = useCallback(async (on: PublishOpen) => {
    const mine = ++turn.current
    const [identity, view] = await Promise.all([identityCalls.refresh(), publishedCalls.state()])
    if (mine !== turn.current) return
    const next = nextStep(identity, view, on)
    const go = (to: Stage) => {
      if (mine === turn.current) setStage(landed(to, on))
    }
    switch (next.step) {
      case 'off':
        go(IDLE)
        return
      case 'settings':
        go(IDLE)
        openSettingsAt('identity', '')
        return
      case 'set-up': {
        const made = await identityCalls.create(null)
        if (made.ok) go({ at: 'set-up', start: { step: 'sheet', words: made.words } })
        else if (made.reason === 'locked') go({ at: 'set-up', start: { step: 'passphrase' } })
        else {
          go(IDLE)
          tellFailed(identityFailureLine(made.reason))
        }
        return
      }
      case 'removed':
        go(IDLE)
        tellFailed(failureLine({ reason: 'removed-here' }))
        return
      case 'look': {
        // A handle held there already, from another computer of this person's, skips the set-up.
        const seen = await publishedCalls.look(next.domain)
        // What the look found is in the view before the Share window reads it.
        await publishedCalls.state()
        go(seen.ok && seen.value.held !== null ? { at: 'share' } : { at: 'instance', domain: next.domain })
        return
      }
      case 'unlock':
      case 'sheet':
      case 'share':
      case 'take-down':
        go({ at: next.step })
    }
  }, [])
  useEffect(
    () =>
      onPublishOpen((on) => {
        setOpen(on)
        void advance(on)
      }),
    [advance],
  )
  return { open, stage, setStage, end, advance }
}

/** The sheet's check, from N1's warning: the set-up opens on the sheet, its check after it. */
async function checkSheet(go: (stage: Stage) => void, end: () => void): Promise<void> {
  const sheet = await identityCalls.sheet()
  if (sheet.ok) go({ at: 'set-up', start: { step: 'sheet', words: sheet.words } })
  else {
    end()
    tellFailed(identityFailureLine(sheet.reason))
  }
}

/** The toast for a public node this window moved to the Trash. */
function tellStillPublic({ root, title }: { root: string; title: string }): void {
  showToast(TOASTS.stillPublic(title), [
    {
      label: BUTTONS.takeDownAsk,
      run: () => {
        openPublish(root, 'take-down')
      },
    },
  ])
}

export function PublishHost() {
  // Nothing is public where identity is off, so nothing is listened for.
  useEffect(() => (identityAvailable() ? publishedCalls.onLeft(tellStillPublic) : undefined), [])
  const { open, stage, setStage, end, advance } = usePublishFlow()
  // Both views kept current while a step shows: the set-up's key and name, the dialog's signer.
  const identity = useIdentity()
  const view = usePublishedView()
  /** A step ended well: the checks run again from the top, so a set-up the person left half-done ends the flow. */
  const again = useCallback(() => {
    if (open !== null) void advance(open)
  }, [open, advance])
  const afterSetup = useCallback(async () => {
    const now = await identityCalls.refresh()
    if (open !== null && now.available && now.status === 'ready' && now.canShare) void advance(open)
    else end()
  }, [open, advance, end])
  if (open === null || stage.at === 'idle') return null
  switch (stage.at) {
    case 'set-up':
      return <IdentitySetup start={stage.start} onClose={() => void afterSetup()} />
    case 'unlock':
      return <PassphraseDialog mode="unlock" onUnlocked={again} onCancel={end} />
    case 'sheet':
      return (
        <ConfirmDialog
          title={SHEET_ASK.title}
          body={<p>{SHEET_WARNING}</p>}
          confirmLabel={SHEET_ASK.check}
          cancelLabel={SHEET_ASK.notNow}
          onConfirm={() => void checkSheet(setStage, end)}
          onCancel={end}
        />
      )
    case 'instance':
      return (
        <InstanceSetup
          domain={stage.domain}
          person={identity.available && 'person' in identity ? identity.person : ''}
          name={view.name}
          onDone={() => {
            setStage(landed({ at: 'share' }, open))
          }}
          onClose={end}
        />
      )
    case 'take-down':
      return <TakeDownDialog key={open.blockId} blockId={open.blockId} onClose={end} />
    case 'share':
      return null
  }
}
