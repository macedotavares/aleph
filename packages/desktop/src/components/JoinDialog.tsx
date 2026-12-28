// Open a link to a node… (docs/plans/shared-node.md, step 9, D32 to D34): a field
// for the invitation link, and the requests that wait for their owners' Aleph,
// which go on by themselves once the window is closed. `useJoinDialog` reads
// and does them; what follows a request is `useJoinLanding`.

import { useState } from 'react'
import type { SharedJoin } from '@aleph/shared'
import { useJoinDialog, type JoinWindow } from '../hooks/useJoinDialog.js'
import { LINK_PLACEHOLDER, NAME_LABEL, endedLine, waitingLine } from '../lib/sharing-words.js'
import { Button } from './buttons/Button.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import { SharingField } from './SharingField.js'
import { EMPTY_DRAFT, IdentityError, PassphraseFields, draftError, draftReady, type PassphraseDraft } from './settings/PassphraseDialog.js'

function Request({ join, onDismiss }: { join: SharedJoin; onDismiss: () => void }) {
  if (join.state === 'waiting') {
    return (
      <li className="share-person" role="status">
        {waitingLine(join.inviter)}
      </li>
    )
  }
  return (
    <li className="share-person" role="status">
      <span>{endedLine(join.state, join.inviter)}</span>
      <Button onClick={onDismiss}>Dismiss</Button>
    </li>
  )
}

function JoinBody({
  join,
  draft,
  onDraft,
  onSend,
  mismatch,
}: {
  join: JoinWindow
  draft: PassphraseDraft
  onDraft: (draft: PassphraseDraft) => void
  onSend: () => void
  mismatch: string | null
}) {
  const error = mismatch ?? join.error
  return (
    <>
      <div className="identity-fields">
        {/* Typing starts in the first field that shows. */}
        {join.needsName && <SharingField label={NAME_LABEL} value={join.draft} onChange={join.setDraft} onEnter={onSend} autoFocus />}
        <SharingField label="Link" placeholder={LINK_PLACEHOLDER} value={join.link} onChange={join.setLink} onEnter={onSend} autoFocus={!join.needsName} />
        {join.needsPassphrase && <PassphraseFields mode="choose" draft={draft} onDraft={onDraft} onEnter={onSend} autoFocus={false} />}
      </div>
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

export function JoinDialog({ link, onHeld, onClose }: { link: string; onHeld?: (link: string) => void; onClose: () => void }) {
  const join = useJoinDialog(link, onHeld)
  // Someone new, on a computer with no key store: the passphrase that locks the key made for them (rule 26 of docs/plans/network.md).
  const [draft, setDraft] = useState<PassphraseDraft>(EMPTY_DRAFT)
  const [mismatch, setMismatch] = useState<string | null>(null)
  const canSend = join.canSend && (!join.needsPassphrase || draftReady('choose', draft))
  const send = () => {
    if (!canSend) return
    const wrong = join.needsPassphrase ? draftError('choose', draft) : null
    setMismatch(wrong)
    if (wrong === null) join.send(join.needsPassphrase ? draft.first : null)
  }
  if (!join.ready) return null
  return (
    <ConfirmDialog
      title="Open a link"
      body={<JoinBody join={join} draft={draft} onDraft={setDraft} onSend={send} mismatch={mismatch} />}
      confirmLabel="Open"
      cancelLabel="Close"
      confirmDisabled={!canSend}
      focusConfirm={false}
      onConfirm={send}
      onCancel={onClose}
    />
  )
}
