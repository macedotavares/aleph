// The globals the phone's host installs before it runs the engine's bundle
// (M6, docs/plans/m6-phone-peer.md, step 3): `__sqlite` (the system's
// SQLite), `__fs` (the folder and the phone's data), `__host` (the clocks,
// random bytes and the log), and `__loro` (Loro, step 5). Each port names
// the calls it makes of its global in a table at its top, and finds the
// global here when it first calls it, so a port can be imported where no
// host runs (Node, the tests) and fails only when it is used there.

/** The host's global `name`, or an error naming it; each port reads it as the table at its top says. */
export function hostGlobal(name: '__sqlite' | '__fs' | '__host' | '__loro'): object {
  const found = (globalThis as Record<string, unknown>)[name]
  if (typeof found !== 'object' || found === null) throw new Error(`the phone's host gives no ${name}`)
  return found
}

/** Bytes as the host takes them, an ArrayBuffer of their own (decision 8: bytes cross as array buffers). */
export function hostBytes(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer instanceof ArrayBuffer && bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? bytes.buffer
    : new Uint8Array(bytes).buffer
}

/** The error a port throws for a call the phone can't make: a Mac's tool, a probe, a thread. */
export function notOnThePhone(call: string): never {
  throw new Error(`not on the phone: ${call}`)
}
