// The words of a node's private link in the Share window (docs/plans/network-2-links.md, 2b, What step 5 does), passed
// through the UX copy guide (docs/voice-and-words.md): who it lets in, what a press does, who came by it, a new link in
// its place, and what it waits for.

import type { LinkBehind, LinkSetting, LinkWait } from '@aleph/shared'
import { cutName, namesInWords } from './name-words.js'
import { changesInWords } from './published-words.js'

type Opened = Exclude<LinkSetting, 'people'>

/** The two choices of Everyone else by link. */
export const LINK_CHOICE: Record<Opened, string> = {
  'link-view': 'Anyone with the link can view',
  'link-edit': 'Anyone with the link can edit',
}

/** The mark on a node its link opens, while its readers don't have the latest. */
export const LINK_MARK = { changed: `${LINK_CHOICE['link-view']}. Readers don’t have your latest changes yet. Press to see and release them.` }

/** What the link gives, while it is open. */
export const LINK_GIVES: Record<Opened, string> = {
  'link-view': 'Whoever has the link can read this node and everything under it, as it was when you last released changes.',
  'link-edit': 'Whoever has the link can read this node and everything under it, write in it, and pass the link on.',
}

/** The same to someone in the node who isn't its owner. */
export const LINK_OPEN_TO: Record<Opened, string> = {
  'link-view': 'Anyone with its link can read this node, as it was when its owner last released changes.',
  'link-edit': 'Anyone with its link can read this node and write in it.',
}

/** What the press does, while a choice by link waits for it. `button` is the word on the window's button. */
export const linkOpens = (to: Opened, button: string): string =>
  to === 'link-view'
    ? `Press ${button} and anyone with the link can read this node and everything under it, as it is now.`
    : `Press ${button} and anyone with the link can read this node and everything under it, write in it, and pass the link on.`
export const linkCloses = (button: string): string => `Press ${button} and the link stops opening this node. Your notes stay as they are.`

/** People named to view, who can edit for as long as anyone with the link can. */
export const raisedLine = (names: readonly string[]): string => `While anyone with the link can edit, ${namesInWords(names)} can edit too.`

/** What a release would change for whoever reads by the link. */
export const LINK_RELEASE = {
  behind: ({ fresh, changed, gone }: LinkBehind): string =>
    `Since your last release, ${changesInWords({ fresh, changed, gone }, ['readers stop seeing it', 'readers stop seeing them'])}.`,
  /** While this computer hasn't read what the last release held. */
  unknown: 'Aleph can’t tell yet whether readers have your latest version.',
  sending: 'Releasing changes…',
}

/** Who came by the link, once it stops letting them edit: each has a switch that keeps them. */
export const CAME = {
  lead: (count: number): string =>
    count === 1 ? 'One person came by the link. Keep them, and they can go on editing.' : 'These people came by the link. The ones you keep can go on editing.',
  keep: (name: string): string => `Keep ${name}`,
}
/** After the name of someone who came by the link. */
export const CAME_NOTE = '· Came by the link'

export const RESET = {
  button: 'Reset link',
  undo: 'Keep this link',
  press: (button: string): string => `Press ${button} and the link you’ve sent stops working. Copy the new one for whoever still needs it.`,
  /** People who aren't in the node any more and may have kept its link. */
  left: (names: readonly string[]): string =>
    `${namesInWords(names)} ${names.length === 1 ? 'isn’t' : 'aren’t'} in this node any more, and may still have the link. Reset it to keep them out.`,
  /** The same in the question before someone is removed. */
  remove: (name: string): string => `${name} may still have the link, which would let them back in.`,
  removeSwitch: 'Reset the link too',
}

/** What the link waits for to stand as the owner last said, `open` or closed. */
export function waitsLine(waits: LinkWait, open: boolean): string {
  if (waits === 'too-long') return 'This version is too long for your instance to keep, so readers don’t have it. Make the node shorter, then release it again.'
  if (waits === 'refused')
    return open
      ? 'Your instance refused this link, so it doesn’t open the node. Ask whoever runs the instance why.'
      : 'Your instance refused to close this link, so it may still open the node. Ask whoever runs the instance why.'
  const server = waits === 'relay' ? 'the relay' : 'your instance'
  return open ? `The link opens this node once Aleph can reach ${server}.` : `The link still opens this node. It stops once Aleph can reach ${server}.`
}

/** The toasts once the press held. */
export const LINK_TOASTS = {
  opened: (to: Opened, title: string): string => `Anyone with the link can ${to === 'link-view' ? 'view' : 'edit'} “${cutName(title)}” now`,
  closed: (title: string): string => `The link no longer opens “${cutName(title)}”`,
  reset: (title: string): string => `“${cutName(title)}” has a new link`,
  copied: { 'link-view': 'Link copied. Anyone with it can view.', 'link-edit': 'Link copied. Anyone with it can edit.' } satisfies Record<Opened, string>,
}
