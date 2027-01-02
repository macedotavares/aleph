import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import type { PublishedView } from '@aleph/shared'
import { publishedCalls } from '../../hooks/usePublished.js'
import { SETTINGS_WORDS } from '../../lib/published-words.js'
import { PublishingGroups } from './PublishingGroups.js'

// What Settings › Identity shows of publishing (backlog #2347): the display
// name wherever the published layer answers, since sharing uses it too, and the
// "Publishing" and "Published nodes" groups only where publishing is offered.
// Invented values only.

vi.mock('../../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ jumpToBlock: () => Promise.resolve() }) }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function groups(publishing: boolean, published: number): Promise<void> {
  const view: PublishedView = { on: true, defaultInstance: 'instance.test', accounts: [], name: 'Ana Lima', changed: [], left: 0, progress: null, operates: [] }
  const entries = Array.from({ length: published }, () => ({
    root: 'af000000-0000-4000-a000-000000000001',
    title: 'Reading list',
    domain: 'instance.test',
    state: 'in-step',
  }))
  vi.stubGlobal('aleph', {
    publishing,
    publishedState: () => Promise.resolve(view),
    publishedList: () => Promise.resolve({ entries, total: entries.length }),
    onPublishedChanged: () => () => {},
  })
  await act(() => publishedCalls.state())
  render(<PublishingGroups onClose={() => {}} />)
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
}

describe('PublishingGroups', () => {
  it.each([0, 1])('keeps the display name and leaves out publishing’s groups where it isn’t offered, with %i published', async (published) => {
    await groups(false, published)
    expect(screen.getByRole('textbox', { name: SETTINGS_WORDS.nameTitle })).toBeTruthy()
    expect(document.body.textContent).not.toContain(SETTINGS_WORDS.empty)
    expect(screen.queryByText(SETTINGS_WORDS.list)).toBeNull()
  })

  it('says how to start, and lists what is published, where publishing is offered', async () => {
    await groups(true, 0)
    expect(document.body.textContent).toContain(SETTINGS_WORDS.empty)
    cleanup()
    await groups(true, 1)
    expect(screen.getByText(SETTINGS_WORDS.list)).toBeTruthy()
  })
})
