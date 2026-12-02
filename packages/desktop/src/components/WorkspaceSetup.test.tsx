// The failure card (EA15d, docs/plans/ea15d-waiting-screens.md, §4.1): where
// a failed open stopped, and the log of what went wrong, shown in the file
// manager.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { WorkspaceStatus } from '@aleph/shared'

const service = vi.hoisted(() => ({
  getStatus: vi.fn(),
  open: vi.fn(),
  create: vi.fn(),
  listRecent: vi.fn(),
  forgetRecent: vi.fn(),
  reveal: vi.fn(),
  revealStartupLog: vi.fn(),
  pickExisting: vi.fn(),
  pickNewFolder: vi.fn(),
}))
vi.mock('../services/workspace-service.js', () => ({ workspaceService: service }))

import { WorkspaceSetup } from './WorkspaceSetup.js'

const unreadable = (failedIn?: string): WorkspaceStatus => ({
  path: '/u/Notes/home.org',
  dir: '/u/Notes',
  status: 'unreadable',
  ...(failedIn === undefined ? {} : { failedIn }),
})

const body = (): string | null | undefined => document.querySelector('.workspace-setup-sub')?.textContent

beforeEach(() => {
  for (const fn of Object.values(service)) fn.mockReset()
  service.listRecent.mockResolvedValue([])
  service.revealStartupLog.mockResolvedValue(undefined)
})

describe('the failure card', () => {
  it('says where the open stopped, and no longer sends you to the data folder', async () => {
    render(<WorkspaceSetup status={unreadable('load')} />)
    await act(async () => {})
    expect(screen.getByRole('heading').textContent).toBe('Couldn’t read the workspace')
    expect(body()).toBe(
      'Aleph couldn’t read the workspace at /u/Notes, and left its files as they were. It stopped while reading your notes. Try again, or open another workspace.',
    )
  })

  it('leaves the phase out when no phase was heard', async () => {
    render(<WorkspaceSetup status={unreadable()} />)
    await act(async () => {})
    expect(body()).toBe('Aleph couldn’t read the workspace at /u/Notes, and left its files as they were. Try again, or open another workspace.')
  })

  it('shows the log beside Try again, and says so when it can’t', async () => {
    render(<WorkspaceSetup status={unreadable('join')} />)
    await act(async () => {})
    const titles = [...document.querySelectorAll('.workspace-setup-btn-title')].map((t) => t.textContent)
    expect(titles.slice(0, 2)).toEqual(['Try again', 'Show the log'])
    fireEvent.click(screen.getByRole('button', { name: /Show the log/ }))
    await act(async () => {})
    expect(service.revealStartupLog).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.workspace-setup-error')).toBeNull()
    // A failure with no words of its own, as the bridge passes one on.
    service.revealStartupLog.mockRejectedValueOnce(new Error("Error invoking remote method 'aleph:reveal_startup_log': Error: "))
    fireEvent.click(screen.getByRole('button', { name: /Show the log/ }))
    await act(async () => {})
    expect(document.querySelector('.workspace-setup-error')?.textContent).toBe('Aleph couldn’t show the log.')
  })

  it('offers no log where nothing failed', async () => {
    render(<WorkspaceSetup status={{ path: null, dir: null, status: 'not_configured' }} />)
    await act(async () => {})
    expect(screen.queryByRole('button', { name: /Show the log/ })).toBeNull()
  })
})
