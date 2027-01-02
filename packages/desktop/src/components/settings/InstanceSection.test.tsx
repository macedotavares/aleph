import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { present, type ListedKey, type OperatorAnswer, type OperatorOrder, type PublishedView, type PublishingResult } from '@aleph/shared'
import { publishedCalls } from '../../hooks/usePublished.js'
import { CLAIM, INSTANCE, LISTS } from '../../lib/operator-words.js'
import { ClaimInstanceDialog } from './ClaimInstanceDialog.js'
import { InstanceSection } from './InstanceSection.js'

// Settings › Instance and the claim of one (docs/plans/operator.md), over an
// instance that is a stand-in: each change is one order, the rows show its
// answer, and a refusal says why. Keys and names are invented.

const ANA = 'a1'.repeat(32)
const BEA = 'b2'.repeat(32)
const at = '2027-01-02T10:00:00Z'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
let domains = 0

/** An instance the page reads: `orders` are those it was sent beside the reads, and `refuse` makes it refuse the next. */
function fakeInstance(handles: ListedKey[] = [{ subject: ANA, added_at: at, name: 'ana' }]) {
  const domain = `instance-${++domains}.test`
  const answer: OperatorAnswer = {
    rules: { handles: 'listed', rooms: 'listed', blocks_per_author: 100_000, bytes_per_author: 536_870_912, rooms_per_person: 100 },
    lists: { handles, rooms: [], barred: [] },
  }
  const fake = { domain, answer, orders: [] as OperatorOrder[], claims: [] as unknown[][], refuse: null as 'unreachable' | 'wrong-code' | null }
  const view: PublishedView = {
    on: true,
    defaultInstance: 'instance.test',
    accounts: [],
    name: null,
    changed: [],
    takenDown: [],
    left: 0,
    progress: null,
    operates: [domain],
  }
  vi.stubGlobal('aleph', {
    publishedState: () => Promise.resolve(view),
    onPublishedChanged: () => () => {},
    publishedOperatorClaim: (...args: unknown[]) => {
      fake.claims.push(args)
      return Promise.resolve(fake.refuse === null ? { ok: true, value: { domain } } : { ok: false, reason: fake.refuse, domain })
    },
    publishedOperatorOrder: (_domain: string, order: OperatorOrder): Promise<PublishingResult<OperatorAnswer>> => {
      if (order.do !== 'read') fake.orders.push(order)
      if (fake.refuse !== null) return Promise.resolve({ ok: false, reason: fake.refuse, domain })
      if (order.do === 'set') Object.assign(answer.rules, { [order.rule]: order.value })
      if (order.do === 'list') answer.lists[order.list].push({ subject: order.subject, added_at: at })
      if (order.do === 'unlist') answer.lists[order.list] = answer.lists[order.list].filter((one) => one.subject !== order.subject)
      return Promise.resolve({ ok: true, value: structuredClone(answer) })
    },
  })
  return fake
}

async function show() {
  await act(() => publishedCalls.state())
  render(<InstanceSection />)
  await settle()
}

const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name })

async function type(name: string, value: string) {
  fireEvent.change(field(name), { target: { value } })
  fireEvent.keyDown(field(name), { key: 'Enter' })
  await settle()
}

describe('Settings › Instance', () => {
  it('opens handles to anyone, and hides the list that no longer decides', async () => {
    const fake = fakeInstance()
    await show()
    expect(screen.getByText('@ana')).toBeTruthy()
    fireEvent.click(present(screen.getAllByRole('radio', { name: INSTANCE.handles.open })[0]))
    await settle()
    expect(fake.orders).toEqual([{ do: 'set', rule: 'handles', value: 'open' }])
    expect(screen.getByText(INSTANCE.handlesHelp.open)).toBeTruthy()
  })

  it('adds a key typed in fours, refuses what is no key or is there already, and takes one off', async () => {
    const fake = fakeInstance()
    await show()
    await type(LISTS.handles.add, 'bea')
    expect(screen.getByRole('alert').textContent).toBe(INSTANCE.keyRule)
    await type(LISTS.handles.add, ANA)
    expect(screen.getByRole('alert').textContent).toBe(INSTANCE.alreadyListed)
    await type(LISTS.handles.add, ` ${(BEA.match(/.{4}/g) ?? []).join(' ').toUpperCase()} `)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(field(LISTS.handles.add).value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Take b2b2 b2b2 b2b2 b2b2 off the list' }))
    await settle()
    expect(fake.orders).toEqual([
      { do: 'list', list: 'handles', subject: BEA },
      { do: 'unlist', list: 'handles', subject: BEA },
    ])
  })

  it('shows a long list a page at a time', async () => {
    fakeInstance(Array.from({ length: 120 }, (_, n) => ({ subject: n.toString(16).padStart(64, '0'), added_at: at, name: `reader-${n}` })))
    await show()
    const rows = () => screen.getAllByText(/^@reader-/).length
    expect(rows()).toBe(50)
    expect(screen.getByText('@reader-119')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: INSTANCE.more }))
    expect(rows()).toBe(100)
  })

  it('saves a limit when its field is left, storage in MB, and keeps a refused number in the field', async () => {
    const fake = fakeInstance()
    await show()
    expect(field(INSTANCE.storage).value).toBe('512')
    fireEvent.change(field(INSTANCE.storage), { target: { value: '1,024' } })
    fireEvent.blur(field(INSTANCE.storage))
    await settle()
    expect(fake.orders).toEqual([{ do: 'set', rule: 'bytes_per_author', value: 1024 * 1024 * 1024 }])
    expect(field(INSTANCE.storage).value).toBe('1024')
    for (const refused of ['none', '0', '1.5', '-4']) {
      fireEvent.change(field(INSTANCE.blocks), { target: { value: refused } })
      fireEvent.blur(field(INSTANCE.blocks))
      await settle()
      expect(screen.getByRole('alert').textContent).toBe(INSTANCE.countRule)
      expect(field(INSTANCE.blocks).value).toBe(refused)
    }
    fireEvent.change(field(INSTANCE.blocks), { target: { value: '100000' } })
    fireEvent.blur(field(INSTANCE.blocks))
    await settle()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(fake.orders).toHaveLength(1)
  })

  it('keeps its rows while the instance is away, says so, and reads again when asked', async () => {
    const fake = fakeInstance()
    await show()
    cleanup()
    fake.refuse = 'unreachable'
    await show()
    expect(screen.getByText('@ana')).toBeTruthy()
    expect(document.body.textContent).toContain(fake.domain)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Take @ana off the list' }).disabled).toBe(true)
    fake.refuse = null
    fireEvent.click(screen.getByRole('button', { name: INSTANCE.tryAgain }))
    await settle()
    expect(screen.queryByRole('button', { name: INSTANCE.tryAgain })).toBeNull()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Take @ana off the list' }).disabled).toBe(false)
  })
})

describe('claiming an instance', () => {
  it('sends the code without its spaces, says why it was refused, and closes once it is claimed', async () => {
    const fake = fakeInstance()
    const close = vi.fn()
    render(<ClaimInstanceDialog onClose={close} />)
    fireEvent.change(field(CLAIM.address), { target: { value: 'example.org' } })
    await type(CLAIM.code, 'not a code')
    expect(screen.getByRole('alert').textContent).toBe(CLAIM.codeRule)
    expect(fake.claims).toEqual([])
    fake.refuse = 'wrong-code'
    await type(CLAIM.code, `${'AB'.repeat(8)} ${'ab'.repeat(8)}`)
    expect(screen.getByRole('alert').textContent).toContain('copy the latest from the log')
    expect(close).not.toHaveBeenCalled()
    fake.refuse = null
    fireEvent.click(screen.getByRole('button', { name: CLAIM.confirm }))
    await settle()
    expect(close).toHaveBeenCalledOnce()
    expect(fake.claims.at(-1)).toEqual(['example.org', 'ab'.repeat(16)])
  })
})
