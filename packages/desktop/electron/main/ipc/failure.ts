// Turning a handler throw into something you can act on.
//
// Every renderer call arrives on one channel, `aleph:invoke`, so Electron's
// own log line — "Error occurred in handler for 'aleph:invoke'" — names the
// same channel for all 90-odd operations. The wrapper used to re-throw
// `new Error(err.message)`, which dropped the operation, its arguments and
// the original stack. A real failure reached the log as:
//
//     Error occurred in handler for 'aleph:invoke': Error: NotFound:
//         at .../out/main/index.js:5256:13
//
// Twenty of those were logged during one session in September 2026 and not
// one could be attributed to an operation, let alone a block. Diagnosing the
// search-query save cost most of an afternoon partly because of it.
//
// The rules here: say which operation failed, say what it was called with,
// and keep the original error reachable.

/** Anything the renderer can send on the invoke channel. */
export type IpcArgs = Record<string, unknown>

const MAX_VALUE = 60
const MAX_TOTAL = 300

/** One argument value, short enough to sit on a log line. */
function summariseValue(value: unknown): string {
  if (value === null) return 'null'
  if (value === undefined) return 'undefined'
  if (typeof value === 'string') {
    // Quoted so an empty string is visible as "" — the failure that started
    // this was `NotFound: ` with a blank id, unreadable precisely because
    // nothing distinguished "absent" from "empty".
    return value.length > MAX_VALUE ? `${JSON.stringify(value.slice(0, MAX_VALUE))}…` : JSON.stringify(value)
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) return `[${value.length} items]`
  try {
    // JSON gives nothing for a function or a symbol alone, which print as themselves.
    const json = (JSON.stringify(value) as string | undefined) ?? (typeof value === 'function' || typeof value === 'symbol' ? String(value) : '')
    return json.length > MAX_VALUE ? `${json.slice(0, MAX_VALUE)}…` : json
  } catch {
    // why: a cyclic or otherwise unserialisable argument must not replace the
    // error being reported with one of its own.
    return '[unserialisable]'
  }
}

/** `blockId="88880b2f-…", kind=null` — the call, as it was made. */
export function summariseArgs(args: IpcArgs | undefined): string {
  if (args === undefined) return ''
  const entries = Object.entries(args)
  if (entries.length === 0) return ''
  const parts: string[] = []
  let total = 0
  for (const [key, value] of entries) {
    const part = `${key}=${summariseValue(value)}`
    if (total + part.length > MAX_TOTAL) {
      parts.push(`…+${entries.length - parts.length} more`)
      break
    }
    parts.push(part)
    total += part.length
  }
  return parts.join(', ')
}

/**
 * The error the renderer receives, and the line the main process logs.
 *
 * The message keeps the service's own text first — `NotFound: <id>`,
 * `Database error: …` — so anything matching on that prefix still matches,
 * and appends the operation and its arguments. `cause` carries the original,
 * stack and all, for anyone reading it programmatically.
 */
export function ipcFailure(channel: string, args: IpcArgs | undefined, err: unknown): Error {
  const detail = err instanceof Error ? err.message : String(err)
  const shown = detail.trim().length > 0 ? detail : `${err instanceof Error ? err.name : 'Error'} (no detail)`
  const call = summariseArgs(args)
  const wrapped = new Error(`${shown} — in ${channel}(${call})`, { cause: err })
  // Electron prints the thrown error's stack, which would point at this
  // wrapper and nowhere useful. Adopting the original's stack makes the log
  // line land on the throw site.
  if (err instanceof Error && typeof err.stack === 'string') wrapped.stack = err.stack
  return wrapped
}
