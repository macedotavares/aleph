// The code editor's own edits (C3, docs/plans/code-and-type.md): Enter,
// Tab and Shift+Tab inside a code block, on the code as a string and the
// selection as two offsets into it. Pure, so the rules are tested apart from
// the DOM; `useBlockEditor` applies the result.

/** The code after an edit, and the selection in it. */
export interface CodeEdit {
  code: string
  start: number
  end: number
}

/** Where the line holding `offset` starts. */
function lineStart(code: string, offset: number): number {
  return code.lastIndexOf('\n', offset - 1) + 1
}

/** The lines a selection touches, as their start offsets. A selection ending at a line's start leaves that line out. */
function touchedLines(code: string, start: number, end: number): number[] {
  const last = end > start && end === lineStart(code, end) ? end - 1 : end
  const first = lineStart(code, start)
  const starts = [first]
  for (let i = code.indexOf('\n', first); i !== -1 && i < last; i = code.indexOf('\n', i + 1)) starts.push(i + 1)
  return starts
}

/**
 * The block's indent: a tab when its lines indent with tabs, else the
 * smallest run of leading spaces that holds two or more, else the
 * language's habit: 4 spaces for Python, a tab for Go, 2 for the rest.
 */
export function indentUnit(code: string, language: string | null): string {
  let tabs = 0
  let smallest = Infinity
  for (const line of code.split('\n')) {
    if (line.trim() === '') continue
    if (line.startsWith('\t')) tabs += 1
    const spaces = /^ +/u.exec(line)?.[0].length ?? 0
    if (spaces >= 2) smallest = Math.min(smallest, spaces)
  }
  if (tabs > 0 && smallest === Infinity) return '\t'
  if (smallest !== Infinity) return ' '.repeat(Math.min(smallest, 8))
  if (language === 'python') return '    '
  if (language === 'go') return '\t'
  return '  '
}

/** `text` in place of the selection, the caret after it. */
export function insertText(code: string, start: number, end: number, text: string): CodeEdit {
  const at = start + text.length
  return { code: code.slice(0, start) + text + code.slice(end), start: at, end: at }
}

/**
 * Enter: a line break, and the new line takes the indent of the one it
 * leaves, up to the caret when the caret sits inside that indent. A line
 * that holds only its indent gives it to the new line and is left empty,
 * so a run of Enters leaves no trailing spaces behind.
 */
export function newline(code: string, start: number, end: number): CodeEdit {
  const from = lineStart(code, start)
  const before = code.slice(from, start)
  const indent = /^[ \t]*/u.exec(before)?.[0] ?? ''
  const lineEnd = code.indexOf('\n', end)
  const after = code.slice(end, lineEnd === -1 ? code.length : lineEnd)
  if (start === end && indent !== '' && before === indent && after === '') {
    const at = from + 1 + indent.length
    return { code: `${code.slice(0, from)}\n${indent}${code.slice(end)}`, start: at, end: at }
  }
  return insertText(code, start, end, `\n${indent}`)
}

/**
 * Tab: with the caret in a line, an indent at the caret, spaces up to the
 * next stop; with lines selected, an indent at the start of each.
 */
export function indent(code: string, start: number, end: number, unit: string): CodeEdit {
  // A selection inside one line is replaced, as typing would; one that
  // holds a line break indents the lines it touches.
  if (!code.slice(start, end).includes('\n')) {
    if (unit === '\t') return insertText(code, start, end, '\t')
    const column = start - lineStart(code, start)
    return insertText(code, start, end, ' '.repeat(unit.length - (column % unit.length)))
  }
  let out = code
  let shift = 0
  for (const s of touchedLines(code, start, end)) {
    out = out.slice(0, s + shift) + unit + out.slice(s + shift)
    shift += unit.length
  }
  return { code: out, start: start + unit.length, end: end + shift }
}

/** Shift+Tab: one indent off the start of each line the selection touches, or what indent it has. */
export function outdent(code: string, start: number, end: number, unit: string): CodeEdit {
  let out = code
  let shift = 0
  let newStart = start
  let newEnd = end
  for (const s of touchedLines(code, start, end)) {
    const at = s - shift
    const lead = /^[ \t]*/u.exec(out.slice(at))?.[0] ?? ''
    const cut = lead.startsWith('\t') ? 1 : Math.min(unit === '\t' ? 4 : unit.length, (/^ */u.exec(lead)?.[0] ?? '').length)
    if (cut === 0) continue
    out = out.slice(0, at) + out.slice(at + cut)
    if (start > s) newStart -= Math.min(cut, start - s)
    if (end > s) newEnd -= Math.min(cut, end - s)
    shift += cut
  }
  return { code: out, start: newStart, end: newEnd }
}
