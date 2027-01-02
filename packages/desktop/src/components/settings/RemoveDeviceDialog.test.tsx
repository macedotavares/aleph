import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { PublishedView, PublishingResult, ResignOutcome, ResignPlan } from '@aleph/shared'
import { BEA_LAPTOP, READY_VIEW, installIdentityBridge } from '../../../test-support/identity-bridge.js'
import { RemoveDeviceDialog } from './RemoveDeviceDialog.js'

// The Remove dialog's states (docs/plans/n4-publish.md, 4.12), one test a
// state, on a fake bridge: N1's dialog where publishing is off or the plan
// finds no account, the plan's lines and choices under N1's words, an instance
// that doesn't answer, the wait while it signs, and a refusal. Invented values only.

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const N1_WORDS = 'It can no longer share as you, and what it signs is refused. To bring it back later, approve it again.'
const VIEW: PublishedView = {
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
const PLAN: ResignPlan = {
  device: BEA_LAPTOP.device,
  signed: 25,
  matching: 22,
  changed: { count: 3, titles: ['Budget', 'Trip', 'Notes'] },
  elsewhere: 2,
  card: true,
  unreachable: [],
}
const DONE: PublishingResult<ResignOutcome> = { ok: true, value: { resigned: 22, published: 3, unpublished: 0, left: 2 } }

/** The fake bridge, with publishing `on` or off, the plan it answers and what signing again answers. */
function bridge(on: boolean, plan: PublishingResult<ResignPlan>, resign: Promise<PublishingResult<ResignOutcome>> = Promise.resolve(DONE)) {
  installIdentityBridge(READY_VIEW)
  const calls: unknown[][] = []
  Object.assign(window.aleph, {
    publishedState: () => Promise.resolve({ ...VIEW, on }),
    onPublishedChanged: () => () => {},
    publishedResignPlan: (device: string) => {
      calls.push(['publishedResignPlan', device])
      return Promise.resolve(plan)
    },
    publishedResign: (...args: unknown[]) => {
      calls.push(['publishedResign', ...args])
      return resign
    },
  })
  return calls
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))

function open() {
  const onRemove = vi.fn()
  const onClose = vi.fn()
  render(<RemoveDeviceDialog device={BEA_LAPTOP} onRemove={onRemove} onClose={onClose} />)
  const dialog = screen.getByRole('alertdialog')
  const body = () => dialog.querySelector('.confirm-body')?.textContent ?? ''
  const button = (name: string) => within(dialog).getByRole('button', { name })
  return { onRemove, onClose, dialog, body, button }
}

describe('RemoveDeviceDialog', () => {
  it('where publishing is off, is N1’s dialog, and Remove is identity:remove', async () => {
    const calls = bridge(false, { ok: true, value: PLAN })
    const { onRemove, body, button } = open()
    await settle()
    expect(screen.getByRole('alertdialog').textContent).toContain('Remove Bea’s laptop?')
    expect(body()).toBe(N1_WORDS)
    fireEvent.click(button('Remove'))
    expect(onRemove).toHaveBeenCalledTimes(1)
    expect(calls).toEqual([])
  })

  it('where the plan finds no account, is N1’s dialog, and Remove is identity:remove', async () => {
    const calls = bridge(true, { ok: false, reason: 'no-account' })
    const { onRemove, body, button } = open()
    await settle()
    expect(body()).toBe(N1_WORDS)
    fireEvent.click(button('Remove'))
    expect(onRemove).toHaveBeenCalledTimes(1)
    expect(calls).toEqual([['publishedResignPlan', BEA_LAPTOP.device]])
  })

  it('reads the plan, then shows N1’s words above the counts, both choices and the card’s line, and Remove signs again with what was chosen', async () => {
    const calls = bridge(true, { ok: true, value: PLAN })
    const { onRemove, onClose, dialog, body, button } = open()
    await settle()
    expect(body()).toContain(`${N1_WORDS}Bea’s laptop released 25 nodes. 22 match your notes here, so this computer signs them again and they stay public.`)
    const changed = within(dialog).getByRole('radiogroup', { name: '3 have changed since: Budget, Trip and Notes.' })
    expect(within(changed).getByRole('radio', { name: 'Release my version' }).getAttribute('aria-checked')).toBe('true')
    expect(within(changed).getByRole('radio', { name: 'Stop sharing with everyone' }).getAttribute('aria-checked')).toBe('false')
    const elsewhere = within(dialog).getByRole('radiogroup', { name: '2 aren’t in this workspace.' })
    expect(within(elsewhere).getByRole('radio', { name: 'Leave them' }).getAttribute('aria-checked')).toBe('true')
    expect(body()).toContain('Left as they are, they can’t be shown until a computer that holds them releases them again.')
    expect(body()).toContain('Your name is signed again too.')
    fireEvent.click(within(elsewhere).getByRole('radio', { name: 'Stop sharing with everyone' }))
    fireEvent.click(button('Remove'))
    await settle()
    expect(calls).toEqual([
      ['publishedResignPlan', BEA_LAPTOP.device],
      ['publishedResign', BEA_LAPTOP.device, { changed: 'publish-mine', elsewhere: 'unpublish' }, false],
    ])
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onRemove).not.toHaveBeenCalled()
  })

  it('with an instance that doesn’t answer, says what that leaves, and Remove anyway removes it anyway', async () => {
    const calls = bridge(true, {
      ok: true,
      value: { ...PLAN, signed: 0, matching: 0, changed: { count: 0, titles: [] }, elsewhere: 0, card: false, unreachable: ['instance.test'] },
    })
    const { body, button } = open()
    await settle()
    expect(body()).toBe(
      `${N1_WORDS}Can’t reach instance.test, so the nodes Bea’s laptop released can’t be signed again now. If you remove it anyway, they can’t be shown until you release their changes.`,
    )
    fireEvent.click(button('Remove anyway'))
    await settle()
    expect(calls.at(-1)).toEqual(['publishedResign', BEA_LAPTOP.device, { changed: 'publish-mine', elsewhere: 'leave' }, true])
  })

  it('while it signs, counts the nodes over the bar, and neither Remove nor Cancel acts', async () => {
    bridge(true, { ok: true, value: PLAN }, new Promise(() => {}))
    const { onClose, dialog, body, button } = open()
    await settle()
    fireEvent.click(button('Remove'))
    await settle()
    expect(body()).toContain('Signing 22 nodes again…')
    expect(within(dialog).getByRole('progressbar', { name: 'Signing 22 nodes again…' })).toBeTruthy()
    expect(button('Remove').hasAttribute('disabled')).toBe(true)
    expect(button('Cancel').hasAttribute('disabled')).toBe(true)
    fireEvent.keyDown(dialog, { key: 'Escape' })
    fireEvent.click(button('Cancel'))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('a refusal before the removal stays in the dialog as a line, and Remove can be pressed again', async () => {
    bridge(true, { ok: true, value: PLAN }, Promise.resolve({ ok: false, reason: 'busy' }))
    const { onClose, dialog, button } = open()
    await settle()
    fireEvent.click(button('Remove'))
    await settle()
    expect(within(dialog).getByRole('alert').textContent).not.toBe('')
    expect(button('Remove').hasAttribute('disabled')).toBe(false)
    expect(onClose).not.toHaveBeenCalled()
  })
})
