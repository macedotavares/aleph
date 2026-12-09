// Drawer timestamps, `:CREATED:` and `:UPDATED:`, and the `CLOSED:` stamp:
// wall-clock times as Emacs writes them, in the workspace's home zone, which
// its settings record, wherever the Mac is (docs/plans/home-time-zone.md;
// docs/plans/row-ids-and-times.md). Each is a moment: Aleph shows it in the
// Mac's zone. RFC 3339, as other Org tools write it, reads too.

import { present, timeOfId, wallTime, zonedInstant } from '@aleph/shared'

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

function pad(n: number, w = 2): string {
  return String(n).padStart(w, '0')
}

/** Org's `[%Y-%m-%d %a %H:%M]` in `zone`. Seconds are deliberately dropped. */
export function formatOrgTimestamp(epochMs: number, zone: string): string {
  const ms = Number.isFinite(epochMs) ? epochMs : 0
  if (Number.isNaN(new Date(ms).getTime())) return formatOrgTimestamp(0, zone)
  const w = wallTime(ms, zone)
  return `[${w.y}-${pad(w.m)}-${pad(w.d)} ${String(DOW[w.dow])} ${pad(w.h)}:${pad(w.min)}]`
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

/** An ISO date and time with no offset, which reads in the zone. */
const ISO_LOCAL = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/u

/** `YYYY-MM-DD Dow HH:MM` or `YYYY-MM-DD Dow` in `zone`; null for any other shape. */
function parseBracketed(inner: string, zone: string): number | null {
  const parts = inner.split(/\s+/u).filter(p => p.length > 0)
  if (parts.length === 3) {
    const date = parseYmd(present(parts[0]))
    const time = parseHm(present(parts[2]))
    if (date && time) return zonedInstant(date.y, date.m, date.d, time.h, time.min, zone)
  } else if (parts.length === 2) {
    const date = parseYmd(present(parts[0]))
    if (date) return zonedInstant(date.y, date.m, date.d, 0, 0, zone)
  }
  return null
}

/**
 * Accepts, in order:
 *   1. `[YYYY-MM-DD Dow HH:MM]` or `[YYYY-MM-DD Dow]`  (day-of-week unvalidated), in `zone`
 *   2. RFC 3339 / ISO 8601, in `zone` when it names no offset
 * Returns epoch milliseconds, or null when none apply.
 */
export function parseCreatedValue(raw: string, zone: string): number | null {
  const s = raw.trim()

  if (s.startsWith('[') && s.endsWith(']')) {
    const bracketed = parseBracketed(s.slice(1, -1), zone)
    if (bracketed !== null) return bracketed
    // Any other token count falls through to the forms below.
  }

  // RFC 3339 requires a full date-time with offset; be strict so that a bare
  // integer never reaches Date.parse (which would accept it as a year).
  const local = ISO_LOCAL.exec(s)
  if (local) {
    const date = parseYmd(`${String(local[1])}-${String(local[2])}-${String(local[3])}`)
    const time = parseHm(`${String(local[4])}:${String(local[5])}`)
    const seconds = Number(local[6] ?? 0) * 1000 + Number((local[7] ?? '').slice(0, 3).padEnd(3, '0'))
    return date && time && seconds < 60_000 ? zonedInstant(date.y, date.m, date.d, time.h, time.min, zone) + seconds : null
  }
  if (/^\d{4}-\d{2}-\d{2}[Tt].+/.test(s)) {
    const t = Date.parse(s)
    if (!Number.isNaN(t)) return t
  }

  return null
}

/**
 * The inverse, lenient where Emacs varies: the day name may be localised
 * and the time left out; in `zone`. Null for anything else.
 */
export function parseOrgLocalTimestamp(raw: string, zone: string): number | null {
  const m = /^\[(\d{4})-(\d{2})-(\d{2})(?: [^\s\]]+)?(?: (\d{2}):(\d{2}))?\]$/u.exec(raw.trim())
  if (!m) return null
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3])
  const h = m[4] !== undefined ? Number(m[4]) : 0
  const min = m[5] !== undefined ? Number(m[5]) : 0
  if (h > 23 || min > 59 || parseYmd(`${String(m[1])}-${String(m[2])}-${String(m[3])}`) === null) return null
  return zonedInstant(y, mo, d, h, min, zone)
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
