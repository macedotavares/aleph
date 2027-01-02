// What the page says for each thing a link opened, as markup. The node is drawn as the public page
// draws one (`../article.ts`). A link to another node of those the link opened, and to the rows a page left out,
// changes what stands after the address's `#` alone, so the instance hears of none of it.

import { formatLinkFragment, type LinkFragment, type PublishedBlock } from '@aleph/shared'
import { articleHtml, authorHtml, linkTint, MOST_NODES, titleOf } from '../article.js'
import { html, type Html } from '../html.js'
import { outwardLink, type Link } from '../inline.js'
import { placeRows, type PlacedRow } from '../row.js'
import { makeTints, ruleOf } from '../tint-sets.js'
import * as words from '../words.js'
import type { Opened } from './ask.js'

/** Whose the address is, as the instance wrote it in the page. */
export interface About {
  name: string | undefined
  handle: string
  domain: string
}

/** A page: its title, or null to leave the one it has, its body, and the rules of its tags' colours. */
export interface View {
  title: string | null
  body: Html
  rules: readonly string[]
}

/** The address Aleph answers for the link at `address`, which a place in the node is no part of. */
export const inAleph = (address: string): string => `aleph://link?to=${encodeURIComponent(address)}`

const offer = (address: string): Html =>
  html`<p><a class="open-in-aleph" href="${inAleph(address)}">${words.OPEN_IN_ALEPH}</a></p>
    <p class="get-aleph">${words.getAleph(outwardLink('https://alephweb.org/', 'alephweb.org'))}</p>`

const said = (sentence: string, after: Html | '' = ''): View => ({
  title: null,
  body: html`<p>${sentence}</p>
    ${after}`,
  rules: [],
})

/** The page for a link that opened no node to show. `address` is the whole link. */
export function stateView(opened: Exclude<Opened, Shown>, { handle, domain }: About, address: string): View {
  switch (opened.is) {
    case 'named':
      return said(words.forNamed(handle), offer(address))
    case 'edit':
      return said(words.toEdit(handle), offer(address))
    case 'unsupported':
      return said(words.CANT_UNLOCK, offer(address))
    case 'reset':
      return said(words.wasReset(handle))
    case 'older':
      return said(words.olderCopy(domain))
    case 'refused':
      return said(words.failedChecks(domain, handle))
    case 'taken-down':
      return said(words.takenDown(domain, opened.at))
    case 'unreachable':
      return said(words.noAnswer(domain))
  }
}

/** What a link opened of its node: a release, or the copy of the live node. */
type Shown = Extract<Opened, { is: 'release' | 'reading' }>

/** The blocks a link opened by their ids, kept from one place of the page to the next, and what stands under them. */
export interface Shelf {
  blocks: readonly PublishedBlock[]
  byId: ReadonlyMap<string, PublishedBlock>
  under: (who: string | Html) => Html
}
export function shelve(opened: Shown): Shelf {
  const { blocks } = opened.is === 'release' ? opened.release : opened.reading
  const under = (who: string | Html): Html =>
    opened.is === 'release'
      ? words.sharedBy(who, opened.release.released_at)
      : words.asItWas(who, opened.reading.made_at, opened.reading.card?.profile.name ?? null)
  return { blocks, byId: new Map(blocks.map((block) => [block.id, block])), under }
}

/** The node at the place the address names, or at its start where it names none of its nodes. */
export function nodeView(
  { blocks, byId, under }: Shelf,
  { text, node, from }: Pick<LinkFragment, 'text' | 'node' | 'from'>,
  about: About,
  address: string,
): View {
  const [root] = blocks
  const shown = (node === null ? undefined : byId.get(node)) ?? root
  if (shown === undefined) throw new Error('a link opened no block')
  const start = shown.id === node ? from : 0
  const at = (id: string, row = 0): string => (id === root?.id && row === 0 ? `#${text}` : `#${formatLinkFragment(text, id, row)}`)
  const placed = placeRows([{ block: shown }, ...blocks.filter((block) => block !== shown).map((block) => ({ block }))], {
    most: MOST_NODES,
    from: start,
  })
  const tints = makeTints()
  const link: Link = (id) => {
    const block = byId.get(id)
    return block === undefined ? null : { path: at(id), tint: linkTint(block, tints) }
  }
  const more = ({ block, left }: PlacedRow) => (left.length === 0 ? null : at(block.id))
  const around = { next: placed.next === null ? null : at(shown.id, placed.next), first: start === 0 ? null : at(shown.id) }
  const body = html`${articleHtml(shown, placed, { repeated: placed.repeated, link, tints, more }, around)}
    <footer>
      <p>${under(authorHtml(about.name, about.handle))}</p>
      <p><a href="${inAleph(address)}">${words.OPEN_IN_ALEPH}</a></p>
    </footer>`
  // Every colour is known by now, since the rows are drawn.
  return { title: titleOf(shown, about.handle), body, rules: tints.sets().map(ruleOf) }
}
