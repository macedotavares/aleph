import { describe, expect, it } from 'vitest'
import type { SemanticStatus } from '@aleph/shared'
import { gettingReadyLine, meaningLine } from './meaning-status.js'

const status = (s: Partial<SemanticStatus>): SemanticStatus => ({ model: 'm', indexed: 0, total: 0, indexing: false, error: null, ...s })

describe('what Settings › Workspace says of search by meaning (EA9)', () => {
  it('counts nodes, with thousands separators and the time left, the Mac’s faster hours named on the Mac alone', () => {
    const building = status({ pass: { kind: 'build', done: 1200, of: 4000, secondsLeft: 180 } })
    expect(meaningLine(building, true)).toBe(
      'Getting ready: 1,200 of 4,000 nodes, about 3 minutes left… Aleph does this in the background. It goes faster while your Mac is plugged in and you’re away.',
    )
    expect(meaningLine(building, false)).toBe('Getting ready: 1,200 of 4,000 nodes, about 3 minutes left… Aleph does this in the background.')
    expect(meaningLine(status({ pass: { kind: 'build', done: 0, of: 1, secondsLeft: null } }), false)).toBe('Getting ready: 0 of 1 node… Aleph does this in the background.')
    expect(meaningLine(status({ pass: { kind: 'check', done: 900, of: 102477, secondsLeft: null } }))).toBe('Checking that it’s up to date: 900 of 102,477 nodes…')
  })

  it('says when it is up to date', () => {
    expect(meaningLine(status({ indexed: 102477, total: 102477 }))).toBe('Up to date: 102,477 nodes.')
    expect(meaningLine(status({ indexed: 1, total: 1 }))).toBe('Up to date: 1 node.')
    expect(meaningLine(status({}))).toBe('Up to date.')
  })

  it('says what to do when it stopped, and leaves the worker’s reason to the log', () => {
    const line = meaningLine(status({ error: 'The semantic index stopped (exit 9)' }))
    expect(line).toBe('Search by meaning stopped. Aleph tries again by itself. If it stays stopped, quit Aleph and open it again.')
    expect(line).not.toContain('exit')
    expect(meaningLine(status({ model: null }))).toBe('This build of Aleph has no search by meaning.')
  })

  it('says how far it has got where it can’t find everything yet: the search box, Related and a search node’s setup (EA15d)', () => {
    expect(gettingReadyLine({ indexed: 1200, total: 4000 })).toBe('Search by meaning is getting ready: 1,200 of 4,000 nodes…')
    expect(gettingReadyLine({ indexed: 0, total: 1 })).toBe('Search by meaning is getting ready: 0 of 1 node…')
    expect(gettingReadyLine({ indexed: 0, total: 0 })).toBe('Search by meaning is getting ready…')
    expect(gettingReadyLine({ indexed: 4000, total: 4000 })).toBe('Search by meaning is getting ready…')
    expect(gettingReadyLine(null)).toBe('Search by meaning is getting ready…')
  })
})
