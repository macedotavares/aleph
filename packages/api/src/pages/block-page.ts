// The page of a published node (the N3 plan's section 4.10): the node and its rows as
// `readTree` answers them, or the state its address is in. Every text a stranger wrote goes
// into the page through `html`, which escapes it.

import {
  CODE_KIND,
  contentToPlainText,
  HANDLE_NAME,
  HEX_64,
  QUOTE_KIND,
  type HandleAnswer,
  type InstanceError,
  type PublishedBlock,
  type PublishedProperty,
  type PublishedValue,
  type SignedBlock,
} from '@aleph/shared'
import { decoded, type Pages } from '../http/adapter.js'
import type { PageAnswer } from '../http/respond.js'
import type { makeBlockTree } from '../services/block-tree.js'
import { documentIn } from '../services/documents.js'
import type { makeHandles } from '../services/handles.js'
import type { InstanceSettings } from '../services/settings.js'
import { html, type Html } from './html.js'
import { inlineHtml, outwardLink } from './inline.js'
import { LINK_JS } from './link-js.js'
import { PAGE_CSS } from './page-css.js'
import * as words from './words.js'

/** How many nodes a page shows. */
const MOST_NODES = 500
const TITLE_CHARS = 70

/** Nothing loads but the stylesheet, nothing runs and no other site frames the page. */
const POLICY = "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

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
          <link rel="stylesheet" href="/assets/page.css" />
          ${head}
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
      <p class="note">${words.getAleph(outwardLink('https://alephweb.org/', 'alephweb.org'))}</p>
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

type Link = (id: string) => string | null

/** A block's text between what goes before it, its icon and task box, and what goes after it, its tags. */
function withParts({ icon, task, tags = [] }: PublishedBlock, text: Html): Html {
  const before = icon === undefined ? '' : html`${icon} `
  const done = task === 'done' ? html` checked` : ''
  const box = task === undefined ? '' : html`<input type="checkbox" disabled${done} /> `
  const after = tags.map((tag) => html` <span class="tag">#${tag}</span>`)
  return html`${before}${box}${text}${after}`
}

/** The row's one-line note, which goes under it. */
function noteHtml({ note }: PublishedBlock): Html | '' {
  return note === undefined ? '' : html`<p class="note">${note}</p>`
}

/** A block's own text in the element of its kind, or null for a plain row. */
function blockElement({ block }: SignedBlock, link: Link): Html | null {
  if (block.kind === CODE_KIND) {
    const header = block.code_header === undefined ? '' : html` data-header="${block.code_header}"`
    return html`<pre${header}><code>${block.content}</code></pre>`
  }
  if (block.kind === QUOTE_KIND) return html`<blockquote>${inlineHtml(block.content, link)}</blockquote>`
  return null
}

/** A value that is a published node links to its page. Any other is read as a block's text is. */
function valueHtml(value: PublishedValue, link: Link): Html {
  const path = value.refBlockId === undefined ? null : link(value.refBlockId)
  return path === null ? inlineHtml(value.raw, link) : html`<a href="${path}">${contentToPlainText(value.raw)}</a>`
}

function propertiesHtml(properties: readonly PublishedProperty[], link: Link): Html | '' {
  if (properties.length === 0) return ''
  const listed = properties.map((property) => {
    const values = property.values.map((value) => html`<dd>${valueHtml(value, link)}</dd>`)
    return html`<dt>${property.name}</dt>
      ${values}`
  })
  return html`<dl>${listed}</dl>`
}

/**
 * The rows under each block, each row once, under the first block that lists it, level by
 * level, as the tree was gathered. So a block that lists itself, or two that list each
 * other, end.
 */
function rowsOf(blocks: readonly SignedBlock[]): Map<SignedBlock, SignedBlock[]> {
  const byId = new Map(blocks.map((signed) => [signed.block.id, signed]))
  const [node] = blocks
  if (node !== undefined) byId.delete(node.block.id)
  const rows = new Map<SignedBlock, SignedBlock[]>()
  for (const signed of blocks) {
    const under: SignedBlock[] = []
    for (const id of signed.block.children ?? []) {
      const row = byId.get(id)
      if (row !== undefined && byId.delete(id)) under.push(row)
    }
    rows.set(signed, under)
  }
  return rows
}

function listHtml(signed: SignedBlock, rows: Map<SignedBlock, SignedBlock[]>, link: Link): Html | '' {
  const under = rows.get(signed) ?? []
  if (under.length === 0) return ''
  const items = under.map((row) => {
    const own = blockElement(row, link) ?? inlineHtml(row.block.content, link)
    return html`<li>${withParts(row.block, own)}${noteHtml(row.block)}${listHtml(row, rows, link)}</li>`
  })
  return html`<ul>
    ${items}
  </ul>`
}

function titleOf(content: string, fallback: string): string {
  // Cut by code points, so that no character is halved; the first slice bounds the work.
  const text = Array.from(contentToPlainText(content).slice(0, TITLE_CHARS * 2))
    .slice(0, TITLE_CHARS)
    .join('')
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
  const element = blockElement(node, link)
  const heading = element === null ? html`<h1>${withParts(node.block, inlineHtml(node.block.content, link))}</h1>` : withParts(node.block, element)
  const body = html`${heading}${noteHtml(node.block)} ${propertiesHtml(node.block.properties ?? [], link)} ${listHtml(node, rowsOf(blocks), link)}
    <footer>
      ${truncated ? html`<p>${words.cutAt(MOST_NODES)}</p>` : ''}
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
  if (!found.ok) return found.error.code === 'not-found' ? notPublic(author.value, domain) : refused(found.error)
  const blocks = found.value.documents.map((document) => documentIn(document) as SignedBlock)
  const [node] = blocks
  return node === undefined ? noNode() : foundPage(context, { node, blocks, truncated: found.value.truncated, author: author.value })
}

export function makePages(services: Services, { domain }: Pick<InstanceSettings, 'domain'>) {
  const context: Context = { services, domain }
  const stylesheet = (): PageAnswer => ({ status: 200, headers: { 'content-type': 'text/css; charset=utf-8' }, body: PAGE_CSS })
  const script = (): PageAnswer => ({ status: 200, headers: { 'content-type': 'text/javascript; charset=utf-8' }, body: LINK_JS })
  /** The page at a path, or null where there is none. */
  const answer: Pages = (path) => {
    if (path === '/assets/page.css') return stylesheet()
    if (path === '/assets/link.js') return script()
    const [, name, id] = /^\/@([^/]+)\/([^/]+)$/.exec(path) ?? []
    return name === undefined || id === undefined ? null : page(context, decoded(name), decoded(id))
  }
  return { page: (name: string, id: string) => page(context, name, id), stylesheet, answer }
}
