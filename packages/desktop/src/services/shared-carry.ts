// A caret whose letters another member's split moved into a new row follows
// them there (backlog #2356). A split takes the row's tail out and writes it
// into a new row, a different text in the node's document, so the character a
// caret is held by is gone and the caret falls back to the end of what stayed.
//
// The two halves arrive as two changes, in either order and sometimes in two
// updates, and the new row is drawn once the index and its list have it. So
// this holds what it has seen for a moment: the texts that began (`began`), an
// editor's text that lost the letters its caret stood in (`lost`), and, once a
// new text is found to be the lost tail, the place the caret goes to
// (`going`), taken by the new row's editor when it is there. A person who
// types, moves the caret or leaves the row meanwhile keeps the caret where
// they put it.

/** How long one half of a split waits for the other, and the caret for the new row's editor, in milliseconds. */
const CARRY_MS = 3000

/** A row's editor, as the carry sees it. */
export interface CaretHolder {
  /** The selection in it, as shared offsets; null while it hasn't the focus. */
  selection(): [number, number] | null
  /** Whether the two editors are in one pane: a row can show in several. */
  beside(other: CaretHolder): boolean
  /** Takes the focus, with the selection from `start` to `end`. */
  takeCaret(start: number, end: number): void
}

/** A caret held by the characters beside it in the new row, read back when an editor takes it. */
export interface CarriedCaret {
  resolve(): [number, number]
}

/** An editor that lost the letters its caret stood in. */
interface Lost {
  /** The row it is on: a row split moments after it was made began with the letters it loses. */
  row: string
  holder: CaretHolder
  /** The row's text before the change, and the selection in it. */
  text: string
  selection: [number, number]
  /** Where the caret fell back to. */
  fell: [number, number]
  until: number
}

const same = (a: readonly [number, number] | null, b: readonly [number, number]): boolean => a !== null && a[0] === b[0] && a[1] === b[1]

/** The carets of one node's copy that wait for the row their letters went to. */
export class CaretCarry {
  private began: Array<{ row: string; text: string; until: number }> = []
  private lost: Lost | null = null
  private going: { row: string; caret: CarriedCaret; from: Lost } | null = null

  /** `hold` holds a selection in a row by its characters; `editors` answers the editors bound to a row. */
  constructor(
    private readonly hold: (row: string, start: number, end: number) => CarriedCaret,
    private readonly editors: (row: string) => readonly CaretHolder[],
  ) {}

  /** A row's text began in a change from elsewhere, holding `text`. */
  textBegan(row: string, text: string): void {
    this.began.push({ row, text, until: Date.now() + CARRY_MS })
  }

  /** A change from elsewhere took the letters `holder`'s caret stood in, in the row `row`: its text was `text` and its selection `selection`, and the caret fell back to `fell`. */
  caretLost(row: string, holder: CaretHolder, text: string, selection: [number, number], fell: [number, number]): void {
    this.lost = { row, holder, text, selection, fell, until: Date.now() + CARRY_MS }
    this.drop()
  }

  /** The changes that arrived are all in: a caret whose letters are in a row that began goes there. */
  settle(): void {
    const now = Date.now()
    this.began = this.began.filter((b) => b.until > now)
    const lost = this.lost
    if (lost === null) return
    if (lost.until <= now) {
      this.lost = null
      return
    }
    // The newest first: two splits a moment apart can leave the same words twice.
    const to = this.began.filter(({ row, text }) => row !== lost.row && lost.text.endsWith(text) && lost.selection[0] >= lost.text.length - text.length).at(-1)
    if (to === undefined) return
    const from = lost.text.length - to.text.length
    this.lost = null
    this.began = this.began.filter((b) => b !== to)
    this.going = { row: to.row, caret: this.hold(to.row, lost.selection[0] - from, lost.selection[1] - from), from: { ...lost, until: now + CARRY_MS } }
    for (const editor of this.editors(to.row)) this.offer(to.row, editor)
  }

  /** `editor` shows the row `row` now: the caret that waits for it goes in, where the person left it alone. */
  offer(row: string, editor: CaretHolder): void {
    const going = this.going
    if (going?.row !== row) return
    const { holder, fell, until } = going.from
    if (until > Date.now() && same(holder.selection(), fell)) {
      if (!holder.beside(editor)) return
      this.going = null
      editor.takeCaret(...going.caret.resolve())
      return
    }
    this.drop()
  }

  /** Lets go of the caret that waits, and of what holds it. */
  drop(): void {
    this.going?.caret.resolve()
    this.going = null
  }
}
