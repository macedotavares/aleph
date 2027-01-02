// The page of a published node (the N3 plan's section 4.10): the node and its rows as
// `readTree` answers them, or the state its address is in. Every text a stranger wrote goes
// into the page through `html`, which escapes it.

import { CODE_KIND, HANDLE_NAME, HEX_64, QUOTE_KIND, type HandleAnswer, type InstanceError, type PublishedBlock, type SignedBlock } from '@aleph/shared'
import { decoded, type Pages } from '../http/adapter.js'
import type { PageAnswer } from '../http/respond.js'
import type { makeBlockTree } from '../services/block-tree.js'
import { documentIn } from '../services/documents.js'
import type { makeHandles } from '../services/handles.js'
import type { InstanceSettings } from '../services/settings.js'
import { assetAt, preload, stylesheet } from './assets.js'
import { boxHtml, chipsHtml } from './glyph.js'
import { html, type Html } from './html.js'
import { inlineHtml, outwardLink, type Link } from './inline.js'
import { nameOf, yearUnder } from './name.js'
import { propertiesHtml } from './properties.js'
import { marksOf, placeRows, rowHtml, type PlacedRow } from './row.js'
import { makeTints, rowColors, tintsAt, type Tints } from './tints.js'
import * as words from './words.js'

/** How many nodes a page shows, the most a tree gives. The rest are on the pages its links lead to. */
const MOST_NODES = 1000
/** The furthest row an address can ask to start from. */
const FURTHEST = 1_000_000
/** A page with more rows than this lets the browser skip the ones out of view. */
const LONG = 200

/** The links to other nodes that take their node's colour, and the largest node read for it: reading one costs a parse. */
const MOST_TINTED_LINKS = 1000
const MOST_LINKED_BYTES = 65_536

/** Nothing loads but the stylesheets, nothing runs and no other site frames the page. */
const POLICY = "default-src 'none'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

interface Services {
  names: Pick<ReturnType<typeof makeHandles>, 'author' | 'resolve'>
  tree: ReturnType<typeof makeBlockTree>
}

interface Context {
  services: Services
  domain: string
}

/** A block's id as a link to it may name it: the form of `ID`, held to a length so that the search stays linear. */
const LINKED_ID = /\[\[id:([0-9A-Za-z._:-]{1,128})\]/g

const pathOf = (name: string, id: string): string => `/@${name}/${encodeURIComponent(id)}`

/** A whole document. Every page but a found node's asks search engines to leave it out. */
function documentOf(title: string, head: Html | '', body: Html): string {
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
          <main>${body}</main>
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

/**
 * The address of a node by its author's key, which a reference to it keeps through a change of
 * name, and which leads to the same node under the name of today. The key is in no page's text.
 */
function byKey({ services, domain }: Context, key: string, id: string): PageAnswer {
  const author = services.names.author(key)
  const current = author.ok ? author.value.name : undefined
  if (current === undefined) return noNode()
  const location = pathOf(current, id)
  const after = html`<p><a href="${location}">${words.OPEN_NODE}</a></p>`
  return state(302, words.leadsTo(current, domain), after, { location })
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

/** The node itself, over its rows: the title in the element of its kind, its note, its tags and its Properties. */
function headHtml(block: PublishedBlock, link: Link, tints: Tints): Html {
  const { icon, task, note, tags = [], properties = [] } = block
  const header = block.code_header === undefined ? '' : html` data-header="${block.code_header}"`
  const title =
    block.kind === CODE_KIND
      ? html`<pre class="hoist-title" data-code${header}>${block.content}</pre>`
      : block.kind === QUOTE_KIND
        ? html`<blockquote class="hoist-title">${inlineHtml(block.content, link)}</blockquote>`
        : html`<h1 class="hoist-title">${nameOf(block) ?? inlineHtml(block.content, link)}</h1>`
  const box = task === undefined ? '' : boxHtml(task === 'done')
  const sign = icon === undefined ? '' : html`<span class="title-icon-static"><span class="node-icon node-icon--title">${icon}</span></span>`
  return html`<div class="hoist-title-morph${marksOf(block)}">${box}${sign}${title}</div>
    ${note === undefined ? '' : html`<p class="block-note block-note--title">${note}</p>`}
    ${tags.length === 0 ? '' : html`<div class="hoist-title-tags">${chipsHtml(block, tints)}</div>`} ${propertiesHtml(properties, link)}`
}

const titleOf = (content: string, fallback: string): string => {
  const text = words.cutText(content)
  return text.trim() === '' ? fallback : text
}

/** The author's name, kept apart from the handle it stands beside whatever its script, and the handle. */
function authorOf({ current, profile }: HandleAnswer, domain: string): Html | string {
  const handle = words.handleOf(current, domain)
  const name = profile?.profile.name
  return name === undefined ? handle : html`<bdi>${name}</bdi> (${handle})`
}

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

/** The links between the pages of a node with more rows than one holds. */
function pagesHtml(path: string, from: number, next: number | null): Html | '' {
  if (from === 0 && next === null) return ''
  const link = (to: string, says: string) => html`<a class="inline-link" href="${to}">${says}</a>`
  return html`<p class="rows-pages">${next === null ? '' : link(`${path}?from=${next}`, words.NEXT_ROWS)} ${from === 0 ? '' : link(path, words.FIRST_ROWS)}</p>`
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
    // The neutral colour lends a link none, as in the app (D52 of docs/design-system.md).
    const colors = read ? rowColors((documentIn(document) as SignedBlock).block).filter((color) => color !== 'neutral') : []
    const tint = tints.of(colors)
    return { path: pathOf(name, id), tint: tint === '' ? '' : ` tag-tinted${tint}` }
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
  const year = yearUnder(node.block)
  const first = placed.rows[0]?.block
  const rows = placed.rows.map((row) => rowHtml(row, { repeated: placed.repeated, link, tints, more }, year))
  const body = html`<article>
      ${headHtml(node.block, link, tints)}
      ${rows.length === 0
        ? ''
        : html`<ul class="outline${placed.drawn > LONG ? ' is-long' : ''}">
            ${rows}
          </ul>`}
      ${pagesHtml(path, from, firstLeft(found.next, placed.next))}
    </article>
    <footer>
      <p>${words.publishedBy(authorOf(author, domain), node.block.published_at)}</p>
      <p><a rel="alternate" type="application/json" href="${json}">${words.AS_JSON}</a></p>
    </footer>`
  const title = titleOf(nameOf(node.block) ?? node.block.content, words.handleOf(author.current, domain))
  // Every colour is known by now, since the rows are drawn.
  const sheet = tints.address()
  const head = html`${sheet === null ? '' : html`<link rel="stylesheet" href="${sheet}" />`}<link rel="alternate" type="application/json" href="${json}" />
    ${from === 0 ? '' : html`<link rel="canonical" href="${path}" />`}
    ${previewHtml(title, domain, words.preview(node.block.note, first === undefined ? undefined : (nameOf(first, year) ?? first.content)))}`
  const headers = { 'content-security-policy': POLICY, link: `<${json}>; rel="alternate"; type="application/json"` }
  return { status: 200, headers, body: documentOf(title, head, body) }
}

/** The tree's refusal as the state of the node's address. */
function refused(error: Omit<InstanceError, 'message'>, domain: string): PageAnswer {
  if (error.code === 'taken-down' && error.takedown !== undefined) return state(403, words.takenDown(domain, error.takedown.taken_down_at))
  if (error.code === 'unpublished' && error.tombstone !== undefined) return state(410, words.unpublished(error.tombstone.tombstone.unpublished_at))
  return error.code === 'withheld' ? state(409, words.WITHHELD) : noNode()
}

/** Where an address asks its page to start: a whole number of rows to pass over, and 0 for anything else. */
function startOf(query: URLSearchParams): number {
  const asked = query.get('from') ?? ''
  const from = /^\d{1,7}$/.test(asked) ? Number(asked) : 0
  return from > FURTHEST ? 0 : from
}

function page(context: Context, name: string, id: string, from: number): PageAnswer {
  // A key is 64 characters and a name 32 at most, so neither is read as the other.
  if (HEX_64.test(name)) return byKey(context, name, id)
  // What isn't the form of a name is never said back, so an address can't put words on a page.
  if (!HANDLE_NAME.test(name)) return noNode()
  const { services, domain } = context
  const author = services.names.resolve(name)
  if (!author.ok) return author.error.code === 'released' ? left(name, domain, author.error) : state(404, words.noName(name, domain))
  if (author.value.current !== name) return moved(name, author.value.current, id, domain)
  const found = services.tree.tree(author.value.author, id, MOST_NODES, from)
  if (!found.ok) return refused(found.error, domain)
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
