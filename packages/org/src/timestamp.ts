// `:CREATED:` timestamp parsing and formatting, in UTC.
//
// Three input forms are accepted on read. Bare epoch-milliseconds is NOT
// merely defensive: 64 lines in workspace.org and 236 in ACME.org.bak.org use
// it. Missing that branch silently re-dates every block in those files to the
// load time, which also reshuffles the Properties anchor (ordered by
// created_at).
//
// See docs/plans/a1-org-spec/read-path.md R7.

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

function pad(n: number, w = 2): string {
  return String(n).padStart(w, '0')
}

/** chrono's `[%Y-%m-%d %a %H:%M]` in UTC. Seconds are deliberately dropped. */
export function formatOrgTimestamp(epochMs: number): string {
  const d = new Date(Number.isFinite(epochMs) ? epochMs : 0)
  if (Number.isNaN(d.getTime())) return formatOrgTimestamp(0)
  return (
    `[${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` +
    ` ${DOW[d.getUTCDay()]} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}]`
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
 *   3. bare epoch milliseconds (legacy)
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
      if (date && time) return Date.UTC(date.y, date.m - 1, date.d, time.h, time.min)
    } else if (parts.length === 2) {
      const date = parseYmd(parts[0]!)
      if (date) return Date.UTC(date.y, date.m - 1, date.d)
    }
    // Any other token count falls through to the forms below.
  }

  // RFC 3339 requires a full date-time with offset; be strict so that a bare
  // integer never reaches Date.parse (which would accept it as a year).
  if (/^\d{4}-\d{2}-\d{2}[Tt].+/.test(s)) {
    const t = Date.parse(s)
    if (!Number.isNaN(t)) return t
  }

  if (/^[+-]?\d+$/.test(s)) {
    const n = Number(s)
    if (Number.isSafeInteger(n)) return n
  }

  return null
}

/**
 * A task's `CLOSED:` stamp (O8b), in LOCAL time: Emacs writes it that way,
 * so a line written by either one reads the same in the other. `:CREATED:`
 * stays UTC, its own long-standing contract.
 */
export function formatOrgLocalTimestamp(epochMs: number): string {
  const d = new Date(Number.isFinite(epochMs) ? epochMs : 0)
  return (
    `[${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    ` ${DOW[d.getDay()]} ${pad(d.getHours())}:${pad(d.getMinutes())}]`
  )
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
