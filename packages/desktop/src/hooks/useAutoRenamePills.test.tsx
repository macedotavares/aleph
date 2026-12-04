import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { useEffect, useRef, useContext } from 'react'
import { DataVersionContext, DataVersionProvider } from '../contexts/DataVersion.js'
import { useAutoRenamePills } from './useAutoRenamePills.js'

// Mock both services in the same module path the hook imports from.
// `getBlock` returns whatever the test most recently set; `updateBlock`
// records its args so we can assert the write-back fired.
const blockContent = new Map<string, string>()
const trashed = new Set<string>()
const updateCalls: { blockId: string; content: string }[] = []

vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getBlock: vi.fn(async (id: string) => {
      const content = blockContent.get(id)
      if (content === undefined) return null
      return { id, content, kind: null, createdAt: 0 }
    }),
    isBlockTrashed: vi.fn(async (id: string) => trashed.has(id)),
  },
  rawLocalDataService: {
    updateBlock: vi.fn(async (blockId: string, content: string, _kind: unknown) => {
      updateCalls.push({ blockId, content })
    }),
  },
}))

// Renders a div seeded with pill spans, mounts the auto-rename hook
// against it, and exposes the context's bump via a ref so the test
// can fire renames imperatively. Mounts under a real
// DataVersionProvider so subscribe()/bump() use the genuine listener
// registry — no fake context.
function HarnessWithHook(props: {
  containingBlockId: string
  childHtml: string
  bumpRef: { current: ((topics?: string[]) => void) | null }
}) {
  const ref = useRef<HTMLDivElement>(null)
  useAutoRenamePills(ref, props.containingBlockId)
  const ctx = useContext(DataVersionContext)
  useEffect(() => { props.bumpRef.current = ctx.bump }, [ctx.bump, props.bumpRef])
  return (
    <div
      ref={ref}
      data-block-id={props.containingBlockId}
      dangerouslySetInnerHTML={{ __html: props.childHtml }}
    />
  )
}

describe('useAutoRenamePills', () => {
  beforeEach(() => {
    blockContent.clear()
    trashed.clear()
    updateCalls.length = 0
  })
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('renames a tracking pill when its target content changes', async () => {
    // Target's current content matches the pill label → pill is
    // classified "labelTracksTarget=true" on first refresh.
    blockContent.set('target-1', 'Lady Gaga')

    const bumpRef = { current: null as ((topics?: string[]) => void) | null }
    const { container } = render(
      <DataVersionProvider>
        <HarnessWithHook
          containingBlockId="container-1"
          childHtml='<span class="inline-link" data-link-id="target-1" contenteditable="false">Lady Gaga</span>'
          bumpRef={bumpRef}
        />
      </DataVersionProvider>,
    )

    // Wait for the initial classification pass (microtask).
    await act(async () => { await Promise.resolve() })

    // Now rename the target and bump its topic.
    blockContent.set('target-1', 'Lady Gaga (renamed)')
    await act(async () => {
      bumpRef.current!([`block:target-1`])
      // Flush the promise inside refreshPillsFor.
      await new Promise((r) => setTimeout(r, 0))
    })

    const pill = container.querySelector('span.inline-link[data-link-id="target-1"]') as HTMLElement
    expect(pill).not.toBeNull()
    expect(pill.textContent).toBe('Lady Gaga (renamed)')
  })

  it('persists the renamed canonical content back to the containing block', async () => {
    blockContent.set('target-1', 'Lady Gaga')

    const bumpRef = { current: null as ((topics?: string[]) => void) | null }
    render(
      <DataVersionProvider>
        <HarnessWithHook
          containingBlockId="container-1"
          childHtml='<span class="inline-link" data-link-id="target-1" contenteditable="false">Lady Gaga</span>'
          bumpRef={bumpRef}
        />
      </DataVersionProvider>,
    )

    await act(async () => { await Promise.resolve() })

    blockContent.set('target-1', 'Lady Gaga (renamed)')
    await act(async () => {
      bumpRef.current!([`block:target-1`])
      await new Promise((r) => setTimeout(r, 0))
    })

    // The hook must have serialized the renamed DOM back to canonical
    // form and persisted it via rawLocalDataService.updateBlock under
    // the containing block's id. Otherwise the next mount would re-seed
    // from the stale `blocks.content` and the rename would be lost.
    expect(updateCalls).toEqual([
      { blockId: 'container-1', content: '[[id:target-1][Lady Gaga (renamed)]]' },
    ])
  })

  it('leaves a "custom-labeled" pill alone on rename and does not persist', async () => {
    // Pill's label DIVERGES from the target's content at first sight →
    // classified labelTracksTarget=false. Rename shouldn't propagate.
    blockContent.set('target-1', 'Lady Gaga')

    const bumpRef = { current: null as ((topics?: string[]) => void) | null }
    const { container } = render(
      <DataVersionProvider>
        <HarnessWithHook
          containingBlockId="container-1"
          childHtml='<span class="inline-link" data-link-id="target-1" contenteditable="false">my favorite singer</span>'
          bumpRef={bumpRef}
        />
      </DataVersionProvider>,
    )

    await act(async () => { await Promise.resolve() })

    blockContent.set('target-1', 'Lady Gaga (renamed)')
    await act(async () => {
      bumpRef.current!([`block:target-1`])
      await new Promise((r) => setTimeout(r, 0))
    })

    const pill = container.querySelector('span.inline-link[data-link-id="target-1"]') as HTMLElement
    expect(pill.textContent).toBe('my favorite singer')
    expect(updateCalls).toEqual([])
  })

  it('keeps the label of a link to the row it sits in', async () => {
    // The row links to itself, and its text is the pill's label: a label
    // that followed it would take in the text typed after it at each save.
    blockContent.set('container-1', '[[id:container-1][Beatriz]]')

    const bumpRef = { current: null as ((topics?: string[]) => void) | null }
    const { container } = render(
      <DataVersionProvider>
        <HarnessWithHook
          containingBlockId="container-1"
          childHtml='<span class="inline-link" data-link-id="container-1" contenteditable="false">Beatriz</span> vai'
          bumpRef={bumpRef}
        />
      </DataVersionProvider>,
    )

    await act(async () => { await Promise.resolve() })

    blockContent.set('container-1', '[[id:container-1][Beatriz]] vai')
    await act(async () => {
      bumpRef.current!([`block:container-1`])
      await new Promise((r) => setTimeout(r, 0))
    })

    const pill = container.querySelector('span.inline-link[data-link-id="container-1"]') as HTMLElement
    expect(pill.textContent).toBe('Beatriz')
    expect(updateCalls).toEqual([])
  })

  it('marks the pill as trashed when the target is trashed', async () => {
    blockContent.set('target-1', 'Lady Gaga')
    trashed.add('target-1')

    const bumpRef = { current: null as ((topics?: string[]) => void) | null }
    const { container } = render(
      <DataVersionProvider>
        <HarnessWithHook
          containingBlockId="container-1"
          childHtml='<span class="inline-link" data-link-id="target-1" contenteditable="false">Lady Gaga</span>'
          bumpRef={bumpRef}
        />
      </DataVersionProvider>,
    )

    await act(async () => { await Promise.resolve() })
    // give the trash-check promise a tick to resolve
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })

    const pill = container.querySelector('span.inline-link[data-link-id="target-1"]') as HTMLElement
    expect(pill.dataset.trashed).toBe('true')
  })
})
