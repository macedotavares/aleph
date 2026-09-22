// An error you cannot attribute is an error you cannot fix.
//
// All 90-odd renderer operations share one Electron channel, so the log line
// Electron writes names `aleph:invoke` every time. Twenty failures were
// logged in one September 2026 session as `Error: NotFound:` — no operation,
// no argument, no stack past the wrapper — and diagnosing a save that never
// landed cost most of an afternoon partly because of it.

import { describe, expect, it } from 'vitest'
import { AppError } from '../services/context.js'
import { ipcFailure, summariseArgs } from './failure.js'

describe('summariseArgs', () => {
  it('names each argument and its value', () => {
    expect(summariseArgs({ blockId: 'abc', kind: null })).toBe('blockId="abc", kind=null')
  })

  it('distinguishes an empty string from an absent one', () => {
    // The failure that prompted this: a blank id read as "nothing is wrong
    // with the argument" when the argument was the whole problem.
    expect(summariseArgs({ id: '' })).toBe('id=""')
    expect(summariseArgs({ id: undefined })).toBe('id=undefined')
  })

  it('truncates a long value instead of filling the log with it', () => {
    const out = summariseArgs({ content: 'x'.repeat(500) })
    expect(out.length).toBeLessThan(120)
    expect(out).toContain('…')
  })

  it('caps the whole summary', () => {
    const args = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`key${i}`, `value${i}`]))
    const out = summariseArgs(args)
    expect(out.length).toBeLessThan(400)
    expect(out).toMatch(/…\+\d+ more$/)
  })

  it('survives an argument that cannot be serialised', () => {
    const cyclic: Record<string, unknown> = {}
    cyclic['self'] = cyclic
    expect(() => summariseArgs({ cyclic })).not.toThrow()
  })

  it('says nothing for a call with no arguments', () => {
    expect(summariseArgs({})).toBe('')
    expect(summariseArgs(undefined)).toBe('')
  })
})

describe('ipcFailure', () => {
  it('names the operation and the arguments it was called with', () => {
    const err = ipcFailure('set_search_query', { blockId: 'abc' }, AppError.notFound('abc'))
    expect(err.message).toContain('set_search_query')
    expect(err.message).toContain('blockId="abc"')
  })

  it('keeps the service prefix at the front', () => {
    // Anything matching on `NotFound:` / `Database error:` still matches.
    const err = ipcFailure('get_block', { id: 'abc' }, AppError.notFound('abc'))
    expect(err.message.startsWith('NotFound: abc')).toBe(true)
  })

  it('keeps the original error reachable', () => {
    const original = AppError.notFound('abc')
    expect(ipcFailure('get_block', {}, original).cause).toBe(original)
  })

  it('reports the throw site, not the wrapper', () => {
    const original = new Error('boom')
    original.stack = 'Error: boom\n    at theRealThrowSite (blocks.ts:864:11)'
    expect(ipcFailure('get_block', {}, original).stack).toContain('theRealThrowSite')
  })

  it('says something when the thrown error carries no message', () => {
    const err = ipcFailure('get_block', { id: '' }, new Error(''))
    expect(err.message).toContain('no detail')
    expect(err.message).toContain('get_block')
  })

  it('handles a non-Error throw', () => {
    expect(ipcFailure('get_block', {}, 'just a string').message).toContain('just a string')
  })
})

describe('AppError with a blank identifier', () => {
  it('describes the hole instead of trailing off after the colon', () => {
    // `NotFound: ` was the exact message logged twenty times.
    expect(AppError.notFound('').message).toBe('NotFound: (empty identifier)')
    expect(AppError.notFound('   ').message).toContain('blank identifier')
  })

  it('leaves a real identifier alone', () => {
    expect(AppError.notFound('88880b2f').message).toBe('NotFound: 88880b2f')
  })
})
