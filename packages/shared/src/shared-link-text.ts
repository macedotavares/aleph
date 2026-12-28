// A shared node's link where it is shown or written (docs/plans/network.md,
// rule 16). What follows its # lets whoever holds it into the node, so no
// surface shows it and no published row carries it (`link-secrets.ts`). In a row it reads as
// whose node it is, until this person has the node: then the row links to the
// node itself, as to any other, and the secret is gone from the file.

import { formatOrgLink } from './org-label.js'
import { withWebLinks } from './remote-reference.js'
import { linkPage, parseInviteLink } from './shared-node-link.js'

/** What a shared node's link reads as before its name is known: "@ana’s node"; null for any other address. */
export function sharedLinkLabel(address: string): string | null {
  if (parseInviteLink(address) === null) return null
  const page = linkPage(address)
  return page === null ? 'A shared node' : `@${page.handle}’s node`
}

/**
 * `content` with each link that opens the node of `room` made a link to the
 * node `id`, which reads as `title` and follows it. A label the person wrote
 * stays.
 */
export function withNodeLinks(content: string, room: string, id: string, title: string): string {
  if (!content.includes(room)) return content
  return withWebLinks(content, (href, label) => {
    if (parseInviteLink(href)?.node !== room) return null
    return formatOrgLink(id, label === null || label === href || label === sharedLinkLabel(href) ? title : label)
  })
}
