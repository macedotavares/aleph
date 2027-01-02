import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { present } from '@aleph/shared'
import { useEffect, useRef, useContext } from 'react'
import { DataVersionContext, DataVersionProvider } from '../contexts/DataVersion.js'
import { useAutoRenamePills } from './useAutoRenamePills.js'

// Mock both services in the same module path the hook imports from.
// `getBlock` returns whatever the test most recently set; `updateBlock`
// records its args so we can assert the write-back fired.
const blockContent = new Map<string, string>()
const trashed = new Set<string>()
const updateCalls: Array<{ blockId: string; content: string }> = []

vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getBlock: vi.fn(async (id: string) => {
      const content = blockContent.get(id)
      if (content === undefined) throw new Error(`NotFound: ${id}`)
      return { id, content, kind: null, createdAt: 0 }
    }),
    // True for a block the index lacks too, as the app's answer is.
    isBlockTrashed: vi.fn(async (id: string) => trashed.has(id) || !blockContent.has(id)),
  },
  rawLocalDataService: {
    updateBlock: vi.fn(async (blockId: string, content: string) => {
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

/** The hook's host rendered with `childHtml` in the block `containingBlockId`, after its first classification pass (a microtask). */
async function mount(childHtml: string, containingBlockId: string) {
  const bumpRef = { current: null as ((topics?: string[]) => void) | null }
  const { container } = render(
    <DataVersionProvider>
      <HarnessWithHook containingBlockId={containingBlockId} childHtml={childHtml} bumpRef={bumpRef} />
    </DataVersionProvider>,
  )
  await act(async () => { await Promise.resolve() })
  return { container, bumpRef }
}

/** The markup of a pill linking `target`, labelled `label`. */
const pillHtml = (target: string, label: string) => `<span class="inline-link" data-link-id="${target}" contenteditable="false">${label}</span>`

/** A pill linking `target` in `container`. */
const pillOf = (container: HTMLElement, target: string) => present(container.querySelector<HTMLElement>(`span.inline-link[data-link-id="${target}"]`))

/** The topic `target`'s rename is announced on, fired and flushed. */
async function announceRename(bumpRef: { current: ((topics?: string[]) => void) | null }, target: string) {
  await act(async () => {
    bumpRef.current?.([`block:${target}`])
    // Flush the promise inside refreshPillsFor.
    await new Promise((r) => setTimeout(r, 0))
  })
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

    const { container, bumpRef } = await mount(pillHtml('target-1', 'Lady Gaga'), 'container-1')

    // Now rename the target and bump its topic.
    blockContent.set('target-1', 'Lady Gaga (renamed)')
    await announceRename(bumpRef, 'target-1')

    const pill = pillOf(container, 'target-1')
    expect(pill).not.toBeNull()
    expect(pill.textContent).toBe('Lady Gaga (renamed)')
  })

  it('persists the renamed canonical content back to the containing block', async () => {
    blockContent.set('target-1', 'Lady Gaga')

    const { bumpRef } = await mount(pillHtml('target-1', 'Lady Gaga'), 'container-1')

    blockContent.set('target-1', 'Lady Gaga (renamed)')
    await announceRename(bumpRef, 'target-1')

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

    const { container, bumpRef } = await mount(pillHtml('target-1', 'my favorite singer'), 'container-1')

    blockContent.set('target-1', 'Lady Gaga (renamed)')
    await announceRename(bumpRef, 'target-1')

    const pill = pillOf(container, 'target-1')
    expect(pill.textContent).toBe('my favorite singer')
    expect(updateCalls).toEqual([])
  })

  it('keeps the label of a link to the row it sits in', async () => {
    // The row links to itself, and its text is the pill's label: a label
    // that followed it would take in the text typed after it at each save.
    blockContent.set('container-1', '[[id:container-1][Beatriz]]')

    const { container, bumpRef } = await mount(`${pillHtml('container-1', 'Beatriz')} vai`, 'container-1')

    blockContent.set('container-1', '[[id:container-1][Beatriz]] vai')
    await announceRename(bumpRef, 'container-1')

    const pill = pillOf(container, 'container-1')
    expect(pill.textContent).toBe('Beatriz')
    expect(updateCalls).toEqual([])
  })

  it('marks the pill as trashed when the target is trashed', async () => {
    blockContent.set('target-1', 'Lady Gaga')
    trashed.add('target-1')

    const { container } = await mount(pillHtml('target-1', 'Lady Gaga'), 'container-1')
    // give the trash-check promise a tick to resolve
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })

    const pill = pillOf(container, 'target-1')
    expect(pill.dataset.trashed).toBe('true')
  })

  // Backlog #2436: the words of the link and no node under its id say that someone else keeps it private.
  describe('a link that reads “private node”', () => {
    const settled = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)) }) }

    it('is drawn as a private one with no line through it, and as any link once the node arrives', async () => {
      const { container, bumpRef } = await mount(pillHtml('target-1', 'private node'), 'container-1')
      await settled()
      const pill = pillOf(container, 'target-1')
      expect([pill.dataset.private, pill.dataset.trashed, pill.title]).toEqual(['own', undefined, 'A node someone else hasn’t shared'])

      blockContent.set('target-1', 'Camping list')
      await announceRename(bumpRef, 'target-1')
      expect([pill.dataset.private, pill.dataset.trashed, pill.hasAttribute('title')]).toEqual([undefined, undefined, false])
    })

    it('keeps the line of a node in the Trash, which the index holds', async () => {
      blockContent.set('target-1', 'private node')
      trashed.add('target-1')
      const { container } = await mount(pillHtml('target-1', 'private node'), 'container-1')
      await settled()
      const pill = pillOf(container, 'target-1')
      expect([pill.dataset.private, pill.dataset.trashed]).toEqual([undefined, 'true'])
    })

    it('leaves the mark of a shared row as it is, with the names in its tooltip', async () => {
      const marked = '<span class="inline-link" data-link-id="target-1" data-private="" title="A node Ana hasn’t shared" contenteditable="false">private node</span>'
      const { container } = await mount(marked, 'container-1')
      await settled()
      const pill = pillOf(container, 'target-1')
      expect([pill.dataset.private, pill.title]).toEqual(['', 'A node Ana hasn’t shared'])
    })
  })

  it('draws the line through a link under any other words to a node the index lacks', async () => {
    const { container } = await mount(pillHtml('target-1', 'Camping list'), 'container-1')
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    const pill = pillOf(container, 'target-1')
    expect([pill.dataset.private, pill.dataset.trashed]).toEqual([undefined, 'true'])
  })
})
