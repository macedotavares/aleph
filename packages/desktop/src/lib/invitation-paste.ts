// A pasted invitation link opens the join (#2303, the core of #2167): the
// link carries what joins its node, so it is a secret, and no paste writes any
// of it into a row, a title, a note or a value. The paste opens the Join
// window with the link in its field, as a link opened from outside the app
// does, and the surface it landed on stays as it was. Every editor a person
// pastes into asks `takeInvitationPaste` first, so each behaves alike.
//
// `guardInvitations` does the same for the whole window (#2413): a paste into
// any field (a tag picker, a rename field, search, the palette) and a drop of
// text holding a link anywhere open Join and land nothing. The Join window's
// own field, marked `data-takes-invitation`, takes a link as any field takes
// text. The main process refuses a write holding a link besides
// (`electron/main/services/invitation-guard.ts`), so a surface this misses
// still writes none.

import { invitationIn, TEXT_CLIPBOARD_MIME } from '@aleph/shared'
import { ringRowBell } from './row-bell.js'
import { joinCanOpen, openJoin } from './sharing-dialogs.js'

/** The field that takes an invitation link as text: the Join window's. */
const TAKES_INVITATION = '[data-takes-invitation]'

/** What a paste event gives this check, whichever element it reached. */
interface PasteLike {
  clipboardData: Pick<DataTransfer, 'getData'> | null
  target: EventTarget | null
  preventDefault: () => void
  stopPropagation: () => void
}

/** The first invitation link among what `data` carries as text: plain, Aleph's own and HTML, whose `&` is written `&amp;`. */
function invitationAmong(data: Pick<DataTransfer, 'getData'> | null): string | null {
  if (data === null) return null
  const html = data.getData('text/html').replaceAll('&amp;', '&')
  return invitationIn([data.getData(TEXT_CLIPBOARD_MIME), data.getData('text/plain'), data.getData('text/uri-list'), html].join('\n'))
}

/** Lands nothing of `e`, and opens Join with `link`; where this window draws no Join window (quick capture, a run with sharing off), rings the bell. */
function takeLink(e: Omit<PasteLike, 'clipboardData'>, link: string): void {
  e.preventDefault()
  e.stopPropagation()
  if (joinCanOpen()) openJoin(link)
  else ringRowBell(e.target instanceof Element ? e.target : null)
}

/**
 * Takes a paste whose text holds an invitation link: nothing lands, and the
 * Join window opens with the link. Where this window draws no Join window
 * (quick capture, a run with sharing off) the paste is refused with the bell.
 * False for any other paste, which its surface handles as before.
 */
export function takeInvitationPaste(e: PasteLike): boolean {
  const link = invitationAmong(e.clipboardData)
  if (link === null) return false
  takeLink(e, link)
  return true
}

/** Whether `target` is the Join window's field, which takes a link as text. */
const takesInvitation = (target: EventTarget | null): boolean => target instanceof Element && target.closest(TAKES_INVITATION) !== null

/** Opens Join for a paste or a drop of a link anywhere in `target` but the Join window's field, before any surface reads it. Returns its removal. */
export function guardInvitations(target: Window): () => void {
  const paste = (e: ClipboardEvent) => {
    if (!takesInvitation(e.target)) takeInvitationPaste(e)
  }
  const drop = (e: DragEvent) => {
    if (takesInvitation(e.target)) return
    const link = invitationAmong(e.dataTransfer)
    if (link !== null) takeLink(e, link)
  }
  target.addEventListener('paste', paste, true)
  target.addEventListener('drop', drop, true)
  return () => {
    target.removeEventListener('paste', paste, true)
    target.removeEventListener('drop', drop, true)
  }
}
