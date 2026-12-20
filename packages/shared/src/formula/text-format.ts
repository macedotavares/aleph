// `TEXT(value; format)` (#1695): a number or a date written by a format, in
// the spreadsheets' format codes. Numbers: `0` and `#` digits, `.` the
// decimal point, `,` thousands (or a thousand-fold scaling after the last
// digit), `%`, a second section for negatives and a third for zero. Dates:
// `yyyy yy mmmm mmm mm m dddd ddd dd d hh h ss s AM/PM`, English names.
// Anything else in quotes, after a backslash or among ` -/:.,()$€£+` is
// written as it stands. A date is no serial number here (FX1), so a date
// format reads dates and a number format reads numbers; an empty value under
// a date format is empty text.

import type { FormulaValue } from '../types/formula.js'
import { readNumber, roundHalfAway } from './numbers.js'
import { ERRORS, dayNumber, type DateValue, type ErrorValue } from './values.js'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const PLAIN = ' -/:.,()$€£+'

/** A format split at its semicolons, those inside quotes and after a backslash kept. */
function sections(format: string): string[] {
  const out: string[] = []
  let current = ''
  for (const [token = ''] of format.matchAll(/"[^"]*"|\\.|;|[^;"\\]+|[\s\S]/gu)) {
    if (token === ';') {
      out.push(current)
      current = ''
    } else current += token
  }
  out.push(current)
  return out
}

/** A piece of a section: a literal as written, or a code. */
type Piece = { readonly lit: string } | { readonly code: string }

const TOKEN = /"([^"]*)"|\\(.)|(AM\/PM|A\/P)|([0#]+|y+|m+|d+|h+|s+)|([\s\S])/giu

/** A section cut into literals and codes; null where it holds a letter or mark it doesn't know. */
function pieces(section: string): Piece[] | null {
  const out: Piece[] = []
  for (const [, quoted, escaped, ampm, code, other = ''] of section.matchAll(TOKEN)) {
    const lit = quoted ?? escaped
    if (lit !== undefined) out.push({ lit })
    else if (ampm !== undefined || code !== undefined) out.push({ code: ampm ?? code ?? '' })
    else if (other === '%') out.push({ code: other })
    else if (PLAIN.includes(other)) out.push({ lit: other })
    else return null
  }
  return out
}

const pad = (n: number, width: number): string => String(n).padStart(width, '0')

/** The nearest code from `from` on, stepping by `step`, with only `:` between; whether it starts with `letter`. */
function nearCode(list: readonly Piece[], from: number, step: number, letter: string): boolean {
  for (let j = from; ; j += step) {
    const p = list[j]
    if (p === undefined) return false
    if ('code' in p) return p.code.toLowerCase().startsWith(letter)
    if (p.lit !== ':') return false
  }
}

/** The words of a date's codes, by code in small letters; `mm` and `m` are months, `mi` and `i` the minutes. */
function dateWords(d: DateValue, twelve: boolean): Record<string, string> {
  const [y = 0, mo = 1, da = 1] = d.day.split('-').map(Number)
  const minutes = d.minutes ?? 0
  const hour = Math.floor(minutes / 60)
  const h = twelve ? hour % 12 || 12 : hour
  const weekday = DAYS[(Math.floor(dayNumber(d)) + 4) % 7] ?? ''
  const month = MONTHS[mo - 1] ?? ''
  return {
    yyyy: pad(y, 4),
    yy: pad(y % 100, 2),
    mmmm: month,
    mmm: month.slice(0, 3),
    mm: pad(mo, 2),
    m: String(mo),
    mi: pad(minutes % 60, 2),
    i: String(minutes % 60),
    dddd: weekday,
    ddd: weekday.slice(0, 3),
    dd: pad(da, 2),
    d: String(da),
    hh: pad(h, 2),
    h: String(h),
    ss: '00',
    s: '0',
    'am/pm': hour < 12 ? 'AM' : 'PM',
    'a/p': hour < 12 ? 'A' : 'P',
  }
}

function formatDate(d: DateValue, section: string): string | ErrorValue {
  const list = pieces(section)
  if (list === null) return ERRORS.badFormat
  const words = dateWords(
    d,
    list.some((p) => 'code' in p && /^a.?\/.?p/iu.test(p.code)),
  )
  let out = ''
  for (const [i, p] of list.entries()) {
    if ('lit' in p) {
      out += p.lit
      continue
    }
    const k = p.code.toLowerCase()
    const minutes = /^m{1,2}$/u.test(k) && (nearCode(list, i - 1, -1, 'h') || nearCode(list, i + 1, 1, 's'))
    const word = words[minutes ? (k === 'mm' ? 'mi' : 'i') : k]
    if (word === undefined) return ERRORS.badFormat
    out += word
  }
  return out
}

const codeOf = (p: Piece | undefined): string => (p !== undefined && 'code' in p ? p.code : '')
const isDigitCode = (p: Piece | undefined): boolean => /^[0#]+$/u.test(codeOf(p))
/** Where the last digit code stands; -1 when there is none. */
function lastDigit(list: readonly Piece[]): number {
  for (let i = list.length - 1; i >= 0; i--) if (isDigitCode(list[i])) return i
  return -1
}
const isLit = (p: Piece | undefined, lit: string): boolean => p !== undefined && 'lit' in p && p.lit === lit

/** How a number section shows a number: read from its digit codes. */
interface Digits {
  /** Where the decimal point stands among the pieces; -1 with none. */
  readonly point: number
  readonly minInt: number
  readonly minFrac: number
  readonly maxFrac: number
  readonly group: boolean
  readonly scale: number
  readonly percent: number
}

function readDigits(list: readonly Piece[]): Digits | null {
  if (list.some((p) => codeOf(p) !== '' && !isDigitCode(p) && codeOf(p) !== '%')) return null
  const last = lastDigit(list)
  const first = list.findIndex(isDigitCode)
  const point = list.findIndex((p, i) => isLit(p, '.') && (isDigitCode(list[i - 1]) || isDigitCode(list[i + 1])))
  const zeros = (from: number, to: number): number => list.slice(from, to).reduce((n, p) => n + (isDigitCode(p) ? codeOf(p).split('0').length - 1 : 0), 0)
  const length = (from: number): number => list.slice(from).reduce((n, p) => n + (isDigitCode(p) ? codeOf(p).length : 0), 0)
  let scale = 0
  while (last >= 0 && isLit(list[last + 1 + scale], ',')) scale++
  return {
    point,
    minInt: zeros(0, point < 0 ? list.length : point),
    minFrac: point < 0 ? 0 : zeros(point, list.length),
    maxFrac: point < 0 ? 0 : length(point),
    group: list.some((p, i) => isLit(p, ',') && i > first && i < last),
    scale,
    percent: list.filter((p) => 'code' in p && p.code === '%').length,
  }
}

/** `n`, never negative, written by `d`, its marks the workspace's. */
function digitsOf(n: number, d: Digits, mark: '.' | ','): string | ErrorValue {
  const scaled = (n * 100 ** d.percent) / 1000 ** d.scale
  if (!Number.isFinite(scaled) || scaled >= 1e21) return ERRORS.tooLong
  const [whole = '0', fixed = ''] = roundHalfAway(scaled, d.maxFrac).toFixed(d.maxFrac).split('.')
  let frac = fixed
  while (frac.length > d.minFrac && frac.endsWith('0')) frac = frac.slice(0, -1)
  let int = whole.replace(/^0+(?=\d)/u, '')
  if (d.minInt === 0 && int === '0') int = ''
  int = int.padStart(d.minInt, '0')
  if (d.group) int = int.replace(/\B(?=(\d{3})+$)/gu, mark === ',' ? '.' : ',')
  return d.point < 0 ? int : `${int}${mark}${frac}`
}

function formatNumberBy(n: number, section: string, mark: '.' | ','): string | ErrorValue {
  const list = pieces(section)
  const d = list === null ? null : readDigits(list)
  if (list === null || d === null) return ERRORS.badFormat
  const body = digitsOf(Math.abs(n), d, mark)
  if (typeof body !== 'string') return body
  const first = list.findIndex(isDigitCode)
  const last = lastDigit(list)
  // The number's text stands where the first digit code stood; the point, the thousands commas and the scaling commas are part of it.
  const silent = (i: number): boolean => i === d.point || (isLit(list[i], ',') && ((i > first && i < last) || (i > last && i <= last + d.scale)))
  let out = ''
  for (const [i, p] of list.entries()) {
    if ('code' in p) out += p.code === '%' ? '%' : i === first ? body : ''
    else if (!silent(i)) out += p.lit
  }
  return first < 0 ? out + body : out
}

/** Whether a section holds a date or time code outside quotes. */
const isDateSection = (section: string): boolean => /[ymdhs]|a\/p/iu.test(section.replace(/"[^"]*"|\\./gu, ''))

/** What a text, a boolean or an empty value is to a format: a number, or itself when it reads as none. */
function asFormatted(v: FormulaValue, mark: '.' | ','): FormulaValue {
  if (v.kind === 'text') {
    const n = readNumber(v.value, mark)
    return n === null ? v : { kind: 'number', value: n }
  }
  if (v.kind === 'boolean') return { kind: 'number', value: v.value ? 1 : 0 }
  return v.kind === 'empty' ? { kind: 'number', value: 0 } : v
}

/**
 * A value written by `format`; an error where the format isn't one this
 * knows, or its kind doesn't match the value. An empty value under a date
 * format is empty text (backlog #31, D3): Aleph has no day 0 to write, which
 * LibreOffice writes there. Under a number format it is 0.
 */
export function formatText(given: FormulaValue, format: string, mark: '.' | ','): string | ErrorValue {
  const all = sections(format)
  return given.kind === 'empty' && isDateSection(all[2] ?? all[0] ?? '') ? '' : formatBySections(given, all, mark)
}

/** A value written by a format's sections, an empty value read as 0. */
function formatBySections(given: FormulaValue, all: readonly string[], mark: '.' | ','): string | ErrorValue {
  const v = asFormatted(given, mark)
  if (v.kind === 'error') return v
  if (v.kind === 'text') return v.value
  if (v.kind === 'date') {
    const s = all[0] ?? ''
    return isDateSection(s) ? formatDate(v, s) : ERRORS.wrongType
  }
  if (v.kind !== 'number') return ERRORS.wrongType
  const [pos = '', neg, zero] = all
  const section = v.value < 0 && neg !== undefined ? neg : v.value === 0 && zero !== undefined ? zero : pos
  if (isDateSection(section)) return ERRORS.wrongType
  const written = formatNumberBy(v.value, section, mark)
  if (typeof written !== 'string') return written
  return v.value < 0 && (neg === undefined || neg === '') ? `-${written}` : written
}
