// The values the phone's reference host makes (`phone-host.ts`,
// `phone-host-loro.ts`; M6, docs/plans/m6-phone-peer.md): each in the
// engine's realm, so a test that runs the bundle in a context of its own gets
// a Uint8Array or an Error that passes `instanceof` there, and the checks of
// the arguments every Swift port makes.

import { types } from 'node:util'

/** The constructors a host makes values with: the engine's realm's. */
export interface Realm {
  Uint8Array: Uint8ArrayConstructor
  Error: ErrorConstructor
  TypeError: TypeErrorConstructor
  RangeError: RangeErrorConstructor
}

/** Values in the engine's realm, and the checks of the arguments every Swift port makes (`Bridge.swift`). */
export class Values {
  constructor(private readonly realm: Realm) {}

  bytes(from: Uint8Array): Uint8Array {
    const out = new this.realm.Uint8Array(from.length)
    out.set(from)
    return out
  }

  error(kind: 'Error' | 'TypeError' | 'RangeError', message: string, fields: Record<string, unknown> = {}): Error {
    return Object.assign(new this.realm[kind](message), fields)
  }

  /** An argument that must be a whole number. */
  integer(value: unknown, what: string): number {
    if (typeof value !== 'number') throw this.error('TypeError', `${what} must be a number`)
    if (!Number.isSafeInteger(value) && !(Number.isInteger(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER))
      throw this.error('RangeError', `${what} must be a whole number`)
    return value
  }

  /** An argument that must be text. */
  string(value: unknown, what: string): string {
    if (typeof value !== 'string') throw this.error('TypeError', `${what} must be text`)
    return value
  }
}

/** The bytes of a typed array or an ArrayBuffer, of any realm; null for any other value. */
export function bytesIn(value: unknown): Uint8Array | null {
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
  if (types.isArrayBuffer(value)) return new Uint8Array(value)
  return null
}
