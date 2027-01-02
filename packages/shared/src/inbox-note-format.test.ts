import { describe, expect, it } from 'vitest'
import { inboxNoteProblems } from './inbox-note-format.js'
import { MOST_NOTE_KEYS, MOST_NOTE_YES } from './types/inbox-note.js'

type Json = Record<string, unknown>

const KEY = 'a'.repeat(64)
const SIG = 'b'.repeat(128)
const AT = '2026-12-24T11:59:30Z'

const signer = { device: KEY, statement: { v: 1, purpose: 'device', issuer: KEY, subject: KEY, issued_at: AT, sig: SIG } }
const boxOf = (byte: number): string => Buffer.alloc(92, byte).toString('base64')
/** The hash of the `n`th of many invitations. */
const hashOf = (n: number): string => n.toString(16).padStart(64, '0')
const key = { of: 'c'.repeat(64), to: 'd'.repeat(64), box: boxOf(7) }
const note = (over: Json = {}): Json => ({
  note: { v: 1, person: KEY, domain: 'aleph.example', written_at: AT, keys: [key], yes: ['e'.repeat(64)], ...over },
  sig: SIG,
  signer,
})

/** The field each sentence names, which is its first word. */
const fields = (problems: string[]): string[] => problems.map((problem) => problem.split(' ')[0] ?? '')

describe('inboxNoteProblems', () => {
  it('finds nothing wrong with a note, nor with one that holds the domain alone', () => {
    expect(inboxNoteProblems(note())).toEqual([])
    expect(inboxNoteProblems(note({ keys: [], yes: [] }))).toEqual([])
  })

  it.each([
    ['v', 2],
    ['person', 'A'.repeat(64)],
    ['domain', 'Aleph.Example'],
    ['written_at', '2026-12-24T11:59:30.000Z'],
    ['keys', { 0: key }],
    ['keys', undefined],
    ['yes', 'e'.repeat(64)],
    ['yes', undefined],
  ])('names %s when it is %j', (member, value) => {
    expect(fields(inboxNoteProblems(note({ [member]: value })))).toEqual([`note.${member}`])
  })

  it.each([
    ['of', 'C'.repeat(64)],
    ['to', 'laptop'],
    ['box', Buffer.alloc(91, 7).toString('base64')],
    ['box', undefined],
  ])('names the %s of a key when it is %j', (member, value) => {
    expect(fields(inboxNoteProblems(note({ keys: [key, { ...key, of: hashOf(1), [member]: value }] })))).toEqual([`note.keys[1].${member}`])
  })

  it('names a key and a yes that are of no such form at all', () => {
    expect(fields(inboxNoteProblems(note({ keys: [null] })))).toEqual(['note.keys[0]'])
    expect(fields(inboxNoteProblems(note({ yes: [7, 'yes'] })))).toEqual(['note.yes[0]', 'note.yes[1]'])
  })

  it('refuses one key written twice, and takes a second box for the same invitation and computer', () => {
    expect(fields(inboxNoteProblems(note({ keys: [key, { ...key }] })))).toEqual(['note.keys[1]'])
    expect(inboxNoteProblems(note({ keys: [key, { ...key, box: boxOf(8) }] }))).toEqual([])
    expect(inboxNoteProblems(note({ keys: [key, { ...key, to: KEY }] }))).toEqual([])
  })

  it('refuses one yes written twice', () => {
    expect(fields(inboxNoteProblems(note({ yes: [hashOf(1), hashOf(2), hashOf(1)] })))).toEqual(['note.yes[2]'])
  })

  it('takes as many keys and as many yeses as a note may hold, and no more', () => {
    const keys = Array.from({ length: MOST_NOTE_KEYS + 1 }, (_, n) => ({ ...key, of: hashOf(n) }))
    const yes = Array.from({ length: MOST_NOTE_YES + 1 }, (_, n) => hashOf(n))
    expect(inboxNoteProblems(note({ keys: keys.slice(1), yes: yes.slice(1) }))).toEqual([])
    expect(fields(inboxNoteProblems(note({ keys })))).toEqual(['note.keys'])
    expect(fields(inboxNoteProblems(note({ yes })))).toEqual(['note.yes'])
  })

  it('refuses a missing signature and a proof that names no device', () => {
    expect(fields(inboxNoteProblems({ ...note(), sig: undefined }))).toEqual(['sig'])
    expect(fields(inboxNoteProblems({ ...note(), signer: { statement: signer.statement } }))).toEqual(['signer.device'])
  })

  it.each([null, 'note', [], {}])('answers a sentence for %j, and never throws', (value) => {
    expect(inboxNoteProblems(value)).not.toEqual([])
  })
})
