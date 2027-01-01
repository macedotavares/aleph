// A block's text as markup, read with the app's one reader of links and emphasis
// (`linkPieces`, the N3 plan's section 4.10).

import { inlineFormulaText, linkPieces, type Emphasis, type LinkPiece } from '@aleph/shared'
import { globeHtml } from './glyph.js'
import { html, type Html } from './html.js'

/** The schemes a page links to. Any other address is shown as its label. */
const SCHEMES = new Set(['http:', 'https:', 'mailto:'])

/**
 * The address a page may link to for `address`, in the form the browser's parser reads it,
 * which is also the form its scheme is judged in; null when the text is no address or its
 * scheme is another.
 */
export function linkedAddress(address: string): string | null {
  if (!URL.canParse(address)) return null
  const url = new URL(address)
  return SCHEMES.has(url.protocol) ? url.href : null
}

/** A link out of the instance, which tells the site nothing and passes it no standing. */
export function outwardLink(address: string, label: string): Html | string {
  const href = linkedAddress(address)
  if (href === null) return label
  const globe = href.startsWith('mailto:') ? '' : globeHtml
  return html`<a class="web-link" rel="noopener noreferrer nofollow ugc" href="${href}">${globe}<span class="web-link-label">${label}</span></a>`
}

/** Where a link to a published block leads, and what its colour adds to the link's class. */
export interface Linked {
  path: string
  tint: string
}
/** The page of a block that is published here, else null. */
export type Link = (id: string) => Linked | null

/** A link to a published block's page, in the colour of its tags. */
export const nodeLink = ({ path, tint }: Linked, label: string): Html => html`<a class="inline-link${tint}" href="${path}">${label}</a>`

function bare(piece: LinkPiece, link: Link): Html | string {
  switch (piece.kind) {
    case 'text':
      return piece.text
    case 'code':
      return html`<code class="inline-code">${piece.text}</code>`
    case 'formula':
      return html`<code class="inline-code">${inlineFormulaText(piece.body)}</code>`
    case 'file':
      return piece.label
    case 'web':
      return outwardLink(piece.href, piece.label)
    case 'link': {
      const linked = link(piece.id)
      return linked === null ? piece.label : nodeLink(linked, piece.label)
    }
  }
}

const EMPHASIS: Record<Emphasis, (inner: Html | string) => Html> = {
  bold: (inner) => html`<strong>${inner}</strong>`,
  italic: (inner) => html`<em>${inner}</em>`,
  underline: (inner) => html`<u>${inner}</u>`,
  strike: (inner) => html`<s>${inner}</s>`,
  highlight: (inner) => html`<mark>${inner}</mark>`,
}

/** `content` as markup, its links to blocks as `link` answers them. */
export function inlineHtml(content: string, link: Link): Html {
  const pieces = linkPieces(content).map((piece) => piece.em.reduceRight((inner, em) => EMPHASIS[em](inner), bare(piece, link)))
  return html`${pieces}`
}
