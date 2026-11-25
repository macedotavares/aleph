import { describe, expect, it } from 'vitest'
import type { WorkspaceDevice } from '@aleph/shared'
import { deviceLine } from './device-line.js'

const NOW = new Date(2026, 10, 6, 15, 30).getTime()
const device = (d: Partial<WorkspaceDevice>): WorkspaceDevice => ({ id: 'x', name: 'Miguel’s iMac', kind: 'desktop', self: false, heardAt: NOW, open: false, writes: false, ...d })

describe('what Settings › Workspace says of a device (EA13c)', () => {
  it('names this computer by the platform’s word, and marks the one that writes the files', () => {
    expect(deviceLine(device({ self: true, open: true, writes: true }), 'This Mac', NOW)).toBe('This Mac. Writes the workspace’s files.')
    expect(deviceLine(device({ self: true, open: true }), 'This PC', NOW)).toBe('This PC.')
    expect(deviceLine(device({ open: true, writes: true }), 'This Mac', NOW)).toBe('Open now. Writes the workspace’s files.')
  })

  it('says when another was last heard from, and since when after a day, the day as the Calendar names it', () => {
    expect(deviceLine(device({ heardAt: new Date(2026, 10, 6, 14, 3).getTime() }), 'This Mac', NOW)).toBe('Last heard from at 14:03.')
    expect(deviceLine(device({ heardAt: new Date(2026, 10, 5, 22, 10).getTime() }), 'This Mac', NOW)).toBe('Last heard from yesterday at 22:10.')
    expect(deviceLine(device({ heardAt: new Date(2026, 10, 4, 9, 0).getTime() }), 'This Mac', NOW)).toBe('Not heard from since Wednesday, 4 November.')
    expect(deviceLine(device({ heardAt: new Date(2025, 11, 30, 9, 0).getTime() }), 'This Mac', NOW)).toBe('Not heard from since Tuesday, 30 December 2025.')
    expect(deviceLine(device({ heardAt: null }), 'This Mac', NOW)).toBe('Not heard from yet.')
    expect(deviceLine(device({ kind: 'phone', open: true }), 'This Mac', NOW)).toBe('A phone. Open now.')
  })
})
