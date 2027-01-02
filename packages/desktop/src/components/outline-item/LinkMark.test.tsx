// The link's mark (`LinkMark.tsx`): when it stands, what it says and what a press opens. Its pixels are
// `e2e/private-link.spec.ts`'s. Every name here is invented.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { SharedNodeDetails } from '@aleph/shared'
import * as dialogs from '../../lib/sharing-dialogs.js'
import { windowSharedNodes } from '../../services/shared-nodes.js'
import { LinkMark } from './LinkMark.js'

const NODE = 'ab000000-0000-4000-a000-000000000001'

/** What the main process says of the node. */
const says = (over: Partial<SharedNodeDetails> | null): void => {
  const nodes = over === null ? [] : [{ node: NODE, owner: 'ana', you: 'ana', role: 'edit', ...over } as SharedNodeDetails]
  act(() => {
    windowSharedNodes().take({ nodes, joins: [], requests: [], people: [], ended: [] })
  })
}
const mark = () => screen.queryByRole('button')

beforeEach(() => {
  vi.stubGlobal('aleph', { identity: true, onSharingChanged: () => () => {} })
  says(null)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the link’s mark', () => {
  it('stands from the moment the link opens the node until it closes, and says what the link lets people do', () => {
    says({})
    render(<LinkMark blockId={NODE} />)
    expect(mark()).toBeNull()
    says({ link: 'link-edit' })
    expect(mark()?.title).toBe('Anyone with the link can edit')
    expect(mark()?.className).toContain('is-arriving')
    says({ link: 'link-view', linkBehind: { fresh: 0, changed: 0, gone: 0 } })
    expect(mark()?.title).toBe('Anyone with the link can view')
    says({})
    expect(mark()?.className).toContain('is-leaving')
  })

  it('is filled while those who read by the link don’t have the latest', () => {
    says({ link: 'link-view', linkBehind: { fresh: 0, changed: 1, gone: 0 } })
    render(<LinkMark blockId={NODE} />)
    expect(mark()?.className).toContain('is-changed')
    expect(mark()?.title).toBe('Anyone with the link can view. Readers don’t have your latest changes yet. Press to see and release them.')
    says({ link: 'link-view', linkBehind: { fresh: 0, changed: 0, gone: 0 } })
    expect(mark()?.className).not.toContain('is-changed')
  })

  it('opens the Share window', () => {
    const open = vi.spyOn(dialogs, 'openShare').mockImplementation(() => {})
    says({ link: 'link-view' })
    render(<LinkMark blockId={NODE} />)
    fireEvent.click(screen.getByRole('button'))
    expect(open).toHaveBeenCalledWith(NODE)
  })

  it('isn’t on a node someone else shares', () => {
    says({ owner: 'bea', link: 'link-edit' })
    render(<LinkMark blockId={NODE} />)
    expect(mark()).toBeNull()
  })
})
