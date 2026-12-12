import type { DocBlock, ExportDocument, InlineRun, RunMark } from './types.js'

/** Markdown has six heading levels; the title takes the first, so the rows' depth 1 is `##` and depth 5 and deeper `######`. */
const MAX_HEADING = 6

/**
 * A document as Markdown: the title as `#`, `#` headings by depth, paragraphs,
 * `- [ ]` tasks, fenced code, `>` quotes. A figure is an image link to the
 * address its row holds; no file is copied. Blocks are separated by a blank line.
 */
export function toMarkdown(doc: ExportDocument): string {
  const parts = [`# ${inline([{ text: doc.title }])}`, ...doc.blocks.map(block)]
  return `${parts.join('\n\n')}\n`
}

function block(b: DocBlock): string {
  switch (b.type) {
    case 'heading':
      return `${'#'.repeat(Math.min(b.level + 1, MAX_HEADING))} ${box(b.task)}${inline(b.runs)}`
    case 'paragraph':
      return b.task === undefined ? atLineStart(inline(b.runs)) : `- ${box(b.task)}${inline(b.runs)}`
    case 'quote':
      return inline(b.runs)
        .split('\n')
        .map((line) => `> ${line}`.trimEnd())
        .join('\n')
    case 'code': {
      const fence = '`'.repeat(Math.max(3, longestRun(b.text, '`') + 1))
      return `${fence}${b.language ?? ''}\n${b.text}\n${fence}`
    }
    case 'figure':
      return `![${escapeText(b.label)}](${b.path.replace(/ /g, '%20').replace(/\)/g, '%29')})`
  }
}

const box = (task: 'open' | 'done' | undefined): string => (task === undefined ? '' : task === 'done' ? '[x] ' : '[ ] ')

function longestRun(text: string, char: string): number {
  let best = 0
  let run = 0
  for (const c of text) {
    run = c === char ? run + 1 : 0
    best = Math.max(best, run)
  }
  return best
}

/** A paragraph whose first characters Markdown would read as structure gets a backslash before them. */
function atLineStart(text: string): string {
  return text.replace(/^(\s*)([#>+-])(\s|$)/, '$1\\$2$3').replace(/^(\s*\d+)([.)])(\s|$)/, '$1\\$2$3')
}

function escapeText(text: string): string {
  return text.replace(/[\\`*_[\]<>~|]/g, '\\$&')
}

const WRAP: Record<RunMark, [string, string]> = {
  bold: ['**', '**'],
  italic: ['*', '*'],
  strike: ['~~', '~~'],
  underline: ['<u>', '</u>'],
  highlight: ['<mark>', '</mark>'],
}

function inline(runs: readonly InlineRun[]): string {
  return runs.map(run).join('')
}

function run(r: InlineRun): string {
  if (r.text === '') return ''
  // A mark's delimiters hug the text: the spaces around stay outside them.
  const lead = /^\s*/.exec(r.text)?.[0] ?? ''
  const trail = r.text.trim() === '' ? '' : (/\s*$/.exec(r.text)?.[0] ?? '')
  const text = r.text.slice(lead.length, r.text.length - trail.length)
  if (text === '') return r.text
  let wrapped: string
  if (r.code === true) {
    const ticks = '`'.repeat(longestRun(text, '`') + 1)
    wrapped = `${ticks}${text.startsWith('`') || text.endsWith('`') ? ` ${text} ` : text}${ticks}`
  } else wrapped = escapeText(text)
  for (const mark of r.marks ?? []) wrapped = `${WRAP[mark][0]}${wrapped}${WRAP[mark][1]}`
  if (r.href !== undefined) wrapped = `[${wrapped}](${r.href.replace(/ /g, '%20').replace(/\)/g, '%29')})`
  return `${lead}${wrapped}${trail}`
}
