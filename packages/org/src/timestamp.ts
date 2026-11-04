// Drawer timestamps, `:CREATED:` and `:UPDATED:`, and the `CLOSED:` stamp:
// all in LOCAL time, as Emacs writes them, so a line written by either one
// reads the same in the other (docs/plans/row-ids-and-times.md). RFC 3339,
// as other Org tools write it, reads too.

import { timeOfId } from '@aleph/shared'

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

function pad(n: number, w = 2): string {
  return String(n).padStart(w, '0')
}

/** Org's `[%Y-%m-%d %a %H:%M]` in local time. Seconds are deliberately dropped. */
export function formatOrgTimestamp(epochMs: number): string {
  const d = new Date(Number.isFinite(epochMs) ? epochMs : 0)
  if (Number.isNaN(d.getTime())) return formatOrgTimestamp(0)
  return (
    `[${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    ` ${DOW[d.getDay()]} ${pad(d.getHours())}:${pad(d.getMinutes())}]`
  )
}

function parseYmd(s: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return null
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3])
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  // Reject dates that roll over (e.g. 2025-02-30), matching chrono's strictness.
  const dt = new Date(Date.UTC(y, mo - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null
  return { y, m: mo, d }
}

function parseHm(s: string): { h: number; min: number } | null {
  const m = /^(\d{2}):(\d{2})$/.exec(s)
  if (!m) return null
  const h = Number(m[1]), min = Number(m[2])
  if (h > 23 || min > 59) return null
  return { h, min }
}

/**
 * Accepts, in order:
 *   1. `[YYYY-MM-DD Dow HH:MM]` or `[YYYY-MM-DD Dow]`  (day-of-week unvalidated)
 *   2. RFC 3339 / ISO 8601
 * Returns epoch milliseconds, or null when none apply.
 */
export function parseCreatedValue(raw: string): number | null {
  const s = raw.trim()

  if (s.startsWith('[') && s.endsWith(']')) {
    const inner = s.slice(1, -1)
    const parts = inner.split(/\s+/u).filter(p => p.length > 0)
    if (parts.length === 3) {
      const date = parseYmd(parts[0]!)
      const time = parseHm(parts[2]!)
      if (date && time) return new Date(date.y, date.m - 1, date.d, time.h, time.min).getTime()
    } else if (parts.length === 2) {
      const date = parseYmd(parts[0]!)
      if (date) return new Date(date.y, date.m - 1, date.d).getTime()
    }
    // Any other token count falls through to the forms below.
  }

  // RFC 3339 requires a full date-time with offset; be strict so that a bare
  // integer never reaches Date.parse (which would accept it as a year).
  if (/^\d{4}-\d{2}-\d{2}[Tt].+/.test(s)) {
    const t = Date.parse(s)
    if (!Number.isNaN(t)) return t
  }

  return null
}

/**
 * The inverse, lenient where Emacs varies: the day name may be localised
 * and the time left out. Null for anything else.
 */
export function parseOrgLocalTimestamp(raw: string): number | null {
  const m = /^\[(\d{4})-(\d{2})-(\d{2})(?: [^\s\]]+)?(?: (\d{2}):(\d{2}))?\]$/u.exec(raw.trim())
  if (!m) return null
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3])
  const h = m[4] !== undefined ? Number(m[4]) : 0
  const min = m[5] !== undefined ? Number(m[5]) : 0
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || min > 59) return null
  const dt = new Date(y, mo - 1, d, h, min)
  if (dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null
  return dt.getTime()
}

/**
 * The creation a drawer with no `:CREATED:` reads from its id (EA12c), to
 * the minute, as a `:CREATED:` line holds it; null for an id that holds no
 * time.
 */
export function createdOfId(id: string): number | null {
  const at = timeOfId(id)
  return at === null ? null : Math.floor(at / 60_000) * 60_000
}
