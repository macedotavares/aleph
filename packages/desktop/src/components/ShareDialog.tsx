// Share… (docs/plans/network.md, rules 1 to 5): one window that says who has
// a node. *People* names them one by one, each with what they may do.
// *Everyone else* is one choice of four, with the node's one link and, for a
// public node, what readers have of it. Someone who isn't the owner reads who
// is in the node and who can open it, and can leave.
//
// A prototype (board note 2152): its words are placeholders.

import { useEffect } from 'react'
import type { MemberRole, NodeAudience, PublishPlan, SharedNodeDetails } from '@aleph/shared'
import { useNodesApart } from '../hooks/useNetwork.js'
import { useShareDialog, type ShareQuestion, type ShareWindow } from '../hooks/useShareDialog.js'
import {
  AUDIENCES,
  EVERYONE_ELSE,
  HANDLE_LABEL,
  HANDLE_PLACEHOLDER,
  NOT_YET,
  PEOPLE,
  ROLE_WORDS,
  fullHandle,
  linkReleaseWords,
  openTo,
  personName,
  releaseWords,
  staysYours,
} from '../lib/network-words.js'
import { DIALOG } from '../lib/published-words.js'
import { shareTitle } from '../lib/sharing-words.js'
import '../styles/network.css'
import { Button } from './buttons/Button.js'
import { Select } from './buttons/Select.js'
import { TextInput } from './buttons/TextInput.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import { PersonLine } from './PersonLine.js'

function RoleSelect({
  value,
  onChange,
  onRemove,
  label,
}: {
  value: MemberRole
  onChange: (role: MemberRole) => void
  onRemove?: (() => void) | undefined
  label: string
}) {
  return (
    <Select
      aria-label={label}
      value={value}
      onChange={(e) => {
        if (e.target.value === 'remove') onRemove?.()
        else onChange(e.target.value as MemberRole)
      }}
    >
      <option value="edit">{ROLE_WORDS.edit}</option>
      <option value="view">{ROLE_WORDS.view}</option>
      {onRemove !== undefined && <option value="remove">Remove</option>}
    </Select>
  )
}

function AddPerson({ share }: { share: ShareWindow }) {
  return (
    <>
      <div className="share-add">
        <TextInput
          aria-label={HANDLE_LABEL}
          placeholder={HANDLE_PLACEHOLDER}
          value={share.typed}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            share.type(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            share.add()
          }}
        />
        <RoleSelect value={share.role} onChange={share.setRole} label="What they can do" />
        <Button variant="primary" disabled={share.busy || share.typed.trim() === ''} onClick={share.add}>
          Share
        </Button>
      </div>
      {share.offers.length > 0 && (
        <ul className="share-offers" aria-label="People you know">
          {share.offers.map((person) => (
            <li key={person.person}>
              <button
                type="button"
                className="picker-item share-offer"
                onClick={() => {
                  share.pick(person)
                }}
              >
                <PersonLine name={personName(person)} handle={fullHandle(person)} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {share.found !== null && (
        <div className="share-found" role="status">
          <PersonLine name={personName(share.found)} handle={fullHandle(share.found)} />
          <p>This is your first time sharing with them. Press Share or Done if this is who you mean.</p>
        </div>
      )}
    </>
  )
}

function Members({ node, share, owner }: { node: SharedNodeDetails; share: ShareWindow; owner: boolean }) {
  return (
    <ul className="share-people" aria-label={PEOPLE}>
      {node.members.map((member) => {
        const name = member.name ?? member.handle ?? 'Someone without a name'
        const you = member.person === node.you
        const note = you ? '(you)' : member.byLink === true ? '· came by the link' : member.waiting === true ? NOT_YET : undefined
        return (
          <li key={member.person} className="share-person">
            <PersonLine name={name} handle={member.handle} note={note} />
            {member.person === node.owner ? (
              <span className="share-role">Owner</span>
            ) : owner ? (
              <RoleSelect
                label={`What ${name} can do`}
                value={member.role}
                onChange={(role) => {
                  share.act({ do: 'role', node: node.node, person: member.person, role })
                }}
                onRemove={() => {
                  share.remove(member.person, name)
                }}
              />
            ) : (
              <span className="share-role">{ROLE_WORDS[member.role]}</span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** What a release shows of the private graph, and what stays on this computer (rule 7), while there is one to make. */
function WhatShows({ plan }: { plan: PublishPlan }) {
  if (plan.state !== 'new' && plan.state !== 'changed') return null
  return [DIALOG.apart(plan.apart), DIALOG.mentions(plan.mentions), DIALOG.files(plan.files)].map(
    (line) =>
      line !== null && (
        <p key={line} className="share-means">
          {line}
        </p>
      ),
  )
}

function EveryoneElse({ share }: { share: ShareWindow }) {
  const { plan, audience, pending } = share
  const chosen = AUDIENCES.find((one) => one.id === audience)
  const released = share.node?.released
  return (
    <section className="share-part">
      <h3 className="share-heading">{EVERYONE_ELSE}</h3>
      <div className="share-audience">
        <Select
          aria-label={EVERYONE_ELSE}
          value={audience}
          disabled={share.busy}
          onChange={(e) => {
            share.setAudience(e.target.value as NodeAudience)
          }}
        >
          {AUDIENCES.map((one) => (
            <option key={one.id} value={one.id}>
              {one.label}
            </option>
          ))}
        </Select>
        <Button disabled={share.busy} onClick={share.copyLink}>
          Copy link
        </Button>
      </div>
      <p className="share-means">{chosen?.means}</p>
      {audience === 'everyone' && plan !== null && (
        <div className="share-release">
          <span>{releaseWords(plan)}</span>
          {plan.state === 'changed' && !pending && (
            <Button disabled={share.busy} onClick={share.release}>
              Release changes
            </Button>
          )}
        </div>
      )}
      {audience === 'link-view' && !pending && released !== undefined && (
        <div className="share-release">
          <span>{linkReleaseWords(released)}</span>
          {released.changed > 0 && (
            <Button disabled={share.busy} onClick={share.release}>
              Release changes
            </Button>
          )}
        </div>
      )}
      {audience === 'everyone' && plan !== null && <WhatShows plan={plan} />}
    </section>
  )
}

function OwnerBody({ share }: { share: ShareWindow }) {
  const left = useNodesApart(share.node?.node)
  const apart = left === null || share.node === null || share.node.members.length < 2 ? null : staysYours(left)
  return (
    <>
      <section className="share-part">
        <h3 className="share-heading">{PEOPLE}</h3>
        <AddPerson share={share} />
        {share.problem !== null && (
          <p key={share.problem} className="share-line" role="status">
            {share.problem}
          </p>
        )}
        {share.node !== null && <Members node={share.node} share={share} owner />}
        {apart !== null && <p className="share-means">{apart}</p>}
      </section>
      <EveryoneElse share={share} />
    </>
  )
}

function MemberBody({ node, share }: { node: SharedNodeDetails; share: ShareWindow }) {
  return (
    <section className="share-part">
      {node.ended ? (
        <p>This node is no longer shared with you. It stays here as it was, and no longer changes.</p>
      ) : (
        <>
          <Members node={node} share={share} owner={false} />
          <p className="share-means">{openTo(node.audience)}</p>
        </>
      )}
      {share.problem !== null && <p className="share-line">{share.problem}</p>}
    </section>
  )
}

/** What the window asks before it takes something from people. */
function Question({ question, onCancel }: { question: ShareQuestion; onCancel: () => void }) {
  return (
    <ConfirmDialog
      wide
      title={question.title}
      body={<p>{question.body}</p>}
      confirmLabel={question.yes.label}
      other={question.no === undefined ? undefined : <Button onClick={question.no.run}>{question.no.label}</Button>}
      onConfirm={question.yes.run}
      onCancel={onCancel}
    />
  )
}

export function ShareDialog({ nodeId, onClose }: { nodeId: string; onClose: () => void }) {
  const share = useShareDialog(nodeId)
  const { node } = share
  const owner = node === null || node.owner === node.you
  // Keys must not reach the row behind: with nothing in the window to focus, the caret leaves the row.
  useEffect(() => {
    const held = document.activeElement
    if (held instanceof HTMLElement && held.closest('.confirm-dialog') === null) held.blur()
  }, [])
  if (share.name === null) return null
  if (share.question !== null) return <Question question={share.question} onCancel={share.unask} />
  const others = node === null ? share.plan !== null && share.plan.state !== 'new' : node.members.length > 1 || node.audience !== 'people'
  const other =
    node === null || owner ? (
      others ? (
        <Button disabled={share.busy} onClick={share.stop}>
          Stop sharing
        </Button>
      ) : undefined
    ) : (
      <Button
        disabled={share.busy}
        onClick={() => {
          share.act({ do: node.ended ? 'forget' : 'leave', node: node.node })
          onClose()
        }}
      >
        {node.ended ? 'Remove from Aleph' : 'Leave'}
      </Button>
    )
  return (
    <ConfirmDialog
      wide
      title={owner ? shareTitle(share.name) : share.name}
      body={node === null || owner ? <OwnerBody share={share} /> : <MemberBody node={node} share={share} />}
      confirmLabel="Done"
      // Only while something waits for Done, so it is plain that the other way out leaves the node as it was.
      cancelLabel={owner && share.pending ? 'Cancel' : null}
      confirmDisabled={share.busy}
      other={other}
      focusConfirm={!owner}
      onConfirm={() => {
        if (owner) share.done(onClose)
        else onClose()
      }}
      onCancel={onClose}
    />
  )
}
