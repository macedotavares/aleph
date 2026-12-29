// The page a block opens (docs/plans/network-2-links.md, section 8): a row that is someone's public node opens the node.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { referenceAddress, remoteRowId, type RemoteReference, type RemoteView } from '@aleph/shared'

const WALKS: RemoteReference = { domain: 'garden.example', author: 'a'.repeat(64), id: '019b0000-0000-7000-8000-000000000001' }
const LINK = `[[${referenceAddress(WALKS)}][Walks to take]]`

const rows = new Map<string, { content: string; kind?: string; under?: number }>()
let view: RemoteView
let scope: string | null
vi.mock('./local-data-service.js', () => ({
  localDataService: {
    getBlock: (id: string) => {
      const row = rows.get(id)
      return row === undefined ? Promise.reject(new Error('gone')) : Promise.resolve({ id, kind: null, ...row })
    },
    getChildren: (id: string) => Promise.resolve(Array.from({ length: rows.get(id)?.under ?? 0 })),
  },
}))
vi.mock('./published-data-service.js', () => ({ publishedDataService: { remoteView: () => view } }))
vi.mock('../lib/history-scope.js', () => ({ historyScope: () => scope }))

const { pageOf } = await import('./public-node-page.js')

beforeEach(() => {
  rows.clear()
  view = { on: true, instances: { 'garden.example': true } }
  scope = null
})

describe('the page a block opens', () => {
  it('is the public node’s where the row is a link to it and nothing else, with nothing under it', async () => {
    rows.set('alone', { content: LINK })
    rows.set('beside', { content: `${LINK} on Sunday` })
    rows.set('above', { content: LINK, under: 2 })
    rows.set('search', { content: LINK, kind: 'search' })
    rows.set('own', { content: 'Garden jobs' })
    expect(await Promise.all(['alone', 'beside', 'above', 'search', 'own'].map(pageOf))).toEqual([remoteRowId(WALKS), 'beside', 'above', 'search', 'own'])
  })

  it('is the row’s own while its instance has no yes, with reading off, in a past version and for a block that is gone', async () => {
    rows.set('alone', { content: LINK })
    view = { on: true, instances: {} }
    expect(await pageOf('alone')).toBe('alone')
    view = { on: false, instances: { 'garden.example': true } }
    expect(await pageOf('alone')).toBe('alone')
    view = { on: true, instances: { 'garden.example': true } }
    scope = 'v1'
    expect(await pageOf('alone')).toBe('alone')
    scope = null
    expect(await pageOf('gone')).toBe('gone')
  })
})
