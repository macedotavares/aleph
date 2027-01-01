// The Publish window's two ways to send changes (docs/plans/network-2-links.md,
// 2a, step 3), over a stand-in for the publishing service. Every name and
// address here is invented.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { PublishedView, PublishingResult, PublishPlan } from '@aleph/shared'
import { currentToast } from '../lib/toast.js'
import { PublishDialog } from './PublishDialog.js'

type Sent = PublishingResult<{ address: string; sent: number; removed: number }>

const ADDRESS = 'https://instance.test/@ana/list'
const PLAN: PublishPlan = {
  root: 'list',
  title: 'Reading list',
  state: 'changed',
  account: null,
  address: ADDRESS,
  nodes: 40,
  fresh: 0,
  changed: 2,
  gone: 0,
  mentions: { count: 0, labels: [] },
  files: { count: 0, labels: [] },
  apart: { count: 0, labels: [] },
  within: null,
  publishedAt: null,
  reachable: true,
}
const calls = vi.hoisted(() => ({ plan: vi.fn(), send: vi.fn(), look: vi.fn(), cancel: vi.fn(), openInBrowser: vi.fn() }))
vi.mock('../hooks/usePublished.js', () => ({
  publishedCalls: calls,
  usePublishedView: (): PublishedView => ({ on: true, defaultInstance: 'instance.test', accounts: [], name: 'Ana Lima', changed: [], left: 0, progress: null }),
}))
vi.mock('../hooks/useBlock.js', () => ({ useBlock: () => ({ block: null }) }))

const button = (name: string) => screen.getByRole('button', { name })
const press = async (name: string) => {
  await act(async () => {
    fireEvent.click(button(name))
    await Promise.resolve()
  })
}
const closed = vi.fn()
async function show(plan: Partial<PublishPlan>, ...answers: Sent[]): Promise<void> {
  calls.plan.mockResolvedValue({ ok: true, value: { ...PLAN, ...plan } })
  for (const answer of answers) calls.send.mockResolvedValueOnce(answer)
  await act(async () => {
    render(<PublishDialog blockId="list" onNeedsSetup={vi.fn()} onUnpublish={vi.fn()} onClose={closed} />)
    await Promise.resolve()
  })
}
const SENT: Sent = { ok: true, value: { address: ADDRESS, sent: 2, removed: 0 } }
const AWAY: Sent = { ok: false, reason: 'unreachable', domain: 'instance.test' }

beforeEach(() => {
  vi.resetAllMocks()
})
afterEach(cleanup)

describe('Publish quietly', () => {
  it('stands beside Publish changes, with what it leaves out, and Publish changes still announces them', async () => {
    await show({}, SENT)
    expect(screen.getByText('Publish quietly and the people who follow you won’t be told.')).toBeTruthy()
    expect(button('Publish quietly').nextElementSibling).toBe(button('Publish changes'))
    await press('Publish changes')
    expect(calls.send.mock.calls).toEqual([['list', false]])
    expect(currentToast()?.text).toBe('Published your changes to “Reading list”')
  })

  it('sends the changes quietly, and the toast says so', async () => {
    await show({}, SENT)
    await press('Publish quietly')
    expect(calls.send.mock.calls).toEqual([['list', true]])
    expect(closed).toHaveBeenCalledTimes(1)
    expect(currentToast()?.text).toBe('Quietly published your changes to “Reading list”')
  })

  it.each([
    ['Publish quietly', true],
    ['Publish changes', false],
  ])('that fails is tried again as it was asked: %s', async (name, quiet) => {
    await show({}, AWAY, SENT)
    await press(name)
    expect(screen.queryByRole('button', { name: 'Publish quietly' })).toBeNull()
    await press('Try again')
    expect(calls.send.mock.calls).toEqual([
      ['list', quiet],
      ['list', quiet],
    ])
  })

  it.each(['new', 'in-step'] as const)('isn’t offered for a node that is %s', async (state) => {
    await show({ state })
    expect(screen.queryByRole('button', { name: 'Publish quietly' })).toBeNull()
  })
})
