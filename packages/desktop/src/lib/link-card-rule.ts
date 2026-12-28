// Which web addresses have a preview card (docs/plans/n5-remote-nodes.md, D18
// and 4.6). A reference's preview is the node itself (Show node), and its card
// would fetch the page from an instance the reader may have said no to, so a
// reference has none. A page address of the same instance is a web link like any
// other. The main process refuses a reference's fetch too (`link-preview.ts`).

import { parseReferenceAddress, previewSiteOf, previewsAuto, type SiteSettings } from '@aleph/shared'

/** Whether the link to `href` can show a preview card: any web link but a reference. */
export const hasLinkCard = (href: string): boolean => parseReferenceAddress(href) === null

/** Whether the card of a link to `href` opens by itself as the link lands, under Settings › Previews. */
export function cardOpensItself(previews: SiteSettings | null | undefined, href: string): boolean {
  return hasLinkCard(href) && previewsAuto(previews, previewSiteOf(href))
}
