import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import type { PublishedView } from '@aleph/shared'
import { refreshPublished } from '../../services/published-data-service.js'
import { onPublishOpen, type PublishOpen } from '../../lib/publish-open.js'
import { MARK } from '../../lib/published-words.js'
import { PublishedMark, usePublishedPresence, type MarkFact } from './PublishedMark.js'
import { TakenDownWords } from './TakenDownWords.js'

// The published mark (docs/plans/n4-publish.md, 4.12 and step 13): how a row
// holds it as its node's fact comes and goes, which fade each change plays,
// its two looks and what a press opens. The pixels, the motion's frames and
// the alignment are `e2e/publish-mark.spec.ts`'s. Invented values only.

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const NODE = 'ae000000-0000-4000-a000-000000000001'
const DOMAIN = 'instance.test'

/** The hook on a row whose fact starts as `first`; `to` moves it. */
function rowWith(first: MarkFact) {
  const hook = renderHook(({ fact }: { fact: MarkFact }) => usePublishedPresence(fact), { initialProps: { fact: first } })
  return {
    now: () => hook.result.current,
    to: (fact: MarkFact) => {
      hook.rerender({ fact })
    },
  }
}

describe('usePublishedPresence', () => {
  beforeEach(() => {
    vi.stubGlobal('aleph', { identity: true })
  })

  it('shows no mark where sharing isn’t offered, whatever the row’s fact', () => {
    vi.stubGlobal('aleph', {})
    expect(rowWith(DOMAIN).now()).toBeNull()
  })

  it('shows the mark at rest on a row that mounts with it, and nothing on a row whose node is not published', () => {
    expect(rowWith(DOMAIN).now()).toMatchObject({ domain: DOMAIN, phase: 'rest' })
    expect(rowWith(undefined).now()).toBeNull()
  })

  it('makes a mark that comes on a row already shown arrive, and one that goes leave until its fade ends', () => {
    const row = rowWith(undefined)
    row.to(DOMAIN)
    expect(row.now()).toMatchObject({ domain: DOMAIN, phase: 'arrive' })
    row.to(undefined)
    // Leaving, it keeps the instance it had, so its look and its label stay.
    expect(row.now()).toMatchObject({ domain: DOMAIN, phase: 'leave' })
    act(() => {
      row.now()?.onLeft()
    })
    expect(row.now()).toBeNull()
  })

  it('arrives again when the node is published again during the leaving fade', () => {
    const row = rowWith(DOMAIN)
    row.to(undefined)
    expect(row.now()?.phase).toBe('leave')
    row.to(DOMAIN)
    expect(row.now()).toMatchObject({ domain: DOMAIN, phase: 'arrive' })
    // A fade that ended after the node came back takes nothing away.
    act(() => {
      row.now()?.onLeft()
    })
    expect(row.now()?.phase).toBe('arrive')
  })

  it('waits for a row’s own read, and what the first read brings stands at once', () => {
    const published = rowWith(null)
    expect(published.now()).toBeNull()
    published.to(DOMAIN)
    expect(published.now()).toMatchObject({ domain: DOMAIN, phase: 'rest' })
    const plain = rowWith(null)
    plain.to(undefined)
    expect(plain.now()).toBeNull()
    plain.to(DOMAIN)
    expect(plain.now()?.phase).toBe('arrive')
  })

  it('keeps the mark as it is while a read of the node is on its way again', () => {
    const row = rowWith(DOMAIN)
    row.to(null)
    expect(row.now()).toMatchObject({ domain: DOMAIN, phase: 'rest' })
    row.to(DOMAIN)
    expect(row.now()?.phase).toBe('rest')
  })
})

/**
 * A CSS animation's end on `el`, under both names a browser gives it. jsdom
 * has no `AnimationEvent`, so React listens for the prefixed name there, and
 * for the plain one in Chromium.
 */
function animationEnds(el: Element): void {
  fireEvent.animationEnd(el)
  fireEvent(el, new Event('webkitAnimationEnd', { bubbles: true }))
}

/** The publishing view the main process answers, with the nodes changed since they were published. */
async function viewWith(changed: string[], takenDown: string[] = []): Promise<void> {
  const view: PublishedView = { on: true, defaultInstance: DOMAIN, accounts: [], name: null, changed, takenDown, left: 0, progress: null, operates: [] }
  vi.stubGlobal('aleph', { publishedState: () => Promise.resolve(view), onPublishedChanged: () => () => {}, onSharingChanged: () => () => {} })
  await act(() => refreshPublished())
}

describe('PublishedMark', () => {
  it('crossed out, says who took the node down, and still opens its Share window', async () => {
    await viewWith([], [NODE])
    const heard: PublishOpen[] = []
    const stop = onPublishOpen((open) => heard.push(open))
    render(<PublishedMark blockId={NODE} domain={DOMAIN} phase="rest" onLeft={() => {}} />)
    const mark = screen.getByRole('button', { name: `Taken down by ${DOMAIN}. Nobody can open it there.` })
    expect(mark.className).toContain('is-down')
    fireEvent.click(mark)
    stop()
    expect(heard).toEqual([{ blockId: NODE, at: 'share', domain: DOMAIN }])
  })

  it('says everyone can view the node, in step, and a press opens its Share window with its instance', async () => {
    await viewWith([])
    const heard: PublishOpen[] = []
    const stop = onPublishOpen((open) => heard.push(open))
    render(<PublishedMark blockId={NODE} domain={DOMAIN} phase="rest" onLeft={() => {}} />)
    const mark = screen.getByRole('button', { name: MARK.inStep })
    expect(mark.getAttribute('title')).toBe(MARK.inStep)
    expect(mark.className).toBe('btn btn--ghost btn--small btn--icon published-mark')
    fireEvent.click(mark)
    stop()
    expect(heard).toEqual([{ blockId: NODE, at: 'share', domain: DOMAIN }])
  })

  it('says the notes changed since, in the accent’s filled globe', async () => {
    await viewWith([NODE])
    const { container } = render(<PublishedMark blockId={NODE} domain={DOMAIN} phase="rest" onLeft={() => {}} />)
    const mark = screen.getByRole('button', { name: MARK.changed })
    expect(mark.classList.contains('is-changed')).toBe(true)
    // The filled drawing differs from the outline's.
    const filled = container.querySelector('path')?.getAttribute('d')
    cleanup()
    await viewWith([])
    const plain = render(<PublishedMark blockId={NODE} domain={DOMAIN} phase="rest" onLeft={() => {}} />)
    expect(plain.container.querySelector('path')?.getAttribute('d')).not.toBe(filled)
  })

  it('plays the fade of its phase, and a leaving mark takes no press and ends with its fade', async () => {
    await viewWith([])
    const left = vi.fn()
    const heard: PublishOpen[] = []
    const stop = onPublishOpen((open) => heard.push(open))
    const { rerender } = render(<PublishedMark blockId={NODE} domain={DOMAIN} phase="arrive" onLeft={left} />)
    expect(screen.getByRole('button').classList.contains('is-arriving')).toBe(true)
    animationEnds(screen.getByRole('button'))
    expect(left).not.toHaveBeenCalled()
    rerender(<PublishedMark blockId={NODE} domain={DOMAIN} phase="leave" onLeft={left} />)
    const mark = screen.getByRole('button')
    expect(mark.classList.contains('is-leaving')).toBe(true)
    expect(mark.tabIndex).toBe(-1)
    fireEvent.click(mark)
    expect(heard).toEqual([])
    animationEnds(mark)
    stop()
    expect(left).toHaveBeenCalled()
  })
})

describe('Taken down… after a row’s text', () => {
  it('stands only while the operator has the node down, never for readers who are behind (#2231), and a press opens the Share window', async () => {
    await viewWith([])
    const { container } = render(<TakenDownWords blockId={NODE} domain={DOMAIN} />)
    expect(container.textContent).toBe('')
    await viewWith([NODE])
    expect(container.textContent).toBe('')
    await viewWith([], [NODE])
    const heard: PublishOpen[] = []
    const stop = onPublishOpen((open) => heard.push(open))
    fireEvent.click(screen.getByRole('button', { name: 'Taken down…' }))
    stop()
    expect(heard).toEqual([{ blockId: NODE, at: 'share', domain: DOMAIN }])
    await viewWith([])
    expect(container.textContent).toBe('')
  })
})
