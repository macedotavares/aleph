import { useEffect, useRef } from 'react'
import { fromSharedText, SHARED_READ_ONLY, spliceOf, toSharedText, type SharedRowText } from '@aleph/shared'
import { useHistoryInView } from '../contexts/HistoryContext.js'
import { breakTextEdit, restartTextEdit } from '../services/history/index.js'
import { sharedTextNode } from '../services/history/shared-text-step.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { windowReplica, type SharedAnchor, type SharedBinder, type SharedHold, type SharedReplica, type SharedRow } from '../services/shared-replica.js'
import { serializeEditorDOM, setEditorContent } from '../lib/editor-dom.js'
import { ringRowBell } from '../lib/row-bell.js'
import { showSharedLock } from '../lib/shared-lock.js'
import { isModKey } from '../lib/keys.js'
import { selectShared, sharedSelection } from '../lib/shared-offsets.js'

/** How often a menu's hold looks again at whether the menu closed, in milliseconds. */
const MENU_RECHECK_MS = 50
/** A mention's label while the index is asked for it. */
const LABEL_WAITING = '…'

/**
 * A row's editor bound to the window's copy of its shared node
 * (docs/plans/shared-node.md, D14 to D18). Called once, from
 * `useBlockEditor`, for every row; it binds only where the row is in a
 * shared node, and where it is not, it costs a row nothing as it is typed in.
 *
 * Bound, what is typed goes into the copy as it lands, with its marks, and
 * the editor saves nothing through the data service: the main process writes
 * the row into the index from the document. Another member's text is drawn
 * in place, the caret and a selection kept beside the characters they were
 * beside (D15). A composition, and a menu open in the row (`menuOpen`: `@`,
 * `#`, `/`), hold the row's drawing (D16): the copy takes every change as it
 * comes and every other row is drawn, and when the hold ends, what was typed
 * meanwhile is written at the places taken when it began, and the row is
 * drawn. The caret goes to the other members as it moves (D18).
 *
 * `bound()` is true while the editor's text is the copy's: a write of the
 * row's text from the index is then no news to it (`useOutsideText`'s
 * busy). `othersIn()` is true while another member's caret is in the row:
 * leaving it then keeps a space typed at its end, which they may be typing
 * beside. `replica` is the window's copies; tests give their own.
 */
export function useSharedText(
  ref: React.RefObject<HTMLElement | null>,
  blockId: string,
  menuOpen: () => boolean,
  replica: SharedReplica = windowReplica(),
): { bound: () => boolean; othersIn: () => boolean } {
  const menu = useRef(menuOpen)
  menu.current = menuOpen
  const binding = useRef<EditorBinding | null>(null)
  const inPast = useHistoryInView()

  // The editable can be swapped (pill mode): follow whatever the ref holds after each render.
  useEffect(() => {
    // A past version's rows are read from its own index, and no copy that goes on changing draws in them.
    const el = inPast ? null : ref.current
    const now = binding.current
    if (now === null && el === null) return
    if (now !== null && now.el === el && now.blockId === blockId && now.replica === replica) return
    now?.stop()
    binding.current = el === null ? null : new EditorBinding(el, blockId, replica, () => menu.current())
  })
  useEffect(
    () => () => {
      binding.current?.stop()
      binding.current = null
    },
    [],
  )

  const bound = useRef(() => binding.current?.bound() ?? false)
  const othersIn = useRef(() => binding.current?.othersIn() ?? false)
  return { bound: bound.current, othersIn: othersIn.current }
}

/**
 * Whether the row's editor is bound to a shared node's copy in this window
 * (D14): its typing goes into the copy, and none of it is saved through the
 * data service. An editor not bound yet (its copy still opening) saves as a
 * private row's does, and the main process merges the write into the
 * document.
 */
export function savesThroughCopy(blockId: string): boolean {
  return sharedTextNode(blockId) !== null
}

/**
 * Enter or Shift+Enter in a row of a shared node, which takes changes to its
 * text alone for now (docs/plans/shared-node.md, D41): the bell and the one
 * toast, before a split cuts the row's text, which the copy would send while
 * the main process refuses the new row. True when it was refused.
 */
export function refusesSharedEnter(e: { altKey: boolean; metaKey: boolean; ctrlKey: boolean }, blockId: string, el: HTMLElement): boolean {
  const node = sharedTextNode(blockId)
  if (isModKey(e) || e.altKey || node === null) return false
  ringRowBell(el)
  showSharedLock(readsOnly(node) ? SHARED_READ_ONLY : undefined)
  return true
}

/** Whether this person may read the shared node `node` and not change it. */
const readsOnly = (node: string): boolean => windowSharedNodes().detailsOf(node)?.role === 'view'

/** The bound editors, by their element, for the window's one `selectionchange` hearer. */
const byElement = new WeakMap<HTMLElement, EditorBinding>()
let hearingSelection = false

/** The caret goes to the other members as it moves in a bound editor (D18). */
function hearSelection(): void {
  if (hearingSelection) return
  hearingSelection = true
  document.addEventListener('selectionchange', () => {
    const active = document.activeElement
    if (active instanceof HTMLElement) byElement.get(active)?.caretMoved()
  })
}

/** A hold of the row's drawing: a composition's, or an open menu's. */
interface Hold {
  kind: 'composition' | 'menu'
  handle: SharedHold
}

/** One editor element bound to one shared row, from its attach to its stop. */
class EditorBinding implements SharedBinder {
  private row: SharedRow | null = null
  private unbind: (() => void) | null = null
  private unwatch: (() => void) | null = null
  private observer: MutationObserver | null = null
  /** What the editor shows of the copy: the copy's row, unless a hold keeps the editor's typing apart. */
  private shown: SharedRowText | null = null
  private composing = false
  private hold: Hold | null = null
  private endTimer: ReturnType<typeof setTimeout> | null = null
  private menuTimer: ReturnType<typeof setInterval> | null = null
  private anchor: SharedAnchor | null = null
  private stopped = false

  constructor(
    readonly el: HTMLElement,
    readonly blockId: string,
    readonly replica: SharedReplica,
    private readonly menuOpen: () => boolean,
  ) {
    el.addEventListener('compositionstart', this.onCompositionStart)
    el.addEventListener('compositionend', this.onCompositionEnd)
    el.addEventListener('beforeinput', this.onBeforeInput)
    this.attach()
    if (this.row === null && !this.stopped)
      this.unwatch = replica.watch(() => {
        this.attach()
      })
  }

  bound(): boolean {
    return this.row !== null
  }

  othersIn(): boolean {
    return (this.row?.carets().length ?? 0) > 0
  }

  // --- what the copy asks ---------------------------------------------------------

  flush(): void {
    if ((this.observer?.takeRecords().length ?? 0) > 0) this.edited()
  }

  beforeRemote(): void {
    this.forgetAnchor()
    const row = this.row
    // A menu open in the row holds it from before the change, at the place the editor shows (D16).
    if (row === null || this.hold !== null) return
    if (this.menuOpen()) {
      this.startHold('menu')
      return
    }
    const selection = this.focused() ? sharedSelection(this.el) : null
    if (selection !== null) this.anchor = row.anchor(selection[0], selection[1])
  }

  afterRemote(changed: boolean): void {
    const anchor = this.anchor
    this.anchor = null
    const row = this.row
    if (row === null) return
    const where = anchor === null ? null : row.resolve(anchor)
    if (!changed || this.hold !== null) return
    const content = this.draw(row.read(), where)
    if (content !== null && this.focused()) {
      // One undo step never spans text from elsewhere.
      breakTextEdit(this.blockId)
      restartTextEdit(this.blockId, content)
    }
  }

  released(): void {
    this.detach()
    if (!this.stopped)
      this.unwatch ??= this.replica.watch(() => {
        this.attach()
      })
  }

  stop(): void {
    this.stopped = true
    this.unwatch?.()
    this.unwatch = null
    this.el.removeEventListener('compositionstart', this.onCompositionStart)
    this.el.removeEventListener('compositionend', this.onCompositionEnd)
    this.el.removeEventListener('beforeinput', this.onBeforeInput)
    if (this.endTimer !== null) clearTimeout(this.endTimer)
    this.endTimer = null
    // What a hold kept back is written as the editor goes, and its typing ends a step while the row is still the copy's.
    if (this.hold !== null) this.endHold()
    if (this.row !== null) breakTextEdit(this.blockId)
    this.detach()
  }

  // --- binding ----------------------------------------------------------------------

  /** Binds to the row once its copy holds it: the copy's text drawn here where the editor's differs. */
  private attach(): void {
    if (this.stopped || this.row !== null || this.composing) return
    const row = this.replica.row(this.blockId)
    if (row === null) return
    this.unwatch?.()
    this.unwatch = null
    this.row = row
    const selection = this.focused() ? sharedSelection(this.el) : null
    this.draw(row.read(), selection)
    this.observer = new MutationObserver(() => {
      this.edited()
    })
    this.observer.observe(this.el, { childList: true, characterData: true, subtree: true })
    this.unbind = row.bind(this)
    byElement.set(this.el, this)
    hearSelection()
    this.el.addEventListener('focusout', this.onFocusOut)
    // A mark a test can wait on: the editor's text is the copy's from here on.
    this.el.dataset['shared'] = 'bound'
  }

  private detach(): void {
    if (this.row === null) return
    delete this.el.dataset['shared']
    this.el.removeEventListener('focusout', this.onFocusOut)
    byElement.delete(this.el)
    this.observer?.disconnect()
    this.observer = null
    this.unbind?.()
    this.unbind = null
    this.forgetAnchor()
    this.stopMenuTimer()
    this.hold = null
    this.row = null
    this.shown = null
  }

  // --- typing -----------------------------------------------------------------------

  /** The editor's text as the shared document holds it. */
  private typed(row: SharedRow): SharedRowText {
    return toSharedText(serializeEditorDOM(this.el), row.kind)
  }

  /** The caret, as a shared offset; null for a selection or none. */
  private caret(): number | null {
    const selection = sharedSelection(this.el)
    return selection !== null && selection[0] === selection[1] ? selection[1] : null
  }

  /** The editor changed: what it holds goes into the copy, unless a composition or a menu holds the row. */
  private edited(): void {
    const row = this.row
    if (row === null || this.composing) return
    if (readsOnly(row.node)) {
      // What reached the editor by no key (a paste, a style): the copy's text is drawn again.
      this.draw(row.read(), sharedSelection(this.el))
      return
    }
    if (this.hold !== null) {
      if (this.hold.kind === 'menu' && !this.menuOpen()) this.endHold()
      return
    }
    if (this.menuOpen()) {
      this.startHold('menu')
      return
    }
    const next = this.typed(row)
    row.write(next, this.caret())
    this.shown = next
  }

  /**
   * Holds the row from here (D16). The stretch the editor types in is what
   * it changed since it last matched the copy, or the selection where it
   * changed nothing yet.
   */
  private startHold(kind: Hold['kind']): void {
    const row = this.row
    if (row === null) return
    const base = this.shown ?? row.read()
    const selection = sharedSelection(this.el)
    const splice = spliceOf(base.text, this.typed(row).text, this.caret())
    const [start, end] = splice !== null ? [splice.at, splice.at + splice.remove] : (selection ?? [base.text.length, base.text.length])
    this.hold = { kind, handle: row.hold(Math.min(start, base.text.length), Math.min(end, base.text.length)) }
    if (kind === 'menu') this.startMenuTimer()
  }

  /** Writes what the hold kept back at its places, and draws the row as the copy holds it. */
  private endHold(): void {
    const row = this.row
    const hold = this.hold
    this.hold = null
    this.stopMenuTimer()
    if (row === null || hold === null) return
    const caret = hold.handle.land(this.typed(row), this.caret())
    this.draw(row.read(), caret === null ? null : [caret, caret])
  }

  private startMenuTimer(): void {
    this.menuTimer ??= setInterval(() => {
      if (this.hold?.kind === 'menu' && !this.menuOpen() && !this.composing) this.endHold()
    }, MENU_RECHECK_MS)
  }

  private stopMenuTimer(): void {
    if (this.menuTimer !== null) clearInterval(this.menuTimer)
    this.menuTimer = null
  }

  // --- drawing ----------------------------------------------------------------------

  /** A mention's label: as this editor draws it, else as the index gives it (D4). A pill drawn while its label was asked is asked again. */
  private readonly labelOf = (id: string): string | null => {
    const drawn = Array.from(this.el.querySelectorAll<HTMLElement>('[data-link-id]')).find((pill) => pill.dataset['linkId'] === id)
    if (drawn !== undefined && drawn.textContent !== LABEL_WAITING) return drawn.textContent
    const label = this.replica.label(id)
    return label === undefined ? LABEL_WAITING : label
  }

  /**
   * Draws `row` where the editor shows something else, the selection put at
   * `selection` (shared offsets) when the editor has focus. The text drawn,
   * or null when the editor already showed it.
   */
  private draw(row: SharedRowText, selection: [number, number] | null): string | null {
    const kind = this.row?.kind ?? null
    this.shown = row
    const content = fromSharedText(row, this.labelOf, kind)
    if (content === serializeEditorDOM(this.el)) return null
    const focused = this.focused()
    setEditorContent(this.el, content)
    this.observer?.takeRecords()
    if (focused && selection !== null) selectShared(this.el, selection[0], selection[1])
    return content
  }

  private focused(): boolean {
    const active = document.activeElement
    return active !== null && (active === this.el || this.el.contains(active))
  }

  private forgetAnchor(): void {
    if (this.anchor !== null) this.row?.resolve(this.anchor)
    this.anchor = null
  }

  // --- presence and events ----------------------------------------------------------

  /** The caret moved in this editor: the other members see it (D18). */
  caretMoved(): void {
    const selection = this.row === null ? null : sharedSelection(this.el)
    if (selection !== null) this.row?.setCaret(selection[0], selection[1])
  }

  /** Typing in a node this person can only read is refused before the text changes. */
  private readonly onBeforeInput = (e: Event): void => {
    if (this.row === null || !readsOnly(this.row.node)) return
    e.preventDefault()
    ringRowBell(this.el)
    showSharedLock(SHARED_READ_ONLY)
  }

  private readonly onFocusOut = (): void => {
    this.row?.clearCaret()
  }

  private readonly onCompositionStart = (): void => {
    this.composing = true
    if (this.endTimer !== null) clearTimeout(this.endTimer)
    this.endTimer = null
    if (this.row === null || this.hold !== null) return
    // What the editor held before the composition goes first; it may open a menu, whose hold the composition joins.
    this.flush()
    if (!this.holding()) this.startHold('composition')
  }

  // The input method's last input can land after `compositionend`: the composed text is read a turn later.
  private readonly onCompositionEnd = (): void => {
    if (this.endTimer !== null) clearTimeout(this.endTimer)
    this.endTimer = setTimeout(() => {
      this.endTimer = null
      this.composing = false
      this.observer?.takeRecords()
      if (this.row === null) this.attach()
      else if (this.hold?.kind === 'composition' && this.menuOpen()) {
        // A menu opened by the composition holds the row on, until it closes.
        this.hold.kind = 'menu'
        this.startMenuTimer()
      } else if (this.hold === null || !this.menuOpen()) this.endHoldOrWrite()
    }, 0)
  }

  private holding(): boolean {
    return this.hold !== null
  }

  private endHoldOrWrite(): void {
    if (this.hold !== null) this.endHold()
    else this.edited()
  }
}
