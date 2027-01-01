import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { formatInviteLink } from '../shared-node-link.js'
import { acceleratorOf, captureDay, draftToSave, isPhoneCapture, newCaptureDraft, QUICK_CAPTURE_KEYS } from './capture.js'

const ID = 'c0000000-0000-4000-a000-000000000001'
const capture = (patch: Record<string, unknown> = {}) => ({
  version: 1,
  day: '2026-10-20',
  draft: { ...newCaptureDraft(ID, 1_760_950_200_000), content: 'Call Ana' },
  ...patch,
})

describe('isPhoneCapture', () => {
  it('reads a capture as the phone writes it, its id in either case', () => {
    expect(isPhoneCapture(capture())).toBe(true)
    expect(isPhoneCapture(capture({ draft: { ...capture().draft, id: ID.toUpperCase() } }))).toBe(true)
    expect(isPhoneCapture(JSON.parse(JSON.stringify(capture())))).toBe(true)
  })

  it('reads the capture the phone app writes (packages/mobile, CaptureWriter.swift)', () => {
    const file = readFileSync(new URL('../../fixtures/phone-capture.json', import.meta.url), 'utf8')
    expect(isPhoneCapture(JSON.parse(file))).toBe(true)
  })

  it('refuses another version, or no draft', () => {
    expect(isPhoneCapture(capture({ version: 2 }))).toBe(false)
    expect(isPhoneCapture(capture({ draft: undefined }))).toBe(false)
    expect(isPhoneCapture(capture({ draft: { ...capture().draft, tags: 'idea' } }))).toBe(false)
    expect(isPhoneCapture(null)).toBe(false)
    expect(isPhoneCapture('{"version":1}')).toBe(false)
  })

  it('refuses an id the org file could not carry as an :ID:', () => {
    for (const id of ['', 'not-a-uuid', `${ID}\n:ID: other`, ` ${ID}`]) {
      expect(isPhoneCapture(capture({ draft: { ...capture().draft, id } }))).toBe(false)
    }
  })

  it('refuses a day that is no date', () => {
    for (const day of ['2026-02-30', '2026-13-01', '20-10-2026', '2026-10-20 ', '2026-10-20T09:00', '2026-10-20/2026-10-21', 20261020]) {
      expect(isPhoneCapture(capture({ day }))).toBe(false)
    }
  })
})

// backlog #2430: an invitation carries what joins its node, so the draft's file never holds one.
describe('draftToSave', () => {
  const LINK = formatInviteLink({ relay: 'wss://relay.example/v1/relay', node: 'ab'.repeat(32), invite: 'cd'.repeat(16), secret: 'ef'.repeat(32) })
  const TAG = LINK.replace(/[^\p{L}\p{N}]+/gu, '_')
  const draft = { ...newCaptureDraft('00000000-0000-4000-8000-000000000001', 1), content: 'Call Ana', note: 'on Friday', tags: ['garden'] }

  it('leaves an invitation link out of the text, the note and the tags, and keeps the rest', () => {
    const held = { ...draft, content: `Call Ana ${LINK}, then ${LINK}`, note: `from [[${LINK}][Ana]]`, tags: ['garden', TAG] }
    const saved = draftToSave(held)
    expect(saved).toEqual({ ...draft, content: 'Call Ana , then ', note: 'from [[][Ana]]' })
    expect(JSON.stringify(saved)).not.toContain('ef'.repeat(32))
  })

  it('keeps a draft with no invitation as it is', () => {
    expect(draftToSave(draft)).toEqual(draft)
  })
})

describe('captureDay', () => {
  it('reads a day as a date', () => {
    expect(captureDay('2026-10-20')).toEqual({ y: 2026, m: 10, d: 20 })
    expect(captureDay('2024-02-29')).toEqual({ y: 2024, m: 2, d: 29 })
    expect(captureDay('2025-02-29')).toBeNull()
    expect(captureDay('')).toBeNull()
    // A year the calendar's headings can't carry.
    expect(captureDay('0999-01-01')).toBeNull()
  })
})

describe('acceleratorOf', () => {
  it('turns the default keys into the accelerator Electron registers', () => {
    expect(acceleratorOf(QUICK_CAPTURE_KEYS)).toBe('Control+Alt+Space')
  })

  it('reads Mod, letters, digits, arrows and symbols', () => {
    expect(acceleratorOf('Mod+Shift+K')).toBe('CommandOrControl+Shift+K')
    expect(acceleratorOf('Ctrl+Alt+7')).toBe('Control+Alt+7')
    expect(acceleratorOf('Alt+ArrowUp')).toBe('Alt+Up')
    expect(acceleratorOf('Mod+[')).toBe('CommandOrControl+[')
    expect(acceleratorOf('Mod++')).toBe('CommandOrControl+Plus')
    expect(acceleratorOf('Ctrl+Escape')).toBe('Control+Esc')
  })

  it('takes an F key alone', () => {
    expect(acceleratorOf('F13')).toBe('F13')
  })

  it('refuses keys every app types, and characters with no key of their own', () => {
    expect(acceleratorOf('Tab')).toBeNull()
    expect(acceleratorOf('Shift+ArrowUp')).toBeNull()
    expect(acceleratorOf('Shift+K')).toBeNull()
    expect(acceleratorOf('Ctrl+ç')).toBeNull()
  })
})
