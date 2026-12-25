// `node:path` on the phone (M6, docs/plans/m6-phone-peer.md, step 4): the
// POSIX rules of Node's `path` for the calls the engine's files make, held to
// Node's by `ports.test.ts`.

/** A path's parts with its `.` and `..` worked out: a `..` past the start stays in a relative path and goes in an absolute one. */
function partsOf(path: string, absolute: boolean): string[] {
  const out: string[] = []
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue
    if (part !== '..') out.push(part)
    else if (out.length > 0 && out.at(-1) !== '..') out.pop()
    else if (!absolute) out.push('..')
  }
  return out
}

/** `path` with its `.` and `..` worked out, its repeated slashes made one, and a trailing slash kept. */
function normalize(path: string): string {
  if (path === '') return '.'
  const absolute = path.startsWith('/')
  const trailing = path.endsWith('/')
  const joined = partsOf(path, absolute).join('/')
  if (joined === '') return absolute ? '/' : trailing ? './' : '.'
  return (absolute ? '/' : '') + joined + (trailing ? '/' : '')
}

export function join(...parts: string[]): string {
  const joined = parts.filter((p) => p !== '').join('/')
  return joined === '' ? '.' : normalize(joined)
}

/** Where the path's last part ends, past any trailing slashes. */
function endOf(path: string): number {
  let end = path.length
  while (end > 1 && path[end - 1] === '/') end--
  return end
}

/** The path up to its last part, as Node's POSIX `dirname` gives it: the slash before that part is left out, any before it kept. */
export function dirname(path: string): string {
  if (path === '') return '.'
  const rooted = path.startsWith('/')
  let end = -1
  let partSeen = false
  for (let i = path.length - 1; i >= 1; i--) {
    if (path[i] !== '/') partSeen = true
    else if (partSeen) {
      end = i
      break
    }
  }
  if (end === -1) return rooted ? '/' : '.'
  return rooted && end === 1 ? '//' : path.slice(0, end)
}

export function basename(path: string, suffix?: string): string {
  const end = endOf(path)
  const base = path.slice(path.lastIndexOf('/', end - 1) + 1, end)
  return suffix !== undefined && base !== suffix && base.endsWith(suffix) ? base.slice(0, -suffix.length) : base
}
