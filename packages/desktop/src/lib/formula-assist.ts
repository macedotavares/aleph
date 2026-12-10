// The formula picker's and the signature's state for one formula editor (FX3,
// docs/plans/fx3-picking-and-pointing.md 2.5 to 2.7). A store of its own, read
// by the picker through `useSyncExternalStore` and by the row's keys at once,
// so the row never draws again as the picker changes.
//
// At each input and caret move it reads the editor's canonical text and caret
// (`splitAtCursor`), asks the language for the place under the caret
// (`formulaSlotAt`) and the editor for an `@` (`formulaAtQuery`), and holds
// what the picker lists: the functions and words that fit, from the window's
// own data at once, and the nodes from the main process after a pause. It
// holds the highlight, a highlighted list's sum, and the flag that keeps the
// picker shut after a pick or an Esc until the next input. A pick, and a
// node pointed at (`point`, 2.9, from `lib/formula-pointing.ts`), goes in
// through the editor's insert event (`lib/insert-link.ts`). Offsets in the
// canonical text map to the editor's visible ones from the caret back: a link
// counts as its label, and the zero-width space the editor keeps after a pill
// as the editor holds it.

import {
  FORMULA_FUNCTION_WORDS,
  FORMULA_SIGNATURES,
  FORMULA_WORD_WORDS,
  formatOrgLink,
  formulaSlotAt,
  linkSpans,
  signatureParts,
  wordCandidates,
  type FormulaCandidate,
  type FormulaFitAs,
  type FormulaOptions,
  type FormulaPreview,
  type FormulaSignaturePart,
  type FormulaSlotShape,
} from '@aleph/shared'
import { getCursorOffset, setCursorAt, splitAtCursor } from './editor-dom.js'
import { formulaCandidates, formulaPreview } from './formula-ipc.js'
import { workspaceFormulaOptions } from './formula-text.js'
import { insertInto } from './insert-link.js'
import { contentToVisibleText } from './render-links.js'
import { formulaAtQuery, type FormulaAtQuery } from './trigger-query.js'

/** How long typing rests before the nodes are asked for, and a highlight before its sum is: as `useSearchBlocks` waits. */
export const FORMULA_ASSIST_PAUSE_MS = 150

const ZWSP = '​'

/** A row of the picker: a function, a word, or a node. `key` names it for the list and its ARIA ids. */
type FormulaAssistRow =
  | { readonly kind: 'function'; readonly key: string; readonly name: string; readonly signature: string; readonly description: string }
  | { readonly kind: 'word'; readonly key: string; readonly name: string; readonly description: string }
  | { readonly kind: 'node'; readonly key: string; readonly candidate: FormulaCandidate }

export interface FormulaAssistPicker {
  /** Opened by an `@`: nodes alone. */
  readonly at: boolean
  /** Where the word or the `@` starts in the editor's visible text: the popup's anchor. */
  readonly anchor: number
  /** Functions and words first, then nodes, then the near rows (`candidate.near`). */
  readonly rows: readonly FormulaAssistRow[]
  /** How many of `rows` are functions and words. */
  readonly words: number
  readonly highlight: number
  /** Whether the main process has answered for what is typed: with `@` and no row, the empty state shows once it has. */
  readonly answered: boolean
  /** A list's sum, by its row's key, once highlighted and worked out. */
  readonly previews: ReadonlyMap<string, FormulaPreview>
}

export interface FormulaAssistSnapshot {
  /** The picker; null while shut, and while nothing fits a word typed. */
  readonly picker: FormulaAssistPicker | null
  /** The signature of the function the caret is in; `anchor` is where its name starts in the visible text. */
  readonly signature: { readonly parts: readonly FormulaSignaturePart[]; readonly anchor: number } | null
  /** The place under the caret (at the `@` while one is typed), for pointing; null where nothing can go. */
  readonly slot: FormulaSlotShape | null
}

/** The main process's two calls the store makes; tests give their own. */
export interface FormulaAssistCalls {
  readonly candidates: typeof formulaCandidates
  readonly preview: typeof formulaPreview
}

const CALLS: FormulaAssistCalls = { candidates: formulaCandidates, preview: formulaPreview }

/** What is open at the caret: the word or the `@query` a pick replaces, in canonical offsets. */
interface Open {
  readonly at: boolean
  readonly from: number
  readonly caret: number
  readonly query: string
  readonly slot: FormulaSlotShape
}

const CLOSED: FormulaAssistSnapshot = { picker: null, signature: null, slot: null }

export class FormulaAssist {
  private snapshot: FormulaAssistSnapshot = CLOSED
  private readonly listeners = new Set<() => void>()
  /** After a pick or an Esc, nothing opens until the next input. */
  private shut = false
  private open: Open | null = null
  /** The canonical text and the visible text as last read, and the visible caret. */
  private text = ''
  private shown = ''
  private caretShown = 0
  private nodes: readonly FormulaCandidate[] = []
  /** What `nodes` answer, and what was last asked. */
  private answeredFor: string | null = null
  private askedFor: string | null = null
  private sequence = 0
  private highlight = 0
  private previews = new Map<string, FormulaPreview>()
  private nodeTimer: ReturnType<typeof setTimeout> | null = null
  private previewTimer: ReturnType<typeof setTimeout> | null = null

  constructor(
    private readonly el: HTMLElement,
    private readonly self: string,
    private readonly calls: FormulaAssistCalls = CALLS,
    private readonly options: () => FormulaOptions = workspaceFormulaOptions,
  ) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  readonly getSnapshot = (): FormulaAssistSnapshot => this.snapshot

  /**
   * Read the editor after an input (`typed`) or a caret move. Only an input
   * opens the picker; a caret move keeps it while the caret stays in the word
   * or the `@query` it opened on, and closes it otherwise.
   */
  read(typed: boolean): void {
    const { caret, options, place, at, atSlot, open } = this.readEditor()
    if (typed) this.shut = false
    const keep = open !== null && !this.shut && (typed || (this.open !== null && this.open.from === open.from && this.open.at === open.at))
    this.setOpen(keep ? open : null)
    const call = place.call
    const signature = call === null ? undefined : FORMULA_SIGNATURES.find((f) => f.name === call.name)
    this.publish({
      signature:
        signature === undefined || call === null
          ? null
          : { parts: signatureParts(signature, call.arg, options.separator), anchor: this.toShown(call.from, caret) },
      slot: collapsed() ? (at !== null ? atSlot : place.slot) : null,
    })
    // Typing is no rest: a sum still waiting for the highlight to rest waits again from this key.
    const picker = this.snapshot.picker
    if (typed && this.previewTimer !== null && picker !== null) this.askPreview(picker)
  }

  /** ↓ or ↑: the highlight moves, held at the first and the last row. */
  move(by: 1 | -1): void {
    const picker = this.snapshot.picker
    if (picker === null || picker.rows.length === 0) return
    this.setHighlight(Math.min(picker.rows.length - 1, Math.max(0, picker.highlight + by)))
  }

  /** The pointer over a row. */
  hover(index: number): void {
    this.setHighlight(index)
  }

  /**
   * The picker's keys (2.7): true when the picker took the key. ↓ and ↑ move
   * the highlight; Enter and Tab put the highlighted row in; Esc closes it
   * and keeps the word. Every other key, and every key with the picker shut,
   * is the row's.
   */
  key(key: string, shift: boolean): boolean {
    const picker = this.snapshot.picker
    if (picker === null) return false
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      this.move(key === 'ArrowDown' ? 1 : -1)
      return true
    }
    if (key === 'Escape') {
      this.dismiss()
      return true
    }
    if ((key === 'Enter' || (key === 'Tab' && !shift)) && picker.rows.length > 0) return this.pick(picker.highlight)
    return false
  }

  /** Put row `index` in, over the word or the `@query`; the picker shuts until the next input. */
  pick(index: number): boolean {
    const row = this.snapshot.picker?.rows[index]
    const open = this.open
    if (row === undefined || open === null) return false
    const from = this.toShown(open.from, open.caret)
    const content = pickContent(row, this.text.slice(open.caret))
    insertInto(this.el, { content: content.text, from, to: this.caretShown })
    if (content.caret !== undefined) setCursorAt(this.el, from + content.caret)
    this.dismiss()
    return true
  }

  /**
   * Pointing (2.9): a link to `id` at the caret, or its sum, over the word
   * or the `@query` typed there if any, as a pick of that node puts it in.
   * The picker closes; the place is then filled, so the slot goes and
   * pointing disarms.
   */
  point(id: string, label: string, as: FormulaFitAs): void {
    const { caret, open } = this.readEditor()
    insertInto(this.el, { content: nodeContent(id, label, as), from: this.toShown(open?.from ?? caret, caret), to: this.caretShown })
    this.dismiss()
    this.read(false)
  }

  /** Esc: the picker closes, the word stays, and nothing opens until the next input. */
  dismiss(): void {
    this.shut = true
    this.setOpen(null)
    this.publish({})
  }

  /** The editor lost the focus: the picker and the signature go. */
  blur(): void {
    this.setOpen(null)
    this.publish({ signature: null, slot: null })
  }

  /** The editor is gone: no call answers into the store after it. */
  dispose(): void {
    this.setOpen(null)
    this.listeners.clear()
  }

  /** The editor's text and caret as they stand, and what is open at the caret, whether or not the picker shows it. */
  private readEditor() {
    const { head, tail } = splitAtCursor(this.el)
    this.text = head + tail
    this.shown = this.el.textContent
    this.caretShown = getCursorOffset(this.el)
    const caret = head.length
    const options = this.options()
    const place = formulaSlotAt(this.text, caret, options)
    const at = formulaAtQuery(this.text, caret, options.separator)
    const atSlot = at === null ? null : formulaSlotAt(this.text, at.index, options).slot
    return { caret, options, place, at, atSlot, open: openAt(place.word, place.slot, at, atSlot, caret) }
  }

  /** The visible offset of `from`, a canonical offset at or before `caret`, counted back from the visible caret. */
  private toShown(from: number, caret: number): number {
    let need = visibleLength(this.text.slice(from, caret))
    let i = this.caretShown
    while (need > 0 && i > 0) {
      i--
      if (this.shown[i] !== ZWSP) need--
    }
    return i
  }

  private setOpen(open: Open | null): void {
    const was = this.open
    this.open = open
    if (open === null) {
      this.stopCalls()
      this.nodes = []
      this.answeredFor = null
      this.askedFor = null
      this.previews = new Map()
      this.highlight = 0
      return
    }
    const asked = askKey(open)
    // A word typed in another place, or after an `@` alone, shows no node found for the last one.
    if (was === null || slotKey(was.slot) !== slotKey(open.slot) || was.at !== open.at || (was.query === '' && open.query !== '')) {
      this.nodes = []
      this.answeredFor = null
    }
    if (was?.query !== open.query || was.from !== open.from) this.highlight = 0
    if (this.askedFor !== asked) this.ask(open, asked)
  }

  private ask(open: Open, asked: string): void {
    this.askedFor = asked
    if (this.nodeTimer !== null) clearTimeout(this.nodeTimer)
    this.nodeTimer = null
    const sequence = ++this.sequence
    const send = () => {
      this.nodeTimer = null
      this.calls
        .candidates({ self: this.self, query: open.query, slot: open.slot })
        .then((found) => {
          // An answer to an older query is dropped.
          if (sequence !== this.sequence) return
          this.nodes = found
          this.answeredFor = asked
          this.publish({})
        })
        .catch(() => {
          // why: the picker keeps the rows it shows; the next key asks again.
        })
    }
    if (open.at && open.query === '') send()
    else this.nodeTimer = setTimeout(send, FORMULA_ASSIST_PAUSE_MS)
  }

  private stopCalls(): void {
    this.sequence++
    if (this.nodeTimer !== null) clearTimeout(this.nodeTimer)
    if (this.previewTimer !== null) clearTimeout(this.previewTimer)
    this.nodeTimer = null
    this.previewTimer = null
  }

  private setHighlight(index: number): void {
    const picker = this.snapshot.picker
    if (picker === null || index === picker.highlight || index < 0 || index >= picker.rows.length) return
    this.highlight = index
    this.publish({})
  }

  /** The highlighted row's sum, after the highlight rests. */
  private askPreview(picker: FormulaAssistPicker): void {
    if (this.previewTimer !== null) clearTimeout(this.previewTimer)
    this.previewTimer = null
    const row = picker.rows[picker.highlight]
    const open = this.open
    const body = row === undefined || open === null ? null : previewBody(row, open.slot)
    if (row === undefined || body === null || this.previews.has(row.key)) return
    const sequence = this.sequence
    const previews = this.previews
    this.previewTimer = setTimeout(() => {
      this.previewTimer = null
      this.calls
        .preview({ self: this.self, body })
        .then((preview) => {
          if (sequence !== this.sequence || previews !== this.previews) return
          previews.set(row.key, preview)
          this.publish({})
        })
        .catch(() => {
          // why: the row shows its count alone.
        })
    }, FORMULA_ASSIST_PAUSE_MS)
  }

  private publish(change: Partial<Pick<FormulaAssistSnapshot, 'signature' | 'slot'>>): void {
    const was = this.snapshot
    const picker = this.pickerNow(was.picker)
    const signature = 'signature' in change ? sameSignature(was.signature, change.signature ?? null) : was.signature
    const slot = 'slot' in change ? sameSlot(was.slot, change.slot ?? null) : was.slot
    if (picker === was.picker && signature === was.signature && slot === was.slot) return
    this.snapshot = { picker, signature, slot }
    if (picker !== null && (picker.highlight !== was.picker?.highlight || picker.rows !== was.picker.rows)) this.askPreview(picker)
    for (const listener of this.listeners) listener()
  }

  /** The picker as the state holds it, `was` itself when nothing it shows changed. */
  private pickerNow(was: FormulaAssistPicker | null): FormulaAssistPicker | null {
    const open = this.open
    if (open === null) return null
    const words = open.at ? [] : wordRows(open.query, open.slot, this.options().separator)
    const nodes = [...this.nodes].sort((a, b) => Number(a.near === true) - Number(b.near === true)).map(nodeRow)
    const rows = [...words, ...nodes]
    const answered = this.answeredFor === this.askedFor
    if (rows.length === 0 && !open.at) return null
    const highlight = Math.min(this.highlight, Math.max(0, rows.length - 1))
    const anchor = this.toShown(open.from, open.caret)
    if (
      was !== null &&
      was.at === open.at &&
      was.anchor === anchor &&
      was.highlight === highlight &&
      was.answered === answered &&
      was.previews.size === this.previews.size &&
      sameRows(was.rows, rows)
    ) {
      return was
    }
    return {
      at: open.at,
      anchor,
      rows: sameRows(was?.rows ?? [], rows) ? (was?.rows ?? rows) : rows,
      words: words.length,
      highlight,
      answered,
      previews: new Map(this.previews),
    }
  }
}

/** What is open at the caret: an `@query` at an open place, else a word typed at one. */
function openAt(
  word: { readonly from: number; readonly text: string } | null,
  slot: FormulaSlotShape | null,
  at: FormulaAtQuery | null,
  atSlot: FormulaSlotShape | null,
  caret: number,
): Open | null {
  if (at !== null) return atSlot === null ? null : { at: true, from: at.index, caret, query: at.query, slot: atSlot }
  if (word === null || slot === null) return null
  return { at: false, from: word.from, caret, query: word.text, slot }
}

function collapsed(): boolean {
  return window.getSelection()?.isCollapsed ?? true
}

/** How many characters of the editor's visible text `text` takes: a link its label's. */
function visibleLength(text: string): number {
  let length = text.length
  for (const [start, end] of linkSpans(text)) length += contentToVisibleText(text.slice(start, end)).length - (end - start)
  return length
}

function slotKey(slot: FormulaSlotShape): string {
  return `${slot.shape}:${slot.takes}`
}

function askKey(open: Open): string {
  return `${open.at ? '@' : ''}${slotKey(open.slot)}:${open.query}`
}

function wordRows(word: string, slot: FormulaSlotShape, separator: ';' | ','): FormulaAssistRow[] {
  return wordCandidates(word, slot).map((c): FormulaAssistRow => {
    if (c.kind === 'word') return { kind: 'word', key: `w:${c.name}`, name: c.name, description: FORMULA_WORD_WORDS[c.name as keyof typeof FORMULA_WORD_WORDS] }
    const signature = FORMULA_SIGNATURES.find((f) => f.name === c.name)
    return {
      kind: 'function',
      key: `f:${c.name}`,
      name: c.name,
      signature:
        signature === undefined
          ? c.name
          : signatureParts(signature, -1, separator)
              .map((p) => p.text)
              .join(''),
      description: FORMULA_FUNCTION_WORDS[c.name] ?? '',
    }
  })
}

function nodeRow(candidate: FormulaCandidate): FormulaAssistRow {
  return { kind: 'node', key: `n:${candidate.as}:${candidate.id}`, candidate }
}

function sameRows(a: readonly FormulaAssistRow[], b: readonly FormulaAssistRow[]): boolean {
  if (a.length !== b.length) return false
  return a.every((row, i) => {
    const other = b[i]
    return other?.key === row.key && (row.kind !== 'node' || (other.kind === 'node' && row.candidate === other.candidate))
  })
}

function sameSignature(was: FormulaAssistSnapshot['signature'], now: FormulaAssistSnapshot['signature']): FormulaAssistSnapshot['signature'] {
  if (was === null || now === null) return now
  const text = (s: NonNullable<FormulaAssistSnapshot['signature']>) =>
    `${String(s.anchor)}|${s.parts.map((p) => (p.current === true ? `*${p.text}` : p.text)).join('')}`
  return text(was) === text(now) ? was : now
}

function sameSlot(was: FormulaSlotShape | null, now: FormulaSlotShape | null): FormulaSlotShape | null {
  return was !== null && now !== null && slotKey(was) === slotKey(now) ? was : now
}

/** A row's link: a node's, its label escaped as the file writes it. */
function linkOf(candidate: FormulaCandidate): string {
  return formatOrgLink(candidate.id, candidate.label)
}

/** What a node puts in, picked or pointed at: its link, or the sum of it. */
function nodeContent(id: string, label: string, as: FormulaFitAs): string {
  const link = formatOrgLink(id, label)
  return as === 'sum' ? `SUM(${link})` : link
}

/**
 * What a pick of `row` puts in (2.7), and where the caret goes in it when not
 * at its end: a function's name and `(`, or its name alone before a `(`
 * already there, the caret after that `(`; a word in capitals; a link; a sum
 * of a link.
 */
function pickContent(row: FormulaAssistRow, after: string): { text: string; caret?: number } {
  if (row.kind === 'function') return after.startsWith('(') ? { text: row.name, caret: row.name.length + 1 } : { text: `${row.name}(` }
  if (row.kind === 'word') return { text: row.name }
  return { text: nodeContent(row.candidate.id, row.candidate.label, row.candidate.as) }
}

/** The formula whose value is a row's sum, when the row is a list (2.3); null for a row taken as a value. */
function previewBody(row: FormulaAssistRow, slot: FormulaSlotShape): string | null {
  if (row.kind === 'word') return row.name === 'CHILDREN' || row.name === 'ABOVE' ? `SUM(${row.name})` : null
  if (row.kind === 'function') return null
  const c = row.candidate
  return c.as === 'sum' || (c.value === undefined && slot.shape !== 'value') ? `SUM(${linkOf(c)})` : null
}
