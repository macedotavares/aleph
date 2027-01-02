import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { PublishedEntry, PublishedView } from '@aleph/shared'
import { publishedCalls } from '../../hooks/usePublished.js'
import { onPublishOpen, type PublishOpen } from '../../lib/publish-open.js'
import { SETTINGS_WORDS } from '../../lib/published-words.js'
import { PublishingGroups } from './PublishingGroups.js'

// What Settings › Identity shows of sharing with everyone: the display name,
// how to start, and the public nodes, each with the way to its Share window or,
// for one no longer in the notes, to the question that takes it down. Invented
// values only.

vi.mock('../../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ jumpToBlock: () => Promise.resolve() }) }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const ROOT = 'af000000-0000-4000-a000-000000000001'

async function groups(states: Array<PublishedEntry['state']>): Promise<void> {
  const view: PublishedView = {
    on: true,
    defaultInstance: 'instance.test',
    accounts: [],
    name: 'Ana Lima',
    changed: [],
    takenDown: [],
    left: 0,
    progress: null,
    operates: [],
  }
  const entries = states.map((state) => ({ root: ROOT, title: 'Reading list', domain: 'instance.test', state }))
  vi.stubGlobal('aleph', {
    publishedState: () => Promise.resolve(view),
    publishedList: () => Promise.resolve({ entries, total: entries.length }),
    onPublishedChanged: () => () => {},
    onSharingChanged: () => () => {},
  })
  await act(() => publishedCalls.state())
  render(<PublishingGroups onClose={() => {}} />)
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
}

describe('PublishingGroups', () => {
  it('shows the display name, and says how to start while nothing is public', async () => {
    await groups([])
    expect(screen.getByRole('textbox', { name: SETTINGS_WORDS.nameTitle })).toBeTruthy()
    expect(document.body.textContent).toContain('Nothing is public yet. Choose Share… on any node’s menu, then Everyone can view.')
  })

  it.each([
    ['in-step', 'Share…', 'share'],
    ['changed', 'Share…', 'share'],
    ['in-trash', 'Stop sharing…', 'take-down'],
    ['gone', 'Stop sharing…', 'take-down'],
    ['unmarked', 'Stop sharing…', 'take-down'],
  ] as const)('a node that is %s has %s', async (state, name, at) => {
    await groups([state])
    const heard: PublishOpen[] = []
    const stop = onPublishOpen((open) => heard.push(open))
    fireEvent.click(screen.getByRole('button', { name }))
    stop()
    expect(heard).toEqual([{ blockId: ROOT, at, domain: 'instance.test' }])
  })
})
