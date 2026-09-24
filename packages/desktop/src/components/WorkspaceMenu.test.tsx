// The workspace switcher: recents, removing one, and the actions below them.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { RecentWorkspace } from '@aleph/shared'

const service = vi.hoisted(() => ({
  getStatus: vi.fn(),
  setPath: vi.fn(),
  create: vi.fn(),
  listRecent: vi.fn(),
  forgetRecent: vi.fn(),
  pickExisting: vi.fn(),
  pickNewFile: vi.fn(),
}))
vi.mock('../services/workspace-service.js', () => ({ workspaceService: service }))

import { WorkspaceMenu } from './WorkspaceMenu.js'

const RECENTS: RecentWorkspace[] = [
  { path: '/u/a/ACME.org', name: 'ACME.org', displayDir: '~/a', exists: true, current: true },
  { path: '/u/b/notes.org', name: 'notes.org', displayDir: '~/b', exists: true, current: false },
  { path: '/u/c/gone.org', name: 'gone.org', displayDir: '~/c', exists: false, current: false },
]

function press(el: Element): void {
  fireEvent.mouseDown(el)
  fireEvent.mouseUp(el)
  fireEvent.click(el)
}

async function openMenu(): Promise<void> {
  render(<WorkspaceMenu path="/u/a/ACME.org" />)
  await act(async () => press(screen.getByRole('button', { name: /ACME\.org/ })))
}

const menu = (): HTMLElement | null => document.querySelector('[role="menu"]')
const row = (name: string): HTMLElement =>
  screen.getByRole('menuitem', { name: new RegExp(name.replace('.', '\\.')) })

describe('WorkspaceMenu', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    service.listRecent.mockResolvedValue(RECENTS)
    service.forgetRecent.mockResolvedValue(undefined)
    service.setPath.mockResolvedValue(undefined)
    service.pickNewFile.mockResolvedValue(null)
  })

  it('opens a menu, with no file dialog', async () => {
    await openMenu()
    expect(menu()).not.toBeNull()
    expect(service.pickExisting).not.toHaveBeenCalled()
  })

  it('lists the recents, then New and Open', async () => {
    await openMenu()
    const labels = screen.getAllByRole('menuitem').map(i => i.textContent ?? '')
    expect(labels[0]).toContain('ACME.org')
    expect(labels[1]).toContain('notes.org')
    expect(labels[2]).toContain('Not found')
    expect(labels[3]).toContain('New workspace')
    expect(labels[4]).toContain('Open')
  })

  it('switches to another workspace', async () => {
    await openMenu()
    await act(async () => press(row('notes.org')))
    expect(service.setPath).toHaveBeenCalledWith('/u/b/notes.org')
  })

  it('does nothing for the current or a missing workspace', async () => {
    await openMenu()
    await act(async () => press(row('ACME.org')))
    await act(async () => press(row('gone.org')))
    expect(service.setPath).not.toHaveBeenCalled()
  })

  it('offers no remove button on the current workspace', async () => {
    await openMenu()
    expect(screen.queryByLabelText('Remove ACME.org from recent workspaces')).toBeNull()
    expect(screen.getByLabelText('Remove notes.org from recent workspaces')).toBeTruthy()
  })

  it('removes an entry and keeps the menu open', async () => {
    await openMenu()
    await act(async () =>
      press(screen.getByLabelText('Remove gone.org from recent workspaces')),
    )
    expect(service.forgetRecent).toHaveBeenCalledWith('/u/c/gone.org')
    expect(screen.queryByText('gone.org')).toBeNull()
    expect(menu()).not.toBeNull()
  })

  it('removes the focused entry on Delete and moves focus to the next row', async () => {
    await openMenu()
    const notes = row('notes.org')
    notes.focus()
    await act(async () => {
      fireEvent.keyDown(notes, { key: 'Delete' })
    })
    expect(service.forgetRecent).toHaveBeenCalledWith('/u/b/notes.org')
    expect(document.activeElement).toBe(row('gone.org'))
  })

  it('creates a workspace from the Save dialog', async () => {
    service.pickNewFile.mockResolvedValue('/u/new/fresh.org')
    await openMenu()
    await act(async () => press(screen.getByRole('menuitem', { name: /New workspace/ })))
    expect(service.create).toHaveBeenCalledWith('/u/new/fresh.org')
  })

  it('reopens with the error when a switch fails', async () => {
    service.setPath.mockRejectedValue(new Error('Workspace must be a .org file'))
    await openMenu()
    await act(async () => press(row('notes.org')))
    expect(menu()).not.toBeNull()
    expect(screen.getByRole('alert').textContent).toContain('must be a .org file')
  })
})
