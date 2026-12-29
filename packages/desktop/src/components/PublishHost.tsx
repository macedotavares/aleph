import { useCallback, useEffect, useRef, useState } from 'react'
import { identityCalls, useIdentity } from '../hooks/useIdentity.js'
import { publishedCalls, usePublishedView } from '../hooks/usePublished.js'
import { SHEET_ASK, SHEET_WARNING, failureLine as identityFailureLine } from '../lib/identity-words.js'
import { openSettingsAt } from '../lib/open-settings.js'
import { nextStep, targetDomain } from '../lib/publish-checks.js'
import { onPublishOpen, openPublish, type PublishOpen } from '../lib/publish-open.js'
import { BUTTONS, TOASTS, failureLine } from '../lib/published-words.js'
import { sharesByLink } from '../lib/share-by-link.js'
import { showShare } from '../lib/sharing-dialogs.js'
import { showToast } from '../lib/toast.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import { IdentitySetup, type SetupStart } from './IdentitySetup.js'
import { InstanceSetup } from './InstanceSetup.js'
import { PublishDialog, UnpublishDialog } from './PublishDialog.js'
import { PassphraseDialog } from './settings/PassphraseDialog.js'

// The publishing flow's host (docs/plans/n4-publish.md, 4.7 and step 12),
// mounted once at the app's root beside the toast layer. It hears
// `openPublish` (the row menu, the mark, Settings) and runs the five checks in
// their order, each time: N1's set-up when there is no identity, N1's
// passphrase dialog when the key is locked, the line for a removed computer,
// N1's warning while the sheet is unchecked, `InstanceSetup` when no account
// is held, then `PublishDialog`. The order lives in `publish-checks.ts`;
// this file opens each step and asks again when one ends. A step the person
// backs out of ends the flow, and nothing is published.
//
// A first Share… runs the same checks (docs/plans/network.md, rule 26) and ends
// in the Share window.
//
// It also says, in a toast whose action opens the Unpublish question, that a
// published node this window moved to the Trash is still published (4.11).

type Stage =
  | { at: 'idle' }
  | { at: 'set-up'; start: SetupStart }
  | { at: 'unlock' }
  | { at: 'sheet' }
  | { at: 'instance'; domain: string }
  | { at: 'dialog' }
  | { at: 'unpublish' }

const IDLE: Stage = { at: 'idle' }

/** A refusal that ends the flow, said in a toast. */
const tellFailed = (line: string | null) => {
  if (line !== null) showToast(line, [], { failed: true })
}

/** A Share… goes on with no handle where the instance is out of reach, or once the person chose to share by link: an invitation link needs none. */
const linkIsEnough = (answers: boolean, domain: string): boolean => !answers || sharesByLink(domain)

/** Where the flow stands once `to` is reached: the end of a Share… is the Share window, drawn by `SharingDialogs`. */
function landed(to: Stage, on: PublishOpen): Stage {
  if (to.at !== 'dialog' || on.at !== 'share') return to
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
        if (on.at === 'share') await publishedCalls.state()
        const held = seen.ok && seen.value.held !== null
        go(
          held || (on.at === 'share' && on.forHandle !== true && linkIsEnough(seen.ok, next.domain))
            ? { at: 'dialog' }
            : { at: 'instance', domain: next.domain },
        )
        return
      }
      case 'unlock':
      case 'sheet':
      case 'dialog':
      case 'unpublish':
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

/** The toast for a published node this window moved to the Trash. */
function tellStillPublished({ root, title }: { root: string; title: string }): void {
  showToast(TOASTS.stillPublished(title), [
    {
      label: BUTTONS.unpublishAsk,
      run: () => {
        openPublish(root, 'unpublish')
      },
    },
  ])
}

export function PublishHost() {
  useEffect(() => publishedCalls.onLeft(tellStillPublished), [])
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
          title={open.at === 'share' ? SHEET_ASK.shareTitle : SHEET_ASK.title}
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
          sharing={open.at === 'share'}
          onDone={() => {
            setStage(landed({ at: 'dialog' }, open))
          }}
          onClose={end}
        />
      )
    case 'dialog':
      return (
        <PublishDialog
          key={open.blockId}
          blockId={open.blockId}
          onNeedsSetup={(domain) => {
            setStage({ at: 'instance', domain: domain ?? targetDomain(view, open) })
          }}
          onUnpublish={() => {
            setStage({ at: 'unpublish' })
          }}
          onClose={end}
        />
      )
    case 'unpublish':
      return <UnpublishDialog key={open.blockId} blockId={open.blockId} onClose={end} />
  }
}
