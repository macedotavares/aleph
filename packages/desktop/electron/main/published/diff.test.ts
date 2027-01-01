// The comparison of section 4.5's table (docs/plans/n4-publish.md, step 8),
// row by row, on bodies made as the app makes them and receipts made from
// them as an instance's list gives them. Every key and text is invented.

import { describe, expect, it } from 'vitest'
import { fingerprintOf, publishedBlock, stampOf } from '@aleph/identity'
import type { PublishedBlock } from '@aleph/shared'
import { compare, stampedAt } from './diff.js'
import type { Receipt } from './store.js'

const ANA = 'a1'.repeat(32)
const DESK = 'd1'.repeat(32)
const LAPTOP = 'd2'.repeat(32)
const MADE = Date.UTC(2026, 11, 20, 10)
const EARLIER = Date.UTC(2026, 11, 22, 9)
const NOW = Date.UTC(2026, 11, 25, 9)

const body = (id: string, content: string, at = NOW): PublishedBlock =>
  publishedBlock({ id, author: ANA, content, createdAt: MADE, updatedAt: MADE, publishedAt: at })

/** What the instance lists for `stored`, the body as it was signed at `EARLIER` by `device`. */
function receiptOf(stored: PublishedBlock, device = DESK, withheld = false): Receipt {
  const asSigned = stampedAt(stored, stampOf(EARLIER))
  return {
    id: stored.id,
    fingerprint: fingerprintOf(asSigned),
    publishedAt: asSigned.published_at,
    updatedAt: asSigned.updated_at,
    device,
    withheld,
    takenDown: null,
  }
}

const receipts = (...list: Receipt[]): Map<string, Receipt> => new Map(list.map((r) => [r.id, r]))
const nobody = (): boolean => false

describe('compare', () => {
  it('sends a body the instance doesn’t hold, as fresh', () => {
    const out = compare([body('n1', 'The Salt Road')], receipts(), [], nobody, nobody)

    expect(out.send.map((b) => b.id)).toEqual(['n1'])
    expect(out.counts).toEqual({ fresh: 1, changed: 0, resign: 0, same: 0, gone: 0 })
  })

  it('sends nothing for a body whose fingerprint, built with the receipt’s time, is the receipt’s', () => {
    const held = body('n1', 'The Salt Road')

    const out = compare([held], receipts(receiptOf(held)), ['n1'], nobody, nobody)

    expect(out.send).toEqual([])
    expect(out.resign).toEqual([])
    expect(out.counts.same).toBe(1)
  })

  it('takes a body that differs from its receipt only in its edited time as the same, and sends it again with the held times', () => {
    const held = body('n1', 'The Salt Road')
    const touched = publishedBlock({ id: 'n1', author: ANA, content: 'The Salt Road', createdAt: MADE, updatedAt: NOW, publishedAt: NOW })

    expect(compare([touched], receipts(receiptOf(held)), ['n1'], nobody, nobody).counts).toMatchObject({ same: 1, changed: 0 })
    expect(compare([touched], receipts(receiptOf(held, LAPTOP)), ['n1'], nobody, (device) => device === LAPTOP).resign).toEqual([
      stampedAt(held, stampOf(EARLIER)),
    ])
  })

  it('sends a body that differs as changed, with the time it was read at', () => {
    const out = compare([body('n1', 'The Salt Road, read twice')], receipts(receiptOf(body('n1', 'The Salt Road'))), ['n1'], nobody, nobody)

    expect(out.send).toEqual([body('n1', 'The Salt Road, read twice')])
    expect(out.counts).toMatchObject({ fresh: 0, changed: 1 })
  })

  it('sends again with the receipt’s time a body a removed computer signed, and one the instance withholds', () => {
    const fromLaptop = body('n1', 'The Salt Road')
    const withheld = body('n2', 'Winter Orchard')

    const out = compare(
      [fromLaptop, withheld],
      receipts(receiptOf(fromLaptop, LAPTOP), receiptOf(withheld, DESK, true)),
      [],
      nobody,
      (device) => device === LAPTOP,
    )

    expect(out.resign).toEqual([stampedAt(fromLaptop, stampOf(EARLIER)), stampedAt(withheld, stampOf(EARLIER))])
    expect(out.send).toEqual([])
    expect(out.counts).toMatchObject({ resign: 2, same: 0 })
  })

  it('unpublishes a member the node no longer reaches, unless another published node holds it or the instance no longer lists it', () => {
    const node = body('list', 'Reading list')
    const left = body('n1', 'The Salt Road')
    const shared = body('n2', 'Winter Orchard')

    const out = compare([node], receipts(receiptOf(node), receiptOf(left), receiptOf(shared)), ['list', 'n1', 'n2', 'n3'], (id) => id === 'n2', nobody)

    expect(out.gone).toEqual(['n1'])
    expect(out.counts).toMatchObject({ same: 1, gone: 1 })
  })
})
