// The page of a published node (the N3 plan's section 4.10): the node and its rows as
// `readTree` answers them, or the state its address is in. Every text a stranger wrote goes
// into the page through `html`, which escapes it.

import { HANDLE_NAME, type HandleAnswer, type InstanceError, type SignedBlock } from '@aleph/shared'
import { decoded, type Pages } from '../http/adapter.js'
import type { PageAnswer } from '../http/respond.js'
import type { makeBlockTree } from '../services/block-tree.js'
import { documentIn } from '../services/documents.js'
import type { makeHandles } from '../services/handles.js'
import type { InstanceSettings } from '../services/settings.js'
import { articleHtml, authorHtml, linkTint, MOST_NODES, titleOf } from './article.js'
import { assetAt, preload, script, stylesheet } from './assets.js'
import { html, type Html } from './html.js'
import { outwardLink, type Link } from './inline.js'
import { nameOf, yearUnder } from './name.js'
import { placeRows, type PlacedRow } from './row.js'
import { makeTints, type Tints } from './tint-sets.js'
import { tintsAddress, tintsAt } from './tints.js'
import * as words from './words.js'

/** The furthest row an address can ask to start from. */
const FURTHEST = 1_000_000

/** The links to other nodes that take their node's colour, and the largest node read for it: reading one costs a parse. */
const MOST_TINTED_LINKS = 1000
const MOST_LINKED_BYTES = 65_536

/** Nothing loads but the stylesheets, nothing runs and no other site frames the page. */
const POLICY = "default-src 'none'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

interface Services {
  names: Pick<ReturnType<typeof makeHandles>, 'resolve'>
  tree: ReturnType<typeof makeBlockTree>
}

interface Context {
  services: Services
  domain: string
}

/** A block's id as a link to it may name it: the form of `ID`, held to a length so that the search stays linear. */
const LINKED_ID = /\[\[id:([0-9A-Za-z._:-]{1,128})\]/g

const pathOf = (name: string, id: string): string => `/@${name}/${encodeURIComponent(id)}`

/** The same for the page a private link may be for: its one script runs, and asks this instance alone. */
const UNLOCK_POLICY = `${POLICY}; script-src 'self'; connect-src 'self'; require-trusted-types-for 'script'; trusted-types 'none'`

/** A whole document. Every page but a found node's asks search engines to leave it out. */
function documentOf(title: string, head: Html | '', body: Html, about: Html | '' = ''): string {
  return String(
    html`<!doctype html>
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>${title}</title>
          <link rel="stylesheet" href="${stylesheet}" />
          ${preload.map((face) => html`<link rel="preload" as="font" type="font/woff2" crossorigin href="${face}" />`)} ${head}
        </head>
        <body>
          <main${about}>${body}</main>
        </body>
      </html> `,
  )
}

/** A state of an address: one sentence, with what may follow it. */
function state(status: number, sentence: string, after: Html | '' = '', headers: Record<string, string> = {}): PageAnswer {
  const noindex = html`<meta name="robots" content="noindex" />`
  const body = documentOf(
    sentence,
    noindex,
    html`<p>${sentence}</p>
      ${after}`,
  )
  return { status, headers: { 'content-security-policy': POLICY, ...headers }, body }
}

/**
 * A state of an address that somebody's private link may have, since the instance never learns whether it came with
 * one: what stands after an address's `#` stays in the browser. The script reads it there (`unlock/`), and with no
 * link's part in it the sentence stands. `about` says whose the address is, and is the same whether the node exists or not.
 */
function unlockable({ status, sentence }: { status: number; sentence: string }, author: HandleAnswer, id: string, domain: string): PageAnswer {
  const name = author.profile?.profile.name
  const about = html` data-person="${author.author}" data-node="${id}" data-handle="${words.handleOf(author.current, domain)}" data-domain="${domain}"
  data-opening="${words.OPENING}"${name === undefined ? '' : html` data-name="${name}"`}`
  const head = html`<meta name="robots" content="noindex" />
    <script src="${script}"></script>`
  const body = html`<p>${sentence}</p>
    <noscript><p>${words.NEEDS_SCRIPT}</p></noscript>`
  return { status, headers: { 'content-security-policy': UNLOCK_POLICY }, body: documentOf(sentence, head, body, about) }
}

const noNode = (): PageAnswer => state(404, words.NO_NODE)

/** An author who left, and where they went when their release says so. */
function left(name: string, domain: string, error: Omit<InstanceError, 'message'>): PageAnswer {
  const movedTo = error.release?.release.moved_to
  const after = movedTo === undefined ? '' : html`<p>${words.movedTo(outwardLink(`https://${movedTo}/`, movedTo))}</p>`
  return state(410, words.gone(name, domain), after)
}

/** A former name's address, which leads to the same node under the name of today. */
function moved(name: string, current: string, id: string, domain: string): PageAnswer {
  const location = pathOf(current, id)
  const after = html`<p><a href="${location}">${words.OPEN_NODE}</a></p>`
  return state(301, words.renamed(name, current, domain), after, { location })
}

/** The ids the tree's texts and values may link to, so that the store is asked once. */
function linkedIds(blocks: readonly SignedBlock[]): string[] {
  const ids = new Set<string>()
  for (const { block } of blocks) {
    const values = (block.properties ?? []).flatMap((property) => property.values)
    for (const value of values) if (value.refBlockId !== undefined) ids.add(value.refBlockId)
    for (const text of [block.content, ...values.map((value) => value.raw)]) {
      for (const [, id] of text.matchAll(LINKED_ID)) if (id !== undefined) ids.add(id)
    }
  }
  return [...ids]
}

const authorOf = ({ current, profile }: HandleAnswer, domain: string): Html | string => authorHtml(profile?.profile.name, words.handleOf(current, domain))

interface Found {
  node: SignedBlock
  blocks: SignedBlock[]
  /** The first of the node's own rows the tree left out. */
  next: number | null
  /** The first of them this page shows. */
  from: number
  author: HandleAnswer
}

/** Every id that `rows` list and don't draw, at any depth. */
const leftUnder = (rows: readonly PlacedRow[]): string[] => rows.flatMap((row) => [...row.left, ...leftUnder(row.under)])

/** The first of the rows left out: by the tree, or by the page, which counts a node at each of its places. */
const firstLeft = (...places: Array<number | null>): number | null => {
  const left = places.filter((place) => place !== null)
  return left.length === 0 ? null : Math.min(...left)
}

/** What a chat app or a search engine shows of a link to the page. It names no picture, since a page has none. */
function previewHtml(title: string, domain: string, description: string): Html {
  const described = html`<meta name="description" content="${description}" /><meta property="og:description" content="${description}" />`
  return html`<meta property="og:title" content="${title}" />
    <meta property="og:site_name" content="${domain}" />
    <meta property="og:type" content="article" />
    ${description === '' ? '' : described}`
}

/** The links of a page: to a block's own page when it is published, in the colour of its tags. */
function linksOf(published: ReadonlyMap<string, Uint8Array>, name: string, tints: Tints): Link {
  const met = new Map<string, ReturnType<Link>>()
  const linked: Link = (id) => {
    const document = published.get(id)
    if (document === undefined) return null
    const read = met.size < MOST_TINTED_LINKS && document.byteLength <= MOST_LINKED_BYTES
    const tint = read ? linkTint((documentIn(document) as SignedBlock).block, tints) : ''
    return { path: pathOf(name, id), tint }
  }
  return (id) => {
    const known = met.get(id)
    if (known !== undefined) return known
    const link = linked(id)
    met.set(id, link)
    return link
  }
}

function foundPage({ services, domain }: Context, found: Found): PageAnswer {
  const { node, blocks, from, author } = found
  const placed = placeRows(blocks, { most: MOST_NODES, from })
  const published = services.tree.publishedAmong(author.author, [...linkedIds(blocks), ...leftUnder(placed.rows)])
  const tints = makeTints()
  const link = linksOf(published, author.current, tints)
  const json = `/v1/blocks/${author.author}/${encodeURIComponent(node.block.id)}`
  const path = pathOf(author.current, node.block.id)
  const more = ({ block, left }: PlacedRow) => (left.some((id) => published.has(id)) ? pathOf(author.current, block.id) : null)
  const next = firstLeft(found.next, placed.next)
  const around = { next: next === null ? null : `${path}?from=${next}`, first: from === 0 ? null : path }
  const body = html`${articleHtml(node.block, placed, { repeated: placed.repeated, link, tints, more }, around)}
    <footer>
      <p>${words.publishedBy(authorOf(author, domain), node.block.published_at)}</p>
      <p><a rel="alternate" type="application/json" href="${json}">${words.AS_JSON}</a></p>
    </footer>`
  const first = placed.rows[0]?.block
  const title = titleOf(node.block, words.handleOf(author.current, domain))
  // Every colour is known by now, since the rows are drawn.
  const sheet = tintsAddress(tints)
  const head = html`${sheet === null ? '' : html`<link rel="stylesheet" href="${sheet}" />`}<link rel="alternate" type="application/json" href="${json}" />
    ${from === 0 ? '' : html`<link rel="canonical" href="${path}" />`}
    ${previewHtml(title, domain, words.preview(node.block.note, first === undefined ? undefined : (nameOf(first, yearUnder(node.block)) ?? first.content)))}`
  const headers = { 'content-security-policy': POLICY, link: `<${json}>; rel="alternate"; type="application/json"` }
  return { status: 200, headers, body: documentOf(title, head, body) }
}

/** The tree's refusal as the state of the node's address. One that holds no published node may be a private link's. */
function refused(error: Omit<InstanceError, 'message'>, author: HandleAnswer, id: string, domain: string): PageAnswer {
  if (error.code === 'taken-down' && error.takedown !== undefined) return state(403, words.takenDown(domain, error.takedown.taken_down_at))
  if (error.code === 'withheld') return state(409, words.WITHHELD)
  const gone = error.code === 'unpublished' ? error.tombstone : undefined
  const says = gone === undefined ? { status: 404, sentence: words.NO_NODE } : { status: 410, sentence: words.unpublished(gone.tombstone.unpublished_at) }
  return unlockable(says, author, id, domain)
}

/** Where an address asks its page to start: a whole number of rows to pass over, and 0 for anything else. */
function startOf(query: URLSearchParams): number {
  const asked = query.get('from') ?? ''
  const from = /^\d{1,7}$/.test(asked) ? Number(asked) : 0
  return from > FURTHEST ? 0 : from
}

function page(context: Context, name: string, id: string, from: number): PageAnswer {
  // What isn't the form of a name is never said back, so an address can't put words on a page.
  if (!HANDLE_NAME.test(name)) return noNode()
  const { services, domain } = context
  const author = services.names.resolve(name)
  if (!author.ok) return author.error.code === 'released' ? left(name, domain, author.error) : state(404, words.noName(name, domain))
  if (author.value.current !== name) return moved(name, author.value.current, id, domain)
  const found = services.tree.tree(author.value.author, id, MOST_NODES, from)
  if (!found.ok) return refused(found.error, author.value, id, domain)
  const blocks = found.value.documents.map((document) => documentIn(document) as SignedBlock)
  const [node] = blocks
  return node === undefined ? noNode() : foundPage(context, { node, blocks, next: found.value.next, from, author: author.value })
}

export function makePages(services: Services, { domain }: Pick<InstanceSettings, 'domain'>) {
  const context: Context = { services, domain }
  /** The page at a path, or null where there is none. */
  const answer: Pages = (path, query) => {
    if (path.startsWith('/assets/')) return assetAt(path) ?? tintsAt(path)
    const [, name, id] = /^\/@([^/]+)\/([^/]+)$/.exec(path) ?? []
    return name === undefined || id === undefined ? null : page(context, decoded(name), decoded(id), startOf(query))
  }
  return { answer }
}
