// A section of the copy rewrite as a CSV Miguel reviews (docs/plans/copy-rewrite.md,
// his decision of 2026-11-20), and the check that reads his answers back.
//
//   node scripts/copy-review.cjs export <section> <out.csv> [--proposals <file.json>] [--force]
//   node scripts/copy-review.cjs check <file.csv> [--against <file as exported>]
//
// export: section <section>'s rows from docs/copy-audit.md (the plan's Order:
// section 1 is the audit's "Workspace: welcome, opening, switching" and
// "First-run tips"), with the proposals from --proposals, written as the CSV.
// The proposals are a JSON object keyed by the audit's #, each
// { "proposed": "…", "why": "…" }; a line break in a cell is "\n". Every row
// of the section needs one, and a key outside the section stops the export.
// Without --proposals, Proposed and Why are left empty. A file already at
// <out.csv> is left alone unless --force: it may hold his answers.
//
// check: reads a CSV he saved and reports what he decided. It stops, exit 1,
// naming each difference, when a cell he doesn't own differs from the export
// (an app re-encoding the text, a row added or removed, a # changed), and on
// each answer it can't use (an unknown Decision, edit with no wording, a {…}
// part missing from his wording or new in it). It compares with --against,
// else with the file as committed at HEAD, else, for a file git doesn't hold,
// with the audit (#, Where, Kind and Current; Proposed and Why then go
// unchecked, and it says so).
//
// The file: UTF-8 with a byte-order mark (Excel needs it to read accents and
// curly quotes), comma-separated, every cell quoted with " and inner quotes
// doubled, CRLF line ends, one header row. The columns are COLUMNS; he owns
// the last three. The reader takes what apps save: with or without the mark,
// comma or semicolon (Excel in a Portuguese locale), told from the header
// row, CRLF or LF, quoted or unquoted cells, line breaks inside quoted cells
// (read as "\n"). A row with every cell empty is skipped.

const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const repo = path.resolve(__dirname, '../../..')
const AUDIT = path.join(repo, 'docs/copy-audit.md')

const COLUMNS = ['#', 'Where', 'Kind', 'Current', 'Proposed', 'Why', 'Decision', 'Your wording', 'Your note']
const OWNED = ['Decision', 'Your wording', 'Your note']
const KEPT = COLUMNS.filter((c) => !OWNED.includes(c))
const BOM = '﻿'

/** The plan's Order: each section's headings in docs/copy-audit.md. */
const SECTIONS = {
  1: ['Workspace: welcome, opening, switching', 'First-run tips'],
  2: ['Outline, rows and the editor'],
  3: ['Calendar, Library, Tags, Properties, Trash, History'],
  4: ['Search and the command palette'],
  5: ['Graph, Map, Trails, PDFs, web previews'],
  6: ['Settings'],
  7: ['App frame'],
  8: ['AI apps and scripts'],
  9: ['Phone'],
}

// ── The audit ────────────────────────────────────────────────────────────

/** A cell of the audit's tables as the screen shows it. */
function unescapeCell(s) {
  return s.trim().replace(/\\\|/g, '|').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
}

/** Split a table line on the pipes that aren't escaped. */
function tableCells(line) {
  const inner = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return inner.split(/(?<!\\)\|/).map(unescapeCell)
}

/** Every row of the audit, by heading: { heading, num, where, kind, current }. */
function auditRows(text) {
  const rows = []
  let heading = null
  for (const line of text.split(/\r?\n/)) {
    const h = /^## (.+)$/.exec(line)
    if (h) {
      heading = h[1].trim()
      continue
    }
    if (heading === null || !/^\|\s*\d+\s*\|/.test(line)) continue
    const [num, whereInApp, component, kind, current] = tableCells(line)
    // "Component · state": the state is what a reader needs beside the place.
    const state = component.includes(' · ') ? component.slice(component.indexOf(' · ') + 3) : component
    rows.push({ heading, num, where: `${whereInApp} · ${state}`, kind, current })
  }
  return rows
}

function sectionRows(text, section) {
  const headings = SECTIONS[section]
  if (headings === undefined) throw new Error(`No section ${section}: the plan's Order has 1 to ${Object.keys(SECTIONS).length}.`)
  const all = auditRows(text)
  const rows = []
  for (const heading of headings) {
    const under = all.filter((r) => r.heading === heading)
    if (under.length === 0) throw new Error(`docs/copy-audit.md has no rows under "## ${heading}".`)
    rows.push(...under)
  }
  return rows
}

// ── Writing ──────────────────────────────────────────────────────────────

function quote(cell) {
  return `"${String(cell).replace(/\r\n?/g, '\n').replace(/"/g, '""')}"`
}

/** Records (objects keyed by COLUMNS) as the file's text. */
function writeCsv(records) {
  const lines = [COLUMNS.map(quote).join(',')]
  for (const r of records) lines.push(COLUMNS.map((c) => quote(r[c] ?? '')).join(','))
  return BOM + lines.join('\r\n') + '\r\n'
}

/** Section `section`'s records, with `proposals` ({ "#": { proposed, why } }) or none. */
function exportRecords(auditText, section, proposals) {
  const rows = sectionRows(auditText, section)
  if (proposals !== null) {
    const nums = new Set(rows.map((r) => r.num))
    const outside = Object.keys(proposals).filter((k) => !nums.has(k))
    const missing = rows.filter((r) => proposals[r.num] === undefined).map((r) => r.num)
    const problems = []
    if (outside.length > 0) problems.push(`proposals for rows outside section ${section}: ${outside.join(', ')}`)
    if (missing.length > 0) problems.push(`no proposal for rows ${missing.join(', ')}`)
    if (problems.length > 0) throw new Error(problems.join('; '))
  }
  return rows.map((r) => {
    const p = proposals?.[r.num]
    return {
      '#': r.num,
      Where: r.where,
      Kind: r.kind,
      Current: r.current,
      Proposed: p?.proposed ?? '',
      Why: p?.why ?? '',
      Decision: '',
      'Your wording': '',
      'Your note': '',
    }
  })
}

/** Cells Excel would read as a formula, and so change. */
function formulaLike(records) {
  const out = []
  for (const r of records) for (const c of KEPT) if (/^[=+\-@]/.test(r[c])) out.push(`#${r['#']} ${c}`)
  return out
}

// ── Reading ──────────────────────────────────────────────────────────────

/** The separator, told from the header row: whichever of , and ; it holds more of outside quotes. */
function detectSeparator(text) {
  let inQuotes = false
  let commas = 0
  let semis = 0
  for (const ch of text) {
    if (ch === '"') inQuotes = !inQuotes
    else if (!inQuotes && (ch === '\n' || ch === '\r')) break
    else if (!inQuotes && ch === ',') commas++
    else if (!inQuotes && ch === ';') semis++
  }
  return semis > commas ? ';' : ','
}

/**
 * The file's rows as arrays of cells, and how it was written: its separator,
 * whether it had the mark, and its line ends.
 */
function parseCsv(input) {
  const bom = input.startsWith(BOM)
  const text = bom ? input.slice(1) : input
  const separator = detectSeparator(text)
  const lineEnds = /\r\n/.test(text) ? 'CRLF' : 'LF'
  const rows = []
  let row = []
  let cell = ''
  let quoted = false // the cell opened with a quote
  let inQuotes = false
  let i = 0
  const endCell = () => {
    row.push(quoted ? cell.replace(/\r\n?/g, '\n') : cell)
    cell = ''
    quoted = false
  }
  const endRow = () => {
    endCell()
    rows.push(row)
    row = []
  }
  while (i < text.length) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i += 2
        continue
      }
      if (ch === '"') {
        inQuotes = false
        i++
        continue
      }
      cell += ch
      i++
      continue
    }
    if (ch === '"' && cell === '' && !quoted) {
      quoted = true
      inQuotes = true
      i++
      continue
    }
    if (ch === separator) {
      endCell()
      i++
      continue
    }
    if (ch === '\r' || ch === '\n') {
      endRow()
      i += ch === '\r' && text[i + 1] === '\n' ? 2 : 1
      continue
    }
    cell += ch
    i++
  }
  if (cell !== '' || quoted || row.length > 0) endRow()
  return { rows: rows.filter((r) => r.some((c) => c !== '')), separator, bom, lineEnds }
}

/**
 * A review file read into records. `problems` holds what makes it unreadable
 * as a review: a changed header, a row too short, a column added.
 */
function readReview(text) {
  const parsed = parseCsv(text)
  const problems = []
  const [header = [], ...body] = parsed.rows
  const names = header.map((h) => h.trim())
  const same = names.length >= COLUMNS.length && COLUMNS.every((c, i) => names[i] === c) && names.slice(COLUMNS.length).every((n) => n === '')
  if (!same) problems.push(`The header row changed: expected ${COLUMNS.join(' | ')}, found ${names.join(' | ')}.`)
  const records = []
  body.forEach((cells, at) => {
    const line = at + 2
    if (cells.length < KEPT.length) problems.push(`Line ${line} has ${cells.length} cells, fewer than the ${KEPT.length} columns before Decision.`)
    if (cells.slice(COLUMNS.length).some((c) => c !== '')) problems.push(`Line ${line} has a cell past Your note: a column was added.`)
    const record = { line }
    COLUMNS.forEach((c, i) => {
      record[c] = cells[i] ?? ''
    })
    records.push(record)
  })
  return { ...parsed, records, problems }
}

// ── Checking ─────────────────────────────────────────────────────────────

const PART = /\{\{[^{}]*\}\}|\{[^{}]*\}/g

/** The {…} parts of a string, each once per use. */
function parts(s) {
  return s.match(PART) ?? []
}

/** Parts in `a` that `b` lacks, counted. */
function lacking(a, b) {
  const left = [...b]
  const out = []
  for (const p of a) {
    const i = left.indexOf(p)
    if (i < 0) out.push(p)
    else left.splice(i, 1)
  }
  return out
}

const codePoint = (ch) => (ch === undefined ? 'the cell ends here' : `U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')} ${JSON.stringify(ch)}`)

/** Where two texts first differ, by character, counted from 1. */
function firstDifference(a, b) {
  const x = Array.from(a)
  const y = Array.from(b)
  let i = 0
  while (i < x.length && i < y.length && x[i] === y[i]) i++
  return { at: i + 1, was: codePoint(x[i]), now: codePoint(y[i]) }
}

/** What differs between the exported records and the saved ones, in the cells he doesn't own. */
function compareRecords(exported, saved, columns = KEPT) {
  const damage = []
  const byNum = (list) => {
    const map = new Map()
    for (const r of list) {
      if (map.has(r['#'])) damage.push(`Row #${r['#']} appears twice.`)
      else map.set(r['#'], r)
    }
    return map
  }
  const was = byNum(exported)
  const now = byNum(saved)
  const gone = exported.filter((r) => !now.has(r['#']))
  const added = saved.filter((r) => !was.has(r['#']))
  // A row whose # changed is one gone and one added in the same position, its Current alike.
  for (const r of [...added]) {
    const at = saved.indexOf(r)
    const before = exported[at]
    if (before !== undefined && gone.includes(before) && before.Current === r.Current) {
      damage.push(`Row #${before['#']}: its # changed to ${JSON.stringify(r['#'])}.`)
      gone.splice(gone.indexOf(before), 1)
      added.splice(added.indexOf(r), 1)
    }
  }
  for (const r of gone) damage.push(`Row #${r['#']} is missing.`)
  for (const r of added) damage.push(`A row was added (line ${r.line ?? '?'}, # ${JSON.stringify(r['#'])}): ${JSON.stringify(r.Current)}`)
  for (const [num, a] of was) {
    const b = now.get(num)
    if (b === undefined) continue
    for (const c of columns) {
      if (c === '#' || a[c] === b[c]) continue
      const d = firstDifference(a[c], b[c])
      damage.push(
        `Row #${num}, ${c}: differs from character ${d.at} (exported ${d.was}, saved ${d.now}).\n` +
          `    exported: ${a[c]}\n` +
          `    saved:    ${b[c]}`,
      )
    }
  }
  return damage
}

const DECISIONS = { '': 'not reviewed', ok: 'ok', edit: 'edit', '?': '?' }

/** His answers: the count of each decision, and each answer the apply step couldn't use. */
function readDecisions(records) {
  const counts = { ok: 0, edit: 0, '?': 0, 'not reviewed': 0 }
  const problems = []
  const edits = []
  const questions = []
  const notes = []
  for (const r of records) {
    const raw = r.Decision
    const key = raw.replace(/\s+/g, '').toLowerCase()
    const decision = DECISIONS[key]
    const wording = r['Your wording']
    const note = r['Your note'].trim()
    if (decision === undefined) {
      problems.push(`Row #${r['#']}: Decision ${JSON.stringify(raw)} isn’t ok, edit or ?.`)
      continue
    }
    counts[decision]++
    if (decision === 'edit' && wording.trim() === '') problems.push(`Row #${r['#']}: Decision is edit, and Your wording is empty.`)
    if (wording.trim() !== '' && (decision === 'ok' || decision === 'not reviewed')) {
      problems.push(`Row #${r['#']}: Your wording is filled in, and Decision is ${decision === 'ok' ? 'ok' : 'empty'}: set it to edit, or clear Your wording.`)
    }
    if (wording.trim() !== '') {
      const missing = lacking(parts(r.Current), parts(wording))
      const extra = lacking(parts(wording), parts(r.Current))
      if (missing.length > 0) problems.push(`Row #${r['#']}: Your wording drops ${missing.join(' ')}, which Current has: the app fills it in.`)
      if (extra.length > 0) problems.push(`Row #${r['#']}: Your wording has ${extra.join(' ')}, which Current doesn’t: the app has nothing to fill it with.`)
    }
    if (decision === 'edit') edits.push(r)
    else if (decision === '?') questions.push(r)
    else if (note !== '') notes.push(r)
  }
  return { counts, problems, edits, questions, notes }
}

/**
 * The whole check: `saved` the file's text; `exported` the text it is held
 * to, or null to hold it to the audit's rows (`auditText`).
 */
function check(saved, exported, auditText) {
  const review = readReview(saved)
  const damage = [...review.problems]
  let against
  if (exported !== null) {
    const base = readReview(exported)
    if (base.problems.length > 0) throw new Error(`The exported file doesn’t read as a review: ${base.problems.join(' ')}`)
    damage.push(...compareRecords(base.records, review.records))
    against = 'export'
  } else {
    // The audit's rows for the section the file's first row belongs to.
    const all = auditRows(auditText)
    const first = all.find((r) => r.num === review.records[0]?.['#'])
    const section = first && Object.keys(SECTIONS).find((n) => SECTIONS[n].includes(first.heading))
    const rows = section ? sectionRows(auditText, Number(section)) : []
    const base = rows.map((r) => ({ '#': r.num, Where: r.where, Kind: r.kind, Current: r.current }))
    damage.push(...compareRecords(base, review.records, ['#', 'Where', 'Kind', 'Current']))
    against = 'audit'
  }
  const decisions = readDecisions(review.records)
  return { review, damage, against, ...decisions }
}

function report(file, result, againstName) {
  const { review, damage, counts, problems, edits, questions, notes, against } = result
  const lines = []
  const sep = review.separator === ';' ? 'semicolons' : 'commas'
  lines.push(`${file}: ${review.records.length} rows, read with ${sep}, ${review.bom ? 'a byte-order mark' : 'no byte-order mark'}, ${review.lineEnds} line ends.`)
  lines.push(
    against === 'audit'
      ? 'Held to docs/copy-audit.md: #, Where, Kind and Current. Proposed and Why went unchecked (no export to compare with: give --against, or commit the export).'
      : `Held to ${againstName}.`,
  )
  lines.push(`ok ${counts.ok} · edit ${counts.edit} · ? ${counts['?']} · not reviewed ${counts['not reviewed']}`)
  const show = (title, list, pick) => {
    if (list.length === 0) return
    lines.push('', `${title}:`)
    for (const r of list) lines.push(`  #${r['#']}: ${pick(r)}`)
  }
  show('Edits', edits, (r) => r['Your wording'] + (r['Your note'].trim() ? `  (note: ${r['Your note'].trim()})` : ''))
  show('Questions', questions, (r) => r['Your note'].trim() || '(no note)')
  show('Notes', notes, (r) => r['Your note'].trim())
  const all = [...damage, ...problems]
  if (all.length === 0) lines.push('', 'No problems.')
  else {
    if (damage.length > 0) lines.push('', `Changed outside your columns (${damage.length}):`, ...damage.map((d) => `  ${d}`))
    if (problems.length > 0) lines.push('', `Answers to fix (${problems.length}):`, ...problems.map((p) => `  ${p}`))
  }
  return lines.join('\n')
}

// ── The command ──────────────────────────────────────────────────────────

function flag(args, name) {
  const i = args.indexOf(name)
  if (i < 0) return undefined
  const value = args[i + 1]
  args.splice(i, 2)
  return value
}

function committed(file) {
  const rel = path.relative(repo, path.resolve(file))
  if (rel.startsWith('..')) return null
  try {
    return execFileSync('git', ['-C', repo, 'show', `HEAD:${rel.split(path.sep).join('/')}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return null
  }
}

function main(argv) {
  const args = [...argv]
  const command = args.shift()
  if (command === 'export') {
    const proposalsFile = flag(args, '--proposals')
    const force = args.includes('--force')
    const [section, out] = args.filter((a) => a !== '--force')
    if (!section || !out) throw new Error('export <section> <out.csv> [--proposals <file.json>] [--force]')
    if (fs.existsSync(out) && !force) throw new Error(`${out} exists and may hold answers: pass --force to write over it.`)
    const proposals = proposalsFile === undefined ? null : JSON.parse(fs.readFileSync(proposalsFile, 'utf8'))
    const records = exportRecords(fs.readFileSync(AUDIT, 'utf8'), Number(section), proposals)
    const risky = formulaLike(records)
    if (risky.length > 0) console.error(`Warning: Excel reads these cells as formulas: ${risky.join(', ')}.`)
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
    fs.writeFileSync(out, writeCsv(records), 'utf8')
    console.log(`${out}: ${records.length} rows of section ${section}${proposals === null ? ', no proposals' : ''}.`)
    return 0
  }
  if (command === 'check') {
    const againstFile = flag(args, '--against')
    const [file] = args
    if (!file) throw new Error('check <file.csv> [--against <file as exported>]')
    let exported = null
    let againstName = ''
    if (againstFile !== undefined) {
      exported = fs.readFileSync(againstFile, 'utf8')
      againstName = againstFile
    } else {
      exported = committed(file)
      againstName = `the file as committed at HEAD`
    }
    const result = check(fs.readFileSync(file, 'utf8'), exported, fs.readFileSync(AUDIT, 'utf8'))
    console.log(report(file, result, againstName))
    return result.damage.length + result.problems.length > 0 ? 1 : 0
  }
  throw new Error('copy-review.cjs export <section> <out.csv> [--proposals <file.json>] [--force]\n                check <file.csv> [--against <file as exported>]')
}

module.exports = {
  COLUMNS,
  SECTIONS,
  auditRows,
  sectionRows,
  exportRecords,
  writeCsv,
  parseCsv,
  readReview,
  compareRecords,
  readDecisions,
  check,
  report,
  parts,
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2))
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    process.exitCode = 2
  }
}
