// What an IPC call carries, as the efficiency audit counts it (`audit.ts`;
// E105, docs/plans/e105-e106-graph-send-and-file-nodes.md).
//
// Electron sends a typed array or a buffer as its bytes (structured clone),
// with no JSON. Counted as JSON text, a byte array reads about 11 characters
// a byte (`"123456":255,`): the Graph's open at a million counted 125 M for
// 11.4 MB sent, and writing that text held the main process about half a
// second a reply. So binary counts by its byte length, the rest by its JSON
// text.

/** The size of `value` as sent: JSON text, each typed array, buffer or ArrayBuffer by its bytes; 0 for what JSON can't write. */
export function size(value: unknown): number {
  if (value === undefined) return 0
  let bytes = 0
  try {
    const text = JSON.stringify(value, function (this: Record<string, unknown>, key: string, v: unknown) {
      // `this[key]` is the value before its `toJSON` (a buffer's) ran.
      const raw = this[key]
      if (ArrayBuffer.isView(raw)) {
        bytes += raw.byteLength
        return 0
      }
      if (raw instanceof ArrayBuffer) {
        bytes += raw.byteLength
        return 0
      }
      return v
    })
    // A function alone writes no text: its length throws, and counts as 0 below.
    return text.length + bytes
  } catch {
    // why: a value JSON can't write (a cycle, a BigInt) is sent by structured clone or fails there; the audit counts it as 0.
    return 0
  }
}
