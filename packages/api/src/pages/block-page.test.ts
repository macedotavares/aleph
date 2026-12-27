// Each state of a node's page (the N3 plan's section 4.10), asked of a running instance.
// Every name and every line of text is invented.

import { publishedBlock, signAs, signBlock, signHandleRelease } from '@aleph/identity'
import type { PublishedBlock, PublishedProperty, SignedBlock } from '@aleph/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { blockOf, cardOf, claimOf, tombstoneOf } from '../test-support/documents.js'
import { day, stamp, startTestInstance } from '../test-support/instance.js'
import { ana, anaDesktop, anaLaptop, beaLaptop, beasGrant, bookshops, removalOf } from '../test-support/parties.js'

const POLICY = "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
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
    expect(body).toContain('<h1>Bookshops</h1>')
    expect(body).toContain('<li>Poetry, see <a href="/@ana/travel">the travel shelf</a> and a note</li>')
    expect(body).toContain('<li><blockquote>Travel</blockquote></li>')
    expect(body).toContain('Published by @ana@aleph.example on 12 December 2026.')
    expect(body).toContain(`<link rel="alternate" type="application/json" href="/v1/blocks/${ana.key}/shelf" />`)
    expect(body).toContain('This node as JSON</a>')
    expect(body).not.toContain(NOINDEX)
    expect(body).not.toMatch(/<(script|img|form)\b/)
    // A row that lists the node again isn't drawn twice.
    expect(body.match(/<li>/g)).toHaveLength(2)
  })

  it('draws each row once, though two rows list each other', async () => {
    await publish(
      blockOf('ring', { content: 'A ring', children: ['left', 'right'] }),
      blockOf('left', { content: 'Left', children: ['right'] }),
      blockOf('right', { content: 'Right', children: ['left'] }),
    )
    const { status, body } = await get('/@ana/ring')
    expect(status).toBe(200)
    expect(body).toContain('<ul><li>Left</li><li>Right</li></ul>')
  })

  it('draws code as it is written, and properties as a list', async () => {
    expect((await get('/@ana/snippet')).body).toContain('<pre><code>*not bold*\nconst a = &quot;&lt;b&gt;&quot;</code></pre>')
    const { body } = await get('/@ana/harbour')
    expect(body).toContain('<dl><dt>Opened</dt><dd>2026-10-08</dd><dt>Near</dt><dd><a href="/@ana/shelf">The shelf</a></dd><dt>Far</dt><dd>Nowhere</dd></dl>')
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
    const box = '<input type="checkbox" disabled checked /> '
    const tags = ' <span class="tag">#book</span> <span class="tag">#to lend</span>'
    const note = '<p class="note">Lent by a friend</p>'
    // `get` drops the white space between tags, the spaces the page writes between a box and an element too.
    const squeezed = (markup: string) => markup.replace(/>\s+</g, '><')
    const { body } = await get('/@ana/atlas')
    expect(body).toContain(squeezed(`<h1>📚 ${box}Atlas${tags}</h1>${note}`))
    expect(body).toContain(
      '<li>🧭 <input type="checkbox" disabled /> Guide <span class="tag">#book</span><p class="note">Second edition</p><ul><li>Under the guide</li></ul></li>',
    )
    expect(body).toContain(squeezed(`<li>📚 ${box}<pre data-header="js :tangle yes"><code>let a = 1</code></pre>${tags}${note}</li>`))
    expect(body).toContain('<li><blockquote>So it goes</blockquote><p class="note">Overheard</p></li>')
    // A node that is code is its own heading, with the same parts around it.
    expect((await get('/@ana/recipe')).body).toContain(squeezed(`<main>📚 ${box}<pre data-header="js :tangle yes"><code>let a = 1</code></pre>${tags}${note}`))
  })

  it('writes a page with none of those parts byte for byte as it did before them', async () => {
    await publish(
      partedBlock('bare', 'A bare list', { children: ['bare-row', 'bare-code', 'bare-quote'] }),
      partedBlock('bare-row', 'A row', { children: ['bare-under'] }),
      partedBlock('bare-under', 'Under it'),
      partedBlock('bare-code', 'let a = 1', { kind: 'code' }),
      partedBlock('bare-quote', 'So it goes', { kind: 'quote' }),
    )
    const json = `/v1/blocks/${ana.key}/bare`
    const served = await (await fetch(`${instance.origin}/@ana/bare`)).text()
    expect(served).toBe(
      [
        '<!doctype html>',
        '      <html lang="en">',
        '        <head>',
        '          <meta charset="utf-8" />',
        '          <meta name="viewport" content="width=device-width, initial-scale=1" />',
        '          <title>A bare list</title>',
        '          <link rel="stylesheet" href="/assets/page.css" />',
        `          <link rel="alternate" type="application/json" href="${json}" />`,
        '        </head>',
        '        <body>',
        '          <main><h1>A bare list</h1>  <ul>',
        '    <li>A row<ul>',
        '    <li>Under it</li>',
        '  </ul></li><li><pre><code>let a = 1</code></pre></li><li><blockquote>So it goes</blockquote></li>',
        '  </ul>',
        '    <footer>',
        '      ',
        '      <p>Published by @ana@aleph.example on 12 December 2026.</p>',
        `      <p><a rel="alternate" type="application/json" href="${json}">This node as JSON</a></p>`,
        '    </footer></main>',
        '        </body>',
        '      </html> ',
      ].join('\n'),
    )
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
    expect(body.match(/<li>/g)).toHaveLength(499)
    expect(body).toContain('This page shows the first 500 nodes.')
    expect((await get('/@ana/shelf')).body).not.toContain('This page shows the first')
  })

  it('answers a HEAD request with no body, and its stylesheet as CSS', async () => {
    expect(await get('/@ana/shelf', { method: 'HEAD' })).toMatchObject({ status: 200, body: '' })
    const css = await get('/assets/page.css')
    expect(css).toMatchObject({ status: 200 })
    expect(css.headers.get('content-type')).toBe('text/css; charset=utf-8')
    expect(css.body).toContain('color-scheme: light dark')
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
    expect((await get('/@ana/pointer')).body).toContain('<h1>one two</h1>')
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
    expect(page.body).toContain('They’ve moved to <a rel="noopener noreferrer nofollow ugc" href="https://other.example/">other.example</a>.')
    // The author's key leads nowhere once their names are released.
    const byKey = await expectState(`/@${ana.key}/shelf`, 404, 'There’s no published node at this address.')
    expect(byKey.headers.get('location')).toBeNull()
  })
})
