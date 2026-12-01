// The activity log's channel map names every IPC channel, so a channel added
// or renamed in the registry fails here until it is read as a read or a
// write.
import { describe, expect, it } from 'vitest'
import { CHANNEL_NAMES } from '../ipc/registry.js'
import { CHANNELS, READ, UPKEEP, isGesture } from './activity-channels.js'

describe('the activity log’s channel map', () => {
  it('names every channel the registry routes', () => {
    expect(CHANNEL_NAMES.filter(c => !(c in CHANNELS))).toEqual([])
  })

  it('names no channel the registry lacks', () => {
    expect(Object.keys(CHANNELS).filter(c => !CHANNEL_NAMES.includes(c))).toEqual([])
  })
})

// Which window calls move the role of writing the files (E103,
// docs/plans/e103-role-handover.md): your writes, and Aleph's upkeep never.
describe('your gestures', () => {
  it('are the writes the log keeps, a drag on the Graph and Reset layout; a read or Aleph’s upkeep is none', () => {
    expect(isGesture('update_block', { blockId: 'a', content: 'x' })).toBe(true)
    expect(isGesture('get_or_create_today', {})).toBe(false)
    expect(isGesture('get_or_create_date', { year: 2026, month: 12, day: 1 })).toBe(false)
    expect(isGesture('settle_labels', {})).toBe(false)
    expect(isGesture('history_cut', {})).toBe(false)
    expect(isGesture('open_graph', {})).toBe(false)
    const places = { seq: 1, slots: [0], x: [1], y: [2] }
    expect(isGesture('save_graph_places', { places: { ...places, whole: true } })).toBe(false)
    expect(isGesture('save_graph_places', { places })).toBe(true)
    expect(isGesture('clear_graph_positions', {})).toBe(true)
  })

  it('answer for every channel the registry routes, as the log reads it', () => {
    for (const channel of CHANNEL_NAMES) {
      const use = CHANNELS[channel]
      const expected = channel === 'clear_graph_positions' || channel === 'save_graph_places' || (use !== READ && use !== UPKEEP)
      expect(isGesture(channel, {}), channel).toBe(expected)
    }
  })
})
