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
import { boxHtml, chipHtml } from './glyph.js'
import { html, type Html } from './html.js'
import { inlineHtml, outwardLink } from './inline.js'
import { propertiesHtml, type Link } from './properties.js'
import { marksOf, placeRows, rowHtml } from './row.js'
import * as words from './words.js'

/** How many nodes a page shows. */
const MOST_NODES = 500
/** A page with more rows than this lets the browser skip the ones out of view. */
const LONG = 200

/** Nothing loads but the stylesheet, nothing runs and no other site frames the page. */
const POLICY = "default-src 'none'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

/** The one page with a script, where a private link leads. It holds nothing a stranger wrote but a handle, so a page with their text still runs nothing. */
const LINK_POLICY = POLICY.replace("style-src 'self';", "style-src 'self'; script-src 'self';")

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

/** The form of the ids Aleph makes. At any other address nobody can have shared a node by its link. */
const MADE_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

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

/** An address of an author's with nothing public at it. It says the same whether or not they share a node there; what someone who came by a whole link reads is hidden until the script finds the part after its `#`. */
function notPublic(author: HandleAnswer, domain: string): PageAnswer {
  const body = html`<p id="none">${words.NO_NODE}</p>
    <section id="link" hidden>
      <p>${words.privateLink(words.handleOf(author.current, domain))}</p>
      <p><a class="open" href="#">${words.OPEN_IN_ALEPH}</a></p>
      <p class="about">${words.getAleph(outwardLink('https://alephweb.org/', 'alephweb.org'))}</p>
    </section>
    <script src="/assets/link.js"></script>`
  const page = documentOf(words.NO_NODE, html`<meta name="robots" content="noindex" />`, body)
  return { status: 404, headers: { 'content-security-policy': LINK_POLICY }, body: page }
}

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
function headHtml(block: PublishedBlock, link: Link): Html {
  const { icon, task, note, tags = [], properties = [] } = block
  const header = block.code_header === undefined ? '' : html` data-header="${block.code_header}"`
  const title =
    block.kind === CODE_KIND
      ? html`<pre class="hoist-title" data-code${header}>${block.content}</pre>`
      : block.kind === QUOTE_KIND
        ? html`<blockquote class="hoist-title">${inlineHtml(block.content, link)}</blockquote>`
        : html`<h1 class="hoist-title">${inlineHtml(block.content, link)}</h1>`
  const box = task === undefined ? '' : boxHtml(task === 'done')
  const sign = icon === undefined ? '' : html`<span class="title-icon-static"><span class="node-icon node-icon--title">${icon}</span></span>`
  return html`<div class="hoist-title-morph${marksOf(block)}">${box}${sign}${title}</div>
    ${note === undefined ? '' : html`<p class="block-note block-note--title">${note}</p>`}
    ${tags.length === 0 ? '' : html`<div class="hoist-title-tags">${tags.map(chipHtml)}</div>`} ${propertiesHtml(properties, link)}`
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
  truncated: boolean
  author: HandleAnswer
}

function foundPage({ services, domain }: Context, { node, blocks, truncated, author }: Found): PageAnswer {
  const published = services.tree.publishedAmong(author.author, linkedIds(blocks))
  const link: Link = (id) => (published.has(id) ? pathOf(author.current, id) : null)
  const json = `/v1/blocks/${author.author}/${encodeURIComponent(node.block.id)}`
  const placed = placeRows(blocks, MOST_NODES)
  const rows = placed.rows.map((row) => rowHtml(row, placed.repeated, link))
  const body = html`<article>
      ${headHtml(node.block, link)}
      ${rows.length === 0
        ? ''
        : html`<ul class="outline${placed.drawn > LONG ? ' is-long' : ''}">
            ${rows}
          </ul>`}
    </article>
    <footer>
      ${truncated || placed.cut ? html`<p>${words.cutAt(MOST_NODES)}</p>` : ''}
      <p>${words.publishedBy(authorOf(author, domain), node.block.published_at)}</p>
      <p><a rel="alternate" type="application/json" href="${json}">${words.AS_JSON}</a></p>
    </footer>`
  const head = html`<link rel="alternate" type="application/json" href="${json}" />`
  const title = titleOf(node.block.content, words.handleOf(author.current, domain))
  const headers = { 'content-security-policy': POLICY, link: `<${json}>; rel="alternate"; type="application/json"` }
  return { status: 200, headers, body: documentOf(title, head, body) }
}

/** The tree's refusal as the state of the node's address. */
function refused(error: Omit<InstanceError, 'message'>): PageAnswer {
  if (error.code === 'unpublished' && error.tombstone !== undefined) return state(410, words.unpublished(error.tombstone.tombstone.unpublished_at))
  return error.code === 'withheld' ? state(409, words.WITHHELD) : noNode()
}

function page(context: Context, name: string, id: string): PageAnswer {
  // A key is 64 characters and a name 32 at most, so neither is read as the other.
  if (HEX_64.test(name)) return byKey(context, name, id)
  // What isn't the form of a name is never said back, so an address can't put words on a page.
  if (!HANDLE_NAME.test(name)) return noNode()
  const { services, domain } = context
  const author = services.names.resolve(name)
  if (!author.ok) return author.error.code === 'released' ? left(name, domain, author.error) : state(404, words.noName(name, domain))
  if (author.value.current !== name) return moved(name, author.value.current, id, domain)
  const found = services.tree.tree(author.value.author, id, MOST_NODES)
  if (!found.ok) return found.error.code === 'not-found' && MADE_ID.test(id) ? notPublic(author.value, domain) : refused(found.error)
  const blocks = found.value.documents.map((document) => documentIn(document) as SignedBlock)
  const [node] = blocks
  return node === undefined ? noNode() : foundPage(context, { node, blocks, truncated: found.value.truncated, author: author.value })
}

export function makePages(services: Services, { domain }: Pick<InstanceSettings, 'domain'>) {
  const context: Context = { services, domain }
  /** The page at a path, or null where there is none. */
  const answer: Pages = (path) => {
    if (path.startsWith('/assets/')) return assetAt(path)
    const [, name, id] = /^\/@([^/]+)\/([^/]+)$/.exec(path) ?? []
    return name === undefined || id === undefined ? null : page(context, decoded(name), decoded(id))
  }
  return { page: (name: string, id: string) => page(context, name, id), answer }
}
