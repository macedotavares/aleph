import { act, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SHARED_TEXT_ONLY, type SharedNodeDetails } from '@aleph/shared'
import { hubLabel, sharedHub, type HubMember, type SharedHub } from '../../../test-support/shared-copies.js'
import { setEditorContent } from '../../lib/editor-dom.js'
import { sharedOf } from '../../lib/decoration.js'
import { toastSharedLock } from '../../lib/shared-lock.js'
import { currentToast, dismissToast } from '../../lib/toast.js'
import { useLinkClickHoist } from '../../hooks/useLinkClickHoist.js'
import { SharedNodesStore, UNSENT_SHOWS_MS } from '../../hooks/useSharedNode.js'
import type { SharedDetailsSource } from '../../lib/shared-ipc.js'
import type { SharedReplica } from '../../hooks/useSharedNode.js'
import { FLAG_SHOWS_MS, SharedBulletMarks, SharedRowMarks } from './SharedMarks.js'

vi.mock('../../hooks/useOpenElsewhere.js', () => ({ useOpenElsewhere: () => () => false }))

// What a row of a node shared with other people shows of them
// (docs/plans/shared-node.md, step 8), one case for each state in the plan's
// table: the members' initials on the node's bullet, another member's caret
// and selection, the "not yet sent" mark, a mention of a node this workspace
// doesn't hold, and a gesture the node refuses. Ana shares a trip plan with
// Bea; Cai and Dia join in some cases. Examples are invented.

const NODE = 'node-trip'
const FERRY = 'row-ferry'
const PACK = 'row-pack'
const CAMPING = '44444444-4444-4444-8444-444444444444'
const DIARY = '55555555-5555-4555-8555-555555555555'
hubLabel(CAMPING, 'Camping list')

const ANA = 'person-ana'
const BEA = 'person-bea'
const CAI = 'person-cai'
const DIA = 'person-dia'
const CARDS: HubMember[] = [
  { person: ANA, name: 'Ana Lima' },
  { person: BEA, name: 'Bea Sousa' },
  { person: CAI, name: 'Cai Rocha' },
  { person: DIA, name: 'Dia Mendes' },
]
const ROWS = [
  { id: FERRY, content: 'Book the ferry' },
  { id: PACK, content: `Pack [[id:${CAMPING}][Camping list]] and [[id:${DIARY}][private node]]` },
]

/** What the main process says of the node, as Ana's Aleph sees it. */
function details(over: Partial<SharedNodeDetails> = {}): SharedNodeDetails {
  return {
    node: NODE,
    relay: 'wss://relay.example',
    online: true,
    opened: true,
    owner: ANA,
    role: 'edit',
    members: [
      { person: ANA, role: 'edit' },
      { person: BEA, role: 'edit' },
    ],
    you: ANA,
    invitations: [],
    ...over,
  }
}

/** A stand-in for the main process's answers about the shared nodes. */
function source(initial: SharedNodeDetails[]) {
  let nodes = initial
  const changed = new Set<() => void>()
  const sent = new Set<(node: string) => void>()
  const src: SharedDetailsSource = {
    nodes: () => Promise.resolve(nodes),
    onChanged: (callback) => {
      changed.add(callback)
      return () => changed.delete(callback)
    },
    onSent: (callback) => {
      sent.add(callback)
      return () => sent.delete(callback)
    },
  }
  return {
    store: new SharedNodesStore(src),
    answer(next: SharedNodeDetails[]) {
      nodes = next
      for (const callback of changed) callback()
    },
    send(node: string) {
      for (const callback of sent) callback(node)
    },
  }
}

/** Waits, a turn at a time, until `done` holds; the first copy loads Loro, which takes a while. */
async function until(done: () => boolean, turns = 300): Promise<void> {
  for (let i = 0; i < turns && !done(); i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })
  expect(done()).toBe(true)
}

/** Bea's window on the hub, with her caret put in `row` from `start` to `end`. */
async function beaAt(hub: SharedHub, row: string, start: number, end: number): Promise<SharedReplica> {
  const { replica } = hub.window({ person: BEA, device: 'device-bea' })
  await until(() => replica.row(row) !== null)
  replica.row(row)?.setCaret(start, end)
  return replica
}

/** A row of Ana's window, as the row primitive draws it, with its marks over its text. */
function anaRow(replica: SharedReplica, store: SharedNodesStore, id: string, content: string) {
  const mount = (node: HTMLDivElement | null) => {
    if (node !== null && !node.hasChildNodes()) setEditorContent(node, content)
  }
  return render(
    <div className="outline-item-row">
      <SharedRowMarks blockId={id} node={NODE} replica={replica} store={store} />
      <div ref={mount} className="block-editor-input" data-block-id={id} contentEditable suppressContentEditableWarning />
    </div>,
  )
}

describe('the marks of a shared node', () => {
  let hub: SharedHub
  beforeEach(() => {
    hub = sharedHub(ROWS, NODE, CARDS)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('none: a workspace that shares nothing marks no row, and asks nothing past its one answer', async () => {
    expect(sharedOf(new Set(), FERRY, [NODE])).toBeUndefined()
    expect(sharedOf(new Set([NODE]), FERRY, ['root', NODE])).toEqual({ node: NODE, root: false })
    expect(sharedOf(new Set([NODE]), NODE, ['root'])).toEqual({ node: NODE, root: true })
    const window = hub.nothingShared()
    const { store } = source([])
    const { container } = render(<SharedBulletMarks node={NODE} replica={window.replica} store={store} />)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(container.innerHTML).toBe('')
    expect(store.sharedIds().size).toBe(0)
    expect(window.asked.load).toBe(0)
  })

  it('one other member: one disc with her initial, and the tooltip names her', async () => {
    const ana = hub.window({ person: ANA, device: 'device-ana' })
    const { store } = source([details()])
    const { container } = render(<SharedBulletMarks node={NODE} replica={ana.replica} store={store} />)
    await until(() => container.querySelector('.shared-disc')?.textContent === 'B')
    expect(container.querySelectorAll('.shared-disc')).toHaveLength(1)
    expect(container.querySelector('.shared-more')).toBeNull()
    expect(container.querySelector('.shared-discs')?.getAttribute('title')).toBe('Shared with Bea Sousa')
    // Bea's colour is the palette's second, by her place in the roster, the owner first.
    expect(container.querySelector<HTMLElement>('.shared-disc')?.style.getPropertyValue('--shared-colour')).toBe('var(--tag-cyan)')
  })

  it('three other members: two discs and then "+1"; the one with the node open at full strength, the others muted', async () => {
    const ana = hub.window({ person: ANA, device: 'device-ana' })
    const members = CARDS.map((card) => ({ person: card.person, role: 'edit' as const }))
    const { store } = source([details({ members })])
    const { container } = render(<SharedBulletMarks node={NODE} replica={ana.replica} store={store} />)
    await until(() => container.querySelectorAll('.shared-disc').length === 2 && container.querySelector('.shared-disc')?.textContent === 'B')
    expect([...container.querySelectorAll('.shared-disc')].map((disc) => disc.textContent)).toEqual(['B', 'C'])
    expect(container.querySelector('.shared-more')?.textContent).toBe('+1')
    expect(container.querySelector('.shared-discs')?.getAttribute('title')).toBe('Shared with Bea Sousa, Cai Rocha and Dia Mendes')
    expect(container.querySelector('.shared-disc[data-here]')).toBeNull()
    // Bea opens the node and puts her caret in it: her disc takes her colour.
    await beaAt(hub, FERRY, 2, 2)
    await until(() => container.querySelector('.shared-disc[data-here]')?.textContent === 'B')
    expect(container.querySelectorAll('.shared-disc[data-here]')).toHaveLength(1)
  })

  it('"not yet sent": hidden, shown once a change has waited 2 s while the relay is out of reach, gone when it answers', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const ana = hub.nothingShared()
    const main = source([details({ online: false })])
    const { container } = render(<SharedBulletMarks node={NODE} replica={ana.replica} store={main.store} />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(container.querySelector('.shared-unsent[data-shown]')).toBeNull()
    act(() => {
      main.send(NODE)
      main.send(NODE)
      main.send(NODE)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(UNSENT_SHOWS_MS - 100)
    })
    expect(container.querySelector('.shared-unsent[data-shown]')).toBeNull()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    expect(container.querySelector('.shared-unsent[data-shown]')?.getAttribute('title')).toBe(
      '3 changes not yet sent. Aleph sends them when it reaches the relay.',
    )
    // The relay answers: the main process sends what waited, and the mark fades out.
    vi.useRealTimers()
    act(() => {
      main.answer([details({ online: true })])
    })
    await until(() => container.querySelector('.shared-unsent[data-shown]') === null)
  })

  it('a change sent while the relay answers waits for nothing', async () => {
    const main = source([details()])
    const { container } = render(<SharedBulletMarks node={NODE} replica={hub.nothingShared().replica} store={main.store} />)
    await until(() => main.store.detailsOf(NODE) !== undefined)
    act(() => {
      main.send(NODE)
    })
    expect(main.store.unsentOf(NODE)).toBeNull()
    expect(container.querySelector('.shared-unsent[data-shown]')).toBeNull()
  })

  it('another member’s caret: a line in her colour, with her name for 2 s after it moves', async () => {
    const ana = hub.window({ person: ANA, device: 'device-ana' })
    const { store } = source([details()])
    const { container } = anaRow(ana.replica, store, FERRY, 'Book the ferry')
    const bea = await beaAt(hub, FERRY, 4, 4)
    await until(() => container.querySelector('.shared-caret') !== null)
    const caret = container.querySelector<HTMLElement>('.shared-caret')
    expect(caret?.style.getPropertyValue('--shared-colour')).toBe('var(--tag-cyan)')
    expect(caret?.querySelector('.shared-flag')?.textContent).toBe('Bea Sousa')
    expect(caret?.hasAttribute('data-flag')).toBe(true)
    await act(async () => {
      await new Promise((r) => setTimeout(r, FLAG_SHOWS_MS + 150))
    })
    expect(container.querySelector('.shared-caret')?.hasAttribute('data-flag')).toBe(false)
    // She moves it: the flag shows again.
    bea.row(FERRY)?.setCaret(9, 9)
    await until(() => container.querySelector('.shared-caret')?.hasAttribute('data-flag') === true)
    // She leaves the row: the line goes.
    bea.row(FERRY)?.clearCaret()
    await until(() => container.querySelector('.shared-caret') === null)
  })

  it('another member’s selection: a tint of her colour behind the text', async () => {
    const highlights = new Map<string, { ranges: Range[] }>()
    vi.stubGlobal('CSS', { ...globalThis.CSS, escape: (s: string) => s, highlights })
    vi.stubGlobal(
      'Highlight',
      class {
        ranges: Range[]
        constructor(...ranges: Range[]) {
          this.ranges = ranges
        }
      },
    )
    try {
      const ana = hub.window({ person: ANA, device: 'device-ana' })
      const { store } = source([details()])
      const { unmount } = anaRow(ana.replica, store, FERRY, 'Book the ferry')
      await beaAt(hub, FERRY, 0, 4)
      await until(() => highlights.get('shared-cyan') !== undefined)
      expect(highlights.get('shared-cyan')?.ranges.map((range) => range.toString())).toEqual(['Book'])
      // The row goes: its tint goes with it.
      unmount()
      expect(highlights.has('shared-cyan')).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('a mention of a node this workspace doesn’t hold: grey, named as whose it is, and it takes no click', async () => {
    const ana = hub.window({ person: ANA, device: 'device-ana' })
    const { store } = source([details()])
    const { container } = anaRow(ana.replica, store, PACK, ROWS[1]?.content ?? '')
    const pill = (id: string) => container.querySelector<HTMLElement>(`.inline-link[data-link-id="${id}"]`)
    await until(() => pill(DIARY)?.dataset['private'] !== undefined)
    expect(pill(DIARY)?.textContent).toBe('private node')
    expect(pill(DIARY)?.title).toBe('A node Bea Sousa hasn’t shared')
    expect(pill(CAMPING)?.dataset['private']).toBeUndefined()

    const navigate = vi.fn()
    function Clicks() {
      const onMouseDown = useLinkClickHoist(navigate)
      return (
        <div onMouseDown={(e) => void onMouseDown(e)}>
          <span className="inline-link" data-link-id={DIARY} data-private="" data-testid="private-pill">
            private node
          </span>
        </div>
      )
    }
    const clicks = render(<Clicks />)
    const pressed = fireEvent.mouseDown(clicks.getByTestId('private-pill'), { button: 0 })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(navigate).not.toHaveBeenCalled()
    // The press is the text's: the caret goes where it was pressed.
    expect(pressed).toBe(true)
  })

  it('more members than one: a private mention says another member’s node', async () => {
    const ana = hub.window({ person: ANA, device: 'device-ana' })
    const members = CARDS.slice(0, 3).map((card) => ({ person: card.person, role: 'edit' as const }))
    const { store } = source([details({ members })])
    const { container } = anaRow(ana.replica, store, PACK, ROWS[1]?.content ?? '')
    await until(() => container.querySelector(`.inline-link[data-private]`) !== null)
    expect(container.querySelector<HTMLElement>('.inline-link[data-private]')?.title).toBe('A node another member hasn’t shared')
  })

  it('a locked gesture: the refusal shows one toast in its words, and another error none', () => {
    const refusal = new Error(`Error invoking remote method 'aleph:apply_outline_edit': AppError: InvalidInput: ${SHARED_TEXT_ONLY}`)
    expect(toastSharedLock(refusal)).toBe(true)
    const shown = currentToast()
    expect(shown?.text).toBe('A shared node takes changes to text only, for now.')
    // A second refusal while it is up leaves the one toast.
    expect(toastSharedLock(refusal)).toBe(true)
    expect(currentToast()?.id).toBe(shown?.id)
    if (shown) dismissToast(shown.id)
    expect(toastSharedLock(new Error('AppError: InvalidInput: Something else.'))).toBe(false)
    expect(currentToast()).toBeNull()
  })
})
