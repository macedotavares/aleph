// A version of History arrives whole (backlog #1831,
// docs/plans/history-first-frame.md): the real providers and hooks over an
// invented service whose answers depend on the version the call was made in.
// Every commit React makes is read: the page before a switch or the page
// after it, never an empty one and never two versions at once.
//
// Without React's `act`, which holds commits back and would hide the fault.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Profiler, useSyncExternalStore } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { present } from '@aleph/shared'
import { blockRow } from '../../test-support/block-rows.js'
import { useBlock } from '../hooks/useBlock.js'
import { useChildren } from '../hooks/useChildren.js'
import { windowOfWhole } from '../lib/held-list.js'
import { historyScope, setHistoryScope } from '../lib/history-scope.js'
import { DataVersionProvider } from './DataVersion.js'
import { HistoryProvider, useHistory, useHistoryMark } from './HistoryContext.js'

const world = vi.hoisted(() => ({
  view: { type: 'block', blockId: 'page' },
  listeners: new Set<() => void>(),
  /** Each list read, as `version:list`. */
  reads: [] as string[],
  /** What was on screen as History was closed in the main process. */
  closedOver: [] as string[],
  /** The rows each version marks changed. */
  changed: new Map<string, string[]>(),
  screen: (): string => '',
}))

/** Each version's page: its title, and each list's rows. `today` is the live one. */
const VERSIONS: Record<string, { title: string; lists: Record<string, string[]> }> = {
  today: { title: 'Today title', lists: { home: ['page'], page: ['a', 'b'], a: ['a1 today'] } },
  v2: { title: 'Newest title', lists: { home: ['page'], page: ['a', 'c'], a: ['a1 newest'] } },
  v1: { title: 'Oldest title', lists: { home: ['page'], page: ['a'], a: ['a1 oldest'] } },
}

const version = (at: string | null) => present(VERSIONS[at ?? 'today'])
const later = <T,>(value: T) =>
  new Promise<T>((resolve) =>
    setTimeout(() => {
      resolve(value)
    }, 5),
  )

function show(blockId: string): void {
  if (world.view.blockId === blockId) return
  world.view = { type: 'block', blockId }
  world.listeners.forEach((fn) => {
    fn()
  })
}

vi.mock('./NavigationContext.js', () => ({
  useNavigationContext: () => ({
    view: useSyncExternalStore(
      (fn) => {
        world.listeners.add(fn)
        return () => world.listeners.delete(fn)
      },
      () => world.view,
    ),
    readJump: (blockId: string) =>
      later(() => {
        show(blockId)
      }),
    navigateToSection: () => {},
  }),
}))
vi.mock('./SidePaneContext.js', () => ({ useSidePaneInfo: () => NO_SIDE }))
const NO_SIDE = vi.hoisted(() => ({}))

vi.mock('../services/local-data-service.js', () => {
  const service = {
    getBlock: (id: string) => {
      const at = historyScope()
      const title = id === 'page' ? version(at).title : 'Home'
      return later({ id, content: title, kind: null })
    },
    getBlockProperties: () => later([]),
    getSearchQuery: () => later(null),
    readChildrenWindows: (reads: Array<{ parentId: string; at: { index: number }; count: number }>) => {
      const at = historyScope()
      return later(
        reads.map((r) => {
          world.reads.push(`${at ?? 'today'}:${r.parentId}`)
          const rows = (version(at).lists[r.parentId] ?? []).map((id) => blockRow(id, { parentId: r.parentId }))
          return windowOfWhole(rows, { at: r.at, count: r.count })
        }),
      )
    },
    historyVersions: () =>
      later([
        { commit: 'v2', at: 2 },
        { commit: 'v1', at: 1 },
      ]),
    historyOpen: (commit: string) => later({ scope: commit, exists: true, marks: { added: [], changed: world.changed.get(commit) ?? [], removed: [] } }),
    historyClose: () => {
      world.closedOver.push(world.screen())
      return later(undefined)
    },
    restoreVersion: () => later({ blocks: [] }),
  }
  return { localDataService: service, rawLocalDataService: service }
})

/** A row, its own rows shown when it is the open one, and `*` when the version in view marks it. */
function Row({ id }: { id: string }) {
  const { items } = useChildren(id, id === 'a')
  const mark = useHistoryMark(null, id)
  return (
    <>
      [{id}
      {mark === null ? '' : '*'}
      {items.map((r) => `:${r.block.id}`).join('')}]
    </>
  )
}

function Page({ blockId }: { blockId: string }) {
  const { block } = useBlock(blockId)
  const { items } = useChildren(blockId)
  return (
    <>
      {block?.content ?? ''}|
      {items.map((r) => (
        <Row key={r.block.id} id={r.block.id} />
      ))}
    </>
  )
}

let history: ReturnType<typeof useHistory>

/** The main view as `App` draws it: mounted again with each version. */
function Main() {
  history = useHistory()
  const scope = history.state?.opened?.scope ?? 'today'
  const view = useSyncExternalStore(
    (fn) => {
      world.listeners.add(fn)
      return () => world.listeners.delete(fn)
    },
    () => world.view,
  )
  return <Page key={scope} blockId={view.blockId} />
}

const HOME = 'Home|[page]'
const TODAY = 'Today title|[a:a1 today][b]'
const NEWEST = 'Newest title|[a:a1 newest][c]'
const OLDEST = 'Oldest title|[a:a1 oldest]'

let root: Root
let host: HTMLElement
const commits: string[] = []

const settle = () => new Promise((r) => setTimeout(r, 40))

/** The pages React committed while `gesture` ran, each once, and the lists read. */
async function during(gesture: () => Promise<void>): Promise<string[]> {
  commits.length = 0
  commits.push(world.screen())
  world.reads.length = 0
  await gesture()
  await settle()
  return commits.filter((c, i) => c !== commits[i - 1])
}

const readOnce = () => {
  expect(world.reads).toEqual([...new Set(world.reads)])
}

async function mount(view: string, expected: string): Promise<void> {
  world.view = { type: 'block', blockId: view }
  host = document.body.appendChild(document.createElement('div'))
  world.screen = () => host.textContent
  root = createRoot(host)
  root.render(
    <Profiler
      id="page"
      onRender={() => {
        commits.push(world.screen())
      }}
    >
      <DataVersionProvider>
        <HistoryProvider>
          <Main />
        </HistoryProvider>
      </DataVersionProvider>
    </Profiler>,
  )
  await vi.waitFor(() => {
    expect(host.textContent).toBe(expected)
  })
  await settle()
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false)
  world.closedOver.length = 0
  world.changed.clear()
})

afterEach(() => {
  root.unmount()
  host.remove()
  setHistoryScope(null)
  vi.unstubAllGlobals()
})

describe('a switch of the version in view', () => {
  it('opens, steps and closes from one whole page to the next, each list read once', async () => {
    await mount('page', TODAY)

    expect(await during(() => history.openHistory('page'))).toEqual([TODAY, NEWEST])
    readOnce()
    expect(await during(() => history.show(1))).toEqual([NEWEST, OLDEST])
    readOnce()
    expect(await during(() => history.show(0))).toEqual([OLDEST, NEWEST])
    readOnce()
    expect(world.closedOver).toEqual([])
    expect(await during(() => history.close())).toEqual([NEWEST, TODAY])
    readOnce()
    // The main process lets the version go once the page no longer reads it.
    expect(world.closedOver).toEqual([TODAY])
  })

  it('restores from one whole page to the next', async () => {
    await mount('page', TODAY)
    await history.openHistory('page')
    await settle()

    expect(await during(() => history.restore())).toEqual([NEWEST, TODAY])
    readOnce()
  })

  it('steps Older pressed before the first version has landed from that version', async () => {
    await mount('home', HOME)

    const pages = await during(async () => {
      const opening = history.openHistory('page')
      // The bar is up, over the page as it was, and its Older is pressed.
      await vi.waitFor(() => {
        expect(history.state?.versions).toHaveLength(2)
      })
      await history.show(1)
      await opening
    })
    expect(pages).toEqual([HOME, NEWEST, OLDEST])
  })

  // The reload toast's "Show what changed" (backlog #1906).
  it('opens History over a version in view from that version to the next, each with its own marks', async () => {
    world.changed.set('v2', ['c', 'page']).set('v1', ['a'])
    await mount('page', TODAY)
    await history.openHistory('page')
    await settle()

    const newest = 'Newest title|[a:a1 newest][c*]'
    const oldest = 'Oldest title|[a*:a1 oldest]'
    expect(await during(() => history.openHistory('page', () => 1))).toEqual([newest, oldest])
    readOnce()
    // Another node's, from this past page.
    expect(await during(() => history.openHistory('home'))).toEqual([oldest, 'Home|[page*]'])
    readOnce()
  })

  it('opens a row’s history from another page straight to the version', async () => {
    await mount('home', HOME)

    expect(await during(() => history.openHistory('page'))).toEqual([HOME, NEWEST])
    readOnce()
  })
})
