// What the search panel writes, and when.
//
// Two defects lived here, and both were silent — the panel looked right on
// screen while the stored query drifted underneath it.
//
// 1. Hydration set the draft, which scheduled a save. Merely OPENING a search
//    node rewrote its `:QUERY:` line 250ms later, with whatever the property
//    definitions hook happened to have loaded by then.
// 2. That save resolved property ids to keys through `usePropertyDefinitions`,
//    whose list starts empty and fills asynchronously. Losing the race meant
//    every clause was written back with the definition's id in place of its
//    key.
//
// The mock below reproduces the race deliberately: the hook's fetch never
// resolves, the hydrate fetch does. The fix is that hydration and saving
// read the same map.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import type { PropertyDefinition, SearchQuery } from '@aleph/shared'
import { CollapseProvider } from '../contexts/CollapseContext.js'
import { DataVersionProvider } from '../contexts/DataVersion.js'
import { SearchSetupPanel } from './SearchSetupPanel.js'

const BLOCK_ID = '00000000-0000-4000-a000-0000000000ff'
const RATING_ID = 'a1000000-0000-4000-a000-000000000005'

const RATING: PropertyDefinition = {
  id: RATING_ID,
  name: 'Rating',
  type: 'number',
  multi: false,
  valuesMode: 'freeform',
  suggestSaved: true,
      defaultValue: null,
      setBy: null,
      inverseName: null,
      partOf: false,
      fromParent: false,
      onTags: [],
      tagSettings: [],
  sourceTag: null,
  hasSource: false,
  createdAt: 0,
  updatedAt: 0,
}

/** A stored query in the shape the org file actually holds today. */
const storedQuery: SearchQuery = {
  filter: {
    kind: 'all',
    children: [
      { kind: 'tag', op: 'has-any', tags: ['album'] },
      {
        kind: 'property',
        key: 'Rating',
        op: 'gte',
        values: [{ type: 'number', raw: '4' }],
      },
    ],
  },
}

let query: SearchQuery | null = null
let saved: SearchQuery[] = []
let defsCall = 0
/** Resolves the hook's copy of the definitions, if the test wants it. */
let releaseHookDefs: (() => void) | null = null

vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getSearchQuery: vi.fn(async () => query),
    // Call 1 is `usePropertyDefinitions`' own effect, which registers before
    // the panel's hydrate effect. Leaving it pending is the race: the hook
    // stays empty for the whole test unless a case releases it.
    getPropertyDefinitions: vi.fn(() => {
      defsCall += 1
      if (defsCall === 1) {
        return new Promise<PropertyDefinition[]>((resolve) => {
          releaseHookDefs = () => resolve([RATING])
        })
      }
      return Promise.resolve([RATING])
    }),
    setSearchQuery: vi.fn(async (_id: string, q: SearchQuery) => {
      saved.push(q)
    }),
    getTagsWithProperties: vi.fn(async () => ['album']),
    getTagFieldIds: vi.fn(async (tag: string) => (tag === 'album' ? [RATING_ID] : [])),
    searchTags: vi.fn(async () => []),
    // A property clause loads its value picker's entries on mount
    // (`loadPropertyValueEntries`): no options container, nothing in use.
    getOptionsContainer: vi.fn(async () => null),
    getPropertyValueCounts: vi.fn(async () => []),
  },
}))

// A Node clause's row reads where to jump and joins the window's rows; the
// panel alone has neither, and a clause naming "this node" draws no row.
vi.mock('../contexts/NavigationContext.js', async (original) => ({
  ...(await original<typeof import('../contexts/NavigationContext.js')>()),
  useNavigationContext: () => ({ jumpToBlock: vi.fn() }),
}))
vi.mock('../contexts/RowsModelContext.js', async (original) => ({
  ...(await original<typeof import('../contexts/RowsModelContext.js')>()),
  useRowList: () => {},
}))

function wrapper({ children }: { children: ReactNode }) {
  return (
    <DataVersionProvider>
      <CollapseProvider storageKey={null}>{children}</CollapseProvider>
    </DataVersionProvider>
  )
}

/** Renders the panel and waits for the hydrate fetch to land. */
async function openPanel() {
  render(<SearchSetupPanel blockId={BLOCK_ID} />, { wrapper })
  await waitFor(() => expect(screen.getByText('any')).toBeTruthy())
  // The stored clauses are on screen, so hydration has committed.
  await waitFor(() => expect(defsCall).toBeGreaterThanOrEqual(2))
}

/** Clicking `any` is the smallest real edit: all → any skips every async gate. */
async function switchCombinator() {
  await act(async () => {
    screen.getByText('any').click()
  })
}

/** The save is debounced; let the timer fire. */
async function flushSave() {
  await act(async () => {
    vi.advanceTimersByTime(300)
    await Promise.resolve()
  })
}

beforeEach(() => {
  query = structuredClone(storedQuery)
  saved = []
  defsCall = 0
  releaseHookDefs = null
  vi.useFakeTimers({ shouldAdvanceTime: true })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('SearchSetupPanel — the save path', () => {
  it('writes nothing when a search node is merely opened', async () => {
    await openPanel()
    await flushSave()
    expect(saved).toEqual([])
  })

  it('names properties by key on save, even before the definitions hook loads', async () => {
    await openPanel()
    await switchCombinator()
    await flushSave()

    expect(saved).toHaveLength(1)
    const children = (saved[0]!.filter as { children: Array<Record<string, unknown>> }).children
    expect(children).toHaveLength(2)
    const prop = children[1]!
    expect(prop.key).toBe('Rating')
    expect(prop.propertyId).toBeUndefined()
  })

  it('keeps the edit itself', async () => {
    await openPanel()
    await switchCombinator()
    await flushSave()
    expect((saved[0]!.filter as { kind: string }).kind).toBe('any')
  })

  it('still names properties by key once the hook has loaded', async () => {
    // The map must not regress when the slow fetch finally lands and the
    // syncing effect merges it in.
    await openPanel()
    await act(async () => {
      releaseHookDefs?.()
      await Promise.resolve()
    })
    await switchCombinator()
    await flushSave()

    const children = (saved[0]!.filter as { children: Array<Record<string, unknown>> }).children
    expect((children[1] as Record<string, unknown>).key).toBe('Rating')
  })

  it('does not drop a clause whose property has been renamed away', async () => {
    // A key-shaped clause naming a property no definition answers to. The
    // draft has no id to hold, so before the fix the next save deleted the
    // clause outright — a filter vanishing because something was renamed.
    query = {
      filter: {
        kind: 'all',
        children: [
          { kind: 'tag', op: 'has-any', tags: ['album'] },
          { kind: 'property', key: 'Score', op: 'gte', values: [{ type: 'number', raw: '4' }] },
        ],
      },
    }
    await openPanel()
    await switchCombinator()
    await flushSave()

    const children = (saved[0]!.filter as { children: Array<Record<string, unknown>> }).children
    expect(children).toHaveLength(2)
    expect(children[1]!.key).toBe('Score')
  })
})

describe('SearchSetupPanel — a negated node or text clause', () => {
  // Every relation and the text clause offer their negation (2026-11-13):
  // a stored Not reads as one of the row's choices, and picking a choice
  // sets or clears it.
  it('reads a stored Not as "not part of" and "does not contain", and clears it when picked', async () => {
    query = {
      filter: {
        kind: 'all',
        children: [
          { kind: 'tag', op: 'has-any', tags: ['album'] },
          { kind: 'not', child: { kind: 'relation', relation: 'part-of', target: 'this' } },
          { kind: 'not', child: { kind: 'text', text: 'dune' } },
        ],
      },
    }
    await openPanel()
    const relation = screen.getByDisplayValue('not part of')
    expect(screen.getByDisplayValue('does not contain')).toBeTruthy()
    await act(async () => {
      fireEvent.change(relation, { target: { value: 'part-of' } })
    })
    await flushSave()
    const children = (saved[0]!.filter as { children: unknown[] }).children
    expect(children[1]).toEqual({ kind: 'relation', relation: 'part-of', target: 'this' })
    expect(children[2]).toEqual({ kind: 'not', child: { kind: 'text', text: 'dune' } })
  })

  it('negates a text clause from its menu', async () => {
    query = { filter: { kind: 'all', children: [{ kind: 'tag', op: 'has-any', tags: ['album'] }, { kind: 'text', text: 'dune', exact: true }] } }
    await openPanel()
    await act(async () => {
      fireEvent.change(screen.getByDisplayValue('contains exactly'), { target: { value: 'not-exact' } })
    })
    await flushSave()
    const children = (saved[0]!.filter as { children: unknown[] }).children
    expect(children[1]).toEqual({ kind: 'not', child: { kind: 'text', text: 'dune', exact: true } })
  })
})
