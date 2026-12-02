// Settings › Workspace's line for search by meaning (EA9; EA15d, §4.4): the
// bar stands under it while a build or a check runs, and goes with the pass.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { SemanticStatus } from '@aleph/shared'

const hook = vi.hoisted(() => ({ status: null as SemanticStatus | null }))
vi.mock('../../hooks/useSemanticSearch.js', () => ({ useSemanticStatus: () => hook.status }))

import { SemanticIndexGroup } from './SemanticIndexGroup.js'

const status = (s: Partial<SemanticStatus>): SemanticStatus => ({ model: 'm', indexed: 0, total: 0, indexing: false, error: null, ...s })

describe('SemanticIndexGroup', () => {
  beforeEach(() => {
    hook.status = null
  })

  it('shows a bar under the line while search by meaning builds, filled as far as the pass has got', () => {
    hook.status = status({ indexing: true, pass: { kind: 'build', done: 1200, of: 4000, secondsLeft: 180 } })
    render(<SemanticIndexGroup />)
    const bar = screen.getByRole('progressbar')
    expect(bar.getAttribute('aria-label')).toMatch(/^Getting ready: 1,200 of 4,000 nodes, about 3 minutes left…/)
    expect((bar.firstElementChild as HTMLElement).style.width).toBe('30%')
    expect(bar.classList.contains('settings-item-progress')).toBe(true)
    expect(bar.closest('.settings-item-description')?.textContent).toMatch(/^Getting ready: 1,200 of 4,000 nodes/)
  })

  it('shows one while it checks', () => {
    hook.status = status({ indexing: true, indexed: 900, total: 900, pass: { kind: 'check', done: 450, of: 900, secondsLeft: null } })
    render(<SemanticIndexGroup />)
    expect(screen.getByRole('progressbar', { name: 'Checking that it’s up to date: 450 of 900 nodes…' })).toBeTruthy()
  })

  it('shows none once it is up to date, stopped, or not in this build', () => {
    for (const s of [
      status({ indexed: 900, total: 900 }),
      status({ error: 'gone', pass: { kind: 'build', done: 3, of: 9, secondsLeft: null } }),
      status({ model: null }),
    ]) {
      hook.status = s
      const { unmount } = render(<SemanticIndexGroup />)
      expect(screen.queryByRole('progressbar')).toBeNull()
      unmount()
    }
  })

  it('draws nothing before the status is read', () => {
    const { container } = render(<SemanticIndexGroup />)
    expect(container.innerHTML).toBe('')
  })
})
