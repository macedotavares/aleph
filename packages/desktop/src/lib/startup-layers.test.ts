import { describe, expect, it } from 'vitest'
import type { WorkspaceStatus } from '@aleph/shared'
import { nextStartupLayers, startupKind, withoutStartupLayer, type StartupLayer } from './startup-layers.js'

const at = (status: WorkspaceStatus['status'], extra: Partial<WorkspaceStatus> = {}): WorkspaceStatus => ({
  path: '/w/home.org',
  dir: '/w',
  status,
  ...extra,
})

const start: StartupLayer[] = [{ key: 0, kind: 'ground', status: null, leaving: false }]

describe('the startup screens as layers (#1380)', () => {
  it('names the screen each status shows, and none once the workspace is ready', () => {
    expect(startupKind(null)).toBe('ground')
    expect(startupKind(at('opening'))).toBe('opening')
    expect(startupKind(at('not_configured'))).toBe('setup')
    expect(startupKind(at('unreadable'))).toBe('setup')
    expect(startupKind(at('ready'))).toBeNull()
  })

  it('sends the ground out under the opening wait, and the wait out over the workspace', () => {
    const opening = nextStartupLayers(start, at('opening'), 1)
    expect(opening).toEqual([
      { key: 0, kind: 'ground', status: null, leaving: true },
      { key: 1, kind: 'opening', status: at('opening'), leaving: false },
    ])
    const ready = nextStartupLayers(withoutStartupLayer(opening, 0), at('ready'), 2)
    expect(ready).toEqual([{ key: 1, kind: 'opening', status: at('opening'), leaving: true }])
    expect(withoutStartupLayer(ready, 1)).toEqual([])
  })

  it('keeps the shown screen, its key and its instance, when a status of its kind follows', () => {
    const missing = nextStartupLayers(start, at('missing'), 1)
    const unreadable = nextStartupLayers(missing, at('unreadable'), 2)
    expect(unreadable.filter((l) => !l.leaving)).toEqual([{ key: 1, kind: 'setup', status: at('unreadable'), leaving: false }])
  })

  it('lets a failure replace the opening wait while the wait fades over it', () => {
    const opening = nextStartupLayers([], at('opening'), 1)
    const failed = nextStartupLayers(opening, at('unreadable'), 2)
    expect(failed.map((l) => [l.kind, l.leaving])).toEqual([
      ['opening', true],
      ['setup', false],
    ])
    // The leaving one keeps the words it had.
    expect(failed[0]?.status).toEqual(at('opening'))
  })

  it('leaves a screen already leaving as it is when another goes', () => {
    const two = nextStartupLayers(nextStartupLayers(start, at('opening'), 1), at('unreadable'), 2)
    const three = nextStartupLayers(two, at('ready'), 3)
    expect(three.map((l) => [l.key, l.leaving])).toEqual([
      [0, true],
      [1, true],
      [2, true],
    ])
  })
})
