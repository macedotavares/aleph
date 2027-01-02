// A private link opened in a browser (docs/plans/network-2-links.md, 2b, step 4): the instance as it
// ships, and the three engines people open links with. The link, its release and the published twin it is
// held against are made by the code the app makes them with. It opens no window of the app. Every name and
// every row is invented.

import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { expect, test, chromium, firefox, webkit, type Browser, type Page } from '@playwright/test'
import {
  canonicalJson,
  linkKeysOf,
  linkPartOf,
  linkSecretOf,
  makeDeviceStatement,
  makeLinkAnswer,
  makeNodeAudience,
  makeProfile,
  makeRoomOpen,
  newSeed,
  nodeLinkOf,
  packLinkReading,
  packLinkRelease,
  publicKeyOf,
  publishedBlock,
  sealForLink,
  sealLinkRelease,
  sealReading,
  signBlock,
  signHandleClaim,
  signLinkKeep,
  signProfile,
} from '@aleph/identity'
import { present, type PublishedBlock } from '@aleph/shared'
import { instanceClient } from '@aleph/shared/instance-api'
import { connect, nextId } from '../../relay/src/test-support/relay.js'
import { startScratchInstance, type ScratchInstance } from '../test-support/scratch-instance.js'

/** Chrome's engine and Safari's, where this machine has them, or those that `E2E_ENGINES` names: `E2E_ENGINES=firefox` for Firefox's, which needs a folder of its own outside the test's. */
const ALL = { chromium, webkit, firefox }
const asked = process.env['E2E_ENGINES']?.split(',')
const ENGINES = Object.entries(ALL).filter(([name, engine]) => asked?.includes(name) ?? (name !== 'firefox' && existsSync(engine.executablePath())))
const NOW = Date.now()
const ana = { seed: newSeed(), laptop: newSeed() }
const ANA = publicKeyOf(ana.seed)
const proof = { device: publicKeyOf(ana.laptop), statement: makeDeviceStatement(ana.seed, publicKeyOf(ana.laptop), NOW - 60_000) }

const id = (n: number): string => `1d000000-0000-4000-8000-${String(n).padStart(12, '0')}`
type Parts = Partial<Parameters<typeof publishedBlock>[0]>
const block = (own: string, content: string, parts: Parts = {}): PublishedBlock =>
  publishedBlock({ id: own, author: ANA, content, createdAt: NOW, updatedAt: NOW, publishedAt: NOW, ...parts })

/** A node with one of each thing a page draws, its ids from `first`. */
function trip(first: number): PublishedBlock[] {
  const at = (n: number): string => id(first + n)
  return [
    block(at(0), 'Walking the harbour towns', {
      children: [at(1), at(4), at(5), at(6), at(7)],
      note: 'A note on the whole walk.',
      icon: '⛵',
      tags: ['stay', 'quiet'],
      tagColors: [
        { name: 'stay', color: 'green' },
        { name: 'quiet', color: '#3a7bd5' },
      ],
      properties: [
        { name: 'when', values: [{ type: 'date', raw: '2026-03-20' }] },
        { name: 'booked', values: [{ type: 'boolean', raw: 'true' }] },
        {
          name: 'with',
          values: [
            { type: 'free', raw: 'Aunt Vera' },
            { type: 'free', raw: 'Day one', refBlockId: at(4) },
          ],
        },
      ],
    }),
    block(at(1), 'Before leaving', { children: [at(2), at(3)] }),
    block(at(2), 'Book the ferry', { task: 'todo' }),
    block(at(3), 'Pack the boots', { task: 'done', icon: '🥾' }),
    block(at(4), 'Day one', { tags: ['stay'], tagColors: [{ name: 'stay', color: 'green' }], children: [at(3)] }),
    block(at(5), `Words in *bold*, /italic/ and ~code~, see [[id:${at(4)}][the first day]] and [[https://example.org/tides][the tides]]`),
    block(at(6), 'def tide(hour):\n    return hour < 6', { kind: 'code', codeHeader: 'python' }),
    block(at(7), 'The sea is the same from every quay.', { kind: 'quote', note: 'A note under a quote.' }),
  ]
}

const LONG = id(5000)
const HOSTILE = id(7000)
const HOSTILE_TEXTS = [
  '<script>window.ran=1</script>',
  '"><img src=/x onerror="window.ran=1">',
  '</article><svg onload="window.ran=1">',
  '[[javascript:window.ran=1][a link]]',
]

let instance: ScratchInstance
const client = () => instanceClient({ origin: instance.origin, fetch: (url, init) => fetch(url, init) })

/** One shared node: its key, and how many times what its link opens was said. */
interface Shared {
  seed: Uint8Array
  turn: number
}
const share = (): Shared => ({ seed: newSeed(), turn: 0 })
const linkOf = (shared: Shared, node: string, number = 1): string => `${instance.origin}/@ana/${node}#${linkPartOf(shared.seed, number)}`

/** Ana's computer keeps, in a new turn, what the node's link number `number` opens: a release of `blocks`, the live node, or nothing. */
async function keep(shared: Shared, node: string, what: PublishedBlock[] | 'live' | 'nothing', number = 1): Promise<void> {
  shared.turn += 1
  const { seed, turn } = shared
  const room = publicKeyOf(seed)
  const link = nodeLinkOf(seed, number)
  const keys = linkKeysOf(linkSecretOf(seed, number), room)
  const opening = what === 'nothing' ? { audience: 'people' as const } : { audience: what === 'live' ? ('link-edit' as const) : ('link-view' as const), link }
  const audience = makeNodeAudience(seed, { opens: opening, turn, after: turn - 1, keeps: [], seq: turn * 2, at: NOW })
  const to = { turn, digest: createHash('sha256').update(canonicalJson(audience)).digest('hex') }
  const say = (opens: Parameters<typeof makeLinkAnswer>[1]['opens']) => makeLinkAnswer(seed, { to, opens, seq: turn * 2 + 1, at: NOW })
  const open = makeRoomOpen(seed, { owner: ANA, node, at: NOW })
  let sealed: Uint8Array | undefined
  let answer = say({ opens: 'nothing' })
  if (what === 'live') answer = say({ opens: 'live', link, relay: 'wss://relay.example/v1/relay', epoch: 1, box: sealForLink(keys.live, newSeed()) })
  else if (what !== 'nothing') {
    const made = sealLinkRelease(
      await packLinkRelease(
        { number: turn, released_at: new Date(NOW).toISOString().replace(/\.\d+Z$/, 'Z') },
        what.map((one) => canonicalJson(one)),
      ),
    )
    sealed = made.sealed
    answer = say({ opens: 'release', link, release: turn, digest: made.digest, box: sealForLink(keys.release, made.key) })
  }
  const body = signLinkKeep({ domain: instance.domain, open, answer, ...(sealed === undefined ? {} : { sealed }) }, ana.laptop, proof)
  const kept = await client().keepLink({ params: { person: ANA, node }, body })
  if (!kept.ok) throw new Error(`the instance refused the link: ${kept.code}`)
}

/** Ana's node in the relay that runs at the instance, where whoever has its link may edit, with the copy of `blocks` that Ana's Aleph left there. */
async function leaveReading({ seed }: Shared, node: string, blocks: PublishedBlock[]): Promise<void> {
  const [room, link, key] = [publicKeyOf(seed), nodeLinkOf(seed, 1), newSeed()]
  const address = `${instance.origin.replace('http', 'ws')}/v1/relay`
  const open = makeRoomOpen(seed, { owner: ANA, node, at: NOW })
  const audience = makeNodeAudience(seed, { opens: { audience: 'link-edit', link }, turn: 1, after: 0, keeps: [], seq: 1, at: NOW })
  const to = { turn: 1, digest: createHash('sha256').update(canonicalJson(audience)).digest('hex') }
  const box = sealForLink(linkKeysOf(linkSecretOf(seed, 1), room).live, key)
  const answer = makeLinkAnswer(seed, { to, opens: { opens: 'live', link, relay: address, epoch: 0, box }, seq: 2, at: NOW })
  const body = signLinkKeep({ domain: instance.domain, open, answer }, ana.laptop, proof)
  expect(await client().keepLink({ params: { person: ANA, node }, body })).toMatchObject({ ok: true })
  const card = signProfile(makeProfile({ author: ANA, name: 'Ana Lima', issuedAt: NOW }), ana.laptop, proof)
  const texts = blocks.map((one) => canonicalJson(one))
  const bytes = await packLinkReading({ made_at: new Date(NOW).toISOString().replace(/\.\d+Z$/, 'Z'), card }, texts)
  const { signed, sealed } = sealReading({ room, author: ANA, epoch: 0, bytes }, key, ana.laptop, proof)
  const line = await connect({ address }, { seed: ana.laptop, key: proof.device, person: ANA, proof })
  expect(await line.ask({ type: 'open', id: nextId(), room, control: open })).toMatchObject({ type: 'ack' })
  expect(await line.ask({ type: 'put-control', id: nextId(), room, control: audience })).toMatchObject({ type: 'ack' })
  const copy = { type: 'put-reading' as const, id: nextId(), room, envelope: signed, bytes: Buffer.from(sealed).toString('base64') }
  expect(await line.ask(copy)).toMatchObject({ type: 'ack' })
  line.close()
}

const live = share()
const walk = share()
const plain = share()
const long = share()
const hostile = share()

test.beforeAll(async () => {
  instance = await startScratchInstance({ registration: 'open', relay: true })
  const claim = signHandleClaim({ name: 'ana', domain: instance.domain, author: ANA, claimedAt: NOW }, ana.laptop, proof)
  expect(await client().claimHandle({ params: { name: 'ana' }, body: claim })).toMatchObject({ ok: true })
  const published = await client().writeBlocks({ body: { publish: trip(100).map((one) => signBlock(one, ana.laptop, proof)) } })
  expect(published).toMatchObject({ ok: true })
  await keep(walk, id(200), trip(200))
  await leaveReading(live, id(400), trip(400))
  await keep(plain, id(300), [block(id(300), 'Plain')])
  const rows = Array.from({ length: 1300 }, (_, at) => id(5001 + at))
  await keep(long, LONG, [block(LONG, 'A long list', { children: rows }), ...rows.map((row, at) => block(row, `Row ${at}`))])
  await keep(hostile, HOSTILE, [
    block(HOSTILE, present(HOSTILE_TEXTS[0]), { children: HOSTILE_TEXTS.map((_, at) => id(7001 + at)) }),
    ...HOSTILE_TEXTS.map((text, at) =>
      block(id(7001 + at), text, { note: text, tags: ['a'], properties: [{ name: text, values: [{ type: 'free', raw: text }] }] }),
    ),
  ])
})
test.afterAll(() => instance.stop())

/** The node the page shows, each link's place taken off, since a private page leads to places of its own. */
const articleOf = (page: Page): Promise<string> =>
  page.locator('article').evaluate((article) => article.outerHTML.replace(/ href="[^"]*"/g, '').replace(/1d000000-0000-4000-8000-\d{12}/g, 'id'))

/** Where each element of the node stands and what it is drawn in. */
const lookOf = (page: Page): Promise<string[]> =>
  page.locator('article').evaluate((article) =>
    [...article.querySelectorAll('*')].map((element) => {
      const { x, y, width, height } = element.getBoundingClientRect()
      const { color, backgroundColor, fontFamily, fontSize, fontWeight } = getComputedStyle(element)
      return [element.tagName, x, y, width, height, color, backgroundColor, fontFamily, fontSize, fontWeight].join(' ')
    }),
  )

for (const [name, engine] of ENGINES) {
  test.describe(`a private link in ${name}`, () => {
    let browser: Browser
    test.beforeAll(async () => {
      browser = await engine.launch()
    })
    test.afterAll(() => browser.close())

    /** A page of a browser that has opened nothing here, with every address it asks for and everything it complains of. */
    async function visit(address: string, colorScheme: 'light' | 'dark' = 'light') {
      const context = await browser.newContext({ colorScheme, viewport: { width: 1000, height: 800 } })
      const page = await context.newPage()
      const asked: string[] = []
      const errors: string[] = []
      page.on('request', (request) => asked.push(`${request.method()} ${request.url()} ${request.postData() ?? ''} ${JSON.stringify(request.headers())}`))
      page.on('pageerror', (error) => errors.push(error.message))
      page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
      await page.goto(address)
      await expect(page.locator('html.is-unlocking')).toHaveCount(0)
      return { page, asked, errors: () => errors.filter((text) => !text.includes('404')) }
    }

    test('shows the node as its published page does, part by part, in both colour schemes', async () => {
      for (const scheme of ['light', 'dark'] as const) {
        const secret = await visit(linkOf(walk, id(200)), scheme)
        const open = await visit(`${instance.origin}/@ana/${id(100)}`, scheme)
        await expect(secret.page.locator('h1')).toHaveText('Walking the harbour towns')
        await expect(secret.page).toHaveTitle('Walking the harbour towns')
        for (const { page } of [secret, open]) await page.evaluate(() => document.fonts.ready)
        expect(await articleOf(secret.page)).toBe(await articleOf(open.page))
        expect(await lookOf(secret.page)).toEqual(await lookOf(open.page))
        expect(secret.errors()).toEqual([])
        await secret.page.screenshot({ path: test.info().outputPath(`private-${name}-${scheme}.png`), fullPage: true })
      }
    })

    test('tells the instance nothing of the link or of what it opened', async () => {
      const [walked, other] = [await visit(linkOf(walk, id(200))), await visit(linkOf(plain, id(300)))]
      for (const { page } of [walked, other]) await page.waitForLoadState('networkidle')
      const secret = linkPartOf(walk.seed, 1)
      for (const line of walked.asked) for (const at of [0, 20, 40]) expect(line).not.toContain(secret.slice(at, at + 12))
      const addresses = (asked: string[], node: string) => [...new Set(asked.map((line) => (line.split(' ')[1] ?? '').replace(node, 'id')))].sort()
      const list = addresses(walked.asked, id(200))
      expect(list).toEqual(addresses(other.asked, id(300)))
      expect(list.every((address) => address.startsWith(instance.origin))).toBe(true)
      expect(list.filter((address) => address.endsWith('.woff2')).length).toBeGreaterThan(1)
    })

    test('shows a node the link lets people edit as it was, by whose Aleph, and says nothing of the link', async () => {
      const { page, asked, errors } = await visit(linkOf(live, id(400)))
      await expect(page.locator('h1')).toHaveText('Walking the harbour towns')
      const published = await visit(`${instance.origin}/@ana/${id(100)}`)
      for (const one of [page, published.page]) await one.evaluate(() => document.fonts.ready)
      expect(await articleOf(page)).toBe(await articleOf(published.page))
      const { hour, minute } = { hour: String(new Date(NOW).getHours()), minute: String(new Date(NOW).getMinutes()) }
      await expect(page.locator('footer')).toContainText(
        `This is the node as it was at ${hour.padStart(2, '0')}:${minute.padStart(2, '0')}, from Ana Lima’s Aleph. To edit it, open it in Aleph.`,
      )
      expect(await page.getByRole('link', { name: 'Open in Aleph' }).getAttribute('href')).toBe(`aleph://link?to=${encodeURIComponent(linkOf(live, id(400)))}`)
      const secret = linkPartOf(live.seed, 1)
      for (const line of asked) for (const at of [0, 20, 40]) expect(line).not.toContain(secret.slice(at, at + 12))
      expect(asked.filter((line) => line.startsWith('POST')).map((line) => line.split(' ')[1])).toEqual([`${instance.origin}/v1/relay/reading`])
      expect(errors()).toEqual([])
      await page.screenshot({ path: test.info().outputPath(`reading-${name}.png`), fullPage: true })
      await page.getByRole('link', { name: 'the first day' }).click()
      await expect(page.locator('h1')).toHaveText('Day one')
    })

    test('opens a node under it, the next rows, and returns where it was read with Back and a reload', async () => {
      const { page } = await visit(linkOf(walk, id(200)))
      await page.getByRole('link', { name: 'the first day' }).click()
      await expect(page.locator('h1')).toHaveText('Day one')
      await expect(page).toHaveTitle('Day one')
      await page.reload()
      await expect(page.locator('h1')).toHaveText('Day one')
      await page.goBack()
      await expect(page.locator('h1')).toHaveText('Walking the harbour towns')

      const { page: list, asked } = await visit(linkOf(long, LONG))
      const before = asked.length
      await expect(list.locator('ul.outline > li')).toHaveCount(1000)
      const next = list.getByRole('link', { name: 'Show the next rows' })
      await next.scrollIntoViewIfNeeded()
      await list.waitForTimeout(400)
      /** The place of the row 990 in the window. */
      const standing = () =>
        list
          .locator('ul.outline > li')
          .nth(990)
          .evaluate((row) => Math.round(row.getBoundingClientRect().top))
      const read = await standing()
      expect(await list.evaluate(() => scrollY)).toBeGreaterThan(1000)
      await next.click()
      await expect(list.locator('ul.outline > li')).toHaveCount(300)
      await expect(list.locator('ul.outline > li').first()).toHaveText('Row 1000')
      expect(await list.evaluate(() => scrollY)).toBe(0)
      await list.goBack()
      await expect(list.locator('ul.outline > li')).toHaveCount(1000)
      await expect.poll(async () => Math.abs((await standing()) - read)).toBeLessThan(2)
      await list.waitForTimeout(400)
      await list.reload()
      await expect.poll(async () => Math.abs((await standing()) - read)).toBeLessThan(2)
      // Only the reload asked for anything.
      expect(asked.slice(before).filter((line) => line.includes('/v1/'))).toHaveLength(2)
    })

    test('runs nothing of a hostile node, and shows its texts as texts', async () => {
      const { page, errors, asked } = await visit(linkOf(hostile, HOSTILE))
      await expect(page.locator('h1')).toHaveText(present(HOSTILE_TEXTS[0]))
      for (const text of HOSTILE_TEXTS.slice(0, 3)) await expect(page.locator('.block-editor-input', { hasText: text }).first()).toBeVisible()
      expect(await page.locator('article script, article img, article a[href^="javascript"]').count()).toBe(0)
      expect(await page.evaluate(() => 'ran' in window)).toBe(false)
      expect(asked.some((line) => line.includes('/x '))).toBe(false)
      expect(errors()).toEqual([])
    })

    test('says what it is where it opens nothing here, and offers Aleph', async () => {
      const shared = share()
      const node = id(9000 + Object.keys(ALL).indexOf(name))
      const handle = `@ana@${instance.domain}`
      const named = await visit(linkOf(shared, node))
      await expect(named.page.locator('main')).toContainText(`This link leads to a node from ${handle} that only the people they chose can open.`)
      await named.page.screenshot({ path: test.info().outputPath(`named-${name}.png`) })
      const offer = named.page.getByRole('link', { name: 'Open in Aleph' })
      expect(await offer.getAttribute('href')).toBe(`aleph://link?to=${encodeURIComponent(linkOf(shared, node))}`)

      await keep(shared, node, [block(node, 'First')])
      const { page } = named
      await page.reload()
      await expect(page.locator('h1')).toHaveText('First')
      await keep(shared, node, [block(node, 'Second')], 2)
      await page.reload()
      await expect(page.locator('main')).toContainText('This link no longer opens the node.')
      // The new link pasted over the old one changes what stands after the # alone.
      await page.evaluate(
        (to) => {
          location.href = to
        },
        linkOf(shared, node, 2),
      )
      await expect(page.locator('h1')).toHaveText('Second')
      await keep(shared, node, 'live', 2)
      await page.reload()
      await expect(page.locator('main')).toContainText(`${handle} shares this node with anyone who has the link, to read and to edit.`)

      // An address with no link in it says what it always did.
      const bare = await visit(`${instance.origin}/@ana/${node}`)
      await expect(bare.page.locator('main > p').first()).toHaveText('There’s no published node at this address.')
      expect(bare.asked.some((line) => line.includes('/v1/'))).toBe(false)
    })
  })
}
