import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  PHONE_ENGINE_VERSION,
  type PageSnapshot,
  type PhoneCall,
  type PhoneCaptured,
  type PhoneFrame,
  type PhoneNodesAsk,
  type PhoneOpen,
  type PhonePageAsk,
  type PhonePhase,
  type PhoneSearchAsk,
  type PhoneSearchFound,
  type PhoneSearchHit,
  type PhoneState,
  type PhoneStep,
} from './phone-engine.js'
import type { SnapshotNode } from './snapshot.js'

const AT = 1_700_000_000_000
const times = { created: AT, updated: AT }

const searchNode: SnapshotNode = { title: 'What visitors said about the pond', ...times, kind: 'search', byMeaning: true }
const row: SnapshotNode = { title: 'Order gravel for the pond path', note: 'Ask about the pale kind', ...times, task: 'todo' }

const frame: PhoneFrame = {
  roots: { home: 'home', library: 'library', calendar: 'calendar', tags: 'tags', pinned: ['garden'] },
  days: { '2026-10-20': 'day' },
  tags: { plant: { id: 'plant' } },
  fields: { colour: { name: 'colour', label: 'Colour', type: 'free', multi: false } },
  calendarTags: { day: 'plant' },
}

const page: PageSnapshot = {
  version: 1,
  writtenAt: AT,
  orgSha256: '',
  resultsSha256: '',
  ...frame,
  nodes: { garden: { title: 'Garden', ...times, rows: [{ id: 'gravel' }, { id: 'pond' }] }, gravel: row, pond: searchNode },
}

const hit: PhoneSearchHit = { id: 'gravel', path: ['home', 'garden'], marks: [[6, 6]], noteMarks: [[0, 3]] }

/**
 * One value of each type, by the type's name. Every optional field is given,
 * so a decoder is tried on each, whatever phase would hold it.
 */
const values = {
  PhoneCall: 'open' satisfies PhoneCall,
  PhoneOpen: {
    folder: '/workspace',
    data: '/data',
    zone: 'Europe/Lisbon',
    device: { id: null, name: 'iPhone' },
  } satisfies PhoneOpen,
  PhonePhase: 'ready' satisfies PhonePhase,
  PhoneState: {
    version: PHONE_ENGINE_VERSION,
    phase: 'reading',
    blocks: 4000,
    heardAt: AT,
    waiting: { here: 41, of: 64 },
    reading: { done: 4000, of: 12000 },
    failure: 'The folder could not be read.',
    more: true,
  } satisfies PhoneState,
  PhoneStep: {
    state: { version: PHONE_ENGINE_VERSION, phase: 'ready', blocks: 12000, heardAt: null, more: false },
    changed: ['gravel'],
    whole: false,
  } satisfies PhoneStep,
  PhoneFrame: frame,
  PhonePageAsk: { id: 'garden', open: ['gravel'] } satisfies PhonePageAsk,
  PageSnapshot: page,
  PhoneNodesAsk: { ids: ['gravel', 'pond'] } satisfies PhoneNodesAsk,
  PhoneSearchAsk: { text: 'gravel', limit: 50 } satisfies PhoneSearchAsk,
  PhoneSearchHit: hit,
  PhoneSearchFound: {
    hits: [hit],
    nodes: { home: { title: 'Home', ...times }, garden: { title: 'Garden', ...times }, gravel: row },
  } satisfies PhoneSearchFound,
  PhoneCaptured: { id: 'gravel', changed: ['gravel', 'day'] } satisfies PhoneCaptured,
}

describe("the phone engine's contract", () => {
  // The phone's tests decode it: written again with `ALEPH_WRITE_FIXTURES=1`,
  // otherwise the committed copy must be what this run writes.
  it('writes one value of each type into the fixture Swift decodes', () => {
    const file = new URL('../../fixtures/phone-engine.json', import.meta.url)
    const text = `${JSON.stringify(values, null, 2)}\n`
    if (process.env['ALEPH_WRITE_FIXTURES'] === '1') writeFileSync(file, text)
    expect(
      readFileSync(file, 'utf8'),
      'packages/shared/fixtures/phone-engine.json differs from the types here: run this test with ALEPH_WRITE_FIXTURES=1, read the diff and commit it',
    ).toBe(text)
  })
})
