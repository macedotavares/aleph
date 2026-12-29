// Share… (docs/plans/shared-node.md, step 9; docs/plans/network-1-people.md,
// step 1a.5): the field that names someone by their handle, who is in the
// node and what each may do, the owner's invitations that wait, and the link
// that invites someone with no handle. `useShareDialog` reads and does what it shows.
//
// It is a `ConfirmDialog` with one confirming button (backlog #2182): Share
// while someone in the list isn't shared with yet or would be given other
// rights, with Cancel beside it, and Done while there is nothing to do.
// Nothing takes effect before that press. Copying a
// link is another way on, at the actions' left, and leaves the window open, so
// the invitation it made shows in the list. A member who isn't the owner sees
// the members and one button, which closes it.

import { useEffect } from 'react'
import type { MemberRole, PublicKeyHex } from '@aleph/shared'
import { useShareDialog, type ShareWindow } from '../hooks/useShareDialog.js'
import { GET_HANDLE, NEEDS_HANDLE, NOT_SHARED_YET, dropPerson, fullHandle, personName } from '../lib/network-words.js'
import { openHandleSetup } from '../lib/publish-open.js'
import { closeSharingDialog } from '../lib/sharing-dialogs.js'
import { CANCEL_INVITATION, COPY_LABEL, INVITATION_LINE, NAME_LABEL, ROLE_LABELS, SHARE_SENTENCE, roleChoice, shareTitle } from '../lib/sharing-words.js'
import '../styles/network.css'
import { Button } from './buttons/Button.js'
import { RemoveButton } from './buttons/RemoveButton.js'
import { Select } from './buttons/Select.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import { PersonLine } from './PersonLine.js'
import { ShareAddPerson } from './ShareAddPerson.js'
import { SharingField } from './SharingField.js'

/** What someone may do in the node, for its owner to choose. */
function RoleChoice({ share, person, name, role }: { share: ShareWindow; person: PublicKeyHex; name: string; role: MemberRole }) {
  return (
    <Select
      aria-label={roleChoice(name)}
      value={role}
      disabled={share.addDisabled}
      onChange={(e) => {
        share.chooseRole(person, e.target.value === 'view' ? 'view' : 'edit')
      }}
    >
      <option value="edit">{ROLE_LABELS.edit}</option>
      <option value="view">{ROLE_LABELS.view}</option>
    </Select>
  )
}

/** Who is in the node, whoever waits for Share, and the invitations nobody used yet. */
function SharePeople({ share }: { share: ShareWindow }) {
  const { people, picked, invitations } = share
  if (people.length + picked.length + invitations.length === 0) return null
  return (
    <ul className="share-people" aria-label="People">
      {people.map((person) => (
        <li key={person.key} className="share-person">
          <PersonLine name={person.name} handle={person.handle} note={person.note} />
          <span className="share-standing">
            {'role' in person ? <RoleChoice share={share} person={person.key} name={person.name} role={person.role} /> : person.standing}
          </span>
        </li>
      ))}
      {picked.map(({ person, role }) => (
        <li key={person.person} className="share-person share-person--picked">
          <PersonLine name={personName(person)} handle={fullHandle(person)} note={NOT_SHARED_YET} />
          <span className="share-standing">
            <RoleChoice share={share} person={person.person} name={personName(person)} role={role} />
            <RemoveButton
              title={dropPerson(personName(person))}
              onClick={() => {
                share.unpick(person.person)
              }}
            />
          </span>
        </li>
      ))}
      {invitations.map((invitation) => (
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
  )
}

function ShareBody({ nodeId, share }: { nodeId: string; share: ShareWindow }) {
  return (
    <>
      <p>{SHARE_SENTENCE}</p>
      {share.needsName && (
        <div className="identity-fields">
          <SharingField label={NAME_LABEL} value={share.draft} onChange={share.setDraft} onEnter={share.shareAll} autoFocus />
        </div>
      )}
      {share.add !== null && <ShareAddPerson add={share.add} disabled={share.addDisabled} autoFocus={!share.needsName} onDone={share.shareAll} />}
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
      <SharePeople share={share} />
      {share.line !== null && (
        <p key={share.line} className="share-line" role="status">
          {share.line}
        </p>
      )}
      {share.failure !== null && (
        <p key={share.failure} className="identity-error" role="alert">
          {share.failure}
        </p>
      )}
    </>
  )
}

export function ShareDialog({ nodeId, onClose }: { nodeId: string; onClose: () => void }) {
  const share = useShareDialog(nodeId, onClose)
  // Keys must not reach the row behind: with nothing in the window to focus, the caret leaves the row.
  useEffect(() => {
    const held = document.activeElement
    if (share.ready && held instanceof HTMLElement && held.closest('.confirm-dialog') === null) held.blur()
  }, [share.ready])
  // The window waits for its first read, so it never draws a state it then takes back.
  if (!share.ready) return null
  const title = shareTitle(share.name)
  return (
    <ConfirmDialog
      title={
        <span className="confirm-title-line" title={title}>
          {title}
        </span>
      }
      body={<ShareBody nodeId={nodeId} share={share} />}
      confirmLabel={share.waits ? 'Share' : share.owner ? 'Done' : 'Close'}
      confirmDisabled={share.waits && !share.canShare}
      cancelLabel={share.waits ? 'Cancel' : null}
      cancelDisabled={share.sharing}
      other={
        share.owner ? (
          <Button disabled={!share.canCopy} onClick={share.copy}>
            {COPY_LABEL}
          </Button>
        ) : undefined
      }
      focusConfirm={!share.needsName && (share.add === null || share.addDisabled)}
      onConfirm={share.waits ? share.shareAll : onClose}
      onCancel={() => {
        // Whoever is being shared with now has it in a moment: the window says so before it goes.
        if (!share.sharing) onClose()
      }}
    />
  )
}
