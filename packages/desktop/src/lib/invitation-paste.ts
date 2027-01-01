// A pasted invitation link opens the join (#2303, the core of #2167): the
// link carries what joins its node, so it is a secret, and no paste writes any
// of it into a row, a title, a note or a value. The paste opens the Join
// window with the link in its field, as a link opened from outside the app
// does, and the surface it landed on stays as it was. Every editor a person
// pastes into asks `takeInvitationPaste` first, so each behaves alike.

import { parseInviteLink, TEXT_CLIPBOARD_MIME, URL_SCHEME } from '@aleph/shared'
import { ringRowBell } from './row-bell.js'
import { joinCanOpen, openJoin } from './sharing-dialogs.js'

/** Where an invitation may start, up to the first character no link of ours holds. */
const CANDIDATE = new RegExp(`${URL_SCHEME}://join[\\w%=&?.~+:/-]*`, 'giu')
/** Punctuation a sentence puts after a link, which is no part of it. */
const TRAILING = /[.,;:!?]+$/u

/** The first whole invitation link in `text`, or null where it holds none. */
export function invitationIn(text: string): string | null {
  for (const [found] of text.matchAll(CANDIDATE)) {
    const bare = found.replace(TRAILING, '')
    if (parseInviteLink(found) !== null) return found
    if (parseInviteLink(bare) !== null) return bare
  }
  return null
}

/** What a paste event gives this check, whichever element it reached. */
interface PasteLike {
  clipboardData: Pick<DataTransfer, 'getData'> | null
  target: EventTarget | null
  preventDefault: () => void
  stopPropagation: () => void
}

/**
 * Takes a paste whose text holds an invitation link: nothing lands, and the
 * Join window opens with the link. Where this window draws no Join window
 * (quick capture, a run with sharing off) the paste is refused with the bell.
 * False for any other paste, which its surface handles as before.
 */
export function takeInvitationPaste(e: PasteLike): boolean {
  const data = e.clipboardData
  const link = data === null ? null : invitationIn(`${data.getData(TEXT_CLIPBOARD_MIME)}\n${data.getData('text/plain')}`)
  if (link === null) return false
  e.preventDefault()
  e.stopPropagation()
  if (joinCanOpen()) openJoin(link)
  else ringRowBell(e.target instanceof Element ? e.target : null)
  return true
}
