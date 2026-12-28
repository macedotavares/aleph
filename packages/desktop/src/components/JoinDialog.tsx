// The window a shared node's link opens (docs/plans/network.md, rules 16 and
// 26): whose node it is and Open, for a link that was clicked, and the name
// and the passphrase asked of someone who has none yet, for a link they
// clicked or pasted on a row. A public node shows here, read only. A request
// goes on by itself once the window is closed: `useJoinDialog` makes it, and
// what follows it is `useJoinLanding`.

import { useEffect, useRef, useState } from 'react'
import { linkPage, parsePageAddress } from '@aleph/shared'
import { heldNode, useJoinDialog, type JoinWindow } from '../hooks/useJoinDialog.js'
import { NAME_BODY, NAME_LABEL, OPEN_BODY, PAGE_AWAY, joinLine, openTitle, sharedLinkLabel } from '../lib/sharing-words.js'
import { ConfirmDialog } from './ConfirmDialog.js'
import { PublicNodeDialog } from './PublicNode.js'
import { SharingField } from './SharingField.js'
import { EMPTY_DRAFT, IdentityError, PassphraseFields, draftError, draftReady, type PassphraseDraft } from './settings/PassphraseDialog.js'

function JoinBody({
  join,
  draft,
  onDraft,
  onSend,
  error,
}: {
  join: JoinWindow
  draft: PassphraseDraft
  onDraft: (draft: PassphraseDraft) => void
  onSend: () => void
  error: string | null
}) {
  if (join.join !== undefined) {
    return (
      <p className="share-line" role="status">
        {joinLine(join.join)}
      </p>
    )
  }
  if (join.line !== null) {
    return (
      <p className="share-line" role="status">
        {join.line}
      </p>
    )
  }
  return (
    <>
      <p>{join.needsName ? NAME_BODY : OPEN_BODY}</p>
      <div className="identity-fields">
        {/* Typing starts in the first field that shows. */}
        {join.needsName && <SharingField label={NAME_LABEL} value={join.draft} onChange={join.setDraft} onEnter={onSend} autoFocus />}
        {join.passphrase !== null && <PassphraseFields mode={join.passphrase} draft={draft} onDraft={onDraft} onEnter={onSend} autoFocus={!join.needsName} />}
      </div>
      <IdentityError text={error} />
    </>
  )
}

/** `row` is the row the link was pasted on, null for one that was clicked. `onHeld` opens a node this person has already. */
export function JoinDialog({ link, row, onHeld, onClose }: { link: string; row: string | null; onHeld: (node: string) => void; onClose: () => void }) {
  const [held] = useState(() => (row === null ? heldNode(link)?.node : undefined))
  const goTo = useRef(onHeld)
  goTo.current = onHeld
  useEffect(() => {
    if (held !== undefined) goTo.current(held)
  }, [held])
  const join = useJoinDialog(link, row, onClose)
  const [draft, setDraft] = useState<PassphraseDraft>(EMPTY_DRAFT)
  const [mismatch, setMismatch] = useState<string | null>(null)
  if (held !== undefined || join.public === null) return null
  const page = linkPage(link) ?? parsePageAddress(link)
  const label = sharedLinkLabel(link)
  if (join.public !== 'private') {
    return <PublicNodeDialog page={{ ...join.public, handle: `@${page?.handle ?? ''}@${page?.domain ?? ''}` }} onClose={onClose} />
  }
  if (label === null)
    return <ConfirmDialog title={openTitle('this node')} body={PAGE_AWAY} confirmLabel="Close" cancelLabel={null} onConfirm={onClose} onCancel={onClose} />
  const canSend = join.canSend && (join.passphrase === null || draftReady(join.passphrase, draft))
  const send = () => {
    if (!canSend) return
    const wrong = join.passphrase === null ? null : draftError(join.passphrase, draft)
    setMismatch(wrong)
    if (wrong === null) join.send(join.passphrase === null ? null : draft.first)
  }
  const asked = join.join !== undefined
  return (
    <ConfirmDialog
      title={openTitle(label)}
      body={<JoinBody join={join} draft={draft} onDraft={setDraft} onSend={send} error={mismatch ?? join.error} />}
      confirmLabel={asked ? 'Done' : 'Open'}
      cancelLabel={asked ? null : 'Cancel'}
      confirmDisabled={!asked && !canSend}
      focusConfirm={!join.needsName && join.passphrase === null}
      onConfirm={asked ? onClose : send}
      onCancel={join.cancel}
    />
  )
}
