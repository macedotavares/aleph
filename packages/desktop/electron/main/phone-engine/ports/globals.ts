// The globals Node gives the engine's files and JavaScriptCore doesn't (M6,
// docs/plans/m6-phone-peer.md, step 4), installed where they are missing, so
// under Node (the tests) nothing changes: text codecs, random values,
// `structuredClone`, `performance`, `Buffer`, `process` (no environment, the
// platform `ios`), the timers, and a `console` that writes the phone's log.
//
// JavaScriptCore runs promises' work when a call returns to Swift, and has
// no loop for the timers: `turn()` is that loop's one turn, which `entry.ts`
// runs after each call, so work put off with `setImmediate` or a timer that
// is due runs before the call answers.

import { hostGlobal } from './host.js'
import { Buffer } from './node-buffer.js'
import { randomUUID } from './node-crypto.js'
import { decodeUtf8, encodeUtf8 } from './utf8.js'

/** The host port's calls this file makes (`HostPort.swift`, step 3). */
interface HostPort {
  /** A monotonic clock in ms, with fractions. */
  monotonic(): number
  /** `n` random bytes from the system's generator. */
  random(n: number): ArrayBuffer
  /** One line of the phone's log, at its level. */
  log(level: 'log' | 'info' | 'warn' | 'error', line: string): void
}

const host = (): HostPort => hostGlobal('__host') as HostPort

class PhoneTextEncoder {
  readonly encoding = 'utf-8'
  encode(text = ''): Uint8Array {
    return encodeUtf8(text)
  }
}

class PhoneTextDecoder {
  readonly encoding = 'utf-8'
  readonly fatal: boolean
  readonly ignoreBOM: boolean

  constructor(label = 'utf-8', options: { fatal?: boolean; ignoreBOM?: boolean } = {}) {
    if (!['utf-8', 'utf8', 'unicode-1-1-utf-8'].includes(label.toLowerCase())) throw new RangeError(`not on the phone: TextDecoder('${label}')`)
    this.fatal = options.fatal === true
    this.ignoreBOM = options.ignoreBOM === true
  }

  decode(input?: ArrayBuffer | ArrayBufferView): string {
    if (input === undefined) return ''
    const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
    const bom = !this.ignoreBOM && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf
    return decodeUtf8(bom ? bytes.subarray(3) : bytes, this.fatal)
  }
}

/** The values a structured clone copies: what the engine's files clone is data read from JSON and settings. */
function cloned(value: unknown, seen: Map<object, unknown>): unknown {
  if (typeof value === 'function' || typeof value === 'symbol') throw new TypeError(`${typeof value} could not be cloned`)
  if (typeof value !== 'object' || value === null) return value
  const again = seen.get(value)
  if (again !== undefined) return again
  if (value instanceof Date) return new Date(value.getTime())
  if (value instanceof RegExp) return new RegExp(value.source, value.flags)
  if (value instanceof ArrayBuffer) return value.slice(0)
  if (ArrayBuffer.isView(value)) return new (value.constructor as new (v: unknown) => unknown)(value)
  if (value instanceof Map) {
    const out = new Map<unknown, unknown>()
    seen.set(value, out)
    for (const [k, v] of value) out.set(cloned(k, seen), cloned(v, seen))
    return out
  }
  if (value instanceof Set) {
    const out = new Set<unknown>()
    seen.set(value, out)
    for (const v of value) out.add(cloned(v, seen))
    return out
  }
  const out: Record<string, unknown> | unknown[] = Array.isArray(value) ? [] : {}
  seen.set(value, out)
  for (const [k, v] of Object.entries(value)) (out as Record<string, unknown>)[k] = cloned(v, seen)
  return out
}

function getRandomValues<T extends ArrayBufferView>(array: T): T {
  const bytes = new Uint8Array(host().random(array.byteLength))
  new Uint8Array(array.buffer, array.byteOffset, array.byteLength).set(bytes)
  return array
}

/** One line of text from a console call's arguments. */
function line(args: readonly unknown[]): string {
  return args
    .map((a) => {
      if (typeof a === 'string') return a
      if (a instanceof Error) return a.stack ?? `${a.name}: ${a.message}`
      // JSON has no text for these: their own text stands in.
      if (a === undefined || typeof a === 'function' || typeof a === 'symbol' || typeof a === 'bigint') return String(a)
      try {
        return JSON.stringify(a)
      } catch {
        // why: a value that holds itself has no JSON; the line says so in its place.
        return '[a value that holds itself]'
      }
    })
    .join(' ')
}

// --- the loop's one turn --------------------------------------------------

const immediates = new Map<number, () => void>()
const timers = new Map<number, { due: number; run: () => void }>()
let nextHandle = 1

/** The immediates waiting now, then the timers due; work these queue waits for the next turn. A callback that throws is logged, and the rest run. */
export function turn(): void {
  const ready = [...immediates.values()]
  immediates.clear()
  const now = performance.now()
  for (const [handle, timer] of timers)
    if (timer.due <= now) {
      timers.delete(handle)
      ready.push(timer.run)
    }
  for (const run of ready)
    try {
      run()
    } catch (err) {
      // why: Node would end the process on it; the phone's engine logs it and goes on, as the call that queued it has answered.
      console.error('[engine] work put off to a later turn failed:', err)
    }
}

function setImmediate(fn: (...args: unknown[]) => void, ...args: unknown[]): number {
  const handle = nextHandle++
  immediates.set(handle, () => {
    fn(...args)
  })
  return handle
}

function setTimeout(fn: (...args: unknown[]) => void, ms = 0, ...args: unknown[]): number {
  const handle = nextHandle++
  timers.set(handle, {
    due: performance.now() + ms,
    run: () => {
      fn(...args)
    },
  })
  return handle
}

function clearImmediate(handle: unknown): void {
  if (typeof handle === 'number') immediates.delete(handle)
}

function clearTimeout(handle: unknown): void {
  if (typeof handle === 'number') timers.delete(handle)
}

// --- installed where missing ----------------------------------------------

/** Sets a global the context lacks, and leaves one it has. */
function lacking(name: string, value: unknown): void {
  if (Reflect.get(globalThis, name) === undefined) Reflect.set(globalThis, name, value)
}

lacking('TextEncoder', PhoneTextEncoder)
lacking('TextDecoder', PhoneTextDecoder)
lacking('crypto', { getRandomValues, randomUUID })
lacking('structuredClone', (value: unknown) => cloned(value, new Map()))
lacking('performance', { now: () => host().monotonic(), timeOrigin: Date.now() })
lacking('queueMicrotask', (fn: () => void) => {
  void Promise.resolve().then(fn)
})
lacking('Buffer', Buffer)
lacking('process', { env: {}, platform: 'ios' })
lacking('setImmediate', setImmediate)
lacking('clearImmediate', clearImmediate)
lacking('setTimeout', setTimeout)
lacking('clearTimeout', clearTimeout)

// JavaScriptCore has a console that writes nowhere a phone can read: inside the host, the log is the host's.
if (Reflect.get(globalThis, '__host') !== undefined)
  Reflect.set(globalThis, 'console', {
    log: (...args: unknown[]) => {
      host().log('log', line(args))
    },
    info: (...args: unknown[]) => {
      host().log('info', line(args))
    },
    warn: (...args: unknown[]) => {
      host().log('warn', line(args))
    },
    error: (...args: unknown[]) => {
      host().log('error', line(args))
    },
    debug: () => {},
  })
