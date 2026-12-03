// The registry's handlers read their arguments by key (`a(x, 'id')`), and
// `a` checks nothing: a key the handler reads that the window does not send
// reaches the service as `undefined`, and a key the window sends that no
// handler reads is dropped without a word (MD18). This reads the registry's
// source and the window's calls in `src/lib/ipc.ts` side by side, so the two
// agree on every channel whose call is written out in full.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const { CHANNEL_NAMES } = await import('./ipc/registry.js')

const DESKTOP = resolve(import.meta.dirname, '../..')
const registrySource = readFileSync(resolve(DESKTOP, 'electron/main/ipc/registry.ts'), 'utf8')
const windowSource = readFileSync(resolve(DESKTOP, 'src/lib/ipc.ts'), 'utf8')

interface Reads {
  /** Keys the handler needs: `a(x, 'key')`. */
  required: Set<string>
  /** Keys whose type allows `undefined` or `null`, so the window may leave them out. */
  optional: Set<string>
  /** The handler hands its whole arguments on, so the keys it reads are not all named here. */
  whole: boolean
}

const READ = /\ba(?:<([^>(]*(?:<[^>]*>)?[^>(]*)>)?\(\s*x\s*,\s*'(\w+)'\)/g

/** What each handler of `UNCHECKED` reads from its arguments, by channel. */
function handlerReads(): Map<string, Reads> {
  const table = registrySource.slice(registrySource.indexOf('const UNCHECKED'), registrySource.indexOf('export const HANDLERS'))
  const [, ...parts] = table.split(/\n {2}([a-z][a-z_0-9]*): /)
  const out = new Map<string, Reads>()
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const text = parts[i + 1] ?? ''
    const reads: Reads = { required: new Set(), optional: new Set(), whole: false }
    let named = 0
    for (const m of text.matchAll(READ)) {
      named++
      const key = m[2]
      if (key === undefined) continue
      ;(/undefined|null/.test(m[1] ?? '') ? reads.optional : reads.required).add(key)
    }
    // The parameter `(c, x)` and the comments name `x` too; what is left is a use.
    const code = text.replace(/\/\/.*$/gm, '').replace(/\(c, x\) =>/, '')
    reads.whole = [...code.matchAll(/\bx\b/g)].length > named
    out.set(parts[i] ?? '', reads)
  }
  return out
}

/** The text of the braces opening at `from`, balanced. */
function balanced(text: string, from: number): string {
  let depth = 0
  for (let i = from; i < text.length; i++) {
    if (text[i] === '{') depth++
    else if (text[i] === '}' && --depth === 0) return text.slice(from + 1, i)
  }
  return ''
}

/** The top-level keys of an object literal's text: `a, b: 1, c: { d }` names a, b and c. */
function topKeys(literal: string): string[] {
  const keys: string[] = []
  let depth = 0
  let start = 0
  const take = (end: number) => {
    const key = /^\s*(?:\.\.\.)?([A-Za-z_]\w*)/.exec(literal.slice(start, end))?.[1]
    if (key !== undefined) keys.push(key)
  }
  for (let i = 0; i < literal.length; i++) {
    const c = literal[i]
    if (c === '{' || c === '(' || c === '[') depth++
    else if (c === '}' || c === ')' || c === ']') depth--
    else if (c === ',' && depth === 0) {
      take(i)
      start = i + 1
    }
  }
  take(literal.length)
  return keys
}

/** The keys each channel's call sends, per call; null for a call that passes its arguments as a variable. */
function windowCalls(): Map<string, Array<string[] | null>> {
  const out = new Map<string, Array<string[] | null>>()
  for (const m of windowSource.matchAll(/\binvoke(?:<[^(]*?>)?\(\s*'(\w+)'\s*(\)|,\s*)/g)) {
    const channel = m[1] ?? ''
    const after = m.index + m[0].length
    const call = m[2] === ')' ? [] : windowSource[after] === '{' ? topKeys(balanced(windowSource, after)) : null
    out.set(channel, [...(out.get(channel) ?? []), call])
  }
  return out
}

describe('the registry’s keys and the window’s calls', () => {
  const reads = handlerReads()
  const calls = windowCalls()

  it('are read from both sides in full: every channel has its handler read and its call found', () => {
    expect(reads.size).toBeGreaterThan(190)
    expect(reads.size).toBe(CHANNEL_NAMES.length)
    expect([...reads.keys()].sort()).toEqual([...CHANNEL_NAMES].sort())
    expect(calls.size).toBeGreaterThan(190)
    // Most handlers name every key they read, so the checks below hold them.
    expect([...reads.values()].filter((handler) => !handler.whole).length).toBeGreaterThan(150)
  })

  it('has a handler for every channel the window names', () => {
    expect([...calls.keys()].filter((channel) => !reads.has(channel))).toEqual([])
  })

  it('has the window send each key a handler needs, in every call written out in full', () => {
    const missing: string[] = []
    for (const [channel, handler] of reads) {
      for (const call of calls.get(channel) ?? []) {
        if (call === null) continue
        for (const key of handler.required) if (!call.includes(key)) missing.push(`${channel}: ${key}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('has a handler read each key the window sends, so none is dropped without a word', () => {
    const dropped: string[] = []
    for (const [channel, handler] of reads) {
      if (handler.whole) continue
      for (const call of calls.get(channel) ?? []) {
        for (const key of call ?? []) if (!handler.required.has(key) && !handler.optional.has(key)) dropped.push(`${channel}: ${key}`)
      }
    }
    expect(dropped).toEqual([])
  })
})
