// Builds the formula oracle (FX1, docs/plans/fx1-the-formula-language.md §7):
// writes the corpus as a flat ODS, has LibreOffice compute it headless, and
// reads each formula's type and value into `src/formula/oracle/oracle.json`.
// Runs where LibreOffice 26.2 or later is installed: the cloud's container
// ships 24.2, which has no FILTER, SORT, SORTBY, UNIQUE, LET, TEXTBEFORE,
// TEXTAFTER or TEXTSPLIT, so install Ubuntu's backport first:
//   apt-get install -y -t noble-backports libreoffice-calc
//   pnpm oracle            in packages/shared

import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ORACLE_CORPUS,
  ORACLE_LISTS,
  ORACLE_TODAY,
  ORACLE_VALUES,
  type OracleCell,
} from '../src/formula/oracle/corpus.js'
import { present } from '../src/present'

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, '../src/formula/oracle/oracle.json')

const xml = (s: string): string =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

function cell(c: OracleCell): string {
  if (c === null) return '<table:table-cell/>'
  if (typeof c === 'number') return `<table:table-cell office:value-type="float" office:value="${c}"/>`
  if (typeof c === 'boolean') return `<table:table-cell office:value-type="boolean" office:boolean-value="${String(c)}"/>`
  if (typeof c === 'string') return `<table:table-cell office:value-type="string"><text:p>${xml(c)}</text:p></table:table-cell>`
  if ('date' in c) return `<table:table-cell office:value-type="date" office:date-value="${c.date}"/>`
  return `<table:table-cell table:formula="of:${c.error === '#DIV/0!' ? '=1/0' : '=&quot;x&quot;+1'}"/>`
}

const listNames = Object.keys(ORACLE_LISTS)
const valueNames = Object.keys(ORACLE_VALUES)
const column = (i: number): string => String.fromCharCode(65 + i)

/** The functions LibreOffice knows in ODF only by a name of its own: bare, they are `#NAME?`. */
const ODF_NAMES: Readonly<Record<string, string>> = {
  CONCAT: 'COM.MICROSOFT.CONCAT',
  FILTER: 'COM.MICROSOFT.FILTER',
  LET: 'COM.MICROSOFT.LET',
  REGEX: 'ORG.LIBREOFFICE.REGEX',
  SORT: 'COM.MICROSOFT.SORT',
  SORTBY: 'COM.MICROSOFT.SORTBY',
  TEXTAFTER: 'COM.MICROSOFT.TEXTAFTER',
  TEXTBEFORE: 'COM.MICROSOFT.TEXTBEFORE',
  TEXTJOIN: 'COM.MICROSOFT.TEXTJOIN',
  TEXTSPLIT: 'COM.MICROSOFT.TEXTSPLIT',
  UNIQUE: 'COM.MICROSOFT.UNIQUE',
}

/** An Aleph formula as LibreOffice reads it: lists as ranges, values as cells, today a fixed day, each function by its ODF name. */
function translate(formula: string): string {
  const [y, m, d] = ORACLE_TODAY.split('-').map(Number)
  // The odd pieces are the quoted texts, left as they stand.
  return formula
    .split(/("(?:[^"]|"")*")/u)
    .map((piece, i) =>
      i % 2 === 1
        ? piece
        : piece
            .replace(/@L(\d+)/gu, (_, n: string) => {
              const at = listNames.indexOf(`L${n}`)
              const length = present(ORACLE_LISTS[`L${n}`]).length
              return `[$Data.${column(at)}1:.${column(at)}${length}]`
            })
            .replace(/@V(\d+)/gu, (_, n: string) => `[$Values.A${valueNames.indexOf(`V${n}`) + 1}]`)
            .replaceAll('TODAY()', `DATE(${String(y)};${String(m)};${String(d)})`)
            .replace(/(?<![\w.])([A-Z]+)\(/gu, (_, name: string) => `${ODF_NAMES[name] ?? name}(`),
    )
    .join('')
}

function build(): string {
  const longest = Math.max(...Object.values(ORACLE_LISTS).map((l) => l.length))
  const dataRows: string[] = []
  for (let r = 0; r < longest; r++) {
    dataRows.push(`<table:table-row>${listNames.map((n) => cell(present(ORACLE_LISTS[n])[r] ?? null)).join('')}</table:table-row>`)
  }
  const valueRows = valueNames.map((n) => `<table:table-row>${cell(ORACLE_VALUES[n] ?? null)}</table:table-row>`)
  const formulaRows = ORACLE_CORPUS.map(
    (e) => `<table:table-row><table:table-cell table:formula="${xml(`of:${translate(e.formula)}`)}"/></table:table-row>`,
  )
  return `<?xml version="1.0" encoding="UTF-8"?>
<office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2" office:version="1.3" office:mimetype="application/vnd.oasis.opendocument.spreadsheet">
<office:body><office:spreadsheet>
<table:calculation-settings table:case-sensitive="false" table:search-criteria-must-apply-to-whole-cell="true" table:use-wildcards="true" table:use-regular-expressions="false" table:automatic-find-labels="false"/>
<table:table table:name="Formulas">${formulaRows.join('\n')}</table:table>
<table:table table:name="Data">${dataRows.join('\n')}</table:table>
<table:table table:name="Values">${valueRows.join('\n')}</table:table>
</office:spreadsheet></office:body></office:document>
`
}

const unxml = (s: string): string =>
  s
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&')

type Result =
  | { kind: 'number'; value: number }
  | { kind: 'text'; value: string }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'date'; day: string; minutes?: number }
  | { kind: 'error'; code: string }
  | { kind: 'other'; raw: string }

function attr(tag: string, name: string): string | undefined {
  const m = new RegExp(`${name}="([^"]*)"`, 'u').exec(tag)
  return m === null ? undefined : unxml(present(m[1]))
}

/** A date cell's day, and its minutes when it has a time other than midnight. */
function dateResult(tag: string): Result {
  const [day, time] = (attr(tag, 'office:date-value') ?? '').split('T')
  if (time === undefined) return { kind: 'date', day: present(day) }
  const [h, m] = time.split(':').map(Number)
  const minutes = (h ?? 0) * 60 + (m ?? 0)
  return minutes === 0 ? { kind: 'date', day: present(day) } : { kind: 'date', day: present(day), minutes }
}

function result(row: string): Result {
  const tag = /<table:table-cell[^>]*>/u.exec(row)?.[0] ?? ''
  const para = /<text:p>([^<]*)<\/text:p>/u.exec(row)?.[1]
  const type = attr(tag, 'office:value-type')
  if (attr(tag, 'calcext:value-type') === 'error') return { kind: 'error', code: unxml(para ?? '') }
  if (type === 'float' || type === 'percentage' || type === 'currency') return { kind: 'number', value: Number(attr(tag, 'office:value')) }
  if (type === 'boolean') return { kind: 'boolean', value: attr(tag, 'office:boolean-value') === 'true' }
  if (type === 'string') return { kind: 'text', value: attr(tag, 'office:string-value') ?? unxml(para ?? '') }
  if (type === 'date') return dateResult(tag)
  // An empty text is written with no type and no paragraph: `=LEFT("a";0)`.
  if (type === undefined && para === undefined) return { kind: 'text', value: '' }
  return { kind: 'other', raw: tag }
}

const dir = mkdtempSync(join(tmpdir(), 'formula-oracle-'))
try {
  const source = join(dir, 'corpus.fods')
  writeFileSync(source, build())
  execFileSync('soffice', ['--headless', '--convert-to', 'fods', '--outdir', join(dir, 'out'), source], { stdio: 'ignore' })
  const computed = readFileSync(join(dir, 'out', 'corpus.fods'), 'utf8')
  const table = /<table:table table:name="Formulas"[^>]*>([\s\S]*?)<\/table:table>/u.exec(computed)?.[1] ?? ''
  const rows = table.split('<table:table-row').slice(1)
  if (rows.length < ORACLE_CORPUS.length) throw new Error(`LibreOffice returned ${rows.length} rows for ${ORACLE_CORPUS.length} formulas`)
  const version = execFileSync('soffice', ['--version'], { encoding: 'utf8' }).trim()
  const oracle = {
    libreoffice: version,
    today: ORACLE_TODAY,
    results: ORACLE_CORPUS.map((e, i) => ({ formula: e.formula, result: result(present(rows[i])) })),
  }
  writeFileSync(out, JSON.stringify(oracle, null, 1) + '\n')
  console.log(`${ORACLE_CORPUS.length} formulas computed by ${version}`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
