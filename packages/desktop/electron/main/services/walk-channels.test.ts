// The walk log's channel map (TR2, docs/plans/trails.md) names every IPC
// channel, so a channel added or renamed in the registry fails here until it
// is read as a read or a write.
import { describe, expect, it } from 'vitest'
import { CHANNEL_NAMES } from '../ipc/registry.js'
import { CHANNELS } from './walk-channels.js'

describe('the walk log’s channel map', () => {
  it('names every channel the registry routes', () => {
    expect(CHANNEL_NAMES.filter(c => !(c in CHANNELS))).toEqual([])
  })

  it('names no channel the registry lacks', () => {
    expect(Object.keys(CHANNELS).filter(c => !CHANNEL_NAMES.includes(c))).toEqual([])
  })
})
