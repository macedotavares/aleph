import { describe, expect, it } from 'vitest'
import { inboxDeleteProblems, inboxReadProblems } from './inbox-request-format.js'

type Json = Record<string, unknown>

const KEY = 'a'.repeat(64)
const SIG = 'b'.repeat(128)
const AT = '2026-12-24T11:59:30Z'

const signer = { device: KEY, statement: { v: 1, purpose: 'device', issuer: KEY, subject: KEY, issued_at: AT, sig: SIG } }
const asked = { v: 1, domain: 'aleph.example', person: KEY, asked_at: AT, nonce: 'c'.repeat(64) }
const read = (over: Json = {}): Json => ({ read: { ...asked, ...over }, sig: SIG, signer })
const wiped = (over: Json = {}): Json => ({ delete: { ...asked, from: KEY, room: KEY, sent_at: '2026-12-23T10:15:00Z', ...over }, sig: SIG, signer })

/** The field each sentence names, which is its first word. */
const fields = (problems: string[]): string[] => problems.map((problem) => problem.split(' ')[0] ?? '')

describe('inboxReadProblems', () => {
  it('finds nothing wrong with a request to read', () => {
    expect(inboxReadProblems(read())).toEqual([])
  })

  it.each([
    ['domain', 'Aleph.Example'],
    ['person', 'A'.repeat(64)],
    ['asked_at', '2026-12-24T11:59:30.000Z'],
    ['nonce', 'c'.repeat(63)],
    ['nonce', 'C'.repeat(64)],
  ])('names %s when it is %j', (member, value) => {
    expect(fields(inboxReadProblems(read({ [member]: value })))).toEqual([`read.${member}`])
  })

  it('refuses a missing signature, a proof that names no device and a request to delete', () => {
    expect(inboxReadProblems({ ...read(), sig: undefined })).not.toEqual([])
    expect(inboxReadProblems({ ...read(), signer: { statement: signer.statement } })).not.toEqual([])
    expect(inboxReadProblems(wiped())).not.toEqual([])
  })

  it.each([null, 'read', [], {}])('answers a sentence for %j, and never throws', (value) => {
    expect(inboxReadProblems(value)).not.toEqual([])
  })
})

describe('inboxDeleteProblems', () => {
  it('finds nothing wrong with a request to delete', () => {
    expect(inboxDeleteProblems(wiped())).toEqual([])
  })

  it.each([
    ['domain', 'no domain'],
    ['person', 'ana'],
    ['from', 'bea'],
    ['room', KEY.slice(1)],
    ['sent_at', '23 December'],
    ['asked_at', 1_798_113_570],
    ['nonce', ''],
  ])('names %s when it is %j', (member, value) => {
    expect(fields(inboxDeleteProblems(wiped({ [member]: value })))).toEqual([`delete.${member}`])
  })

  it('names every field that is wrong, and refuses a request to read', () => {
    expect(fields(inboxDeleteProblems(wiped({ from: 1, room: 2, sent_at: 3 })))).toEqual(['delete.from', 'delete.room', 'delete.sent_at'])
    expect(inboxDeleteProblems(read())).not.toEqual([])
  })
})
