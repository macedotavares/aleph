// A row's text built from its tag's formula (docs/plans/built-text.md, D2, D9
// and D11): the tag's formula evaluated with THIS as the row's typed text, in
// a world that reads the row alone (its typed text, its own properties, and
// the names of the nodes those name), and where the typed text stands in what
// it gives, for the row's editor.
//
// One `TextBuilds` serves one settle: it builds each row once, keeps what it
// read of the properties for as long as it lives, and builds a named node
// that is itself built on the same stack, so a node met again on the stack
// is a cycle and every row on it shows `#REF!`, whichever row started it.
// Nothing here writes: stage 3's settle stores what a build gives.

import type { Database } from 'better-sqlite3'
import {
  contentToPlainText,
  evaluateFormula,
  FILE_FORMULA_OPTIONS,
  FORMULA_ERRORS,
  formulaValueText,
  formulaValuesKeyOf,
  isFormulaBuiltInField,
  oneValue,
  parseFormula,
  rowValue,
  titleReadProblem,
  titleSetByRead,
  writeInline,
  type BuiltPlace,
  type FormulaAncestor,
  type FormulaColumn,
  type FormulaErrorCode,
  type FormulaList,
  type FormulaOptions,
  type FormulaResult,
  type FormulaRow,
  type FormulaValue,
  type FormulaWhy,
  type FormulaWorld,
  type ParsedFormula,
  type TitleRead,
} from '@aleph/shared'
import { statement } from '../db/statements.js'
import { firstFormulaChild } from './field-formula.js'
import { CELL_EMPTY, CELL_FORMULA, CELL_LINK, CELL_NUMBER, type Cell } from './formula-cells.js'
import { itemsColumn } from './formula-column-view.js'
import { KeptFields, type FieldWorld } from './formula-fields.js'
import { workspaceFormulaOptions } from './formula-text.js'
import { readCells } from './formula-world.js'

/** A row's build: the text to store and where its typed text stands; or the error the row shows, its text kept (D9). */
export type Build =
  | { readonly content: string; readonly place: BuiltPlace; readonly before: string; readonly after: string }
  | { readonly error: FormulaErrorCode; readonly why: FormulaWhy; readonly read?: TitleRead }

/** The private-use character the row is built with once more, to find where its typed text stands (D11). */
const TYPED_MARK = '\uE000'

const CYCLE: Build = { error: FORMULA_ERRORS.cycle.code, why: 'cycle' }
const UNREAD: Build = { error: '#ERROR!', why: 'parse' }

/** A tag's formula, parsed once, with the first read it refuses (D2). */
interface TagFormula {
  readonly parsed: ParsedFormula | null
  readonly problem: TitleRead | null
}

/** A built row as the build reads it: its typed text, and its tag's formula; null formula for a tag with no formula row, whose rows read as typed. */
interface BuiltInput {
  readonly typed: string
  readonly formula: TagFormula | null
}

/** A row a tag builds now: its line with building on, its tag live with `:TEXT_BY: formula`, the row itself live. */
const BUILT_INPUT =
  'SELECT r.typed, r.tag_id FROM built_rows r JOIN tag_text_formulas f ON f.tag_id = r.tag_id ' +
  'WHERE r.block_id = ? AND r.stopped = 0 AND r.tag_id NOT IN (SELECT block_id FROM trash) AND r.block_id NOT IN (SELECT block_id FROM trash)'

/** The joiner a `[[` is spelled with in a built text: the inline writer keeps it, where it drops a zero-width space, its own escape. */
const LINK_BREAK = '\u2060'

/**
 * Plain text as a row's text (D5): its markup escaped, so the row reads as
 * the text, a line break a space, since a heading is one line, and a `[[`
 * spelled with a word joiner, so a heading never holds a link to keep up.
 */
export function builtContent(text: string): string {
  return writeInline([{ kind: 'text', text: text.replace(/\s*[\r\n]+\s*/g, ' ').replaceAll('[[', `[${LINK_BREAK}[`) }])
}

/** Where the typed text stands in what a build gives (D11), and the parts drawn before and after it. */
type Place = Pick<Extract<Build, { content: string }>, 'place' | 'before' | 'after'>
const NONE: Place = { place: 'none', before: '', after: '' }
const ALONE: Place = { place: 'alone', before: '', after: '' }

/**
 * Where the typed text stands in `text`, the build with `plain` as THIS:
 * nowhere when the build didn't read THIS (`read`); else from `marked`, the
 * build with TYPED_MARK as THIS, around the one mark when the parts beside it
 * hold the build's text with `plain` between them; alone otherwise, as for a
 * formula that shows it twice, or reads it another way (its length, a test).
 */
function placeOf(text: string, plain: string, read: boolean, marked: string | null): Place {
  if (!read) return NONE
  const parts = marked?.split(TYPED_MARK) ?? []
  const [before, after] = parts
  if (parts.length === 2 && before !== undefined && after !== undefined && before + plain + after === text) return { place: 'around', before, after }
  return ALONE
}

/** A tag's formula from its row's stored text: parsed, with the first read beyond the row the parse finds. */
function tagFormula(content: string): TagFormula {
  const parsed = parseFormula(content, FILE_FORMULA_OPTIONS)
  return { parsed, problem: parsed?.body == null ? null : titleReadProblem(parsed.body) }
}

/** One settle's builds: each row built once, a named node that is built built on the same stack. */
export class TextBuilds {
  private readonly done = new Map<string, Build>()
  private readonly stack: string[] = []
  /** The rows on a cycle met while building: each shows `#REF!`. */
  private readonly looped = new Set<string>()
  private readonly formulas = new Map<string, TagFormula | null>()
  readonly fields = new KeptFields()
  readonly options: FormulaOptions

  constructor(readonly db: Database) {
    this.options = workspaceFormulaOptions(db)
  }

  /** The row's build; null when no tag builds it now. */
  of(row: string): Build | null {
    const input = this.inputOf(row)
    return input === null ? null : this.build(row, input)
  }

  /** What `tag`'s formula builds for `row` with `typed` as its typed text (backlog #1748): a row of the tag, or `''`, a row with no property, for a stand-in. */
  buildAs(tag: string, row: string, typed: string): Build {
    return this.evaluate(row, { typed, formula: this.formulaOf(tag) })
  }

  /** A named node's value (D9): a node a tag builds, its build read as its text is; null for any other, read as its text is. */
  builtValue(node: string): FormulaValue | null {
    const input = this.inputOf(node)
    if (input === null) return null
    const built = this.build(node, input)
    return 'error' in built ? { kind: 'error', code: built.error, why: built.why } : rowValue(built.content, this.options.decimalMark)
  }

  private inputOf(row: string): BuiltInput | null {
    const line = statement(this.db, BUILT_INPUT).get(row) as { typed: string; tag_id: string } | undefined
    return line === undefined ? null : { typed: line.typed, formula: this.formulaOf(line.tag_id) }
  }

  /** Build `tag`'s rows from `content`, its formula as it stands in its editor, unsaved yet (backlog #1748). */
  formulaIs(tag: string, content: string): void {
    this.formulas.set(tag, tagFormula(content))
  }

  private formulaOf(tag: string): TagFormula | null {
    if (this.formulas.has(tag)) return this.formulas.get(tag) ?? null
    const row = firstFormulaChild(this.db, tag)
    const content = row === null ? null : (statement(this.db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true }).get(row) as string)
    const formula = content === null ? null : tagFormula(content)
    this.formulas.set(tag, formula)
    return formula
  }

  private build(row: string, input: BuiltInput): Build {
    const kept = this.done.get(row)
    if (kept !== undefined) return kept
    const at = this.stack.indexOf(row)
    if (at >= 0) {
      for (const on of this.stack.slice(at)) this.looped.add(on)
      return CYCLE
    }
    this.stack.push(row)
    let built: Build
    try {
      built = this.evaluate(row, input)
    } finally {
      this.stack.pop()
    }
    if (this.looped.has(row)) built = CYCLE
    this.done.set(row, built)
    return built
  }

  private evaluate(row: string, { typed, formula }: BuiltInput): Build {
    // A tag with no formula row builds nothing: its rows read as typed (D9, stopping).
    if (formula === null) return { content: typed, place: 'around', before: '', after: '' }
    if (formula.parsed?.body == null) return UNREAD
    if (formula.problem !== null) return { error: FORMULA_ERRORS.title.code, why: 'title', read: formula.problem }
    const plain = contentToPlainText(typed)
    const world = new BuildWorld(this, row, plain)
    const value = oneValue(evaluateFormula(formula.parsed, world, this.options).value)
    if (value.kind === 'error') return { error: value.code, why: value.why, ...(world.refused === null ? {} : { read: world.refused }) }
    const content = builtContent(formulaValueText(value, this.options.decimalMark))
    return { content, ...placeOf(contentToPlainText(content), plain, world.readTyped, world.readTyped ? this.marked(row, formula.parsed) : null) }
  }

  /** The build once more with TYPED_MARK as THIS, as text; null for one that fails. */
  private marked(row: string, parsed: ParsedFormula): string | null {
    const marked = oneValue(evaluateFormula(parsed, new BuildWorld(this, row, TYPED_MARK), this.options).value)
    return marked.kind === 'error' ? null : formulaValueText(marked, this.options.decimalMark)
  }
}

/**
 * The world a row's build reads (D2): THIS's typed text, the row's own
 * properties, and the nodes those name, each by its text, or by its build
 * when a tag builds it. A property set by a formula or a variable, and a
 * value that is a formula, are refused with the reason `title`; the parse
 * refused every other read beyond the row before this world was made.
 */
class BuildWorld implements FormulaWorld, FieldWorld {
  readonly holders = new Set<string>()
  readonly defs = new Set<string>()
  slots = null
  readonly today = ''
  /** The first read this world refused, for the words. */
  refused: TitleRead | null = null
  /** Whether the build read THIS as the typed text: a build that didn't has no place for it (D11, `none`). */
  readTyped = false

  constructor(
    private readonly builds: TextBuilds,
    readonly self: string,
    private readonly typed: string,
  ) {}

  /** THIS's typed text, read where a value or a list is taken (D2). */
  get typedText(): string {
    this.readTyped = true
    return this.typed
  }

  private refuse(read: TitleRead): FormulaValue {
    this.refused ??= read
    return FORMULA_ERRORS.title
  }

  value(node: FormulaRow): FormulaResult {
    if (typeof node !== 'string') return FORMULA_ERRORS.trashed
    return this.valueOf(node, readCells(this.builds.db, [node], this.builds.options.decimalMark).get(node)?.cell ?? null)
  }

  /** A node's value from its cell: its build when a tag builds it, a link's target's, its own; `#REF!` for one gone. */
  valueOf(node: string, cell: Cell | null, through: ReadonlySet<string> = new Set()): FormulaValue {
    const built = this.builds.builtValue(node)
    if (built !== null) return built
    if (cell === null) return FORMULA_ERRORS.trashed
    switch (cell.kind) {
      case CELL_NUMBER:
        return { kind: 'number', value: cell.num }
      case CELL_EMPTY:
        return { kind: 'empty' }
      case CELL_FORMULA:
        return this.refuse(titleSetByRead('formula'))
      case CELL_LINK: {
        // A row that is one link reads as its target; a ring of such rows is a cycle.
        if (through.has(cell.target)) return FORMULA_ERRORS.cycle
        const target = readCells(this.builds.db, [cell.target], this.builds.options.decimalMark).get(cell.target)?.cell ?? null
        return this.valueOf(cell.target, target, new Set([...through, node]))
      }
      default:
        return cell.value
    }
  }

  cellValue(): FormulaValue {
    return this.refuse(titleSetByRead('formula'))
  }

  field(node: FormulaRow, def: string): FormulaValue {
    if (node !== this.self) return this.refuse({ kind: 'property' })
    if (isFormulaBuiltInField(def)) return this.refuse({ kind: 'function', name: 'DAYOF' })
    const { db, options, fields } = this.builds
    const setBy = fields.def(db, def).setBy
    if (setBy !== null) return this.refuse(titleSetByRead(setBy))
    return fields.read(db, node, def, this, { mark: options.decimalMark, zone: null })
  }

  /** Where a list is taken on the row's own property: every value of one holding several (Stage 1's values key); null for any other list. */
  across(of: string | null, field: string | null): FormulaColumn | null {
    const key = of === null || field !== null ? null : formulaValuesKeyOf(of)
    if (key?.holder !== this.self || isFormulaBuiltInField(key.def)) return null
    const values = this.builds.fields.values(this.builds.db, key.holder, key.def, this, this.builds.options.decimalMark)
    return values === null ? null : itemsColumn(values)
  }

  // The reads below are refused by the parse before a build (`titleReadProblem`): none is reached.
  items(): FormulaList | null {
    return null
  }
  isFormula(): boolean {
    return false
  }
  rows(): readonly FormulaRow[] | null {
    return null
  }
  above(): readonly FormulaRow[] {
    return []
  }
  ancestor(): FormulaAncestor {
    return { none: 'top' }
  }
}
