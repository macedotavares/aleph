// @vitest-environment jsdom
// The pin of a node someone shares with this person that their outline holds nowhere (#2295): its name takes the
// muted ink, its tooltip says "Not in your outline", and a screen reader hears the same words as its description.
// Once the node is placed the pin reads as any other. The name is drawn by the row's own hook, from the row the
// pinned list brought, so the hook is run over that row. Every name is invented.

import { fireEvent, render, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { BlockWithPlacement } from '@aleph/shared'
import { blockRow } from '../../../test-support/block-rows.js'
import { useRowShape } from './useRowShape.js'
import type { OutlineItemProps } from './row-shared.js'

const hoist = vi.fn()
vi.mock('../../contexts/OutlinerContext.js', async (actual) => ({
  ...(await actual<typeof import('../../contexts/OutlinerContext.js')>()),
  useOutlinerContext: () => ({ readOnly: false, sidebar: true }),
}))
vi.mock('../../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ navigateToTag: vi.fn(), jumpToBlock: vi.fn() }) }))
vi.mock('../../contexts/SelectionContext.js', () => ({ useSelectionContext: () => ({ selectedIds: new Set(), actionsRef: { current: null } }) }))
vi.mock('../../hooks/useOpenElsewhere.js', () => ({ useOpenElsewhere: () => () => false }))
vi.mock('../../hooks/useBlock.js', () => ({ useBlock: () => ({ block: null }) }))
vi.mock('../../hooks/useTags.js', () => ({ useTags: () => ({ tags: [], tagsLoaded: true, addTag: vi.fn(), removeTag: vi.fn() }) }))
vi.mock('../../hooks/useTagColors.js', () => ({ useIsTagBlock: () => false, useTagColors: () => ({ byId: new Map(), byName: new Map() }) }))
vi.mock('../../hooks/useTagWave.js', () => ({ useTagWave: () => {} }))
vi.mock('../../hooks/useBlockCollapse.js', () => ({ useBlockCollapse: () => ({ collapsed: true }) }))

const WORDS = 'Not in your outline'

/** The name a pin's row draws, as the sidebar shows it. */
function pinName(item: BlockWithPlacement): HTMLElement {
  const props: OutlineItemProps = {
    item,
    parentBlockId: item.placement.parentId ?? '',
    grandparentBlockId: null,
    siblings: [item],
    selfIndex: 0,
    ancestorIds: [],
    onHoist: hoist,
  }
  const { result } = renderHook(() => useRowShape(props))
  const { getByRole } = render(<>{result.current.decoration.contentCell}</>)
  return getByRole('button', { name: 'Trip plan' })
}

describe('a pin’s name', () => {
  const placed = blockRow('trip', { content: 'Trip plan' })

  it('says the node isn’t in the outline, in muted ink, to the eye and to a screen reader', () => {
    const name = pinName({ ...placed, notPlaced: true })
    expect(name).toHaveAttribute('data-unplaced')
    expect(name).toHaveAttribute('title', WORDS)
    expect(name).toHaveAccessibleDescription(WORDS)
    expect(name).toHaveAttribute('aria-description', WORDS)
    fireEvent.click(name)
    expect(hoist).toHaveBeenCalledWith('trip', [])
  })

  it('reads as any other once the node is placed', () => {
    const name = pinName(placed)
    expect(name).not.toHaveAttribute('data-unplaced')
    expect(name).toHaveAttribute('title', 'Trip plan')
    expect(name).not.toHaveAttribute('aria-description')
  })
})
