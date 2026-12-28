// Each state of a node's page (the N3 plan's section 4.10), asked of a running instance.
// Every name and every line of text is invented.

import { publishedBlock, signAs, signBlock, signHandleRelease } from '@aleph/identity'
import type { PublishedBlock, PublishedProperty, SignedBlock } from '@aleph/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { blockOf, cardOf, claimOf, tombstoneOf } from '../test-support/documents.js'
import { day, stamp, startTestInstance } from '../test-support/instance.js'
import { ana, anaDesktop, anaLaptop, beaLaptop, beasGrant, bookshops, removalOf } from '../test-support/parties.js'

const POLICY = "default-src 'none'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
/** The markup of a glyph, left out where a test reads what stands around it. */
const GLYPH = /<svg .*?<\/svg>/g
const bullet = '<span class="outline-item-toggle"><span class="outline-item-bullet"></span></span>'
const plainRow = (text: string) =>
  `<div class="outline-item-row">${bullet}<div class="block-title-cell"><span class="block-editor-input">${text}</span></div></div>`

const NOINDEX = '<meta name="robots" content="noindex" />'

let instance: Awaited<ReturnType<typeof startTestInstance>>

/** A block with a kind and properties, which `blockOf` doesn't take. */
function richBlock(id: string, content: string, extra: { kind?: string; properties?: PublishedProperty[]; children?: string[] }): SignedBlock {
  const block = publishedBlock({ id, author: ana.key, content, createdAt: day(1), updatedAt: day(1), publishedAt: day(12), ...extra })
  return signBlock(block, anaDesktop.seed, anaDesktop.proof)
}

/** A block with the row's five further parts, which `blockOf` doesn't take, or with any of them. */
function partedBlock(id: string, content: string, parts: Partial<Parameters<typeof publishedBlock>[0]> = {}): SignedBlock {
  const block: PublishedBlock = publishedBlock({ id, author: ana.key, content, createdAt: day(1), updatedAt: day(1), publishedAt: day(12), ...parts })
  return signBlock(block, anaDesktop.seed, anaDesktop.proof)
}

async function publish(...blocks: SignedBlock[]): Promise<void> {
  const answer = await instance.client.writeBlocks({ body: { publish: blocks } })
  if (!answer.ok) throw new Error(`refused: ${answer.code}`)
}

async function claim(name: string, signed = claimOf(name)): Promise<void> {
  const answer = await instance.client.claimHandle({ params: { name }, body: signed })
  if (!answer.ok) throw new Error(`no name ${name}: ${answer.code}`)
}

/** An answer, its markup without the white space between tags, which a browser doesn't show between these elements. */
async function get(path: string, init: RequestInit = {}): Promise<{ status: number; headers: Headers; body: string }> {
  const response = await fetch(`${instance.origin}${path}`, { redirect: 'manual', ...init })
  const body = (await response.text()).replace(/>\s+</g, '><')
  return { status: response.status, headers: response.headers, body }
}

/** A page's markup without its glyphs. */
const drawn = async (path: string): Promise<string> => (await get(path)).body.replace(GLYPH, '')

beforeAll(async () => {
  instance = await startTestInstance()
  await claim('ana')
  await publish(
    blockOf('shelf', { content: 'Bookshops', children: ['poetry', 'travel', 'unsent'] }),
    blockOf('poetry', { content: 'Poetry, see [[id:travel][the travel shelf]] and [[id:unsent][a note]]', children: ['shelf'] }),
    richBlock('travel', 'Travel', { kind: 'quote' }),
    richBlock('snippet', '*not bold*\nconst a = "<b>"', { kind: 'code' }),
    richBlock('harbour', 'Harbour', {
      properties: [
        { name: 'Opened', values: [{ type: 'date', raw: '2026-10-08' }] },
        { name: 'Near', values: [{ type: 'free', raw: 'The shelf', refBlockId: 'shelf' }] },
        { name: 'Far', values: [{ type: 'free', raw: 'Nowhere', refBlockId: 'unsent' }] },
        { name: 'Closes', values: [{ type: 'free', raw: '<2026-10-09 Fri>' }] },
      ],
    }),
  )
})
afterAll(() => instance.close())

describe('a published node', () => {
  it('is a page with its rows, their links and the line under it', async () => {
    const { status, headers, body } = await get('/@ana/shelf')
    expect(status).toBe(200)
    expect(headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(headers.get('cache-control')).toBe('no-cache')
    expect(headers.get('content-security-policy')).toBe(POLICY)
    expect(headers.get('x-content-type-options')).toBe('nosniff')
    expect(headers.get('referrer-policy')).toBe('no-referrer')
    expect(headers.get('link')).toBe(`</v1/blocks/${ana.key}/shelf>; rel="alternate"; type="application/json"`)
    expect(body).toContain('<title>Bookshops</title>')
    expect(body).toContain('<h1 class="hoist-title">Bookshops</h1>')
    expect(body).toContain('Poetry, see <a class="inline-link" href="/@ana/travel">the travel shelf</a> and a note</span>')
    expect(body).toContain('<blockquote class="block-editor-input">Travel</blockquote>')
    expect(body).toContain('Published by @ana@aleph.example on 12 December 2026.')
    expect(body).toContain(`<link rel="alternate" type="application/json" href="/v1/blocks/${ana.key}/shelf" />`)
    expect(body).toContain('This node as JSON</a>')
    expect(body).not.toContain(NOINDEX)
    expect(body).not.toMatch(/<(script|img|form)\b| style=/)
    // A row that lists the node again isn't drawn twice.
    expect(body.match(/<li /g)).toHaveLength(2)
  })

  it('draws a node at each place that lists it, never inside itself, with a diamond where it has more than one', async () => {
    await publish(
      blockOf('ring', { content: 'A ring', children: ['left', 'right', 'alone'] }),
      blockOf('left', { content: 'Left', children: ['right'] }),
      blockOf('right', { content: 'Right', children: ['left'] }),
      blockOf('alone', { content: 'Alone' }),
    )
    const body = await drawn('/@ana/ring')
    const fold = (text: string, inside: string) =>
      `<details open><summary aria-label="Under ${text}"></summary><ul class="outline-item-children">${inside}</ul></details>`
    const item = (text: string, inside = '') => `<li class="outline-item">${plainRow(text)}${inside}</li>`
    expect(body).toContain(`<ul class="outline">${item('Left', fold('Left', item('Right')))}${item('Right', fold('Right', item('Left')))}${item('Alone')}</ul>`)
    const glyphs = (await get('/@ana/ring')).body.match(GLYPH) ?? []
    expect(glyphs.map((glyph) => (glyph.includes('<rect') ? 'diamond' : 'dot'))).toEqual(['diamond', 'diamond', 'diamond', 'diamond', 'dot'])
  })

  it('draws code as it is written, and properties as a table, on the node and on a row', async () => {
    expect((await get('/@ana/snippet')).body).toContain(
      '<pre class="hoist-title" data-code="">*not bold*\nconst a = &quot;&lt;b&gt;&quot;</pre>'.replace('data-code=""', 'data-code'),
    )
    const row = (name: string, value: string) =>
      `<div class="property-table-row"><dt class="property-table-key">${name}</dt><dd class="property-table-values">${value}</dd></div>`
    const table = `<dl class="property-table">${row('Opened', 'Thursday, 8 October')}${row('Near', '<a class="inline-link" href="/@ana/shelf">The shelf</a>')}${row('Far', 'Nowhere')}${row('Closes', 'Friday, 9 October')}</dl>`
    expect(await drawn('/@ana/harbour')).toContain(table)
    await publish(blockOf('coast', { content: 'The coast', children: ['harbour'] }))
    expect(await drawn('/@ana/coast')).toContain(`<summary aria-label="Under Harbour"></summary><div class="outline-item block-properties-item">`)
    expect(await drawn('/@ana/coast')).toContain(table)
  })

  it('shows a row’s icon, task box, tags, note and code header, on the node and on a row', async () => {
    const all = { icon: '📚', task: 'done' as const, tags: ['book', 'to lend'], note: 'Lent by a friend' }
    await publish(
      partedBlock('atlas', 'Atlas', { ...all, children: ['guide', 'recipe', 'saying'] }),
      partedBlock('guide', 'Guide', { icon: '🧭', task: 'todo', tags: ['book'], note: 'Second edition', children: ['under'] }),
      partedBlock('under', 'Under the guide'),
      partedBlock('recipe', 'let a = 1', { ...all, kind: 'code', codeHeader: 'js :tangle yes' }),
      partedBlock('saying', 'So it goes', { kind: 'quote', note: 'Overheard' }),
    )
    const done = '<span class="task-checkbox is-done" role="img" aria-label="Done"></span>'
    const chip = (name: string) => `<span class="block-tag"><span class="block-tag-name">${name}</span></span>`
    // `get` drops the white space between tags, the space before a chip too.
    const chips = `${chip('book')}${chip('to lend')}`
    const body = await drawn('/@ana/atlas')
    expect(body).toContain(
      `<div class="hoist-title-morph has-task is-task-done">${done}<span class="title-icon-static"><span class="node-icon node-icon--title">📚</span></span><h1 class="hoist-title">Atlas</h1></div><p class="block-note block-note--title">Lent by a friend</p><div class="hoist-title-tags">${chips}</div>`,
    )
    expect(body).toContain(
      `<div class="outline-item-row has-task">${bullet}<span class="task-checkbox" role="img" aria-label="Not done"></span><span class="node-icon node-icon--row">🧭</span><div class="block-title-cell has-inline-tags"><span class="block-editor-input">Guide</span><span class="block-tags-inline">${chip('book')}</span></div><p class="block-note block-note--row">Second edition</p></div>`,
    )
    expect(body).toContain('<pre class="block-editor-input" data-code data-header="js :tangle yes">let a = 1</pre>')
    expect(body).toContain(
      `<div class="outline-item-row is-quote-block">${bullet}<div class="block-title-cell"><blockquote class="block-editor-input">So it goes</blockquote></div><p class="block-note block-note--row">Overheard</p></div>`,
    )
    // A node that is code is its own heading, with the same parts around it.
    expect(await drawn('/@ana/recipe')).toContain('<pre class="hoist-title" data-code data-header="js :tangle yes">let a = 1</pre>')
  })

  it('counts the done tasks under a row, and no count where a child is private', async () => {
    await publish(
      blockOf('jobs', { content: 'Jobs', children: ['known', 'part'] }),
      blockOf('known', { content: 'Known', children: ['one', 'two', 'under-jobs'] }),
      blockOf('part', { content: 'Part', children: ['one', 'kept-back'] }),
      partedBlock('one', 'One', { task: 'done' }),
      partedBlock('two', 'Two', { task: 'todo' }),
      partedBlock('under-jobs', 'No task'),
    )
    const body = await drawn('/@ana/jobs')
    expect(body).toContain('Known<span class="task-count">1/2</span>')
    expect(body).toContain('>Part</span>')
  })

  it('takes its title from the node’s plain text, cut at 70 characters', async () => {
    await publish(blockOf('verse', { content: `*${'a'.repeat(69)}* 📚 and more` }), blockOf('blank', { content: '' }))
    expect((await get('/@ana/verse')).body).toContain(`<title>${'a'.repeat(69)} </title>`)
    await publish(blockOf('books', { content: `${'a'.repeat(69)}📚📚` }))
    expect((await get('/@ana/books')).body).toContain(`<title>${'a'.repeat(69)}📚</title>`)
    expect((await get('/@ana/blank')).body).toContain('<title>@ana@aleph.example</title>')
  })

  it('shows 500 nodes of a longer tree and says so', async () => {
    const ids = Array.from({ length: 500 }, (_, at) => `long-${at}`)
    await publish(blockOf('long', { content: 'A long list', children: ids }), ...ids.map((id) => blockOf(id, { content: id })))
    const { status, body } = await get('/@ana/long')
    expect(status).toBe(200)
    expect(body.match(/<li /g)).toHaveLength(499)
    expect(body).toContain('This page shows the first 500 nodes.')
    expect((await get('/@ana/shelf')).body).not.toContain('This page shows the first')
  })

  it('answers a HEAD request with no body, and its stylesheet as CSS', async () => {
    expect(await get('/@ana/shelf', { method: 'HEAD' })).toMatchObject({ status: 200, body: '' })
    const { body } = await get('/@ana/shelf')
    const css = await get(/<link rel="stylesheet" href="([^"]+)"/.exec(body)?.[1] ?? '')
    expect(css).toMatchObject({ status: 200 })
    expect(css.headers.get('content-type')).toBe('text/css; charset=utf-8')
    expect(css.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(css.body).toContain('color-scheme:light dark')
    const face = await get(/url\("?([^)"]+\.woff2)"?\)/.exec(css.body)?.[1] ?? '')
    expect(face.status).toBe(200)
    expect(face.headers.get('content-type')).toBe('font/woff2')
    expect((await get('/assets/none.css')).status).toBe(404)
  })

  it('shows the name on the author’s card, the latest one, beside the handle', async () => {
    const write = async (name: string, at: number) => instance.client.writeBlocks({ body: { profile: cardOf(name, { at }) } })
    await write('Ana Lima', day(13))
    expect((await get('/@ana/shelf')).body).toContain('Published by <bdi>Ana Lima</bdi> (@ana@aleph.example) on 12 December 2026.')
    await write('Ana L. <Reis>', day(14))
    expect((await get('/@ana/shelf')).body).toContain('Published by <bdi>Ana L. &lt;Reis&gt;</bdi> (@ana@aleph.example)')
    // A name that would turn the handle around is refused by the instance, so it never reaches a page.
    const profile = { v: 1 as const, author: ana.key, name: 'Ana\u202E Lima', issued_at: stamp(15) }
    const forced = { profile, sig: signAs('profile', profile, anaDesktop.seed), signer: anaDesktop.proof }
    expect(await instance.client.writeBlocks({ body: { profile: forced } })).toMatchObject({ ok: false, code: 'malformed' })
  })
})

describe('an address with no node to show', () => {
  /** A state: its status, its sentence, and the tag that keeps it out of search engines. */
  async function expectState(path: string, status: number, sentence: string) {
    const page = await get(path)
    expect(page.status).toBe(status)
    expect(page.body).toContain(sentence)
    expect(page.body).toContain(NOINDEX)
    expect(page.headers.get('content-security-policy')).toBe(POLICY)
    expect(page.headers.get('cache-control')).toBe('no-store')
    return page
  }

  it('offers Aleph to someone who came by a private link, and says the same of any address a node could have', async () => {
    const page = await get('/@ana/7c000000-0000-4000-8000-000000000001')
    expect(page.status).toBe(404)
    expect(page.body).toContain('<p id="none">There’s no published node at this address.</p><section id="link" hidden>')
    expect(page.body).toContain('This link opens a node @ana@aleph.example shares.')
    expect(page.headers.get('content-security-policy')).toBe(POLICY.replace("style-src 'self';", "style-src 'self'; script-src 'self';"))
    const script = await get('/assets/link.js')
    expect(script.headers.get('content-type')).toBe('text/javascript; charset=utf-8')
    expect(script.body).not.toMatch(/fetch|XMLHttp|sendBeacon|import/)
  })

  it('says there is no node, or no name', async () => {
    await expectState('/@ana/nothing', 404, 'There’s no published node at this address.')
    await expectState('/@cai/shelf', 404, 'Nobody on aleph.example goes by @cai.')
    // What isn't the form of a name is never said back.
    const forged = await expectState('/@Your%20account%20is%20closed/shelf', 404, 'There’s no published node at this address.')
    expect(forged.body).not.toContain('account')
    expect((await get('/@ana')).headers.get('content-type')).toContain('application/json')
  })

  it('says a node was unpublished, or is withheld', async () => {
    await publish(blockOf('gone', { content: 'Gone' }), blockOf('held', { content: 'Held', by: anaLaptop }))
    await instance.client.writeBlocks({ body: { unpublish: [tombstoneOf('gone', { at: day(23) })] } })
    await expectState('/@ana/gone', 410, 'This node is no longer published. Its author unpublished it on 23 December 2026.')
    await instance.client.removeDevice({ params: { person: ana.key, device: anaLaptop.key }, body: removalOf(anaLaptop, day(20)) })
    await expectState(
      '/@ana/held',
      409,
      'This node can’t be shown at the moment. It was published from a computer its author has since removed from their devices, and it will be back when they publish it again.',
    )
    // Neither has a page to link to now.
    await publish(blockOf('pointer', { content: '[[id:gone][one]] [[id:held][two]]' }))
    expect((await get('/@ana/pointer')).body).toContain('<h1 class="hoist-title">one two</h1>')
  })

  it('leads from a former name to the name of today', async () => {
    await claim('bookshops', claimOf('bookshops', { author: bookshops, by: beaLaptop, grant: beasGrant }))
    await claim('bookstalls', claimOf('bookstalls', { author: bookshops, by: beaLaptop, grant: beasGrant, at: day(11) }))
    const page = await expectState('/@bookshops/shelf%0D%0Aset-cookie:%20a', 301, '@bookshops now goes by @bookstalls on aleph.example.')
    expect(page.headers.get('location')).toBe('/@bookstalls/shelf%0D%0Aset-cookie%3A%20a')
    expect(page.headers.get('set-cookie')).toBeNull()
    expect(page.body).toContain('<a href="/@bookstalls/shelf%0D%0Aset-cookie%3A%20a">Open the node</a>')
  })

  it('leads from an author’s key to the node under the name of today', async () => {
    // Bea's bookshops were claimed under one name and then renamed, and the key finds the later one.
    const page = await expectState(`/@${bookshops.key}/shelf%0D%0Aset-cookie:%20a`, 302, 'This address leads to @bookstalls on aleph.example.')
    expect(page.headers.get('location')).toBe('/@bookstalls/shelf%0D%0Aset-cookie%3A%20a')
    expect(page.headers.get('set-cookie')).toBeNull()
    expect(page.body).toContain('<a href="/@bookstalls/shelf%0D%0Aset-cookie%3A%20a">Open the node</a>')
    expect(page.body).not.toContain(bookshops.key)
  })

  it('says there is no node for a key that holds no name here', async () => {
    const unknown = 'c'.repeat(64)
    const page = await expectState(`/@${unknown}/shelf`, 404, 'There’s no published node at this address.')
    expect(page.body).not.toContain(unknown)
    expect(page.headers.get('location')).toBeNull()
  })

  it('says an author left, and where they went', async () => {
    const release = signHandleRelease(
      { domain: 'aleph.example', author: ana.key, releasedAt: day(22), movedTo: 'other.example' },
      anaDesktop.seed,
      anaDesktop.proof,
    )
    const left = await instance.client.leave({ params: { author: ana.key }, body: release })
    expect(left.ok).toBe(true)
    const page = await expectState('/@ana/shelf', 410, '@ana is no longer on aleph.example.')
    expect(page.body.replace(GLYPH, '')).toContain(
      'They’ve moved to <a class="web-link" rel="noopener noreferrer nofollow ugc" href="https://other.example/"><span class="web-link-label">other.example</span></a>.',
    )
    // The author's key leads nowhere once their names are released.
    const byKey = await expectState(`/@${ana.key}/shelf`, 404, 'There’s no published node at this address.')
    expect(byKey.headers.get('location')).toBeNull()
  })
})
