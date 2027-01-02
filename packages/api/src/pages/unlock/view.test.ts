// The page of a private link, place by place. Every name and every row is invented.

import { publishedBlock } from '@aleph/identity'
import { alephLinkTo, parseLinkFragment } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { day } from '../../test-support/instance.js'
import { ana } from '../../test-support/parties.js'
import { asItWas } from '../words.js'
import { nodeView, shelve, stateView, type About, type Shelf } from './view.js'

const ABOUT: About = { name: 'Ana Lima', handle: '@ana@aleph.example', domain: 'aleph.example' }
const PART = `${'A'.repeat(65)}A`.replace(/^A/, 'AQ').slice(0, 66)
const LINK = `https://aleph.example/@ana/node#${PART}`

const block = (id: string, content: string, children: string[] = [], tags: string[] = []) =>
  publishedBlock({
    ...{ id, author: ana.key, content, createdAt: day(1), updatedAt: day(1), publishedAt: day(12), children },
    ...(tags.length === 0 ? {} : { tags, tagColors: tags.map((name) => ({ name, color: 'green' as const })) }),
  })

/** A node of 1,200 rows, the first of which has 5 under it and links to the last. */
const MANY = Array.from({ length: 1200 }, (_, at) => `row-${at}`)
const UNDER = Array.from({ length: 5 }, (_, at) => `under-${at}`)
const release = {
  v: 1 as const,
  number: 3,
  released_at: '2026-12-12T10:00:00Z',
  blocks: [
    block('node', 'Trip plan', MANY),
    ...MANY.map((id, at) =>
      at === 0 ? block(id, 'See [[id:row-1199][the last]] and [[id:elsewhere][a secret]]', UNDER) : block(id, `Row ${at}`, [], at === 1199 ? ['stay'] : []),
    ),
    ...UNDER.map((id) => block(id, id)),
  ],
}
const shelf = shelve({ is: 'release', release })
const at = (place: string, from: Shelf = shelf) => {
  const fragment = parseLinkFragment(`${PART}${place}`)
  if (fragment === null) throw new Error('the link has no part')
  const { title, body, rules } = nodeView(from, fragment, ABOUT, LINK)
  const written = String(body)
  return { title, rules, written, links: [...written.matchAll(/<a class="inline-link[^"]*" href="([^"]+)">([^<]+)/g)].map(([, to, says]) => [to, says]) }
}

describe('the page of a private link', () => {
  it('shows the node’s first rows, and links to the rest, to its own nodes and to nothing else', () => {
    const { title, links, written, rules } = at('')
    expect(title).toBe('Trip plan')
    expect(links).toEqual([
      [`#${PART}/row-1199`, 'the last'],
      [`#${PART}/node/995`, 'Show the next rows'],
    ])
    expect(written).toContain('a secret')
    expect(written).toContain('Shared by <bdi>Ana Lima</bdi> (@ana@aleph.example) with a private link. Released on 12 December 2026.')
    // The link takes the colour of the node it leads to, as a published page's does.
    expect(rules).toHaveLength(1)
    expect(written).toContain('class="inline-link tag-tinted tint-green"')
  })

  it('goes on from a row, and back to the start, whose address is the link itself', () => {
    const { links, written } = at('/node/995')
    expect(links).toEqual([[`#${PART}`, 'Show the first rows']])
    expect(written).toContain('Row 995<')
    expect(written).not.toContain('Row 994<')
  })

  it('opens a node under it, and starts again at a place that isn’t there', () => {
    expect(at('/row-1199').title).toBe('Row 1199')
    for (const lost of ['/elsewhere', '/elsewhere/12', '/%E0%A4%A', '/', '/node/9/9', '/row-1/x']) expect(at(lost).title, lost).toBe('Trip plan')
  })

  it('opens in Aleph with the whole link, and no place in it', () => {
    expect(at('/row-1199').written).toContain(`href="${alephLinkTo(LINK)}"`)
    expect(new URL(alephLinkTo(LINK)).searchParams.get('to')).toBe(LINK)
  })

  it('says when a live node was copied and by whose Aleph, in the reader’s own time', () => {
    const reading = { v: 1 as const, made_at: '2026-12-12T10:05:00Z', blocks: release.blocks }
    const { written, title } = at('', shelve({ is: 'reading', reading }))
    expect(title).toBe('Trip plan')
    expect(written).toMatch(
      /with a private link, to read and to edit\. This is the node as it was at \d\d:05 on 1[123] December 2026\. To edit it, open it in Aleph\./,
    )
    const made = new Date(2027, 0, 2, 14, 5)
    const from = (name: string | null, now: Date) => String(asItWas('@ana@aleph.example', made.toISOString(), name, now))
    expect(from('Bea <b>', new Date(2027, 0, 2, 23, 0))).toContain('as it was at 14:05, from <bdi>Bea &lt;b&gt;</bdi>’s Aleph. To edit')
    expect(from(null, new Date(2027, 0, 3, 0, 1))).toContain('as it was at 14:05 on 2 January 2027. To edit')
  })

  it('offers Aleph where Aleph can help', () => {
    const offers = (is: 'named' | 'edit' | 'unsupported' | 'reset' | 'older' | 'refused' | 'unreachable') =>
      String(stateView({ is }, ABOUT, LINK).body).includes('Open in Aleph')
    expect((['named', 'edit', 'unsupported'] as const).every(offers)).toBe(true)
    expect((['reset', 'older', 'refused', 'unreachable'] as const).some(offers)).toBe(false)
    expect(String(stateView({ is: 'taken-down', at: '2026-12-20T10:00:00Z' }, ABOUT, LINK).body)).toContain('took it down on 20 December 2026')
  })
})
