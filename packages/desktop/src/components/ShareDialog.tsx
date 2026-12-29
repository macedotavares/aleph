// Share… (docs/plans/shared-node.md, step 9; docs/plans/network-1-people.md,
// step 1a.5): the field that names someone by their handle, who is in the
// node, the owner's invitations that wait, and the link that invites someone
// with no handle. `useShareDialog` reads and does what it shows.
//
// It is a `ConfirmDialog` whose confirming button copies the link, and it
// stays open after, so the invitation it just made shows in the list. A member
// who isn't the owner sees the members and one button, which closes it.

import { useEffect } from 'react'
import { useShareDialog, type ShareWindow } from '../hooks/useShareDialog.js'
import { GET_HANDLE, NEEDS_HANDLE } from '../lib/network-words.js'
import { openHandleSetup } from '../lib/publish-open.js'
import { closeSharingDialog } from '../lib/sharing-dialogs.js'
import { CANCEL_INVITATION, COPY_LABEL, INVITATION_LINE, NAME_LABEL, SHARE_SENTENCE, shareTitle } from '../lib/sharing-words.js'
import '../styles/network.css'
import { Button } from './buttons/Button.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import { ShareAddPerson } from './ShareAddPerson.js'
import { SharingField } from './SharingField.js'

function ShareBody({ nodeId, share }: { nodeId: string; share: ShareWindow }) {
  return (
    <>
      <p>{SHARE_SENTENCE}</p>
      {share.needsName && (
        <div className="identity-fields">
          <SharingField label={NAME_LABEL} value={share.draft} onChange={share.setDraft} onEnter={share.copy} autoFocus />
        </div>
      )}
      {share.add !== null && <ShareAddPerson add={share.add} disabled={share.addDisabled} autoFocus={!share.needsName} />}
      {share.needsHandle && (
        <div className="share-no-handle">
          <span>{NEEDS_HANDLE}</span>
          <Button
            onClick={() => {
              // The set-up's end shows this window again.
              closeSharingDialog()
              openHandleSetup(nodeId)
            }}
          >
            {GET_HANDLE}
          </Button>
        </div>
      )}
      {share.people.length > 0 && (
        <ul className="share-people" aria-label="People">
          {share.people.map((person) => (
            <li key={person.key} className="share-person">
              {person.line}
              {person.handle !== null && <span className="person-handle">{person.handle}</span>}
            </li>
          ))}
          {share.invitations.map((invitation) => (
            <li key={invitation.id} className="share-person">
              <span>{INVITATION_LINE}</span>
              <Button
                onClick={() => {
                  share.cancel(invitation.id)
                }}
              >
                {CANCEL_INVITATION}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {share.line !== null && (
        <p key={share.line} className="share-line" role="status">
          {share.line}
        </p>
      )}
    </>
  )
}

export function ShareDialog({ nodeId, onClose }: { nodeId: string; onClose: () => void }) {
  const share = useShareDialog(nodeId)
  // Keys must not reach the row behind: with nothing in the window to focus, the caret leaves the row.
  useEffect(() => {
    const held = document.activeElement
    if (share.ready && held instanceof HTMLElement && held.closest('.confirm-dialog') === null) held.blur()
  }, [share.ready])
  // The window waits for its first read, so it never draws a state it then takes back.
  if (!share.ready) return null
  return (
    <ConfirmDialog
      title={shareTitle(share.name)}
      body={<ShareBody nodeId={nodeId} share={share} />}
      confirmLabel={share.owner ? COPY_LABEL : 'Close'}
      cancelLabel={share.owner ? 'Close' : null}
      confirmDisabled={share.owner && !share.canCopy}
      focusConfirm={!share.needsName && (share.add === null || share.addDisabled)}
      onConfirm={share.owner ? share.copy : onClose}
      onCancel={onClose}
    />
  )
}
