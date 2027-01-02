// Share… (docs/plans/shared-node.md, step 9; docs/plans/network-1-people.md,
// step 1a.5): the field that names someone by their handle, who is in the
// node and what each may do, the owner's invitations that wait, and the link
// that invites someone with no handle. `useShareDialog` reads and does what it shows.
//
// Under the people stands Everyone else (`ShareEveryone.tsx`;
// docs/plans/network-2-links.md, 2a step 4), which opens the node to everyone
// and releases its later versions. A day of the Calendar has that part alone.
//
// It is a `ConfirmDialog` with one confirming button (backlog #2182): Share
// while someone in the list isn't shared with yet or would be given other
// rights, with Cancel beside it, and Done while there is nothing to do.
// Nothing takes effect before that press. Copying a
// link is another way on, at the actions' left, and leaves the window open, so
// the invitation it made shows in the list. A member who isn't the owner sees
// the members, the button that closes it, and Leave….
//
// Ending the sharing asks first, in a window that takes this one's place
// (`EndSharingDialog.tsx`, SN4 step 3): the owner takes someone out by the
// button on their line, and stops sharing the node by Stop sharing….

import { useEffect } from 'react'
import type { MemberRole, PublicKeyHex } from '@aleph/shared'
import { useShareDialog, type ShareWindow } from '../hooks/useShareDialog.js'
import { LEAVE_BUTTON, NOT_SHARED_YET, STOP_SHARING_BUTTON, dropPerson, fullHandle, personName, removePerson } from '../lib/network-words.js'
import { BUTTONS } from '../lib/published-words.js'
import { openEnding } from '../lib/sharing-dialogs.js'
import { CANCEL_INVITATION, COPY_LABEL, INVITATION_LINE, NAME_LABEL, ROLE_LABELS, SHARE_SENTENCE, roleChoice, shareTitle } from '../lib/sharing-words.js'
import '../styles/network.css'
import { Button } from './buttons/Button.js'
import { RemoveButton } from './buttons/RemoveButton.js'
import { Select } from './buttons/Select.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import { PersonLine } from './PersonLine.js'
import { ShareAddPerson } from './ShareAddPerson.js'
import { OpenToOthers, ShareEveryone } from './ShareEveryone.js'
import { ShareInside } from './ShareInside.js'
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
function SharePeople({ share, nodeId }: { share: ShareWindow; nodeId: string }) {
  const { people, picked, invitations } = share
  if (people.length + picked.length + invitations.length === 0) return null
  return (
    <ul className="share-people" aria-label="People">
      {people.map((person) => (
        <li key={person.key} className="share-person">
          <PersonLine name={person.name} handle={person.handle} note={person.note} />
          <span className="share-standing">
            {'role' in person ? <RoleChoice share={share} person={person.key} name={person.name} role={person.role} /> : person.standing}
            {person.removable && (
              <RemoveButton
                title={removePerson(person.name)}
                onClick={() => {
                  if (!share.sharing) openEnding({ how: 'remove', node: nodeId, person: person.key, name: person.name })
                }}
              />
            )}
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

/** The people in the node and the ways to add one. */
function PeoplePart({ share, nodeId }: { share: ShareWindow; nodeId: string }) {
  return (
    <>
      <p>{SHARE_SENTENCE}</p>
      {share.needsName && (
        <div className="identity-fields">
          <SharingField label={NAME_LABEL} value={share.draft} onChange={share.setDraft} onEnter={share.shareAll} autoFocus />
        </div>
      )}
      {share.add !== null && <ShareAddPerson add={share.add} disabled={share.addDisabled} autoFocus={!share.needsName} onDone={share.shareAll} />}
      <SharePeople share={share} nodeId={nodeId} />
      <ShareInside inside={share.inside} disabled={share.addDisabled} canCopy={share.canCopy && !share.sharing} copy={share.copyInside} />
    </>
  )
}

function ShareBody({ share, nodeId }: { share: ShareWindow; nodeId: string }) {
  return (
    <>
      {!share.alone && <PeoplePart share={share} nodeId={nodeId} />}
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
      {share.everyone !== null && (
        <ShareEveryone
          everyone={share.everyone}
          alone={share.alone}
          button={confirmLabel(share)}
          disabled={share.sharing}
          copyLink={share.copyLink}
          openLink={share.openLink}
        />
      )}
      {share.openTo !== null && <OpenToOthers open={share.openTo} />}
    </>
  )
}

/** The ways on beside the window's one button: an invitation link and Stop sharing… for the owner, Leave… for anyone else. */
function OtherWays({ share, nodeId }: { share: ShareWindow; nodeId: string }) {
  if (!share.owner)
    return (
      share.ends === 'leave' && (
        <Button
          onClick={() => {
            openEnding({ how: 'leave', node: nodeId })
          }}
        >
          {LEAVE_BUTTON}
        </Button>
      )
    )
  return (
    <>
      {!share.alone && (
        <Button disabled={!share.canCopy} onClick={share.copy}>
          {COPY_LABEL}
        </Button>
      )}
      {share.ends === 'stop' && (
        <Button
          disabled={share.sharing}
          onClick={() => {
            openEnding({ how: 'stop', node: nodeId })
          }}
        >
          {STOP_SHARING_BUTTON}
        </Button>
      )}
    </>
  )
}

/** The window's one button: Share while the press gives the node to someone, Done where there is nothing to do or it only takes the public page down. */
function confirmLabel(share: ShareWindow): string {
  if (share.waits && share.gives) return 'Share'
  return share.owner ? 'Done' : 'Close'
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
  // A release can take a while, and Stop ends it. Taking a node down is one call.
  const releasing = share.everyone !== null && share.everyone.busy && share.everyone.open
  const held = share.sharing || share.everyone?.busy === true
  return (
    <ConfirmDialog
      wide
      title={
        <span className="confirm-title-line" title={title}>
          {title}
        </span>
      }
      body={<ShareBody share={share} nodeId={nodeId} />}
      confirmLabel={confirmLabel(share)}
      confirmDisabled={held || (share.waits && !share.canShare)}
      cancelLabel={releasing ? BUTTONS.stop : share.waits ? BUTTONS.cancel : null}
      cancelDisabled={held && !releasing}
      other={<OtherWays share={share} nodeId={nodeId} />}
      focusConfirm={!share.needsName && (share.add === null || share.addDisabled || share.alone)}
      onConfirm={share.waits ? share.shareAll : onClose}
      onCancel={() => {
        if (releasing) share.everyone?.stop()
        // Whoever is being shared with now has it in a moment: the window says so before it goes.
        else if (!held) onClose()
      }}
    />
  )
}
