// Join a shared node… (docs/plans/shared-node.md, step 9, D32 to D34): a field
// for the invitation link, and the requests that wait for their owners' Aleph,
// which go on by themselves once the window is closed. `useJoinDialog` reads
// and does them; what follows a request is `useJoinLanding`.

import type { SharedJoin } from '@aleph/shared'
import { useJoinDialog, type JoinWindow } from '../hooks/useJoinDialog.js'
import { LINK_PLACEHOLDER, NAME_LABEL, endedLine, waitingLine } from '../lib/sharing-words.js'
import { Button } from './buttons/Button.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import { SharingField } from './SharingField.js'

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

function JoinBody({ join }: { join: JoinWindow }) {
  return (
    <>
      <div className="identity-fields">
        {/* Typing starts in the first field that shows. */}
        {join.needsName && <SharingField label={NAME_LABEL} value={join.draft} onChange={join.setDraft} onEnter={join.send} autoFocus />}
        <SharingField
          label="Invitation link"
          placeholder={LINK_PLACEHOLDER}
          value={join.link}
          onChange={join.setLink}
          onEnter={join.send}
          autoFocus={!join.needsName}
        />
      </div>
      {join.error !== null && (
        <p key={join.error} className="identity-error" role="alert">
          {join.error}
        </p>
      )}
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

export function JoinDialog({ link, onClose }: { link: string; onClose: () => void }) {
  const join = useJoinDialog(link)
  if (!join.ready) return null
  return (
    <ConfirmDialog
      title="Join a shared node"
      body={<JoinBody join={join} />}
      confirmLabel="Join"
      cancelLabel="Close"
      confirmDisabled={!join.canSend}
      focusConfirm={false}
      onConfirm={join.send}
      onCancel={onClose}
    />
  )
}
