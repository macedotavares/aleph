import { describe, expect, it } from 'vitest'
import { inboxNoteProblems } from './inbox-note-format.js'

type Json = Record<string, unknown>

const KEY = 'a'.repeat(64)
const SIG = 'b'.repeat(128)
const AT = '2026-12-24T11:59:30Z'

const signer = { device: KEY, statement: { v: 1, purpose: 'device', issuer: KEY, subject: KEY, issued_at: AT, sig: SIG } }
const note = (over: Json = {}): Json => ({
  note: { v: 1, person: KEY, domain: 'aleph.example', written_at: AT, ...over },
  sig: SIG,
  signer,
})

/** The field each sentence names, which is its first word. */
const fields = (problems: string[]): string[] => problems.map((problem) => problem.split(' ')[0] ?? '')

describe('inboxNoteProblems', () => {
  it('finds nothing wrong with a note', () => {
    expect(inboxNoteProblems(note())).toEqual([])
  })

  it.each([
    ['v', 2],
    ['person', 'A'.repeat(64)],
    ['domain', 'Aleph.Example'],
    ['written_at', '2026-12-24T11:59:30.000Z'],
  ])('names %s when it is %j', (member, value) => {
    expect(fields(inboxNoteProblems(note({ [member]: value })))).toEqual([`note.${member}`])
  })

  it('refuses a missing signature and a proof that names no device', () => {
    expect(fields(inboxNoteProblems({ ...note(), sig: undefined }))).toEqual(['sig'])
    expect(fields(inboxNoteProblems({ ...note(), signer: { statement: signer.statement } }))).toEqual(['signer.device'])
  })

  it.each([null, 'note', [], {}])('answers a sentence for %j, and never throws', (value) => {
    expect(inboxNoteProblems(value)).not.toEqual([])
  })
})
