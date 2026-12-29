// The menu of a row that is someone's node (docs/plans/network-2-links.md,
// section 8) offers two things of the link behind it, Open on the web and
// Check for changes. A pill that mentions the node offers the link's own.

import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { referenceAddress, remoteRowId } from '@aleph/shared'
import { MENU } from '../lib/remote-words.js'
import type { RemoteLink } from './useRemoteLink.js'
import { useWebLinkMenu } from './useWebLinkMenu.js'

const { openUrl, check } = vi.hoisted(() => ({ openUrl: vi.fn(() => Promise.resolve()), check: vi.fn() }))
const reference = { domain: 'instance.test', author: 'a'.repeat(64), id: '019b0000-0000-7000-8000-000000000001' }
const URL = referenceAddress(reference)

vi.mock('../lib/ipc.js', () => ({ openUrl, keptPagesOf: () => Promise.resolve([]) }))
vi.mock('../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ jumpToBlock: vi.fn() }) }))
vi.mock('./useReadAsNode.js', () => ({ useReadAsNode: () => vi.fn(), useReadsAsNode: () => false }))
vi.mock('./useRemoveLink.js', () => ({ useRemoveLink: () => vi.fn(), removableLink: (pill: HTMLElement | null) => pill !== null }))
vi.mock('./useRemoteLink.js', () => ({
  useRemoteLink: (): RemoteLink => ({ reference, rowId: remoteRowId(reference), newName: null, check, updateName: () => Promise.resolve() }),
}))

beforeEach(() => {
  vi.clearAllMocks()
})

/** The link's entries in the menu opened on a row that draws `row`. */
async function menuOn(row: HTMLElement) {
  const view = renderHook(() => useWebLinkMenu({ divRef: { current: row }, blockId: 'row', soleLink: URL, keepLink: vi.fn(), editLink: vi.fn() }))
  await act(async () => {
    view.result.current.readLink(row, () => {})
    await Promise.resolve()
  })
  return view.result.current.linkItems
}

describe('the link’s entries in a row’s menu', () => {
  it('are Open on the web and Check for changes on a row that is the node', async () => {
    const items = await menuOn(document.createElement('div'))
    expect(items.map((item) => item.label)).toEqual([MENU.openNode, MENU.check])
    items[0]?.onSelect()
    expect(openUrl).toHaveBeenCalledExactlyOnceWith(URL)
    items[1]?.onSelect()
    expect(check).toHaveBeenCalledOnce()
  })

  it('are the link’s own on a pill that mentions it', async () => {
    const row = document.createElement('div')
    const pill = document.createElement('span')
    pill.className = 'web-link'
    pill.dataset['href'] = URL
    row.append(pill)
    expect((await menuOn(row)).map((item) => item.label)).toEqual([MENU.open, MENU.copy, MENU.check, MENU.remove])
  })
})
