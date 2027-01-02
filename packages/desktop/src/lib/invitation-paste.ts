// A pasted or dropped invitation link opens the join (#2303, #2413, the core
// of #2167): the link carries what joins its node, so it is a secret, and no
// paste or drop writes any of it. `guardInvitations` listens to the whole
// window before any surface reads the event, so a row, a title, a note, a
// value, a tag picker, a rename field, search and the palette behave alike:
// the Join window opens with the link in its field, as a link opened from
// outside the app does, and the surface stays as it was. Quick capture draws
// no Join window, so its link opens the main window's (#2414). The fields for a
// link, the Join window's and With me's in Network, are marked
// `data-takes-invitation` and take it as any field takes text. The main process refuses a write holding a link besides
// (`electron/main/services/invitation-guard.ts`), so a path this misses
// still writes none.

//
// A node's private link (docs/plans/network-2-links.md, 2b) opens its node the
// same way, where it is pasted by itself on an empty row or anywhere on
// Network, or dropped by itself where no text is. Everywhere else it stays as
// text, since the node's owner may want to write it down.

import { invitationIn, parsePrivateLink, TEXT_CLIPBOARD_MIME } from '@aleph/shared'
import { ringRowBell } from './row-bell.js'
import { joinFromCapture } from './shared-ipc.js'
import { identityAvailable } from '../services/identity-service.js'
import { arriveByLink, joinCanOpen } from './sharing-dialogs.js'

/** The fields that take either link as text: the Join window's and Network's. */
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

/** Lands nothing of `e`, and opens Join with `link`: here, or from quick capture in the main window. Where neither can (a run with sharing off), rings the bell. */
function takeLink(e: Omit<PasteLike, 'clipboardData'>, link: string): void {
  e.preventDefault()
  e.stopPropagation()
  if (joinCanOpen()) {
    void arriveByLink(link)
    return
  }
  // Read now: the event has its target only while it is dispatched.
  const from = e.target instanceof Element ? e.target : null
  void joinFromCapture(link).then((opened) => {
    if (!opened) ringRowBell(from)
  })
}

/**
 * Takes a paste whose text holds an invitation link: nothing lands, and the
 * Join window opens with the link, the main window's from quick capture. With
 * sharing off the paste is refused with the bell. False for any other paste,
 * which its surface handles as before.
 */
export function takeInvitationPaste(e: PasteLike): boolean {
  const link = invitationAmong(e.clipboardData)
  if (link === null) return false
  takeLink(e, link)
  return true
}

/** The private link `data` carries, where it carries nothing besides. */
function privateLinkAlone(data: Pick<DataTransfer, 'getData'> | null): string | null {
  if (data === null) return null
  const text = (data.getData('text/plain') || data.getData('text/uri-list')).trim()
  return parsePrivateLink(text) === null ? null : text
}

/** Where a person writes: a row's text, a title, a field. */
const WRITES = 'input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]'
/** A row's own text, and the row at a list's end that makes a new one. */
const ROW = '.block-editor-input, .outline-item-add-row'

/** Whether `target` is a row with nothing in it. */
function isEmptyRow(target: Element): boolean {
  const row = target.closest(ROW)
  if (row === null) return false
  // A row that holds a picture or a chip alone has no text and isn't empty.
  return row.classList.contains('outline-item-add-row') || (row.textContent.trim() === '' && row.querySelector(':not(br)') === null)
}

/** Whether a private link landing at `target` opens its node. */
function opensNode(target: EventTarget | null, how: 'paste' | 'drop'): boolean {
  if (!identityAvailable() || !(target instanceof Element)) return false
  if (isEmptyRow(target)) return true
  if (target.closest(WRITES) !== null) return false
  return how === 'drop' || document.querySelector('.network-view') !== null
}

/** Takes a paste or a drop of a node's private link alone, where it opens the node. */
function takePrivateLink(e: PasteLike, how: 'paste' | 'drop'): void {
  const link = privateLinkAlone(e.clipboardData)
  if (link !== null && opensNode(e.target, how)) takeLink(e, link)
}

/** Whether `target` is a field for a link, which takes it as text. */
const takesInvitation = (target: EventTarget | null): boolean => target instanceof Element && target.closest(TAKES_INVITATION) !== null

/** Opens Join for a paste or a drop of a link anywhere in `target` but a field for a link, before any surface reads it. Returns its removal. */
export function guardInvitations(target: Window): () => void {
  const paste = (e: ClipboardEvent) => {
    if (!takesInvitation(e.target) && !takeInvitationPaste(e)) takePrivateLink(e, 'paste')
  }
  const drop = (e: DragEvent) => {
    if (takesInvitation(e.target)) return
    const link = invitationAmong(e.dataTransfer)
    if (link !== null) takeLink(e, link)
    else
      takePrivateLink(
        {
          clipboardData: e.dataTransfer,
          target: e.target,
          preventDefault: () => {
            e.preventDefault()
          },
          stopPropagation: () => {
            e.stopPropagation()
          },
        },
        'drop',
      )
  }
  target.addEventListener('paste', paste, true)
  target.addEventListener('drop', drop, true)
  return () => {
    target.removeEventListener('paste', paste, true)
    target.removeEventListener('drop', drop, true)
  }
}
