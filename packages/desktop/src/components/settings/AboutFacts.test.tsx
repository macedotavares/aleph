// Settings › About's facts (backlog #2299): everything Aleph shows that no
// row in Settings changes. Each group draws what its hook reads, and a group
// with nothing to say is not drawn.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { PublishedView, WorkspaceDevices, WorkspaceSettings } from '@aleph/shared'
import type { LocationState } from '../../hooks/usePlaceReadings.js'
import { formatKeys } from '../../lib/actions.js'

interface Read {
  devices: { list: WorkspaceDevices; now: number } | null
  timeZone: string | null
  stats: { files: number; bytes: number; unused: []; held: null } | null
  published: PublishedView
  location: LocationState
  publishing: boolean
}
const { read, published } = vi.hoisted(() => {
  const published = (on: boolean, accounts: PublishedView['accounts'] = []): PublishedView => ({
    on,
    defaultInstance: 'notes.example',
    accounts,
    name: null,
    changed: [],
    left: 0,
    progress: null,
    operates: [],
  })
  const read: Read = { devices: null, timeZone: null, stats: null, published: published(false), location: { kind: 'off' }, publishing: true }
  return { read, published }
})
vi.mock('../../hooks/useWorkspaceDevices.js', () => ({ useWorkspaceDevices: () => read.devices }))
vi.mock('../../hooks/useWorkspaceSettings.js', () => ({
  useWorkspaceSettings: () => ({ settings: { timeZone: read.timeZone } as WorkspaceSettings, update: () => Promise.resolve() }),
}))
vi.mock('../../hooks/useAssetStorageStats.js', () => ({ useAssetStorageStats: () => ({ stats: read.stats, refresh: () => {} }) }))
vi.mock('../../hooks/usePublished.js', () => ({ usePublishedView: () => read.published, publishingAvailable: () => read.publishing }))
vi.mock('../../hooks/useSemanticSearch.js', () => ({ useSemanticStatus: () => null }))
vi.mock('../../hooks/usePlaceReadings.js', async (actual) => ({
  ...(await actual<typeof import('../../hooks/usePlaceReadings.js')>()),
  useLocationState: () => read.location,
}))

import { AboutFacts } from './AboutFacts.js'

const rows = () => [...document.querySelectorAll('.settings-item')].map((r) => r.textContent)
const titles = () => [...document.querySelectorAll('.settings-group-title')].map((t) => t.textContent)

afterEach(() => {
  cleanup()
  Object.assign(read, { devices: null, timeZone: null, stats: null, published: published(false), location: { kind: 'off' }, publishing: true })
})

describe('Settings › About’s facts', () => {
  it('shows the zone, the attachments’ count, the publishing account, where you are and the keys that are fixed', () => {
    read.timeZone = 'Europe/Lisbon'
    read.stats = { files: 12, bytes: 3_500_000, unused: [], held: null }
    read.published = published(true, [{ domain: 'notes.example', handle: 'ana', author: 'a'.repeat(64), registration: 'open' }])
    read.location = { kind: 'found', accuracy: 25 }
    render(<AboutFacts />)
    expect(titles()).toEqual(['Time zone', 'Attachments', 'Publishing', 'Places', 'Fixed shortcuts'])
    expect(screen.getByTestId('workspace-time-zone').textContent).toBe('Europe/Lisbon')
    expect(rows().join('|')).toContain('In the workspace folder12 files · 3.3 MB')
    expect(rows().join('|')).toContain('Handle@ana@notes.example|Instancenotes.example')
    expect(rows().join('|')).toContain('Where you areAleph knows where you are, to within about 30 metres.')
    expect(rows().slice(-2)).toEqual([`Settings${formatKeys('Mod+,')}`, `Select all${formatKeys('Mod+A')}`])
    // Nothing here is changed.
    expect(document.querySelectorAll('button, input, [role="switch"]')).toHaveLength(0)
  })

  // Backlog #2347: where publishing isn't offered the handle stays, for sharing, under no Publishing title.
  it('shows the account with no Publishing title where publishing isn’t offered', () => {
    read.publishing = false
    read.published = published(true, [{ domain: 'notes.example', handle: 'ana', author: 'a'.repeat(64), registration: 'open' }])
    render(<AboutFacts />)
    expect(titles()).not.toContain('Publishing')
    expect(rows().join('|')).toContain('Handle@ana@notes.example|Instancenotes.example')
  })

  it('leaves out what there is nothing to say of: no zone, no account, no reading, or a location the system keeps from Aleph', () => {
    read.location = { kind: 'denied' }
    render(<AboutFacts />)
    expect(titles()).toEqual(['Attachments', 'Fixed shortcuts'])
  })

  it('lists the devices that share the workspace', () => {
    read.devices = {
      list: {
        thisComputer: 'This Mac',
        devices: [{ id: 'a', name: 'Studio', kind: 'desktop', self: true, open: true, heardAt: null, writes: true }],
      },
      now: 0,
    }
    render(<AboutFacts />)
    expect(titles()[0]).toBe('Devices')
    expect(rows()[0]).toBe('StudioThis Mac. Writes the workspace’s files.')
  })
})
