// Join a shared node… (docs/plans/shared-node.md, step 9, D32 to D34): a field
// for the link, an invitation or a node's private link, and the requests that wait for their owners' Aleph,
// which go on by themselves once the window is closed. `useJoinDialog` reads
// and does them; what follows a request is `useJoinLanding`. Someone new gives
// a name, and where the computer has no key store a passphrase, and joins
// (docs/plans/network.md, rule 26).

import { useState } from 'react'
import type { SharedJoin } from '@aleph/shared'
import { useJoinDialog, type JoinWindow } from '../hooks/useJoinDialog.js'
import { ACCEPT_INVITATION, OPEN_IN_BROWSER, STOP_WAITING, linkClosed, linkWaiting } from '../lib/link-open-words.js'
import { LINK_LABEL, LINK_PLACEHOLDER, NAME_LABEL, PASSPHRASE_WHY, apartLine, endedLine, waitingLine } from '../lib/sharing-words.js'
import { Button } from './buttons/Button.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import { SharingField } from './SharingField.js'
import { EMPTY_DRAFT, IdentityError, PassphraseFields, draftError, draftReady, type PassphraseDraft } from './settings/PassphraseDialog.js'

function requestLine(join: SharedJoin): string {
  if (join.state === 'closed') return linkClosed(join)
  if (join.state !== 'waiting') return endedLine(join.state, join.inviter)
  if (join.apart !== undefined) return apartLine(join.relay, join.apart)
  return join.byLink === true ? linkWaiting(join) : waitingLine(join.inviter)
}

function Request({ join, onDismiss }: { join: SharedJoin; onDismiss: () => void }) {
  const waits = join.state === 'waiting'
  return (
    <li className="share-person" role="status">
      <span>{requestLine(join)}</span>
      {/* An invitation's request goes on until its owner answers. A join by a link can be given up. */}
      {(!waits || join.byLink === true) && <Button onClick={onDismiss}>{waits ? STOP_WAITING : 'Dismiss'}</Button>}
    </li>
  )
}

interface JoinBodyProps {
  join: JoinWindow
  passphrase: PassphraseDraft
  onPassphrase: (draft: PassphraseDraft) => void
  onSend: () => void
  /** The two passphrases that don't match, or why the last link sent was refused. */
  error: string | null
}

function JoinBody({ join, passphrase, onPassphrase, onSend, error }: JoinBodyProps) {
  return (
    <>
      <div className="identity-fields">
        {/* Typing starts in the first field that shows. */}
        {join.needsName && <SharingField label={NAME_LABEL} value={join.draft} onChange={join.setDraft} onEnter={onSend} autoFocus />}
        <SharingField
          label={LINK_LABEL}
          takesInvitation
          placeholder={LINK_PLACEHOLDER}
          value={join.link}
          onChange={join.setLink}
          onEnter={onSend}
          autoFocus={!join.needsName}
        />
      </div>
      {join.needsPassphrase && (
        <>
          <p className="share-line">{PASSPHRASE_WHY}</p>
          <PassphraseFields mode="choose" draft={passphrase} onDraft={onPassphrase} onEnter={onSend} autoFocus={false} />
        </>
      )}
      <IdentityError text={error} />
      {join.line !== null && (
        <p key={join.line} className="share-line" role="status">
          {join.line}
        </p>
      )}
      {join.joins.length > 0 && (
        <ul className="share-people" aria-label="Requests to join">
          {join.joins.map((request) => (
            <Request
              key={request.room}
              join={request}
              onDismiss={() => {
                join.dismiss(request.room)
              }}
            />
          ))}
        </ul>
      )}
    </>
  )
}

export function JoinDialog({ link, onOpen, onClose }: { link: string; onOpen: (node: string) => void; onClose: () => void }) {
  const join = useJoinDialog(link, onOpen)
  const [passphrase, setPassphrase] = useState<PassphraseDraft>(EMPTY_DRAFT)
  const [mismatch, setMismatch] = useState<string | null>(null)
  const canSend = join.canSend && (!join.needsPassphrase || draftReady('choose', passphrase))
  const send = () => {
    if (!canSend) return
    const wrong = join.needsPassphrase ? draftError('choose', passphrase) : null
    setMismatch(wrong)
    if (wrong === null) join.send(join.needsPassphrase ? passphrase.first : null)
  }
  if (!join.ready) return null
  return (
    <ConfirmDialog
      title="Join a shared node"
      body={<JoinBody join={join} passphrase={passphrase} onPassphrase={setPassphrase} onSend={send} error={mismatch ?? join.error} />}
      confirmLabel="Join"
      other={join.next !== null && <Button onClick={join.goOn}>{join.next.way === 'browser' ? OPEN_IN_BROWSER : ACCEPT_INVITATION}</Button>}
      cancelLabel="Close"
      confirmDisabled={!canSend}
      focusConfirm={false}
      onConfirm={send}
      onCancel={onClose}
    />
  )
}
