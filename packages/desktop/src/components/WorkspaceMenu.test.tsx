// The workspace switcher: recents, removing one, and the actions below them.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { RecentWorkspace } from '@aleph/shared'

const service = vi.hoisted(() => ({
  getStatus: vi.fn(),
  open: vi.fn(),
  create: vi.fn(),
  listRecent: vi.fn(),
  forgetRecent: vi.fn(),
  reveal: vi.fn(),
  pickExisting: vi.fn(),
  pickNewFolder: vi.fn(),
}))
vi.mock('../services/workspace-service.js', () => ({ workspaceService: service }))

import { WorkspaceMenu } from './WorkspaceMenu.js'

const RECENTS: RecentWorkspace[] = [
  { path: '/u/a/ACME', name: 'ACME', emoji: null, displayDir: '~/a', exists: true, current: true },
  { path: '/u/b/notes', name: 'notes', emoji: null, displayDir: '~/b', exists: true, current: false },
  { path: '/u/c/gone', name: 'gone', emoji: null, displayDir: '~/c', exists: false, current: false },
]

function press(el: Element): void {
  fireEvent.mouseDown(el)
  fireEvent.mouseUp(el)
  fireEvent.click(el)
}

async function openMenu(): Promise<void> {
  render(<WorkspaceMenu path="/u/a/ACME/ACME.org" />)
  await act(async () => press(screen.getByRole('button', { name: /ACME/ })))
}

const menu = (): HTMLElement | null => document.querySelector('[role="menu"]')
const row = (name: string): HTMLElement =>
  screen.getByRole('menuitem', { name: new RegExp(name.replace('.', '\\.')) })

describe('WorkspaceMenu', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    service.listRecent.mockResolvedValue(RECENTS)
    service.forgetRecent.mockResolvedValue(undefined)
    service.reveal.mockResolvedValue(undefined)
    service.open.mockResolvedValue(undefined)
    service.pickNewFolder.mockResolvedValue(null)
  })

  it('opens a menu, with no file dialog', async () => {
    await openMenu()
    expect(menu()).not.toBeNull()
    expect(service.pickExisting).not.toHaveBeenCalled()
  })

  it('closes again when its button is pressed a second time', async () => {
    // `ContextMenu` dismisses on any outside mousedown, and the button that
    // opened it is outside it, so a second press can land as
    // close-then-reopen and the menu appears stuck. It only shows when the
    // two are driven together.
    render(<WorkspaceMenu path="/u/a/ACME/ACME.org" />)
    const trigger = screen.getByRole('button', { name: /ACME/ })
    await act(async () => press(trigger))
    expect(menu()).not.toBeNull()
    await act(async () => press(trigger))
    expect(menu()).toBeNull()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('returns focus to its button when dismissed', async () => {
    render(<WorkspaceMenu path="/u/a/ACME/ACME.org" />)
    const trigger = screen.getByRole('button', { name: /ACME/ })
    await act(async () => press(trigger))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(menu()).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('lists the recents, then New and Open', async () => {
    await openMenu()
    const labels = screen.getAllByRole('menuitem').map(i => i.textContent ?? '')
    expect(labels[0]).toContain('ACME')
    expect(labels[1]).toContain('notes')
    expect(labels[2]).toContain('Not found')
    expect(labels[3]).toContain('New workspace')
    expect(labels[4]).toContain('Open')
  })

  it('switches to another workspace', async () => {
    await openMenu()
    await act(async () => press(row('notes')))
    expect(service.open).toHaveBeenCalledWith('/u/b/notes')
  })

  it('does nothing for the current or a missing workspace', async () => {
    await openMenu()
    await act(async () => press(row('ACME')))
    await act(async () => press(row('gone')))
    expect(service.open).not.toHaveBeenCalled()
  })

  it('offers no remove button on the current workspace', async () => {
    await openMenu()
    expect(screen.queryByLabelText('Remove ACME from recent workspaces')).toBeNull()
    expect(screen.getByLabelText('Remove notes from recent workspaces')).toBeTruthy()
  })

  it('removes an entry and keeps the menu open', async () => {
    await openMenu()
    await act(async () =>
      press(screen.getByLabelText('Remove gone from recent workspaces')),
    )
    expect(service.forgetRecent).toHaveBeenCalledWith('/u/c/gone')
    expect(screen.queryByText('gone')).toBeNull()
    expect(menu()).not.toBeNull()
  })

  it('removes the focused entry on Delete and moves focus to the next row', async () => {
    await openMenu()
    const notes = row('notes')
    notes.focus()
    await act(async () => {
      fireEvent.keyDown(notes, { key: 'Delete' })
    })
    expect(service.forgetRecent).toHaveBeenCalledWith('/u/b/notes')
    expect(document.activeElement).toBe(row('gone'))
  })

  it('shows an existing workspace in its folder and closes the menu', async () => {
    await openMenu()
    expect(screen.getByLabelText(/ACME$/, { selector: '.recent-workspace-reveal' })).toBeTruthy()
    expect(document.querySelector('.recent-workspace.is-missing .recent-workspace-reveal')).toBeNull()
    await act(async () =>
      press(screen.getByLabelText(/notes$/, { selector: '.recent-workspace-reveal' })),
    )
    expect(service.reveal).toHaveBeenCalledWith('/u/b/notes')
    expect(menu()).toBeNull()
  })

  it('puts no file path in a tooltip', async () => {
    await openMenu()
    const titles = [...document.querySelectorAll('[title]')].map(el => el.getAttribute('title') ?? '')
    expect(titles.filter(t => t.includes('/u/'))).toEqual([])
  })

  it('creates a workspace from the Save dialog', async () => {
    service.pickNewFolder.mockResolvedValue('/u/new/Fresh')
    await openMenu()
    await act(async () => press(screen.getByRole('menuitem', { name: /New workspace/ })))
    expect(service.create).toHaveBeenCalledWith('/u/new/Fresh')
  })

  it('reopens with the error when a switch fails', async () => {
    service.open.mockRejectedValue(new Error('This folder holds no .org file'))
    await openMenu()
    await act(async () => press(row('notes')))
    expect(menu()).not.toBeNull()
    expect(screen.getByRole('alert').textContent).toContain('holds no .org file')
  })

  it('shows the main process’s sentence alone, with the bridge’s prefix taken off', async () => {
    const said = 'This folder holds no home.org, so it isn’t an Aleph workspace. Choose a folder Aleph made, or create a new workspace.'
    service.open.mockRejectedValue(
      new Error(`Error invoking remote method 'aleph:open_workspace_dir': AppError: InvalidInput: ${said}`),
    )
    await openMenu()
    await act(async () => press(row('notes')))
    expect(screen.getByRole('alert').textContent).toBe(said)
  })

  it('says what failed when the main process gives no words', async () => {
    service.open.mockRejectedValue(new Error(''))
    await openMenu()
    await act(async () => press(row('notes')))
    expect(screen.getByRole('alert').textContent).toBe('Aleph couldn’t open the workspace.')
  })
})
