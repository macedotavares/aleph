// One list of hostile texts, sent through every field a stranger writes that reaches a page,
// and each served page read back by a real HTML parser. A page holds the same elements and
// attributes whatever its texts say, and shows each text as text.

import { publishedBlock, signBlock, signHandleRelease } from '@aleph/identity'
import { profileNameProblems, type SignedBlock } from '@aleph/shared'
import { parse, type DefaultTreeAdapterMap } from 'parse5'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { blockOf, cardOf, claimOf } from '../test-support/documents.js'
import { day, MINUTE, startTestInstance } from '../test-support/instance.js'
import { ana, anaDesktop } from '../test-support/parties.js'

const HOSTILE = [
  '<script>alert(1)</script>',
  '"><img src=x onerror=alert(1)>',
  "' onmouseover='alert(1)",
  '</style><script>',
  '</title></h1><script>alert(1)</script>',
  'javascript:alert(1)',
  ' JaV\taScRiPt:alert(1)',
  'data:text/html,<script>',
  '&lt;script&gt;',
  'a \u202Egnp.exe',
  'nul\u0000<b>',
]
/** What stands in each field of the page that the others are held against. */
const PLAIN = 'x'

const ELEMENTS =
  'html head meta title link body main h1 dl dt dd ul li p a bdi strong em u s mark code pre blockquote footer span article details summary div svg path circle rect'.split(
    ' ',
  )
const ATTRIBUTES =
  'lang charset name content rel href type class data-header aria-label role aria-hidden open data-code viewBox width height d fill stroke stroke-linecap transform cx cy r x y rx as crossorigin property'.split(
    ' ',
  )

let instance: Awaited<ReturnType<typeof startTestInstance>>

interface Read {
  /** Every element with its attributes' names, and every comment, in the document's order. */
  shape: string[]
  links: string[]
  /** The values of the `data-header` attributes, the one place a row's text is an attribute. */
  headers: string[]
  /** What the head's `<meta>` say of the node: its title, then its note twice. */
  metas: string[]
  /** The names on the tags' chips. */
  tags: string[]
  text: string
}

function read(page: string): Read {
  const found: Read = { shape: [], links: [], headers: [], metas: [], tags: [], text: '' }
  const visit = (node: DefaultTreeAdapterMap['node']): void => {
    if ('tagName' in node) {
      found.shape.push(`${node.tagName}[${node.attrs.map((attr) => attr.name).join()}]`)
      found.links.push(...node.attrs.filter((attr) => attr.name === 'href').map((attr) => attr.value))
      found.headers.push(...node.attrs.filter((attr) => attr.name === 'data-header').map((attr) => attr.value))
      const of = (name: string) => node.attrs.find((attr) => attr.name === name)?.value
      if (/^(og:title|og:description|description)$/.test(of('property') ?? of('name') ?? '')) found.metas.push(of('content') ?? '')
    }
    if ('tagName' in node && node.attrs.some((attr) => attr.value === 'block-tag-name'))
      found.tags.push(node.childNodes.map((child) => ('value' in child ? child.value : '')).join(''))
    if (node.nodeName === '#comment') found.shape.push('#comment')
    if ('value' in node) found.text += node.value
    if ('childNodes' in node) node.childNodes.forEach(visit)
  }
  visit(parse(page))
  return found
}

/** Holds a page to the elements and attributes a page is made of, and to links a page may make. */
function expectOwnMarkupOnly(page: Read): void {
  for (const element of page.shape) {
    const [, name, attributes] = /^([^[]+)\[(.*)\]$/.exec(element) ?? []
    expect(ELEMENTS).toContain(name)
    for (const attribute of attributes === '' ? [] : (attributes ?? '').split(',')) expect(ATTRIBUTES).toContain(attribute)
  }
  for (const href of page.links) expect(href).toMatch(/^(https:\/\/|\/(?!\/))/)
}

async function get(path: string) {
  const response = await fetch(`${instance.origin}${path}`, { redirect: 'manual' })
  return { status: response.status, headers: response.headers, page: read(await response.text()) }
}

/**
 * The blocks of one case. `node-` holds the text in every field whose markup doesn't depend
 * on what the text says, and `marks-` puts it where the reader of a row looks for marks.
 * `node-` and its `parts-` row hold it in the row's five further parts too.
 */
function blocksOf(at: number, text: string): SignedBlock[] {
  type Extra = Partial<Pick<Parameters<typeof publishedBlock>[0], 'kind' | 'children' | 'properties' | 'note' | 'task' | 'tags' | 'icon' | 'codeHeader'>>
  const sign = (id: string, content: string, extra: Extra = {}): SignedBlock => {
    const block = publishedBlock({ id: `${id}-${at}`, author: ana.key, content, createdAt: day(1), updatedAt: day(1), publishedAt: day(12), ...extra })
    return signBlock(block, anaDesktop.seed, anaDesktop.proof)
  }
  const rows = ['plain', 'web', 'named', 'code', 'quote', 'parts']
  // An icon takes no white space and 32 characters at most, so each text is cut to what it takes.
  const parts: Extra = { note: text, task: 'done', tags: [text], icon: iconOf(text) }
  return [
    sign('node', text, {
      ...parts,
      children: rows.map((row) => `${row}-${at}`),
      properties: [
        {
          name: text,
          values: [
            { type: 'free', raw: text },
            { type: 'free', raw: text, refBlockId: `plain-${at}` },
          ],
        },
      ],
    }),
    sign('plain', text),
    sign('web', `[[https://example.org/${text}][${text}]]`),
    sign('named', `[[id:plain-${at}][${text}]] [[id:none][${text}]] [[file:assets/a.pdf][${text}]]`),
    sign('code', text, { kind: 'code', codeHeader: text }),
    sign('quote', text, { kind: 'quote' }),
    sign('parts', PLAIN, parts),
    sign('marks', `*${text}*`, { children: [`formula-${at}`, `address-${at}`] }),
    sign('formula', `{=${text}} ~${text}~ /${text}/ ==${text}==`),
    sign('address', `[[${text}][a label]] [[https://example.org/a][${text}]]`),
  ]
}

/** `text` as an icon can hold it. */
const iconOf = (text: string): string => Array.from(text.replace(/\s/g, '')).slice(0, 32).join('')

/** The texts as they are stored, with the plain one first: its pages are what the others are held against. */
const CASES = [PLAIN, ...HOSTILE]
/** The author's name, where a card can hold the text; the plain name where no card can. */
const nameOf = (text: string): string => (profileNameProblems(text).length === 0 ? text : PLAIN)

beforeAll(async () => {
  instance = await startTestInstance()
  const claimed = await instance.client.claimHandle({ params: { name: 'ana' }, body: claimOf('ana') })
  const published = await instance.client.writeBlocks({ body: { publish: CASES.flatMap((text, at) => blocksOf(at, text)) } })
  if (!claimed.ok || !published.ok) throw new Error('the cases were refused')
})
afterAll(() => instance.close())

describe('a stranger’s text on a page', () => {
  it('is in the author’s name where a card takes it', () => {
    expect(HOSTILE.filter((text) => nameOf(text) === text).length).toBeGreaterThanOrEqual(5)
  })

  it('adds no element and no attribute, in any field, and arrives as text', async () => {
    let plain: string[] | undefined
    for (const [at, text] of CASES.entries()) {
      const card = cardOf(nameOf(text), { at: day(13) + at * MINUTE })
      expect((await instance.client.writeBlocks({ body: { profile: card } })).ok).toBe(true)
      const node = await get(`/@ana/node-${at}`)
      expect(node.status).toBe(200)
      expectOwnMarkupOnly(node.page)
      plain ??= node.page.shape
      expect(node.page.shape, text).toEqual(plain)
      // The parser drops a NUL between tags, as a browser does.
      const shown = text.replaceAll('\u0000', '')
      expect(node.page.text).toContain(shown)
      // The five parts, on the node and again on its row: the note, the tag and the icon as text, the header as its attribute.
      expect(node.page.tags).toEqual([shown, shown])
      for (const part of [shown, iconOf(text).replaceAll('\u0000', '')]) expect(node.page.text.split(part).length, text).toBeGreaterThan(2)
      expect(node.page.headers).toEqual([text.replaceAll('\u0000', '\uFFFD')])
      const described = text.replaceAll('\u0000', '\uFFFD').replace(/\s+/g, ' ').trim()
      expect(node.page.metas.slice(1), text).toEqual([described, described])
      const marks = await get(`/@ana/marks-${at}`)
      expect(marks.status).toBe(200)
      expectOwnMarkupOnly(marks.page)
    }
  })

  it('can’t be a colour in the address of a page’s sheet', async () => {
    const node = await instance.client.writeBlocks({
      body: {
        publish: [
          signBlock(
            publishedBlock({
              id: 'tinted',
              author: ana.key,
              content: PLAIN,
              tags: [PLAIN],
              tagColors: [{ name: PLAIN, color: 'green' }],
              createdAt: day(1),
              updatedAt: day(1),
              publishedAt: day(12),
            }),
            anaDesktop.seed,
            anaDesktop.proof,
          ),
        ],
      },
    })
    expect(node.ok).toBe(true)
    const sheet = (await get('/@ana/tinted')).page.links.find((href) => href.includes('/tints-')) ?? ''
    expect((await get(sheet)).status).toBe(200)
    const many = (count: number, between: string) => Array.from({ length: count }, () => 'green').join(between)
    for (const colors of [...HOSTILE, 'GREEN', '3A7BD5', many(65, ','), many(9, '-'), 'a\r\nset-cookie: b']) {
      const answer = await get(sheet.replace('green', encodeURIComponent(colors)))
      expect(answer.status, colors).toBe(404)
      expect(answer.headers.get('set-cookie')).toBeNull()
    }
    expect((await get(sheet.replace(/tints-.{8}/, 'tints-00000000'))).status).toBe(404)
  })

  it('adds nothing from an address either, in a page or a header', async () => {
    await instance.client.claimHandle({ params: { name: 'anna' }, body: claimOf('anna', { at: day(11) }) })
    const states = ['/@anna/', '/@ana/', '/@']
    const plain = await Promise.all(states.map((start) => get(`${start}${start === '/@' ? `${PLAIN}/${PLAIN}` : PLAIN}`)))
    for (const text of [...HOSTILE, 'a\r\nset-cookie: b']) {
      const sent = encodeURIComponent(text)
      for (const [i, start] of states.entries()) {
        const answer = await get(`${start}${start === '/@' ? `${sent}/${sent}` : sent}`)
        expect(answer.status).toBe(plain[i]?.status)
        expectOwnMarkupOnly(answer.page)
        expect(answer.page.shape, text).toEqual(plain[i]?.page.shape)
        expect(answer.headers.get('set-cookie')).toBeNull()
        expect(answer.headers.get('link')).toBeNull()
      }
    }
    expect(plain.map((answer) => answer.status)).toEqual([404, 301, 404])
  })

  it('leads nowhere from a key with anything around it', async () => {
    const forms = [` ${ana.key}`, `${ana.key} `, `x${ana.key}`, `${ana.key}x`, `${ana.key}\r\nset-cookie: b`, `<b>${ana.key}`, ana.key.toUpperCase()]
    const none = await get(`/@${PLAIN.toUpperCase()}/${PLAIN}`)
    for (const form of forms) {
      const answer = await get(`/@${encodeURIComponent(form)}/node-0`)
      expect(answer.status, form).toBe(404)
      expect(answer.page.shape, form).toEqual(none.page.shape)
      expect(answer.page.text, form).not.toContain(ana.key)
      expect(answer.headers.get('location'), form).toBeNull()
      expect(answer.headers.get('set-cookie'), form).toBeNull()
    }
    // The key alone does lead on, so the forms above are refused for what stands around it.
    expect((await get(`/@${ana.key}/node-0`)).status).toBe(302)
  })

  it('can’t be the place an author says they moved to', () => {
    for (const movedTo of HOSTILE) {
      const release = () => signHandleRelease({ domain: 'aleph.example', author: ana.key, releasedAt: day(22), movedTo }, anaDesktop.seed, anaDesktop.proof)
      expect(release, movedTo).toThrow(/moved_to/)
    }
  })

  it('can’t be a block’s id, which the link header names', () => {
    for (const id of [...HOSTILE, 'a\r\nb']) expect(() => blockOf(id)).toThrow(/publishedBlock: id/)
  })
})
