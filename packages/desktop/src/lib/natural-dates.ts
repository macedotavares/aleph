// Dates typed in words (docs/plans/datetime.md, DT2): "next friday",
// "tomorrow 3pm", "amanhã 15h", "sexta 14h-15h30", in English and
// Portuguese, through chrono-node.
//
// chrono reads the day first in English here (`en.GB`: 3/11 is 3 November),
// as Portugal writes it; a month written first ("october 12", "oct 12 1pm")
// is read last by chrono's own English, since `en.GB` leaves its month-first
// parser out and reads "october 12" as October 2012 (review, 2026-10-09).
// Its Portuguese misses some common phrases, which
// the parsers below add: an hour written `15h` or `15h30`, with a span
// (`14h-15h30`) and an optional "às"; "depois de amanhã"; "próxima sexta"
// and "sexta que vem"; "daqui a 3 dias", "em 2 semanas"; "semana que vem".
//
// The text has to be a date and nothing else: "next friday" is one, "march
// planning" is not, so a date row in the @ menu never stands in for a name.

import * as chrono from 'chrono-node'
import type { DateTime, DateValue } from '@aleph/shared'

type Parsers = chrono.Chrono['parsers']
type Context = Parameters<chrono.Parser['extract']>[0]

const PT_WEEKDAYS: Record<string, number> = {
  domingo: 0, segunda: 1, terça: 2, terca: 2, quarta: 3, quinta: 4, sexta: 5, sábado: 6, sabado: 6,
}

const UNIT_DAYS: Record<string, number> = { dia: 1, dias: 1, semana: 7, semanas: 7 }

/** `context.refDate` moved by `days`, as day components. */
function daysOn(context: Context, days: number): { year: number; month: number; day: number } {
  const d = new Date(context.refDate)
  d.setDate(d.getDate() + days)
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() }
}

/** An hour as `15h` or `15h30`, a span of two, and an "às" before it. */
const HOURS: chrono.Parser = {
  pattern: () => /(?:(?:às|as|at)\s+)?(\d{1,2})h(\d{2})?(?:\s*[-–]\s*(\d{1,2})h(\d{2})?)?(?=\s|$)/i,
  extract: (context, m) => {
    const time = (h: string, min: string | undefined) => {
      const hour = Number(h), minute = min === undefined ? 0 : Number(min)
      return hour > 23 || minute > 59 ? null : { hour, minute }
    }
    const start = time(m[1]!, m[2])
    if (start === null) return null
    if (m[3] === undefined) return start
    const end = time(m[3], m[4])
    return end === null ? null : context.createParsingResult(m.index!, m[0], start, end)
  },
}

const PT_EXTRA: chrono.Parser[] = [
  {
    pattern: () => /depois\s+de\s+amanh[ãa]/i,
    extract: context => daysOn(context, 2),
  },
  {
    // The coming one, never today: "próxima sexta" on a Friday is next week's.
    pattern: () => /(?:pr[óo]xim[ao]\s+(domingo|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado)(?:-feira)?|(domingo|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado)(?:-feira)?\s+que\s+vem)/i,
    extract: (context, m) => {
      const want = PT_WEEKDAYS[(m[1] ?? m[2])!.toLowerCase()]!
      const now = context.refDate.getDay()
      return daysOn(context, ((want - now + 7) % 7) || 7)
    },
  },
  {
    pattern: () => /(?:daqui\s+a|em|dentro\s+de)\s+(\d+)\s+(dias?|semanas?)/i,
    extract: (context, m) => daysOn(context, Number(m[1]) * UNIT_DAYS[m[2]!.toLowerCase()]!),
  },
  {
    pattern: () => /(?:semana\s+que\s+vem|pr[óo]xima\s+semana)/i,
    extract: context => daysOn(context, 7),
  },
]

function extended(base: chrono.Chrono, extra: chrono.Parser[]): chrono.Chrono {
  const c = base.clone()
  ;(c.parsers as Parsers).push(...extra)
  return c
}

const PARSERS = [
  extended(chrono.en.GB, [HOURS]),
  extended(chrono.pt.casual, [HOURS, ...PT_EXTRA]),
  // Month first, as English writes it; after the day-first readings.
  extended(chrono.en.casual, [HOURS]),
]

function point(c: chrono.ParsedComponents): DateTime {
  const time = c.isCertain('hour') ? { h: c.get('hour') ?? 0, min: c.get('minute') ?? 0 } : null
  return { y: c.get('year')!, m: c.get('month')!, d: c.get('day')!, time }
}

/**
 * The date `text` says, read from `ref` (now by default), or null when the
 * text is anything besides one date: a day, a moment, or a span between two.
 */
export function parseNaturalDate(text: string, ref: Date = new Date()): DateValue | null {
  const wanted = text.trim().replace(/\s+/g, ' ')
  if (wanted === '' || /^\d{1,2}$/.test(wanted)) return null
  for (const parser of PARSERS) {
    const results = parser.parse(wanted, ref, { forwardDate: true })
    if (results.length !== 1) continue
    const r = results[0]!
    if (r.index !== 0 || r.text.trim().toLowerCase() !== wanted.toLowerCase()) continue
    // A month and a year with no day ("october 2012", and `en.GB`'s reading
    // of "october 12") is no date for a cell: the next reading may be.
    if (r.start.isCertain('year') && !r.start.isCertain('day')) continue
    return { start: point(r.start), end: r.end ? point(r.end) : null }
  }
  return null
}
