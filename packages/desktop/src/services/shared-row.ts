// A row of a shared node's copy in the window, as one editor sees it
// (docs/plans/shared-node.md, D14 to D16): the editor writes through it, a
// selection is remembered across a change from elsewhere by the characters
// beside it, and a composition or an open menu holds the row's drawing and
// lands what was typed at the places it took. The copy it reads is
// `shared-replica.ts`'s.

import { markChanges, spliceOf, type BlockKind, type MemberRole, type PublicKeyHex, type SharedRowText, type SharedSpan } from '@aleph/shared'
import type * as LoroBase64 from 'loro-crdt/base64'
import type { CaretCarry, CaretHolder } from './shared-carry.js'

/** One end of a remembered selection: a Loro cursor, or the offset itself where none can be kept (a caret at 0). */
interface AnchorEnd {
  cursor: LoroBase64.Cursor | undefined
  at: number
}

/** A selection remembered across a change from elsewhere (D15). */
export interface SharedAnchor {
  start: AnchorEnd
  end: AnchorEnd
}

/** What an editor bound to a shared row does around a change it didn't make. */
export interface SharedBinder extends CaretHolder {
  /** Write what the editor holds and the copy doesn't have yet. */
  flush(): void
  /** Remember the selection, before the row's text changes. */
  beforeRemote(): void
  /** Draw the row again when `changed`, unless a hold keeps it; let the remembered selection go either way. */
  afterRemote(changed: boolean): void
  /** The copy is gone (the node isn't shared here any more): the editor lets go of the row. */
  released(): void
}

/** A composition or an open menu in one row (D16): what was typed meanwhile, landed at the places taken when it began. */
export interface SharedHold {
  /** Writes the editor's text `final` at the hold's places; `caret`, a shared offset in `final`, comes back as one in the copy, or null. */
  land(final: SharedRowText, caret: number | null): number | null
}

/** Another member's caret in a row, as shared offsets. */
export interface SharedCaret {
  person: PublicKeyHex
  device: PublicKeyHex
  start: number
  end: number
}

/** A row of a shared node, as one editor sees it. */
export interface SharedRow {
  readonly node: string
  readonly kind: BlockKind | null
  /** The row's text as the copy holds it. */
  read(): SharedRowText
  /** The editor's text, written as one splice and the marks that differ; `caret` (a shared offset in `next`) settles where a repeated letter went. */
  write(next: SharedRowText, caret: number | null): void
  /** Remember the selection from `start` to `end` (shared offsets) by the characters beside it (D15). */
  anchor(start: number, end: number): SharedAnchor
  /** Where a remembered selection stands now; the anchor is let go. */
  resolve(anchor: SharedAnchor): [number, number]
  /** Whether the character the selection's end is held by is gone from the row. */
  isGone(anchor: SharedAnchor): boolean
  /** A change from elsewhere took the letters the caret stood in: `text` and `selection` as they were, and where the caret `fell` back to. It follows them into the row a split made (#2356). */
  caretLost(binder: SharedBinder, text: string, selection: [number, number], fell: [number, number]): void
  /** Holds the row's drawing from here (D16): the stretch from `start` to `end` of the text it reads now is where the editor types. */
  hold(start: number, end: number): SharedHold
  /** Hear changes from elsewhere, and from this window's other editors of the row; returns the way to stop. */
  bind(binder: SharedBinder): () => void
  /** This window's caret in the row, for the other members (D18). Sent at most every 50 ms. */
  setCaret(start: number, end: number): void
  /** This window has no caret in the node any more. */
  clearCaret(): void
  /** The other members' carets in the row. */
  carets(): SharedCaret[]
}

export interface Binding {
  binder: SharedBinder
  /** The row handle it was bound through: a write through it is no news to it. */
  via: object
}

/** What a row handle reads and asks of its node's copy. */
interface RowCopy {
  readonly node: string
  readonly state: 'opening' | 'open' | 'closed'
  readonly role: MemberRole
  readonly bindings: Map<string, Set<Binding>>
  kindOf(id: string): BlockKind | null
  read(id: string): SharedRowText
  textOf(id: string): LoroBase64.LoroText | null
  others(id: string, via: object): SharedBinder[]
  beginStep(): void
  commit(): void
  cursorAt(id: string, at: number, side: -1 | 1): LoroBase64.Cursor | undefined
  /** A caret at `at`, held by the character on its left; none at the row's start, which stays the start. */
  caretCursor(id: string, at: number): LoroBase64.Cursor | undefined
  positionOf(cursor: LoroBase64.Cursor): number | null
  isGone(cursor: LoroBase64.Cursor): boolean
  readonly carry: CaretCarry
  setCaret(row: string, start: number, end: number): void
  clearCaret(): void
  carets(row: string): SharedCaret[]
}

/** Takes the marks `changes.clear` off the text, then puts `changes.set` on. */
export function restyle(text: LoroBase64.LoroText, changes: ReturnType<typeof markChanges>): void {
  changes.clear.forEach(({ start, end, key }) => {
    text.unmark({ start, end }, key)
  })
  changes.set.forEach(({ start, end, key, value }) => {
    text.mark({ start, end }, key, value)
  })
}

/** Whether two readings of a row are one text with the same spans. */
export function sameRow(a: SharedRowText, b: SharedRowText): boolean {
  return a.text === b.text && JSON.stringify(a.spans) === JSON.stringify(b.spans)
}

const clamp = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, n))

/** A stretch's span cut to what lies from `start` up to `end` (`inside`), or to what lies out of it, moved by `shift`. */
function clippedRange(span: Exclude<SharedSpan, { at: number }>, start: number, end: number, inside: boolean, shift: number): SharedSpan[] {
  if (inside) {
    const [from, to] = [Math.max(span.start, start), Math.min(span.end, end)]
    return from < to ? [{ ...span, start: from + shift, end: to + shift }] : []
  }
  const out: SharedSpan[] = []
  if (span.start < start) out.push({ ...span, end: Math.min(span.end, start) })
  if (span.end > end) out.push({ ...span, start: Math.max(span.start, end) })
  return out
}

/** The spans of `spans` from `start` up to `end` (`inside`), or out of it, moved by `shift`. */
function clipped(spans: readonly SharedSpan[], start: number, end: number, inside: boolean, shift: number): SharedSpan[] {
  return spans.flatMap((span) => {
    if (!('at' in span)) return clippedRange(span, start, end, inside, shift)
    return (span.at >= start && span.at < end) === inside ? [{ ...span, at: span.at + shift }] : []
  })
}

/**
 * The row `now`, its `length` characters from `at` styled as the editor's
 * text `typed` styles its own from `typedAt`: what a hold lands is written
 * with the marks it was typed with, and every other character keeps its own.
 */
function landedSpans(now: SharedRowText, typed: SharedRowText, at: number, typedAt: number, length: number): SharedRowText {
  return { text: now.text, spans: [...clipped(now.spans, at, at + length, false, 0), ...clipped(typed.spans, typedAt, typedAt + length, true, at - typedAt)] }
}

/** Where a hold began: the text it read, the stretch the editor types in, and that stretch's ends by the characters beside them. */
interface HoldStart {
  base: SharedRowText
  start: number
  end: number
  from: SharedAnchor
  to: SharedAnchor | null
}

/** A row of a node's copy, as the editor that asked for it sees it. */
export class RowHandle implements SharedRow {
  constructor(
    private readonly copy: RowCopy,
    private readonly id: string,
  ) {}

  get node(): string {
    return this.copy.node
  }

  get kind(): BlockKind | null {
    return this.copy.kindOf(this.id)
  }

  read(): SharedRowText {
    return this.copy.read(this.id)
  }

  /** The row's Loro text, where this window may change it. */
  private text(): LoroBase64.LoroText | null {
    return this.copy.state === 'open' && this.copy.role === 'edit' ? this.copy.textOf(this.id) : null
  }

  /** Changes the row: `edit` makes its characters' change and answers the marks it should end with. This window's other editors of the row hear it as news. */
  private change(text: LoroBase64.LoroText, edit: () => SharedRowText): void {
    const others = this.copy.others(this.id, this)
    for (const binder of others) binder.beforeRemote()
    this.copy.beginStep()
    const target = edit()
    const now = this.read()
    if (now.text === target.text) restyle(text, markChanges(now, target))
    this.copy.commit()
    for (const binder of others) binder.afterRemote(true)
  }

  write(next: SharedRowText, caret: number | null): void {
    const text = this.text()
    if (text === null) return
    const before = this.read()
    const splice = spliceOf(before.text, next.text, caret)
    if (splice === null && sameRow(before, next)) return
    this.change(text, () => {
      if (splice !== null) text.splice(splice.at, splice.remove, splice.insert)
      return next
    })
  }

  anchor(start: number, end: number): SharedAnchor {
    // The caret's rule, the one the other members' copies read it by: held by the character on its left, so text typed at it stays after it.
    const caret = (at: number): AnchorEnd => ({ cursor: this.copy.caretCursor(this.id, at), at })
    if (start === end) return { start: caret(start), end: caret(end) }
    // A selection's start is held by its first character, so text typed at its start stays before it.
    return { start: { cursor: this.copy.cursorAt(this.id, start, -1), at: start }, end: caret(end) }
  }

  resolve(anchor: SharedAnchor): [number, number] {
    const where = (end: AnchorEnd): number => {
      if (end.cursor === undefined) return end.at
      const at = this.copy.positionOf(end.cursor)
      end.cursor.free()
      end.cursor = undefined
      return at ?? end.at
    }
    const start = where(anchor.start)
    const end = anchor.end === anchor.start ? start : where(anchor.end)
    return [start, Math.max(start, end)]
  }

  isGone(anchor: SharedAnchor): boolean {
    return anchor.end.cursor !== undefined && this.copy.isGone(anchor.end.cursor)
  }

  caretLost(binder: SharedBinder, text: string, selection: [number, number], fell: [number, number]): void {
    this.copy.carry.caretLost(this.id, binder, text, selection, fell)
  }

  hold(start: number, end: number): SharedHold {
    const begun: HoldStart = { base: this.read(), start, end, from: this.anchor(start, start), to: end === start ? null : this.anchor(end, end) }
    return { land: (final, caret) => this.land(begun, final, caret) }
  }

  /** What a hold's editor typed, written at the places taken when it began: as far from them as it was then. */
  private land(begun: HoldStart, final: SharedRowText, caret: number | null): number | null {
    const from = this.resolve(begun.from)[0]
    const to = begun.to === null ? from : this.resolve(begun.to)[0]
    const splice = spliceOf(begun.base.text, final.text, caret)
    const text = this.text()
    const length = this.read().text.length
    if (splice === null || text === null) return caret === null ? null : clamp(from + caret - begun.start, 0, length)
    const at = clamp(from + splice.at - begun.start, 0, length)
    const until = clamp(to + splice.at + splice.remove - begun.end, at, length)
    this.change(text, () => {
      text.splice(at, until - at, splice.insert)
      return landedSpans(this.read(), final, at, splice.at, splice.insert.length)
    })
    return caret === null ? null : clamp(at + caret - splice.at, 0, this.read().text.length)
  }

  bind(binder: SharedBinder): () => void {
    const { bindings } = this.copy
    const binding: Binding = { binder, via: this }
    const set = bindings.get(this.id) ?? new Set<Binding>()
    set.add(binding)
    bindings.set(this.id, set)
    this.copy.carry.offer(this.id, binder)
    return () => {
      const now = bindings.get(this.id)
      now?.delete(binding)
      if (now?.size === 0) bindings.delete(this.id)
    }
  }

  setCaret(start: number, end: number): void {
    this.copy.setCaret(this.id, start, end)
  }

  clearCaret(): void {
    this.copy.clearCaret()
  }

  carets(): SharedCaret[] {
    return this.copy.carets(this.id)
  }
}
